import { FastifyInstance } from 'fastify';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { pool } from '../db/pool';
import { AppError } from '../plugins/errors';
import { requireRole } from '../plugins/auth';

const LEGAL_TRANSITIONS: Record<string, string[]> = {
  PLACED: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['READY', 'CANCELLED'],
  READY: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export async function orderRoutes(
  fastify: FastifyInstance,
  opts: { redis: Redis; dispatchQueue: Queue }
) {
  fastify.post(
    '/api/orders',
    { preHandler: [requireRole('customer', 'admin')] },
    async (req, reply) => {
      const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
      if (!idempotencyKey) {
        throw new AppError(400, 'MISSING_IDEMPOTENCY_KEY', 'Idempotency-Key header is required');
      }

      const user = req.user as { sub: string };
      const body = req.body as {
        restaurant_id: string;
        total: number;
        delivery_lat?: number;
        delivery_lng?: number;
      };

      try {
        const res = await pool.query(
          `INSERT INTO orders (customer_id, restaurant_id, total, idempotency_key, delivery_lat, delivery_lng)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, status, payment_status, total, rider_id, created_at`,
          [
            user.sub,
            body.restaurant_id,
            body.total,
            idempotencyKey,
            body.delivery_lat ?? 12.9716,
            body.delivery_lng ?? 77.5946,
          ]
        );
        return reply.status(201).send(res.rows[0]);
      } catch (err: any) {
        if (err.code === '23505') {
          const existing = await pool.query(
            'SELECT id, status, payment_status, total, rider_id, created_at FROM orders WHERE idempotency_key = $1',
            [idempotencyKey]
          );
          return reply.status(200).send(existing.rows[0]);
        }
        throw err;
      }
    }
  );

  fastify.get(
    '/api/orders/:id',
    { preHandler: [requireRole('customer', 'restaurant', 'rider', 'admin')] },
    async (req) => {
      const { id } = req.params as { id: string };
      const res = await pool.query(
        `SELECT id, customer_id, restaurant_id, rider_id, status, payment_status, total,
                delivery_lat, delivery_lng, created_at, accepted_at, ready_at, picked_up_at, delivered_at
         FROM orders WHERE id = $1`,
        [id]
      );
      if (res.rowCount === 0) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');
      return res.rows[0];
    }
  );

  fastify.post(
    '/api/orders/:id/status',
    { preHandler: [requireRole('restaurant', 'rider', 'admin', 'customer')] },
    async (req) => {
      const { id } = req.params as { id: string };
      const { status: nextStatus } = req.body as { status: string };

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const orderRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
        const order = orderRes.rows[0];
        if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');

        const allowed = LEGAL_TRANSITIONS[order.status] || [];
        if (!allowed.includes(nextStatus)) {
          throw new AppError(
            409,
            'ILLEGAL_TRANSITION',
            `Cannot transition from ${order.status} to ${nextStatus}`
          );
        }

        if (order.status === 'PLACED' && nextStatus === 'ACCEPTED' && order.payment_status !== 'PAID') {
          throw new AppError(409, 'PAYMENT_REQUIRED', 'Order must be paid before accepting');
        }

        const timestampCol =
          nextStatus === 'ACCEPTED' ? 'accepted_at'
          : nextStatus === 'READY' ? 'ready_at'
          : nextStatus === 'PICKED_UP' ? 'picked_up_at'
          : nextStatus === 'DELIVERED' ? 'delivered_at'
          : nextStatus === 'CANCELLED' ? 'cancelled_at'
          : null;

        const updateSql = timestampCol
          ? `UPDATE orders SET status = $1, ${timestampCol} = NOW() WHERE id = $2 RETURNING id, status, total, rider_id`
          : `UPDATE orders SET status = $1 WHERE id = $2 RETURNING id, status, total, rider_id`;

        const updated = await client.query(updateSql, [nextStatus, id]);

        if ((nextStatus === 'DELIVERED' || nextStatus === 'CANCELLED') && order.rider_id) {
          await client.query(
            'UPDATE riders SET active_orders_count = GREATEST(active_orders_count - 1, 0) WHERE user_id = $1',
            [order.rider_id]
          );
        }

        await client.query('COMMIT');

        if (nextStatus === 'READY') {
          await opts.dispatchQueue.add('dispatch-order', { orderId: id });
        }

        await opts.redis.publish(
          `order:track:${id}`,
          JSON.stringify({ type: 'status', status: nextStatus })
        );

        return updated.rows[0];
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    }
  );

  fastify.get(
    '/api/orders/:id/track',
    { preHandler: [requireRole('customer', 'restaurant', 'rider', 'admin')] },
    async (req, reply) => {
      const { id: orderId } = req.params as { id: string };

      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      const sub = opts.redis.duplicate();
      await sub.subscribe(`order:track:${orderId}`);

      const orderRes = await pool.query(
        'SELECT id, status, total, rider_id, delivery_lat, delivery_lng FROM orders WHERE id = $1',
        [orderId]
      );
      if (orderRes.rows[0]) {
        reply.raw.write(`data: ${JSON.stringify({ type: 'snapshot', order: orderRes.rows[0] })}\n\n`);
      }

      sub.on('message', (_channel, message) => {
        reply.raw.write(`data: ${message}\n\n`);
      });

      const keepAlive = setInterval(() => {
        reply.raw.write(': ping\n\n');
      }, 15_000);

      req.raw.on('close', () => {
        clearInterval(keepAlive);
        sub.unsubscribe(`order:track:${orderId}`).finally(() => sub.disconnect());
      });
    }
  );
}
