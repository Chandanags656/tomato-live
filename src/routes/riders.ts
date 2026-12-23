import { FastifyInstance } from 'fastify';
import Redis from 'ioredis';
import { pool } from '../db/pool';
import { updateRiderLocation } from '../redis/geo';
import { calculateEtaSeconds } from '../services/eta';
import { AppError } from '../plugins/errors';
import { requireRole } from '../plugins/auth';

export async function riderRoutes(fastify: FastifyInstance, opts: { redis: Redis }) {
  fastify.post(
    '/api/riders/:id/location',
    { preHandler: [requireRole('rider', 'admin')] },
    async (req) => {
      const { id: riderId } = req.params as { id: string };
      const { lat, lng } = req.body as { lat: number; lng: number };

      if (typeof lat !== 'number' || typeof lng !== 'number') {
        throw new AppError(400, 'INVALID_COORDS', 'lat and lng must be numbers');
      }

      await updateRiderLocation(opts.redis, riderId, lat, lng);

      const activeOrders = await pool.query(
        `SELECT id, delivery_lat, delivery_lng FROM orders
         WHERE rider_id = $1 AND status IN ('ACCEPTED', 'READY', 'PICKED_UP')`,
        [riderId]
      );

      for (const order of activeOrders.rows) {
        const eta_seconds = calculateEtaSeconds(lat, lng, order.delivery_lat, order.delivery_lng);
        await opts.redis.publish(
          `order:track:${order.id}`,
          JSON.stringify({ type: 'location', lat, lng, eta_seconds })
        );
      }

      return { ok: true };
    }
  );

  fastify.get(
    '/api/riders/:id/offers',
    { preHandler: [requireRole('rider', 'admin')] },
    async (req) => {
      const { id: riderId } = req.params as { id: string };
      const res = await pool.query(
        `SELECT id AS offer_id, order_id
         FROM dispatch_offers
         WHERE rider_id = $1 AND status = 'PENDING' AND expires_at > NOW()
         ORDER BY created_at ASC`,
        [riderId]
      );
      return { offers: res.rows };
    }
  );

  fastify.post(
    '/api/riders/:id/offers/:offerId/accept',
    { preHandler: [requireRole('rider', 'admin')] },
    async (req) => {
      const { id: riderId, offerId } = req.params as { id: string; offerId: string };
      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        // Lock 1: Offer
        const offerRes = await client.query(
          'SELECT * FROM dispatch_offers WHERE id = $1 FOR UPDATE',
          [offerId]
        );
        const offer = offerRes.rows[0];
        if (!offer || offer.rider_id !== riderId) {
          throw new AppError(404, 'OFFER_NOT_FOUND', 'Offer not found for this rider');
        }
        if (offer.status !== 'PENDING' || new Date(offer.expires_at).getTime() <= Date.now()) {
          throw new AppError(409, 'OFFER_EXPIRED', 'Offer has already expired or been handled');
        }

        // Lock 2: Order
        const orderRes = await client.query(
          'SELECT * FROM orders WHERE id = $1 FOR UPDATE',
          [offer.order_id]
        );
        const order = orderRes.rows[0];
        if (!order || order.rider_id !== null) {
          throw new AppError(409, 'ORDER_ALREADY_ASSIGNED', 'Order has already been assigned');
        }

        // Lock 3: Rider
        const riderRes = await client.query(
          'SELECT * FROM riders WHERE user_id = $1 FOR UPDATE',
          [riderId]
        );
        const rider = riderRes.rows[0];
        if (!rider || rider.active_orders_count >= rider.capacity) {
          throw new AppError(409, 'RIDER_AT_CAPACITY', 'Rider has reached max order capacity');
        }

        await client.query("UPDATE dispatch_offers SET status = 'ACCEPTED' WHERE id = $1", [offerId]);
        await client.query(
          "UPDATE dispatch_offers SET status = 'EXPIRED' WHERE order_id = $1 AND id != $2 AND status = 'PENDING'",
          [order.id, offerId]
        );
        await client.query('UPDATE orders SET rider_id = $1 WHERE id = $2', [riderId, order.id]);
        await client.query(
          'UPDATE riders SET active_orders_count = active_orders_count + 1 WHERE user_id = $1',
          [riderId]
        );

        await client.query('COMMIT');

        await opts.redis.publish(
          `order:track:${order.id}`,
          JSON.stringify({ type: 'rider_assigned', rider_id: riderId, status: order.status })
        );

        return { accepted: true, order_id: order.id, rider_id: riderId };
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    }
  );
}
