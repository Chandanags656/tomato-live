import { FastifyInstance } from 'fastify';
import crypto from 'crypto';
import type Redis from 'ioredis';
import { pool } from '../db/pool';
import { env } from '../config/env';

interface EvalBody {
  riders?: number;
  restaurants?: number;
  customers?: number;
  near?: {
    lat: number;
    lng: number;
  };
  rider_capacity?: number;
}

export async function evalRoutes(fastify: FastifyInstance, opts: { redis: Redis }) {
  fastify.post<{ Body: EvalBody }>(
    '/api/eval/actors',
    {
      schema: {
        description: 'Create test riders, restaurants, and customers with JWT tokens',
        tags: ['eval'],
        security: [],
        body: {
          type: 'object',
          properties: {
            riders: { type: 'number', default: 1 },
            restaurants: { type: 'number', default: 1 },
            customers: { type: 'number', default: 1 },
            near: {
              type: 'object',
              properties: {
                lat: { type: 'number', default: 12.9716 },
                lng: { type: 'number', default: 77.5946 },
              },
            },
            rider_capacity: { type: 'number', default: 2 },
          },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              riders: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    token: { type: 'string' },
                    capacity: { type: 'number' },
                  },
                },
              },
              restaurants: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    token: { type: 'string' },
                  },
                },
              },
              customers: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    token: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      if (!env.enableEvalHooks && process.env.ENABLE_EVAL_HOOKS !== 'true') {
        return reply.code(403).send({
          error: {
            code: 'EVAL_HOOKS_DISABLED',
            message: 'Eval hooks are disabled on this environment',
            details: {},
          },
        });
      }

      const {
        riders: riderCount = 0,
        restaurants: restaurantCount = 0,
        customers: customerCount = 0,
        near = { lat: 12.9716, lng: 77.5946 },
        rider_capacity = 2,
      } = request.body || {};

      const riders: Array<{ id: string; token: string; capacity: number }> = [];
      const restaurants: Array<{ id: string; token: string }> = [];
      const customers: Array<{ id: string; token: string }> = [];

      for (let i = 0; i < riderCount; i++) {
        const id = crypto.randomUUID();
        const lat = near.lat + (Math.random() - 0.5) * 0.01;
        const lng = near.lng + (Math.random() - 0.5) * 0.01;

        await pool.query(
          `INSERT INTO riders (id, name, capacity, active_orders, status)
           VALUES ($1, $2, $3, 0, 'ONLINE')
           ON CONFLICT (id) DO NOTHING`,
          [id, `Eval Rider ${i + 1}`, rider_capacity]
        );

        await opts.redis.geoadd('riders:geo', lng, lat, id);
        await opts.redis.set(`rider:heartbeat:${id}`, '1', 'EX', 60);

        const token = fastify.jwt.sign({ sub: id, id, role: 'rider' });
        riders.push({ id, token, capacity: rider_capacity });
      }

      for (let i = 0; i < restaurantCount; i++) {
        const id = crypto.randomUUID();

        await pool.query(
          `INSERT INTO restaurants (id, name, lat, lng)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (id) DO NOTHING`,
          [id, `Eval Restaurant ${i + 1}`, near.lat, near.lng]
        );

        const token = fastify.jwt.sign({ sub: id, id, role: 'restaurant' });
        restaurants.push({ id, token });
      }

      for (let i = 0; i < customerCount; i++) {
        const id = crypto.randomUUID();

        await pool.query(
          `INSERT INTO customers (id, name)
           VALUES ($1, $2)
           ON CONFLICT (id) DO NOTHING`,
          [id, `Eval Customer ${i + 1}`]
        );

        const token = fastify.jwt.sign({ sub: id, id, role: 'customer' });
        customers.push({ id, token });
      }

      return reply.code(200).send({ riders, restaurants, customers });
    }
  );
}
