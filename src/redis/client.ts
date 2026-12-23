import Redis from 'ioredis';
import { env } from '../config/env';

export function createRedisClient(): Redis {
  return new Redis(env.redisUrl, {
    maxRetriesPerRequest: null,
  });
}

export const redis = createRedisClient();
