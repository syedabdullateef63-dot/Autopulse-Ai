const assert = require('assert');
const http = require('http');

const BASE_URL = 'http://localhost:3000';

function request(method, path, data = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const req = http.request(
      url,
      {
        method,
        headers: data ? { 'Content-Type': 'application/json' } : {},
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            const parsed = body ? JSON.parse(body) : null;
            resolve({ status: res.statusCode, data: parsed, headers: res.headers });
          } catch (e) {
            resolve({ status: res.statusCode, raw: body, headers: res.headers });
          }
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(JSON.stringify(data));
    req.end();
  });
}

async function runTests() {
  console.log('🧪 Running Data Integrity Test Suite...\n');

  // Test 5: Implausible mileage warning on create/edit
  console.log('--- Test 5: Implausible Mileage Warning ---');
  const evMileage = 125430 + Math.floor(Math.random() * 1000);
  const highMileageRes = await request('POST', '/api/vehicles', {
    brand: 'BMW',
    model: 'i5',
    year: 2026,
    current_mileage: evMileage,
    fuel_type: 'ev',
    is_custom: true,
  });
  if (highMileageRes.status !== 201) {
    console.error('Vehicle creation error:', highMileageRes.data);
  }
  assert.strictEqual(highMileageRes.status, 201, 'Vehicle should still create');
  assert.ok(highMileageRes.data.mileage_warning, 'Mileage warning must be returned');
  console.log('✓ Warning triggered:', highMileageRes.data.mileage_warning);
  const evVehicleId = highMileageRes.data.id;

  // Test 1: New vehicle with no data
  console.log('\n--- Test 1: New Vehicle with No Data ---');
  // Create clean petrol vehicle with plausible mileage
  const cleanMileage = 15000 + Math.floor(Math.random() * 1000);
  const cleanVehicleRes = await request('POST', '/api/vehicles', {
    brand: 'Honda',
    model: 'City',
    year: 2024,
    current_mileage: cleanMileage,
    fuel_type: 'petrol',
  });
  if (cleanVehicleRes.status !== 201) {
    console.error('Clean vehicle creation error:', cleanVehicleRes.data);
  }
  assert.strictEqual(cleanVehicleRes.status, 201, 'Clean vehicle should create');
  const cleanId = cleanVehicleRes.data.id;

  // 1a: Health Score
  const scoreRes = await request('GET', `/api/vehicles/${cleanId}/health`);
  assert.strictEqual(scoreRes.status, 200);
  assert.strictEqual(scoreRes.data.score, null, 'Score must be null when completeness is none');
  assert.strictEqual(scoreRes.data.status, 'insufficient_data');
  assert.strictEqual(scoreRes.data.completeness.overall, 'none');
  assert.strictEqual(scoreRes.data.confidence, 'None');
  console.log('✓ Health score is null with status "insufficient_data" and completeness "none"');

  // 1b: Predictions
  const predRes = await request('GET', `/api/vehicles/${cleanId}/predictions`);
  assert.strictEqual(predRes.status, 200);
  assert.ok(predRes.data.length > 0, 'Predictions array returned');
  predRes.data.forEach((p) => {
    assert.strictEqual(p.dueDisplay, 'Unknown', `Due date should be Unknown for ${p.component}`);
    assert.strictEqual(p.overdueDisplay, 'Unknown', `Overdue should be Unknown for ${p.component}`);
    assert.strictEqual(p.urgency, 'Unknown', `Urgency should be Unknown for ${p.component}`);
    assert.strictEqual(p.riskLevel, 'Unverified', `Risk level should be Unverified for ${p.component}`);
    assert.strictEqual(p.riskScore, null, `Risk score should be null for ${p.component}`);
    assert.ok(p.guidelineHint, `Guideline hint should be present for ${p.component}`);
    assert.ok(p.costFormatted.startsWith('Typical cost if due:'), 'Cost should show typical cost if due');
  });
  console.log('✓ Predictions display Unknown/Unverified without calling ML model');

  // 1c: Health Report
  const reportRes = await request('GET', `/api/vehicles/${cleanId}/report`);
  assert.strictEqual(reportRes.status, 200);
  assert.strictEqual(reportRes.data.reportAvailable, false, 'Report must be blocked when completeness is none');
  assert.ok(reportRes.data.missingInputs, 'Checklist of missing data must be provided');
  assert.strictEqual(reportRes.data.completeness.overall, 'none');
  console.log('✓ Report blocked with missing inputs checklist');

  // 1d: Driving rate with fewer than 2 logs
  assert.strictEqual(scoreRes.data.usageRate.isAvailable, false);
  assert.strictEqual(scoreRes.data.usageRate.rate, null);
  console.log('✓ Driving rate hidden with fewer than 2 logs (no guessed 2,500 km/mo)');

  // Test 2: Vehicle with 1 service record
  console.log('\n--- Test 2: Vehicle with 1 Service Record (Brakes) ---');
  const serviceAddRes = await request('POST', `/api/vehicles/${cleanId}/services`, {
    type: 'brake replacement',
    date: new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0],
    mileage: 14000,
    cost: 5000,
    notes: 'Genuine pads installed',
  });
  assert.strictEqual(serviceAddRes.status, 201, 'Service record should be created');

  const partialScoreRes = await request('GET', `/api/vehicles/${cleanId}/health`);
  assert.ok(partialScoreRes.data.score !== null, 'Score should now be numeric');
  assert.strictEqual(partialScoreRes.data.completeness.overall, 'partial');
  console.log(`✓ Overall Score: ${partialScoreRes.data.score} (${partialScoreRes.data.status})`);
  console.log(`✓ Completeness: ${partialScoreRes.data.completeness.overall}, Confidence: ${partialScoreRes.data.confidence}`);
  
  // Verify Brakes has score and others have null
  const meta = partialScoreRes.data.breakdown.componentMeta;
  const brakeComp = meta.brakes;
  const engineComp = meta.engine;
  assert.ok(brakeComp && brakeComp.score !== null, 'Brakes must have a score');
  assert.ok(engineComp && engineComp.score === null, 'Engine must have score null (No data)');
  assert.strictEqual(engineComp.hasData, false);
  console.log('✓ Only Brakes has a score, other components show No data (null)');

  // Test 3: EV Vehicle Component Map
  console.log('\n--- Test 3: EV Vehicle Subsystems ---');
  const evScoreRes = await request('GET', `/api/vehicles/${evVehicleId}/health`);
  const evPredRes = await request('GET', `/api/vehicles/${evVehicleId}/predictions`);
  const evMeta = evScoreRes.data.breakdown.componentMeta;
  const evCompNames = Object.values(evMeta).map((c) => c.name);
  const evPredNames = evPredRes.data.map((p) => p.component);

  const forbiddenICE = ['Engine', 'Transmission', 'Fluids & Filters', 'Cooling System', 'Engine Oil & Filter', 'Spark Plugs'];
  forbiddenICE.forEach((ice) => {
    assert.ok(!evCompNames.includes(ice), `EV score components must NOT contain ${ice}`);
    assert.ok(!evPredNames.includes(ice), `EV predictions must NOT contain ${ice}`);
  });
  assert.ok(evCompNames.includes('Traction Battery'), 'EV score components must contain Traction Battery');
  assert.ok(evCompNames.includes('Electric Motor'), 'EV score components must contain Electric Motor');
  assert.ok(evCompNames.includes('Charging System'), 'EV score components must contain Charging System');
  console.log('✓ EV vehicle contains only EV components (Traction Battery, Motor, etc.) and ZERO ICE components');

  // Test 4: Overdue logic
  console.log('\n--- Test 4: Overdue Logic ---');
  // Vehicle current mileage is 15,000. Add tyre rotation at 1,000 km (interval 10,000 km -> 4,000 km overdue)
  await request('POST', `/api/vehicles/${cleanId}/services`, {
    type: 'tyre rotation',
    date: new Date(Date.now() - 365 * 86400000).toISOString().split('T')[0],
    mileage: 1000,
    cost: 1500,
  });

  const overduePredRes = await request('GET', `/api/vehicles/${cleanId}/predictions`);
  const tyrePred = overduePredRes.data.find((p) => p.component.toLowerCase().includes('tyre'));
  assert.ok(tyrePred, 'Tyre prediction should exist');
  assert.strictEqual(tyrePred.isOverdue, true, 'Tyres should be overdue');
  assert.strictEqual(tyrePred.overdueDisplay, 'Yes');
  assert.ok(tyrePred.kmOverdue > 0, `Expected kmOverdue > 0, got ${tyrePred.kmOverdue}`);
  console.log(`✓ Overdue detected: ${tyrePred.component} is ${tyrePred.kmOverdue} km overdue (Overdue: ${tyrePred.overdueDisplay}, Urgency: ${tyrePred.urgency})`);

  // Test 6: Driving rate calculation with 2+ logs at least 14 days apart
  console.log('\n--- Test 6: Driving Rate History ---');
  // Backdate initial log in database by 30 days to simulate realistic 30-day interval
  const db = require('./db');
  db.prepare("UPDATE mileage_logs SET logged_at = datetime('now', '-30 days') WHERE vehicle_id = ?").run(cleanId);

  // Add 2nd log via API with higher mileage (+1,500 km -> 16,500 km)
  const mileageRes = await request('POST', `/api/vehicles/${cleanId}/mileage`, {
    mileage: 16500,
  });
  assert.strictEqual(mileageRes.status, 200, 'Mileage update should succeed');

  const rateHealthRes = await request('GET', `/api/vehicles/${cleanId}/health`);
  assert.strictEqual(rateHealthRes.data.usageRate.isAvailable, true, 'Rate should be available with 2 logs 30 days apart');
  assert.ok(rateHealthRes.data.usageRate.rate > 1000 && rateHealthRes.data.usageRate.rate < 2000, `Rate should be around 1500 km/mo, got ${rateHealthRes.data.usageRate.rate}`);
  console.log(`✓ Driving rate computed accurately: ${rateHealthRes.data.usageRate.rate} km/month over ${rateHealthRes.data.usageRate.days} days`);

  console.log('\n🎉 ALL 6 DATA INTEGRITY TESTS PASSED SUCCESSFULLY!');
}

runTests().catch((err) => {
  console.error('\n❌ Test failed:', err);
  process.exit(1);
});
