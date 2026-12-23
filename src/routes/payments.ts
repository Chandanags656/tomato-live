import crypto from 'crypto';
import { FastifyInstance } from 'fastify';
import Redis from 'ioredis';
import { pool } from '../db/pool';
import { env } from '../config/env';
import { AppError } from '../plugins/errors';

export async function paymentRoutes(fastify: FastifyInstance, opts: { redis: Redis }) {
  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    done(null, body);
  });

  fastify.post('/api/payments/webhook', async (req, reply) => {
    const rawBody = req.body as string;
    const sigHeader = req.headers['x-signature'] as string | undefined;

    if (!sigHeader) throw new AppError(401, 'INVALID_SIGNATURE', 'Missing X-Signature header');

    const parts = Object.fromEntries(sigHeader.split(',').map((p) => p.split('=')));
    const timestamp = parts['t'];
    const receivedSig = parts['v1'];
    if (!timestamp || !receivedSig) {
      throw new AppError(401, 'INVALID_SIGNATURE', 'Malformed X-Signature header');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - Number(timestamp)) > 300) {
      throw new AppError(401, 'SIGNATURE_EXPIRED', 'Webhook timestamp outside tolerance');
    }

    const expectedSig = crypto
      .createHmac('sha256', env.webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');

    const a = Buffer.from(receivedSig, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new AppError(401, 'INVALID_SIGNATURE', 'Signature mismatch');
    }

    const event = JSON.parse(rawBody);
    const { id: eventId, type, data } = event;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const inserted = await client.query(
        'INSERT INTO processed_webhooks (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id',
        [eventId]
      );
      if (inserted.rowCount === 0) {
        await client.query('COMMIT');
        return reply.status(200).send({ received: true, duplicate: true });
      }

      if (type === 'payment.succeeded' && data?.order_id) {
        const res = await client.query(
          `UPDATE orders
           SET payment_status = 'PAID',
               status = CASE WHEN status = 'PLACED' THEN 'ACCEPTED'::order_status ELSE status END,
               accepted_at = CASE WHEN status = 'PLACED' THEN NOW() ELSE accepted_at END
           WHERE id = $1
           RETURNING id, status, payment_status`,
          [data.order_id]
        );
        if (res.rowCount && res.rowCount > 0) {
          await opts.redis.publish(
            `order:track:${data.order_id}`,
            JSON.stringify({ type: 'status', status: res.rows[0].status, payment_status: 'PAID' })
          );
        }
      }

      await client.query('COMMIT');
      return reply.status(200).send({ received: true });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  });
}
