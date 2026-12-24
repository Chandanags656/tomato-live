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
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
      security: [{ bearerAuth: [] }],
    },
  });

  await fastify.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
      filter: true,
      displayRequestDuration: true,
    },
    theme: {
      title: 'Tomato Live API Docs',
      css: [
        {
          filename: 'tomato-theme.css',
          content: `
            body {
              background: #f8f9fb !important;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
            }
            .swagger-ui .topbar {
              background: linear-gradient(135deg, #e23744 0%, #b91c1c 100%) !important;
              padding: 12px 0 !important;
              box-shadow: 0 4px 12px rgba(226, 55, 68, 0.25) !important;
            }
            .swagger-ui .topbar .download-url-wrapper .select-label select {
              border: 2px solid #ffffff !important;
            }
            .swagger-ui .info .title {
              color: #e23744 !important;
              font-weight: 800 !important;
            }
            .swagger-ui .opblock {
              border-radius: 10px !important;
              box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05) !important;
              border: none !important;
              margin-bottom: 12px !important;
            }
            .swagger-ui .opblock .opblock-summary {
              border-radius: 10px !important;
              padding: 8px 14px !important;
            }
            .swagger-ui .btn.execute {
              background-color: #e23744 !important;
              border-color: #e23744 !important;
              border-radius: 6px !important;
            }
          `,
        },
      ],
    },
  });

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
