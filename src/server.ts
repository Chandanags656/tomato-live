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

const LANDING_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tomato Live API</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f4f6f9;
      color: #1f2937;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .container {
      width: 100%;
      max-width: 760px;
      background: #ffffff;
      border-radius: 16px;
      padding: 32px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.08), 0 2px 6px rgba(0, 0, 0, 0.04);
      border: 1px solid #e5e7eb;
    }
    .header {
      background: linear-gradient(135deg, #e23744 0%, #b91c1c 100%);
      color: #ffffff;
      padding: 24px;
      border-radius: 12px;
      box-shadow: 0 8px 20px rgba(226, 55, 68, 0.25);
      margin-bottom: 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
    }
    .header h1 { font-size: 26px; font-weight: 800; letter-spacing: -0.5px; }
    .header p { font-size: 14px; opacity: 0.92; margin-top: 4px; }
    .badge {
      background: #10b981;
      color: #ffffff;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      box-shadow: 0 4px 10px rgba(16, 185, 129, 0.35);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }
    .card {
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      padding: 20px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }
    .card:hover {
      transform: translateY(-2px);
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.09);
    }
    .card h3 { font-size: 15px; color: #111827; margin-bottom: 6px; }
    .card p { font-size: 13px; color: #6b7280; margin-bottom: 14px; line-height: 1.4; }
    .btn {
      display: inline-block;
      background: #e23744;
      color: #ffffff;
      text-decoration: none;
      padding: 8px 16px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 4px 10px rgba(226, 55, 68, 0.25);
    }
    .btn.secondary {
      background: #1f2937;
      box-shadow: 0 4px 10px rgba(31, 41, 55, 0.2);
    }
    .endpoints {
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      padding: 18px;
      box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.04);
    }
    .endpoints h2 { font-size: 14px; text-transform: uppercase; color: #6b7280; margin-bottom: 12px; letter-spacing: 0.5px; }
    .route {
      display: flex;
      align-items: center;
      gap: 10px;
      background: #ffffff;
      padding: 10px 14px;
      border-radius: 8px;
      margin-bottom: 8px;
      border: 1px solid #e5e7eb;
      box-shadow: 0 2px 5px rgba(0, 0, 0, 0.03);
      font-family: monospace;
      font-size: 13px;
    }
    .route:last-child { margin-bottom: 0; }
    .method {
      font-size: 11px;
      font-weight: 800;
      padding: 3px 8px;
      border-radius: 5px;
      color: #ffffff;
      min-width: 52px;
      text-align: center;
    }
    .get { background: #2563eb; }
    .post { background: #16a34a; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1>Tomato Live API</h1>
        <p>Order dispatch &amp; live tracking backend service</p>
      </div>
      <span class="badge">● Online</span>
    </div>

    <div class="grid">
      <div class="card">
        <h3>Swagger API Docs</h3>
        <p>Explore, authorize with JWT, and test all 11 live endpoints interactively.</p>
        <a class="btn" href="/docs">Open /docs</a>
      </div>
      <div class="card">
        <h3>Health Check</h3>
        <p>Verify the live server status and uptime response in JSON.</p>
        <a class="btn secondary" href="/health">Check /health</a>
      </div>
      <div class="card">
        <h3>OpenAPI JSON</h3>
        <p>Raw OpenAPI 3.0 specification for Postman or automated tools.</p>
        <a class="btn secondary" href="/docs/json">View JSON</a>
      </div>
    </div>

    <div class="endpoints">
      <h2>Quick Route Overview</h2>
      <div class="route"><span class="method get">GET</span> /health</div>
      <div class="route"><span class="method post">POST</span> /api/eval/actors</div>
      <div class="route"><span class="method post">POST</span> /api/orders</div>
      <div class="route"><span class="method get">GET</span> /api/orders/{id}</div>
      <div class="route"><span class="method get">GET</span> /api/orders/{id}/track</div>
      <div class="route"><span class="method post">POST</span> /api/riders/{id}/location</div>
    </div>
  </div>
</body>
</html>`;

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
            * { box-sizing: border-box; }
            body {
              background: #f4f6f9 !important;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
            }
            .swagger-ui .topbar {
              background: linear-gradient(135deg, #e23744 0%, #b91c1c 100%) !important;
              padding: 14px 0 !important;
              box-shadow: 0 6px 18px rgba(226, 55, 68, 0.3) !important;
              margin-bottom: 20px !important;
            }
            .swagger-ui .wrapper {
              max-width: 1120px !important;
              padding: 0 20px !important;
            }
            .swagger-ui .info {
              background: #ffffff !important;
              padding: 24px !important;
              border-radius: 14px !important;
              border: 1px solid #e5e7eb !important;
              box-shadow: 0 6px 18px rgba(0, 0, 0, 0.06) !important;
              margin: 20px 0 !important;
            }
            .swagger-ui .info .title {
              color: #e23744 !important;
              font-weight: 800 !important;
            }
            .swagger-ui .scheme-container {
              background: #ffffff !important;
              padding: 18px 24px !important;
              border-radius: 12px !important;
              border: 1px solid #e5e7eb !important;
              box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05) !important;
              margin: 16px 0 !important;
            }
            .swagger-ui .filter-container .operation-filter-input {
              background: #ffffff !important;
              border: 1px solid #d1d5db !important;
              border-radius: 10px !important;
              padding: 10px 16px !important;
              box-shadow: 0 3px 8px rgba(0, 0, 0, 0.05) !important;
            }
            .swagger-ui .opblock-tag-section {
              background: #ffffff !important;
              padding: 18px !important;
              border-radius: 14px !important;
              border: 1px solid #e5e7eb !important;
              box-shadow: 0 6px 16px rgba(0, 0, 0, 0.06) !important;
              margin-bottom: 20px !important;
            }
            .swagger-ui .opblock {
              background: #ffffff !important;
              border-radius: 12px !important;
              border: 1px solid #e5e7eb !important;
              box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06) !important;
              margin-bottom: 14px !important;
              overflow: hidden !important;
            }
            .swagger-ui .opblock .opblock-summary {
              padding: 10px 16px !important;
            }
            .swagger-ui .opblock-body,
            .swagger-ui .opblock-section,
            .swagger-ui .responses-wrapper,
            .swagger-ui .parameters-container {
              background: #ffffff !important;
              border-radius: 10px !important;
              padding: 12px !important;
              margin: 8px !important;
              box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04) !important;
              border: 1px solid #f1f5f9 !important;
            }
            .swagger-ui .btn {
              border-radius: 8px !important;
              box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08) !important;
            }
            .swagger-ui .btn.execute {
              background-color: #e23744 !important;
              border-color: #e23744 !important;
              box-shadow: 0 4px 12px rgba(226, 55, 68, 0.3) !important;
            }
            .swagger-ui .btn.authorize {
              border-color: #10b981 !important;
              color: #10b981 !important;
              border-radius: 8px !important;
              box-shadow: 0 3px 10px rgba(16, 185, 129, 0.15) !important;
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

  fastify.get('/', async (request, reply) => {
    const accept = request.headers.accept || '';
    if (accept.includes('text/html')) {
      return reply.type('text/html').send(LANDING_HTML);
    }
    return {
      status: 'ok',
      service: 'Tomato Live API',
      docs: '/docs',
      health: '/health',
    };
  });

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
