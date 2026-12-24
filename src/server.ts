import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { env } from './config/env';
import { createRedisClient, redis } from './redis/client';
import { registerErrorHandler } from './plugins/errors';
import { createDispatchQueue, startDispatchWorker } from './workers/dispatch.worker';
import { orderRoutes } from './routes/orders';
import { riderRoutes } from './routes/riders';
import { paymentRoutes } from './routes/payments';
import { supportRoutes } from './routes/support';
import { evalRoutes } from './routes/eval';

async function bootstrap() {
  const fastify = Fastify({ logger: true });

  await fastify.register(cors, { origin: true });
  await fastify.register(jwt, { secret: env.jwtSecret });

  await fastify.register(swagger, {
    openapi: {
      info: {
        title: 'Tomato Live API',
        description: 'Order dispatch and live tracking backend',
        version: '1.0.0',
      },
    },
  });
  await fastify.register(swaggerUi, { routePrefix: '/docs' });

  registerErrorHandler(fastify);

  const bullConnection = createRedisClient();
  const dispatchQueue = createDispatchQueue(bullConnection);
  startDispatchWorker(createRedisClient(), redis, dispatchQueue);

  fastify.get('/', async () => ({
    status: 'ok',
    service: 'Tomato Live API',
    docs: '/docs',
    health: '/health',
  }));
  fastify.get('/health', async () => ({ status: 'ok' }));

  await fastify.register(evalRoutes, { redis });
  await fastify.register(orderRoutes, { redis, dispatchQueue });
  await fastify.register(riderRoutes, { redis });
  await fastify.register(paymentRoutes, { redis });
  await fastify.register(supportRoutes);

  await fastify.listen({ port: env.port, host: env.host });
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
