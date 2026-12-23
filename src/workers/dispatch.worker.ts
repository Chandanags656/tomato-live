import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { pool } from '../db/pool';
import { findNearestOnlineRiders } from '../redis/geo';

export const DISPATCH_QUEUE = 'dispatch-orders';
export const OFFER_TTL_MS = 30_000;

export function createDispatchQueue(connection: Redis) {
  return new Queue(DISPATCH_QUEUE, { connection });
}

export function startDispatchWorker(connection: Redis, redis: Redis, dispatchQueue: Queue) {
  return new Worker(
    DISPATCH_QUEUE,
    async (job) => {
      if (job.name === 'dispatch-order') {
        const { orderId } = job.data as { orderId: string };

        const orderRes = await pool.query(
          `SELECT o.id, o.status, o.rider_id, r.lat, r.lng
           FROM orders o
           JOIN restaurants r ON r.user_id = o.restaurant_id
           WHERE o.id = $1`,
          [orderId]
        );
        const order = orderRes.rows[0];
        if (!order || order.status !== 'READY' || order.rider_id !== null) return;

        const onlineRiderIds = await findNearestOnlineRiders(redis, order.lat, order.lng, 5, 25);
        if (onlineRiderIds.length === 0) {
          await dispatchQueue.add('dispatch-order', { orderId }, { delay: 5000 });
          return;
        }

        const eligibleRes = await pool.query(
          `SELECT ri.user_id
           FROM riders ri
           WHERE ri.user_id = ANY($1::uuid[])
             AND ri.active_orders_count < ri.capacity
             AND NOT EXISTS (
               SELECT 1 FROM dispatch_offers dof
               WHERE dof.order_id = $2
                 AND dof.rider_id = ri.user_id
                 AND dof.status IN ('PENDING', 'EXPIRED', 'REJECTED')
             )`,
          [onlineRiderIds, orderId]
        );

        const eligibleSet = new Set(eligibleRes.rows.map((r) => r.user_id));
        const chosenRiderId = onlineRiderIds.find((id) => eligibleSet.has(id));
        if (!chosenRiderId) {
          await dispatchQueue.add('dispatch-order', { orderId }, { delay: 5000 });
          return;
        }

        const offerRes = await pool.query(
          `INSERT INTO dispatch_offers (order_id, rider_id, status, expires_at)
           VALUES ($1, $2, 'PENDING', NOW() + interval '30 seconds')
           ON CONFLICT DO NOTHING
           RETURNING id`,
          [orderId, chosenRiderId]
        );

        if (offerRes.rowCount && offerRes.rowCount > 0) {
          const offerId = offerRes.rows[0].id;
          await dispatchQueue.add('expire-offer', { offerId, orderId }, { delay: OFFER_TTL_MS });
        }
      }

      if (job.name === 'expire-offer') {
        const { offerId, orderId } = job.data as { offerId: string; orderId: string };
        const expired = await pool.query(
          `UPDATE dispatch_offers
           SET status = 'EXPIRED'
           WHERE id = $1 AND status = 'PENDING'
           RETURNING id`,
          [offerId]
        );
        if (expired.rowCount && expired.rowCount > 0) {
          await dispatchQueue.add('dispatch-order', { orderId });
        }
      }
    },
    { connection, concurrency: 20 }
  );
}
