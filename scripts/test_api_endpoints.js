// scripts/test_api_endpoints.js
const assert = require('assert');
const app = require('../server');
const db = require('../db');

function mockReqRes(method, path, body = {}, cookie = '') {
  return new Promise((resolve) => {
    let statusCode = 200;
    let headers = {};

    const req = {
      method,
      url: path,
      ip: '127.0.0.1',
      secure: false,
      params: {},
      query: {},
      body,
      headers: {
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {})
      }
    };

    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        resolve({ status: statusCode, body: data, headers });
        return this;
      },
      send(data) {
        resolve({ status: statusCode, body: data, headers });
        return this;
      },
      end() {
        resolve({ status: statusCode, body: null, headers });
        return this;
      },
      setHeader(k, v) {
        headers[k.toLowerCase()] = v;
      },
      getHeader(k) {
        return headers[k.toLowerCase()];
      }
    };

    app.handle(req, res);
  });
}

function extractCookie(res) {
  const sc = res.headers['set-cookie'];
  if (!sc) return '';
  const first = Array.isArray(sc) ? sc[0] : sc;
  return String(first).split(';')[0];
}

async function runApiTests() {
  console.log('Testing Express API & Auth Endpoints...');

  // Preserve any pre-existing unowned vehicles so test cleanup never cascade-deletes them
  const preUnownedIds = db.prepare('SELECT id FROM vehicles WHERE user_id IS NULL').all().map(r => r.id);
  const stamp = Date.now();
  const emailA = `testuser_a_${stamp}@example.com`;
  const emailB = `testuser_b_${stamp}@example.com`;
  let userAId = null;
  let userBId = null;
  let vId = null;

  try {
    // 0a. Unauthenticated API access must return 401
    const unauthRes = await mockReqRes('GET', '/api/vehicles');
    assert.strictEqual(unauthRes.status, 401, 'Unauthenticated GET /api/vehicles must return 401');
    console.log('Unauthenticated /api/vehicles status:', unauthRes.status);

    // 0b. Register User A
    const regA = await mockReqRes('POST', '/api/auth/register', {
      name: 'Test Driver A',
      email: emailA,
      phone: '+91 98765 43210',
      password: 'Password123!'
    });
    assert.strictEqual(regA.status, 201, 'User A registration should return 201');
    userAId = regA.body.id;
    let cookieA = extractCookie(regA);
    assert(cookieA.startsWith('ap_session='), 'Registration must set ap_session cookie');

    // Immediately release any pre-existing unowned vehicles from User A before continuing
    if (preUnownedIds.length > 0) {
      const ph = preUnownedIds.map(() => '?').join(',');
      db.prepare(`UPDATE vehicles SET user_id = NULL WHERE id IN (${ph})`).run(...preUnownedIds);
    }

    // 0c. Profile view & update & password change
    const profRes = await mockReqRes('GET', '/api/profile', {}, cookieA);
    assert.strictEqual(profRes.status, 200);
    assert.strictEqual(profRes.body.email, emailA);

    const profUpd = await mockReqRes('PUT', '/api/profile', { name: 'Driver A Updated', phone: '+91 99999 00000' }, cookieA);
    assert.strictEqual(profUpd.status, 200);
    assert.strictEqual(profUpd.body.name, 'Driver A Updated');

    const pwRes = await mockReqRes('POST', '/api/profile/password', {
      current_password: 'Password123!',
      new_password: 'NewPassword456!'
    }, cookieA);
    assert.strictEqual(pwRes.status, 200);

    // Log out and log back in with new password
    await mockReqRes('POST', '/api/auth/logout', {}, cookieA);
    const afterLogout = await mockReqRes('GET', '/api/auth/me', {}, cookieA);
    assert.strictEqual(afterLogout.status, 401, 'Logged out cookie must be invalidated');

    const loginA = await mockReqRes('POST', '/api/auth/login', { email: emailA, password: 'NewPassword456!' });
    assert.strictEqual(loginA.status, 200);
    cookieA = extractCookie(loginA);

    // 1. Create test vehicle via API (owned by User A)
    const vehCreate = await mockReqRes('POST', '/api/vehicles', {
      brand: 'Toyota', model: 'Corolla', year: 2019, fuel_type: 'petrol', current_mileage: 125430
    }, cookieA);
    assert.strictEqual(vehCreate.status, 201, `Vehicle creation failed: ${JSON.stringify(vehCreate.body)}`);
    vId = vehCreate.body.id;

    // 1b. Register User B and verify isolation (User B gets 404 on User A's vehicle)
    const regB = await mockReqRes('POST', '/api/auth/register', {
      name: 'Test Driver B',
      email: emailB,
      password: 'Password123!'
    });
    assert.strictEqual(regB.status, 201);
    userBId = regB.body.id;
    const cookieB = extractCookie(regB);
    const isoRes = await mockReqRes('GET', `/api/vehicles/${vId}/report`, {}, cookieB);
    assert.strictEqual(isoRes.status, 404, 'User B must get 404 on User A vehicle');
    console.log('Cross-user isolation check status:', isoRes.status);

    // 1c. Report endpoint when no services exist
    const res1 = await mockReqRes('GET', `/api/vehicles/${vId}/report`, {}, cookieA);
    console.log('Report (0 services) status:', res1.status);
    console.log('Report available:', res1.body.reportAvailable);

    // 2. Add service record
    db.prepare(`
      INSERT INTO service_records (vehicle_id, type, date, mileage, cost, notes)
      VALUES (?, 'oil change', '2026-07-15', 120000, 2500, 'Synthetic oil')
    `).run(vId);

    // 3. Add critical brake symptom
    await mockReqRes('POST', `/api/vehicles/${vId}/symptoms`, { text: 'brake feels weak' }, cookieA);

    // 4. Report endpoint with service + symptom
    const res2 = await mockReqRes('GET', `/api/vehicles/${vId}/report`, {}, cookieA);
    console.log('Report (with service & symptom) available:', res2.body.reportAvailable);
    console.log('Data confidence:', res2.body.completeness.confidence);
    console.log('Confidence explanation:', res2.body.completeness.confidenceExplanation);
    console.log('Health score:', res2.body.health.score, 'Band:', res2.body.health.band);
    console.log('Safety alert active:', res2.body.health.hasSafetyAlert);
    console.log('Override active:', res2.body.health.isOverrideActive);
    console.log('Deduction factors count:', res2.body.health.factors.length);

    // 5. Reminders endpoint
    const remRes = await mockReqRes('GET', `/api/vehicles/${vId}/reminders`, {}, cookieA);
    console.log('Active reminders count:', remRes.body.length);
    const critBrake = remRes.body.find(r => r.type.includes('brake'));
    console.log('Brake reminder:', critBrake?.label, '|', critBrake?.dueDisplay);

    // 6. Test complete without confirmation
    const compWithout = await mockReqRes('POST', `/api/reminders/${critBrake.id}/complete`, { confirmed: false }, cookieA);
    console.log('Complete without confirm status:', compWithout.status, compWithout.body);

    // 7. Test complete with confirmation
    const compWith = await mockReqRes('POST', `/api/reminders/${critBrake.id}/complete`, { confirmed: true }, cookieA);
    console.log('Complete with confirm status:', compWith.status, compWith.body);

    console.log('All API & Auth endpoint tests completed successfully!');
  } finally {
    if (preUnownedIds.length > 0) {
      const ph = preUnownedIds.map(() => '?').join(',');
      db.prepare(`UPDATE vehicles SET user_id = NULL WHERE id IN (${ph})`).run(...preUnownedIds);
    }
    if (vId) db.prepare('DELETE FROM vehicles WHERE id = ?').run(vId);
    if (userAId) db.prepare('DELETE FROM users WHERE id = ?').run(userAId);
    if (userBId) db.prepare('DELETE FROM users WHERE id = ?').run(userBId);
  }
}

runApiTests().catch(err => {
  console.error(err);
  process.exit(1);
});

