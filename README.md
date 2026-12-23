# Tomato Live

Order dispatch and live tracking backend built with **Fastify (TypeScript)**, **PostgreSQL**, **Redis (GEO + Pub/Sub)**, and **BullMQ**.

## Quick Start

1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL and Redis:
   ```bash
   docker compose up -d
   ```
3. Install dependencies and run the server:
   ```bash
   npm install
   npm run dev
   ```
4. Open API docs at `http://localhost:3000/docs`.

## Required Environment Variables

- `DATABASE_URL` — PostgreSQL connection string
- `REDIS_URL` — Redis connection string
- `JWT_SECRET` — Secret key for signing JWTs
- `WEBHOOK_SECRET` — Set to `whsec_aiopen_r2_test`
- `ENABLE_EVAL_HOOKS` — Set to `true` to enable `POST /api/eval/actors`

## Architecture Highlights

- **Preventing double assignment:** Every offer acceptance executes inside a PostgreSQL transaction using `SELECT ... FOR UPDATE` in a fixed lock order (`dispatch_offers` → `orders` → `riders`), backed by a SQL `CHECK (active_orders_count <= capacity)` constraint.
- **Late accepts after 30s timeout:** The accept transaction checks `status = 'PENDING' AND expires_at > NOW()`, returning `409 OFFER_EXPIRED` if late.
- **Location write scaling:** High-frequency 5-second pings write strictly to Redis via pipelined `GEOADD` + `SET ... EX 60`, keeping PostgreSQL free of location write load.
