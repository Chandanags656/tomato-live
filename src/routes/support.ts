import { FastifyInstance } from 'fastify';
import { pool } from '../db/pool';
import { requireRole } from '../plugins/auth';
import { AppError } from '../plugins/errors';

export async function supportRoutes(fastify: FastifyInstance) {
  fastify.post(
    '/api/support/ask',
    { preHandler: [requireRole('customer', 'admin')] },
    async (req) => {
      const { order_id, question } = req.body as { order_id: string; question: string };
      if (!order_id) throw new AppError(400, 'MISSING_ORDER_ID', 'order_id is required');

      const res = await pool.query(
        `SELECT id, status, payment_status, rider_id, total,
                created_at, accepted_at, ready_at, picked_up_at, delivered_at
         FROM orders WHERE id = $1`,
        [order_id]
      );
      if (res.rowCount === 0) {
        throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');
      }

      const order = res.rows[0];
      let delayReason = 'ON_TIME';

      if (order.payment_status !== 'PAID' && order.status === 'PLACED') {
        delayReason = 'PAYMENT_PENDING';
      } else if (order.status === 'READY' && !order.rider_id) {
        delayReason = 'NO_RIDER_AVAILABLE';
      } else if (order.status === 'ACCEPTED') {
        delayReason = 'RESTAURANT_PREP_DELAY';
      }

      const answer = `Order ${order.id} is currently ${order.status} (payment: ${order.payment_status}). ` +
        (order.rider_id ? `Rider ${order.rider_id} is assigned.` : 'No rider is assigned yet.') +
        ` Reason classification: ${delayReason}.`;

      return {
        order_id: order.id,
        question,
        order_status: order.status,
        delay_reason: delayReason,
        answer,
      };
    }
  );
}
