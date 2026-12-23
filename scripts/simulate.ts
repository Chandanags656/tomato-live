import crypto from 'crypto';

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'whsec_aiopen_r2_test';

async function postJson(path: string, body: any, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

function signWebhook(rawBody: string) {
  const t = Math.floor(Date.now() / 1000);
  const v1 = crypto.createHmac('sha256', WEBHOOK_SECRET).update(`${t}.${rawBody}`).digest('hex');
  return `t=${t},v1=${v1}`;
}

async function run() {
  console.log('1. Creating actors (100 riders, 10 restaurants, 50 customers)...');
  const actors = await postJson('/api/eval/actors', {
    riders: 100,
    restaurants: 10,
    customers: 50,
    near: { lat: 12.9716, lng: 77.5946 },
    rider_capacity: 2,
  });

  const { riders, restaurants, customers } = actors.data;
  console.log(`Created ${riders.length} riders, ${restaurants.length} restaurants, ${customers.length} customers.`);

  console.log('2. Creating 200 orders, paying them, and marking READY...');
  for (let i = 0; i < 200; i++) {
    const customer = customers[i % customers.length];
    const restaurant = restaurants[i % restaurants.length];

    const orderRes = await postJson(
      '/api/orders',
      { restaurant_id: restaurant.id, total: 299.0 },
      { Authorization: `Bearer ${customer.token}`, 'Idempotency-Key': `sim-${Date.now()}-${i}` }
    );
    const orderId = orderRes.data.id;

    const webhookBody = JSON.stringify({
      id: `evt_sim_${Date.now()}_${i}`,
      type: 'payment.succeeded',
      data: { order_id: orderId, amount: 299.0 },
    });
    await fetch(`${BASE_URL}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Signature': signWebhook(webhookBody) },
      body: webhookBody,
    });

    await postJson(
      `/api/orders/${orderId}/status`,
      { status: 'READY' },
      { Authorization: `Bearer ${restaurant.token}` }
    );
  }

  console.log('Simulation complete! Check /api/riders/:id/offers and dispatch worker logs.');
}

run().catch(console.error);
