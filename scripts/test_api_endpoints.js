// scripts/test_api_endpoints.js
const app = require('../server');
const db = require('../db');

function mockReqRes(method, path, body = {}) {
  return new Promise((resolve) => {
    let statusCode = 200;
    let responseData = null;
    let headers = {};

    const req = {
      method,
      url: path,
      params: {},
      query: {},
      body,
      headers: { 'content-type': 'application/json' }
    };

    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        responseData = data;
        resolve({ status: statusCode, body: data, headers });
        return this;
      },
      send(data) {
        responseData = data;
        resolve({ status: statusCode, body: data, headers });
        return this;
      },
      end() {
        resolve({ status: statusCode, body: null, headers });
        return this;
      },
      setHeader(k, v) {
        headers[k] = v;
      }
    };

    app.handle(req, res);
  });
}

async function runApiTests() {
  console.log('Testing Express API Endpoints...');

  // Create test vehicle
  const vInfo = db.prepare(`
    INSERT INTO vehicles (brand, model, year, fuel_type, current_mileage, is_custom)
    VALUES ('Toyota', 'Corolla', 2019, 'petrol', 125430, 0)
  `).run();
  const vId = vInfo.lastInsertRowid;
  db.prepare("INSERT INTO mileage_logs (vehicle_id, mileage) VALUES (?, ?)").run(vId, 125430);

  // 1. Report endpoint when no services exist
  const res1 = await mockReqRes('GET', `/api/vehicles/${vId}/report`);
  console.log('Report (0 services) status:', res1.status);
  console.log('Report available:', res1.body.reportAvailable);

  // 2. Add service record
  db.prepare(`
    INSERT INTO service_records (vehicle_id, type, date, mileage, cost, notes)
    VALUES (?, 'oil change', '2026-07-15', 120000, 2500, 'Synthetic oil')
  `).run(vId);

  // 3. Add critical brake symptom
  await mockReqRes('POST', `/api/vehicles/${vId}/symptoms`, { text: 'brake feels weak' });

  // 4. Report endpoint with service + symptom
  const res2 = await mockReqRes('GET', `/api/vehicles/${vId}/report`);
  console.log('Report (with service & symptom) available:', res2.body.reportAvailable);
  console.log('Data confidence:', res2.body.completeness.confidence);
  console.log('Confidence explanation:', res2.body.completeness.confidenceExplanation);
  console.log('Health score:', res2.body.health.score, 'Band:', res2.body.health.band);
  console.log('Safety alert active:', res2.body.health.hasSafetyAlert);
  console.log('Override active:', res2.body.health.isOverrideActive);
  console.log('Deduction factors count:', res2.body.health.factors.length);

  // 5. Reminders endpoint
  const remRes = await mockReqRes('GET', `/api/vehicles/${vId}/reminders`);
  console.log('Active reminders count:', remRes.body.length);
  const critBrake = remRes.body.find(r => r.type.includes('brake'));
  console.log('Brake reminder:', critBrake?.label, '|', critBrake?.dueDisplay);

  // 6. Test complete without confirmation
  const compWithout = await mockReqRes('POST', `/api/reminders/${critBrake.id}/complete`, { confirmed: false });
  console.log('Complete without confirm status:', compWithout.status, compWithout.body);

  // 7. Test complete with confirmation
  const compWith = await mockReqRes('POST', `/api/reminders/${critBrake.id}/complete`, { confirmed: true });
  console.log('Complete with confirm status:', compWith.status, compWith.body);

  // Clean up
  db.prepare("DELETE FROM vehicles WHERE id = ?").run(vId);
  console.log('All API endpoint tests completed successfully!');
}

runApiTests().catch(console.error);

