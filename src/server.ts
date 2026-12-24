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

const ZOMATO_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tomato Live — Order Food &amp; Track Live</title>
  <style>
    :root {
      --red: #e23744;
      --red-dark: #b91c1c;
      --bg: #f4f6f9;
      --card: #ffffff;
      --text: #1c1c1c;
      --muted: #696969;
      --border: #e8e8e8;
      --green: #24963f;
      --shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.06);
      --shadow-md: 0 8px 24px rgba(0, 0, 0, 0.09);
      --shadow-lg: 0 14px 36px rgba(0, 0, 0, 0.12);
      --radius: 14px;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }

    /* Top Nav */
    .navbar {
      background: #ffffff;
      border-bottom: 1px solid var(--border);
      box-shadow: var(--shadow-sm);
      position: sticky;
      top: 0;
      z-index: 50;
    }
    .nav-inner {
      max-width: 1180px;
      margin: 0 auto;
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--red);
      font-size: 26px;
      font-weight: 900;
      font-style: italic;
      letter-spacing: -0.5px;
    }
    .brand-dot {
      width: 12px;
      height: 12px;
      background: var(--red);
      border-radius: 50%;
      box-shadow: 0 0 0 4px rgba(226, 55, 68, 0.18);
    }
    .nav-links {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .nav-btn {
      padding: 8px 14px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: #fff;
      color: var(--text);
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: var(--shadow-sm);
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }
    .nav-btn:hover { transform: translateY(-1px); box-shadow: var(--shadow-md); }
    .nav-btn.primary {
      background: var(--red);
      color: #fff;
      border-color: var(--red);
    }
    .auth-pill {
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      background: #fef2f2;
      color: var(--red);
      border: 1px solid #fecaca;
    }
    .auth-pill.ok {
      background: #ecfdf5;
      color: var(--green);
      border-color: #a7f3d0;
    }

    /* Hero */
    .hero {
      background: linear-gradient(135deg, rgba(226, 55, 68, 0.96) 0%, rgba(153, 27, 27, 0.96) 100%);
      color: #fff;
      padding: 44px 20px;
      box-shadow: var(--shadow-md);
    }
    .hero-inner {
      max-width: 1180px;
      margin: 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
      flex-wrap: wrap;
    }
    .hero h1 { font-size: 38px; font-weight: 900; letter-spacing: -0.8px; margin-bottom: 8px; }
    .hero p { font-size: 16px; opacity: 0.92; max-width: 560px; }
    .hero-card {
      background: #fff;
      color: var(--text);
      border-radius: var(--radius);
      padding: 18px 20px;
      box-shadow: var(--shadow-lg);
      min-width: 280px;
      max-width: 360px;
      border: 1px solid rgba(255, 255, 255, 0.4);
    }
    .hero-card h3 { font-size: 14px; margin-bottom: 8px; color: var(--red); }
    .hero-card p { font-size: 12px; color: var(--muted); margin-bottom: 12px; }

    /* Main Layout */
    .container {
      max-width: 1180px;
      margin: 28px auto 60px;
      padding: 0 20px;
      display: grid;
      grid-template-columns: 1fr 360px;
      gap: 24px;
      align-items: start;
    }
    @media (max-width: 920px) {
      .container { grid-template-columns: 1fr; }
    }

    .panel {
      background: var(--card);
      border-radius: var(--radius);
      padding: 22px;
      border: 1px solid var(--border);
      box-shadow: var(--shadow-md);
      margin-bottom: 24px;
    }
    .panel-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
      gap: 10px;
    }
    .panel-title h2 { font-size: 20px; font-weight: 800; }
    .panel-sub { font-size: 12px; color: var(--muted); }

    /* Menu Grid */
    .menu-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 16px;
    }
    .food-card {
      background: #fff;
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px;
      box-shadow: var(--shadow-sm);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }
    .food-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-md); }
    .food-emoji {
      height: 110px;
      border-radius: 10px;
      background: linear-gradient(135deg, #fff5f5 0%, #ffe4e6 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 46px;
      margin-bottom: 10px;
      box-shadow: inset 0 1px 4px rgba(226, 55, 68, 0.12);
    }
    .food-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
    }
    .food-name { font-weight: 700; font-size: 15px; }
    .rating {
      background: var(--green);
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 6px;
    }
    .food-desc { font-size: 12px; color: var(--muted); margin-bottom: 12px; }
    .food-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .price { font-weight: 800; font-size: 15px; }

    /* Buttons & Inputs */
    .btn {
      padding: 8px 14px;
      border-radius: 8px;
      border: 1px solid var(--red);
      background: var(--red);
      color: #fff;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 3px 10px rgba(226, 55, 68, 0.25);
      transition: transform 0.12s ease, opacity 0.12s ease;
    }
    .btn:hover { transform: translateY(-1px); opacity: 0.95; }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn.outline {
      background: #fff;
      color: var(--red);
      box-shadow: var(--shadow-sm);
    }
    .btn.dark {
      background: #1f2937;
      border-color: #1f2937;
      box-shadow: 0 3px 10px rgba(31, 41, 55, 0.2);
    }
    .btn.full { width: 100%; padding: 11px 16px; font-size: 14px; }

    .input, .textarea {
      width: 100%;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid #d1d5db;
      font-size: 13px;
      font-family: inherit;
      margin-bottom: 10px;
      background: #fff;
      box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.04);
    }
    .input:focus, .textarea:focus {
      outline: none;
      border-color: var(--red);
      box-shadow: 0 0 0 3px rgba(226, 55, 68, 0.14);
    }

    /* Cart */
    .cart-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 10px;
      margin-bottom: 8px;
      background: #fafafa;
      box-shadow: var(--shadow-sm);
      font-size: 13px;
    }
    .qty-box {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .qty-btn {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      border: 1px solid var(--red);
      background: #fff;
      color: var(--red);
      font-weight: 800;
      cursor: pointer;
    }
    .cart-total {
      display: flex;
      justify-content: space-between;
      font-weight: 800;
      font-size: 16px;
      padding: 12px 0;
      border-top: 1px dashed #d1d5db;
      margin-top: 8px;
    }

    /* Output Log Box */
    .status-box {
      margin-top: 12px;
      padding: 12px;
      border-radius: 10px;
      background: #111827;
      color: #e5e7eb;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      max-height: 220px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
      box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.3);
      display: none;
    }
    .status-box.show { display: block; }

    /* Timeline */
    .timeline {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      margin: 14px 0;
    }
    .step {
      flex: 1;
      text-align: center;
      padding: 8px 4px;
      border-radius: 8px;
      font-size: 11px;
      font-weight: 700;
      background: #f3f4f6;
      color: #6b7280;
      border: 1px solid var(--border);
    }
    .step.active {
      background: #ecfdf5;
      color: var(--green);
      border-color: #6ee7b7;
      box-shadow: var(--shadow-sm);
    }

    .row { display: flex; gap: 8px; }
    .hint { font-size: 12px; color: var(--muted); margin-bottom: 10px; }
    .recent-order {
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 10px;
      margin-bottom: 8px;
      background: #fff;
      box-shadow: var(--shadow-sm);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
    }
  </style>
</head>
<body>

  <!-- Navbar -->
  <nav class="navbar">
    <div class="nav-inner">
      <a class="brand" href="/">
        <span class="brand-dot"></span>
        tomato live
      </a>
      <div class="nav-links">
        <span id="authPill" class="auth-pill">Not Authorized</span>
        <a class="nav-btn" href="/health" target="_blank">Health</a>
        <a class="nav-btn primary" href="/docs">Swagger Docs</a>
      </div>
    </div>
  </nav>

  <!-- Hero -->
  <section class="hero">
    <div class="hero-inner">
      <div>
        <h1>Discover &amp; order live.</h1>
        <p>Browse freshly made dishes, place orders straight to your live PostgreSQL &amp; Redis backend, and track every order in real time.</p>
      </div>
      <div class="hero-card">
        <h3>1. Get JWT Token (Quick Auth)</h3>
        <p>Calls <code>POST /api/eval/actors</code> on your live API and stores the JWT automatically for ordering &amp; tracking.</p>
        <div class="row" style="margin-bottom:8px;">
          <button class="btn full" onclick="createActorToken()">Authorize with Test Actor</button>
        </div>
        <button class="btn outline full" onclick="toggleManualToken()">Or paste JWT manually</button>
        <div id="manualTokenBox" style="display:none; margin-top:10px;">
          <input id="manualTokenInput" class="input" placeholder="Paste JWT token here..." />
          <button class="btn dark full" onclick="saveManualToken()">Save Token</button>
        </div>
        <pre id="authOut" class="status-box"></pre>
      </div>
    </div>
  </section>

  <!-- Main Content -->
  <main class="container">
    <!-- Left Column -->
    <div>
      <!-- Restaurants / Menu -->
      <section class="panel">
        <div class="panel-title">
          <div>
            <h2>Order food online</h2>
            <div class="panel-sub">Select items to build your order and send to <code>POST /api/orders</code></div>
          </div>
          <span id="healthBadge" class="auth-pill">Checking API…</span>
        </div>
        <div class="menu-grid" id="menuGrid"></div>
      </section>

      <!-- Track Order -->
      <section class="panel">
        <div class="panel-title">
          <div>
            <h2>Track &amp; Inspect Order</h2>
            <div class="panel-sub">Calls <code>GET /api/orders/{id}</code> and <code>GET /api/orders/{id}/track</code></div>
          </div>
        </div>
        <div class="row">
          <input id="trackOrderId" class="input" placeholder="Paste Order ID (UUID or number)..." style="margin-bottom:0;" />
          <button class="btn" onclick="lookupOrder()">Get Order</button>
          <button class="btn dark" onclick="trackOrder()">Track</button>
        </div>
        <div class="timeline" id="timeline">
          <div class="step" data-step="0">Placed</div>
          <div class="step" data-step="1">Preparing</div>
          <div class="step" data-step="2">Picked Up</div>
          <div class="step" data-step="3">Delivered</div>
        </div>
        <pre id="trackOut" class="status-box"></pre>
      </section>

      <!-- Support -->
      <section class="panel">
        <div class="panel-title">
          <div>
            <h2>24×7 Support Assistant</h2>
            <div class="panel-sub">Calls <code>POST /api/support/ask</code></div>
          </div>
        </div>
        <textarea id="supportQuestion" class="textarea" rows="2" placeholder="Ask about an order, delivery ETA, or refund..."></textarea>
        <button class="btn outline" onclick="askSupport()">Ask Support</button>
        <pre id="supportOut" class="status-box"></pre>
      </section>
    </div>

    <!-- Right Column (Cart + Recent Orders) -->
    <div>
      <section class="panel" style="position: sticky; top: 76px;">
        <div class="panel-title">
          <h2>Your Cart</h2>
          <span class="panel-sub" id="cartCount">0 items</span>
        </div>

        <div id="cartItems">
          <p class="hint">Your cart is empty. Add items from the menu to place an order.</p>
        </div>

        <div class="cart-total">
          <span>Total</span>
          <span id="cartTotal">₹0</span>
        </div>

        <label class="hint" style="display:block; margin-top:6px;">Delivery Address</label>
        <input id="deliveryAddress" class="input" value="Indiranagar 100 Feet Rd, Bengaluru" />

        <button class="btn full" id="placeOrderBtn" onclick="placeOrder()">Place Order</button>
        <pre id="orderOut" class="status-box"></pre>

        <div style="margin-top:20px;">
          <h3 style="font-size:14px; margin-bottom:10px;">Recent Orders (This Session)</h3>
          <div id="recentOrders">
            <p class="hint">Orders you place will appear here for one-click tracking.</p>
          </div>
        </div>
      </section>
    </div>
  </main>

  <script>
    const MENU = [
      { id: 'item-biryani', name: 'Hyderabadi Biryani', restaurant: 'Meghana Foods', price: 320, rating: '4.6', emoji: '🍛', desc: 'Aromatic basmati rice with spicy masala & raita.' },
      { id: 'item-pizza', name: 'Margherita Pizza', restaurant: 'Toscano Kitchen', price: 390, rating: '4.4', emoji: '🍕', desc: 'Wood-fired crust, fresh basil & mozzarella.' },
      { id: 'item-burger', name: 'Crispy Paneer Burger', restaurant: 'Truffles Cafe', price: 240, rating: '4.7', emoji: '🍔', desc: 'Loaded spiced paneer patty with tangy sauce.' },
      { id: 'item-dosa', name: 'Ghee Roast Dosa', restaurant: 'MTR 1924', price: 140, rating: '4.8', emoji: '🥞', desc: 'Golden crispy dosa served with chutney & sambar.' },
      { id: 'item-momos', name: 'Tandoori Momos', restaurant: 'Wow! Momo', price: 190, rating: '4.3', emoji: '🥟', desc: 'Smoky grilled dumplings with spicy red dip.' },
      { id: 'item-cake', name: 'Choco Lava Cake', restaurant: 'Corner House', price: 160, rating: '4.9', emoji: '🍰', desc: 'Warm chocolate cake with molten fudge center.' },
    ];

    let cart = [];
    let recentOrders = JSON.parse(localStorage.getItem('tomato_recent_orders') || '[]');
    let jwtToken = localStorage.getItem('tomato_jwt') || '';
    let restaurantId = localStorage.getItem('tomato_restaurant_id') || '';

    function showBox(id, data) {
      const el = document.getElementById(id);
      el.classList.add('show');
      el.textContent = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    }

    function updateAuthUI() {
      const pill = document.getElementById('authPill');
      if (jwtToken) {
        pill.textContent = 'JWT Authorized ✓';
        pill.classList.add('ok');
      } else {
        pill.textContent = 'Not Authorized';
        pill.classList.remove('ok');
      }
    }

    function authHeaders() {
      const h = { 'Content-Type': 'application/json' };
      if (jwtToken) h['Authorization'] = 'Bearer ' + jwtToken;
      return h;
    }

    function renderMenu() {
      const grid = document.getElementById('menuGrid');
      grid.innerHTML = MENU.map((item) => \`
        <div class="food-card">
          <div>
            <div class="food-emoji">\${item.emoji}</div>
            <div class="food-meta">
              <span class="food-name">\${item.name}</span>
              <span class="rating">★ \${item.rating}</span>
            </div>
            <div class="food-desc">\${item.restaurant} · \${item.desc}</div>
          </div>
          <div class="food-footer">
            <span class="price">₹\${item.price}</span>
            <button class="btn outline" onclick="addToCart('\${item.id}')">+ Add</button>
          </div>
        </div>
      \`).join('');
    }

    function addToCart(id) {
      const existing = cart.find((c) => c.id === id);
      if (existing) {
        existing.qty += 1;
      } else {
        const item = MENU.find((m) => m.id === id);
        cart.push({ ...item, qty: 1 });
      }
      renderCart();
    }

    function changeQty(id, delta) {
      const idx = cart.findIndex((c) => c.id === id);
      if (idx === -1) return;
      cart[idx].qty += delta;
      if (cart[idx].qty <= 0) cart.splice(idx, 1);
      renderCart();
    }

    function renderCart() {
      const box = document.getElementById('cartItems');
      const countEl = document.getElementById('cartCount');
      const totalEl = document.getElementById('cartTotal');
      const totalQty = cart.reduce((s, c) => s + c.qty, 0);
      const totalPrice = cart.reduce((s, c) => s + c.qty * c.price, 0);
      countEl.textContent = totalQty + (totalQty === 1 ? ' item' : ' items');
      totalEl.textContent = '₹' + totalPrice;

      if (cart.length === 0) {
        box.innerHTML = '<p class="hint">Your cart is empty. Add items from the menu to place an order.</p>';
        return;
      }
      box.innerHTML = cart.map((c) => \`
        <div class="cart-item">
          <div>
            <strong>\${c.name}</strong><br />
            <span style="color:#696969;">₹\${c.price} × \${c.qty} = ₹\${c.price * c.qty}</span>
          </div>
          <div class="qty-box">
            <button class="qty-btn" onclick="changeQty('\${c.id}', -1)">−</button>
            <span>\${c.qty}</span>
            <button class="qty-btn" onclick="changeQty('\${c.id}', 1)">+</button>
          </div>
        </div>
      \`).join('');
    }

    function renderRecentOrders() {
      const box = document.getElementById('recentOrders');
      if (!recentOrders.length) {
        box.innerHTML = '<p class="hint">Orders you place will appear here for one-click tracking.</p>';
        return;
      }
      box.innerHTML = recentOrders.slice(0, 5).map((o) => \`
        <div class="recent-order">
          <div style="overflow:hidden; text-overflow:ellipsis;">
            <strong>#\${String(o.id).slice(0, 10)}</strong><br />
            <span style="color:#696969;">₹\${o.total} · \${o.status || 'PLACED'}</span>
          </div>
          <button class="btn outline" style="padding:4px 10px; font-size:11px;" onclick="selectOrder('\${o.id}')">Track</button>
        </div>
      \`).join('');
    }

    function selectOrder(id) {
      document.getElementById('trackOrderId').value = id;
      trackOrder();
    }

    function toggleManualToken() {
      const el = document.getElementById('manualTokenBox');
      el.style.display = el.style.display === 'none' ? 'block' : 'none';
    }

    function saveManualToken() {
      jwtToken = document.getElementById('manualTokenInput').value.trim().replace(/^Bearer\\s+/i, '');
      localStorage.setItem('tomato_jwt', jwtToken);
      updateAuthUI();
      showBox('authOut', jwtToken ? 'JWT saved successfully.' : 'Token cleared.');
    }

    function extractToken(obj) {
      if (!obj || typeof obj !== 'object') return '';
      if (obj.customers && obj.customers[0] && obj.customers[0].token) return obj.customers[0].token;
      return obj.token || obj.accessToken || obj.jwt || obj.customerToken || (obj.customer && obj.customer.token) || (obj.data && extractToken(obj.data)) || '';
    }

    function extractOrderId(obj) {
      if (!obj || typeof obj !== 'object') return '';
      return obj.id || obj.orderId || (obj.order && (obj.order.id || obj.order.orderId)) || (obj.data && extractOrderId(obj.data)) || '';
    }

    async function checkHealth() {
      const badge = document.getElementById('healthBadge');
      try {
        const res = await fetch('/health');
        const data = await res.json();
        badge.textContent = data.status === 'ok' ? 'API Online ✓' : 'API Check';
        badge.classList.add('ok');
      } catch (e) {
        badge.textContent = 'API Offline';
      }
    }

    async function createActorToken() {
      showBox('authOut', 'Calling POST /api/eval/actors ...');
      try {
        const res = await fetch('/api/eval/actors', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            riders: 1,
            restaurants: 1,
            customers: 1,
            near: { lat: 12.9716, lng: 77.5946 },
            rider_capacity: 2,
          }),
        });
        const data = await res.json();
        const found = extractToken(data);
        if (found) {
          jwtToken = found;
          localStorage.setItem('tomato_jwt', jwtToken);
          updateAuthUI();
        }
        if (data.restaurants && data.restaurants[0] && data.restaurants[0].id) {
          restaurantId = data.restaurants[0].id;
          localStorage.setItem('tomato_restaurant_id', restaurantId);
        }
        showBox('authOut', { status: res.status, response: data });
      } catch (err) {
        showBox('authOut', 'Error: ' + err.message);
      }
    }

    async function placeOrder() {
      if (cart.length === 0) {
        showBox('orderOut', 'Add at least one item to your cart first.');
        return;
      }
      const total = cart.reduce((s, c) => s + c.qty * c.price, 0);
      const address = document.getElementById('deliveryAddress').value.trim();
      const payload = {
        restaurant_id: restaurantId || undefined,
        restaurantId: restaurantId || undefined,
        deliveryAddress: address,
        address,
        items: cart.map((c) => ({ id: c.id, name: c.name, quantity: c.qty, qty: c.qty, price: c.price })),
        totalAmount: total,
        total,
      };
      showBox('orderOut', 'Sending POST /api/orders ...');
      try {
        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { ...authHeaders(), 'Idempotency-Key': 'order-' + Date.now() },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        showBox('orderOut', { status: res.status, response: data });
        if (res.ok) {
          const orderId = extractOrderId(data) || 'new-order';
          recentOrders.unshift({ id: orderId, total, status: data.status || 'PLACED' });
          localStorage.setItem('tomato_recent_orders', JSON.stringify(recentOrders));
          renderRecentOrders();
          document.getElementById('trackOrderId').value = orderId;
          cart = [];
          renderCart();
          highlightTimeline(data.status || 'PLACED');
        }
      } catch (err) {
        showBox('orderOut', 'Error: ' + err.message);
      }
    }

    function highlightTimeline(statusStr) {
      const s = String(statusStr || '').toUpperCase();
      let activeIdx = 0;
      if (s.includes('PREP') || s.includes('COOK') || s.includes('ACCEPT')) activeIdx = 1;
      if (s.includes('PICK') || s.includes('OUT') || s.includes('DISPATCH')) activeIdx = 2;
      if (s.includes('DELIVER') || s.includes('COMPLET')) activeIdx = 3;
      document.querySelectorAll('#timeline .step').forEach((el) => {
        el.classList.toggle('active', Number(el.dataset.step) <= activeIdx);
      });
    }

    async function lookupOrder() {
      const id = document.getElementById('trackOrderId').value.trim();
      if (!id) { showBox('trackOut', 'Enter an order ID first.'); return; }
      showBox('trackOut', 'Calling GET /api/orders/' + id + ' ...');
      try {
        const res = await fetch('/api/orders/' + encodeURIComponent(id), { headers: authHeaders() });
        const data = await res.json();
        showBox('trackOut', { status: res.status, response: data });
        if (res.ok) highlightTimeline(data.status || (data.order && data.order.status) || 'PLACED');
      } catch (err) {
        showBox('trackOut', 'Error: ' + err.message);
      }
    }

    async function trackOrder() {
      const id = document.getElementById('trackOrderId').value.trim();
      if (!id) { showBox('trackOut', 'Enter an order ID first.'); return; }
      showBox('trackOut', 'Calling GET /api/orders/' + id + '/track ...');
      try {
        const res = await fetch('/api/orders/' + encodeURIComponent(id) + '/track', { headers: authHeaders() });
        const data = await res.json();
        showBox('trackOut', { status: res.status, response: data });
        if (res.ok) highlightTimeline(data.status || (data.order && data.order.status) || 'PLACED');
      } catch (err) {
        showBox('trackOut', 'Error: ' + err.message);
      }
    }

    async function askSupport() {
      const question = document.getElementById('supportQuestion').value.trim();
      if (!question) { showBox('supportOut', 'Type a question first.'); return; }

      const trackId = document.getElementById('trackOrderId').value.trim();
      const uuidMatch = question.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
      const orderId = trackId || (uuidMatch ? uuidMatch[0] : '');

      if (!orderId) {
        showBox('supportOut', 'Please paste an Order ID in the Track box or inside your question.');
        return;
      }

      showBox('supportOut', 'Calling POST /api/support/ask ...');
      try {
        const res = await fetch('/api/support/ask', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ order_id: orderId, question, message: question }),
        });
        const data = await res.json();
        showBox('supportOut', { status: res.status, response: data });
      } catch (err) {
        showBox('supportOut', 'Error: ' + err.message);
      }
    }

    renderMenu();
    renderCart();
    renderRecentOrders();
    updateAuthUI();
    checkHealth();
  </script>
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
            .swagger-ui .info,
            .swagger-ui .scheme-container,
            .swagger-ui .opblock-tag-section,
            .swagger-ui .opblock {
              background: #ffffff !important;
              border-radius: 14px !important;
              border: 1px solid #e5e7eb !important;
              box-shadow: 0 6px 18px rgba(0, 0, 0, 0.06) !important;
              margin-bottom: 16px !important;
            }
            .swagger-ui .info { padding: 24px !important; }
            .swagger-ui .scheme-container { padding: 18px 24px !important; }
            .swagger-ui .opblock-tag-section { padding: 18px !important; }
            .swagger-ui .info .title {
              color: #e23744 !important;
              font-weight: 800 !important;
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
      return reply.type('text/html').send(ZOMATO_HTML);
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
