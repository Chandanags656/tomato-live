import { FastifyInstance } from 'fastify';
import Redis from 'ioredis';
import { pool } from '../db/pool';
import { env } from '../config/env';
import { updateRiderLocation } from '../redis/geo';

export async function evalRoutes(fastify: FastifyInstance, opts: { redis: Redis }) {
  fastify.post('/api/eval/actors', async (req, reply) => {
    if (!env.enableEvalHooks) {
      return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Eval hooks disabled' } });
    }

    const { riders = 0, restaurants = 0, customers = 0, near, rider_capacity = 2 } = req.body as any;
    const baseLat = near?.lat ?? 12.9716;
    const baseLng = near?.lng ?? 77.5946;

    const outRiders = [];
    const outRestaurants = [];
    const outCustomers = [];

    for (let i = 0; i < riders; i++) {
      const u = await pool.query("INSERT INTO users (role) VALUES ('rider') RETURNING id");
      const id = u.rows[0].id;
      await pool.query('INSERT INTO riders (user_id, capacity) VALUES ($1, $2)', [id, rider_capacity]);
      await updateRiderLocation(
        opts.redis,
        id,
        baseLat + (Math.random() - 0.5) * 0.01,
        baseLng + (Math.random() - 0.5) * 0.01
      );
      outRiders.push({
        id,
        token: fastify.jwt.sign({ sub: id, role: 'rider' }),
        capacity: rider_capacity,
      });
    }

    for (let i = 0; i < restaurants; i++) {
      const u = await pool.query("INSERT INTO users (role) VALUES ('restaurant') RETURNING id");
      const id = u.rows[0].id;
      await pool.query('INSERT INTO restaurants (user_id, lat, lng) VALUES ($1, $2, $3)', [
        id,
        baseLat,
        baseLng,
      ]);
      outRestaurants.push({
        id,
        token: fastify.jwt.sign({ sub: id, role: 'restaurant' }),
      });
    }

    for (let i = 0; i < customers; i++) {
      const u = await pool.query("INSERT INTO users (role) VALUES ('customer') RETURNING id");
      const id = u.rows[0].id;
      outCustomers.push({
        id,
        token: fastify.jwt.sign({ sub: id, role: 'customer' }),
      });
    }

    return { riders: outRiders, restaurants: outRestaurants, customers: outCustomers };
  });
}
