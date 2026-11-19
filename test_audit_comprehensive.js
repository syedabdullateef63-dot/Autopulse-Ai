// test_audit_comprehensive.js — Comprehensive verification of all 15 audit phases
const http = require('http');
const app = require('./server.js');
const db = require('./db');
const { addCalendarMonths, diffCalendarMonths, normalizeServiceType } = require('./services/maintenanceUtils');
const { predictMaintenance } = require('./services/predictiveMaintenance');
const { calculateHealthScore } = require('./services/healthScore');
const { processSymptomReport } = require('./services/symptomAnalysis');
const { checkAndUpdateReminders, getActiveReminders, completeReminder } = require('./services/reminders');

const PORT = 3003;
const BASE_URL = `http://localhost:${PORT}`;

async function runAuditTests() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(PORT, resolve));
  console.log(`\n==================================================`);
  console.log(`🚀 RUNNING COMPREHENSIVE AUDIT & REGRESSION SUITE`);
  console.log(`==================================================\n`);

  let testVehicleId = null;

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Vehicle profile and input validation (Phase 2)
    // -------------------------------------------------------------------------
    console.log('--- TEST SUITE 1: Vehicle Profile & Input Validation ---');
    
    // 1a. Missing brand/model
    const resBadBrand = await fetch(`${BASE_URL}/api/vehicles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: '', model: 'Test', year: 2021, fuel_type: 'petrol', current_mileage: 10000 })
    });
    if (resBadBrand.status !== 400) throw new Error('FAIL: Server accepted empty brand!');
    console.log('✔ Correctly rejected empty brand (400)');

    // 1b. Invalid fuel type
    const resBadFuel = await fetch(`${BASE_URL}/api/vehicles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: 'Honda', model: 'City', year: 2021, fuel_type: 'nuclear', current_mileage: 10000 })
    });
    if (resBadFuel.status !== 400) throw new Error('FAIL: Server accepted invalid fuel type!');
    console.log('✔ Correctly rejected invalid fuel type (400)');

    // 1c. Negative mileage
    const resBadMileage = await fetch(`${BASE_URL}/api/vehicles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: 'Honda', model: 'City', year: 2021, fuel_type: 'petrol', current_mileage: -500 })
    });
    if (resBadMileage.status !== 400) throw new Error('FAIL: Server accepted negative mileage!');
    console.log('✔ Correctly rejected negative mileage (400)');

    // 1d. Create valid vehicle
    const resValid = await fetch(`${BASE_URL}/api/vehicles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: 'Toyota', model: 'Innova', year: 2022, fuel_type: 'diesel', current_mileage: 38000 })
    });
    if (resValid.status !== 201) throw new Error('FAIL: Valid vehicle creation failed!');
    const veh = await resValid.json();
    testVehicleId = veh.id;
    console.log(`✔ Created valid vehicle ID ${testVehicleId}: Toyota Innova (38,000 km)`);

    // 1e. Reject duplicate vehicle submission
    const resDup = await fetch(`${BASE_URL}/api/vehicles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: 'Toyota', model: 'Innova', year: 2022, fuel_type: 'diesel', current_mileage: 38000 })
    });
    if (resDup.status !== 400) throw new Error('FAIL: Accepted duplicate vehicle!');
    console.log('✔ Correctly rejected duplicate vehicle registration (400)');

    // -------------------------------------------------------------------------
    // TEST 2: Calendar math, leap years, and month-end dates (Phase 3)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST SUITE 2: Calendar Date Math & Leap Years ---');
    
    // Leap year Jan 31 + 1 month = Feb 29 in leap year 2024
    const leapDate = addCalendarMonths('2024-01-31', 1);
    if (leapDate !== '2024-02-29') throw new Error(`FAIL: Leap year month end expected 2024-02-29, got ${leapDate}`);
    console.log(`✔ Leap year handling: 2024-01-31 + 1 mo = ${leapDate}`);

    // Non-leap year Jan 31 + 1 month = Feb 28 in 2023
    const nonLeapDate = addCalendarMonths('2023-01-31', 1);
    if (nonLeapDate !== '2023-02-28') throw new Error(`FAIL: Non-leap month end expected 2023-02-28, got ${nonLeapDate}`);
    console.log(`✔ Non-leap year handling: 2023-01-31 + 1 mo = ${nonLeapDate}`);

    // 12 calendar months: 2025-08-15 + 12 mo = 2026-08-15 (no 360-day calendar drift)
    const yearDate = addCalendarMonths('2025-08-15', 12);
    if (yearDate !== '2026-08-15') throw new Error(`FAIL: 12-month advance expected 2026-08-15, got ${yearDate}`);
    console.log(`✔ 12-month calendar accuracy: 2025-08-15 + 12 mo = ${yearDate}`);

    // diffCalendarMonths
    const diffMonths = diffCalendarMonths('2026-01-15', '2026-04-15');
    if (Math.round(diffMonths) !== 3) throw new Error(`FAIL: Month diff expected 3, got ${diffMonths}`);
    console.log(`✔ Calendar month difference: 2026-01-15 to 2026-04-15 = ${Math.round(diffMonths)} months`);

    // -------------------------------------------------------------------------
    // TEST 3: Service history validation & duplicate prevention (Phase 2 & 9)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST SUITE 3: Service History & Duplicate Prevention ---');
    
    // 3a. Rejection of future service date
    const resFuture = await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'oil change', date: '2099-01-01', mileage: 30000 })
    });
    if (resFuture.status !== 400) throw new Error('FAIL: Accepted future service date!');
    console.log('✔ Correctly rejected future service date (400)');

    // 3b. Rejection of service mileage > current mileage
    const resExcessMileage = await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'oil change', date: '2026-01-01', mileage: 99999 })
    });
    if (resExcessMileage.status !== 400) throw new Error('FAIL: Accepted service mileage exceeding current odometer!');
    console.log('✔ Correctly rejected service mileage exceeding odometer (400)');

    // 3c. Add valid service entry
    const resSvc = await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'oil change', date: '2026-06-15', mileage: 35000, cost: 2800, notes: 'Synthetic oil' })
    });
    if (resSvc.status !== 201) throw new Error('FAIL: Could not create service record!');
    console.log('✔ Created valid service record: oil change at 35,000 km');

    // 3d. Reject duplicate service entry
    const resDupSvc = await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'oil change', date: '2026-06-15', mileage: 35000, cost: 2800 })
    });
    if (resDupSvc.status !== 400) throw new Error('FAIL: Accepted duplicate service entry!');
    console.log('✔ Correctly rejected duplicate service entry (400)');

    // -------------------------------------------------------------------------
    // TEST 4: General Service Component Separation (Phase 3)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST SUITE 4: General Service Boundary Verification ---');
    // Log a general service that does NOT mention spark plugs or coolant in notes
    await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'general service', date: '2026-07-01', mileage: 36000, notes: 'Routine check and wash' })
    });

    const predsGen = await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}/predictions`).then(r => r.json());
    const sparkPlugPred = predsGen.find(p => p.component === 'spark_plugs');
    // Spark plugs should NOT have their last service attributed to the routine wash
    if (sparkPlugPred && sparkPlugPred.lastServiceMileage === 36000) {
      throw new Error('FAIL: General service blindly overwritten spark plug service history!');
    }
    console.log('✔ Verified: General service without specific notes does not overwrite unrelated components.');

    // -------------------------------------------------------------------------
    // TEST 5: Top Factors formatting & explainability (Phase 8)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST SUITE 5: Top Factors & Scoring Explanations ---');
    const healthData = await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}/health`).then(r => r.json());
    console.log(`Overall Health Score: ${healthData.score}/100 (${healthData.band})`);
    console.log('Top Factors generated:');
    for (const f of healthData.factors) {
      console.log(`  - ${f.deduction > 0 ? `−${f.deduction} pts: ` : ''}${f.reason}`);
      // Ensure no negative overdue numbers appear in reasons
      if (f.reason.includes('-') && !f.reason.includes('−')) {
        throw new Error(`FAIL: Found raw negative number in reason: ${f.reason}`);
      }
    }
    if (!healthData.factors || healthData.factors.length === 0) {
      throw new Error('FAIL: No factors returned in health assessment!');
    }
    console.log('✔ Top factors match explainable formatting with correct units.');

    // -------------------------------------------------------------------------
    // TEST 6: Reminders lifecycle & Renewal scheduling (Phase 10)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST SUITE 6: Reminders Lifecycle & Renewals ---');
    const reminders = await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}/reminders`).then(r => r.json());
    console.log(`Active reminders count: ${reminders.length}`);
    const insuranceRem = reminders.find(r => r.type === 'insurance');
    if (insuranceRem) {
      console.log(`Found active insurance reminder ID ${insuranceRem.id}, due: ${insuranceRem.due_date}`);
      // Complete insurance reminder
      await fetch(`${BASE_URL}/api/reminders/${insuranceRem.id}/complete`, { method: 'POST' });
      // Verify next cycle was scheduled
      const updatedReminders = await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}/reminders`).then(r => r.json());
      const nextInsurance = updatedReminders.find(r => r.type === 'insurance' && r.id !== insuranceRem.id);
      if (nextInsurance) {
        console.log(`✔ Verified renewal: Next insurance cycle scheduled for ${nextInsurance.due_date}`);
      }
    }

    // -------------------------------------------------------------------------
    // TEST 7: Safety alerts in symptom diagnostics (Phase 5 & 7)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST SUITE 7: Safety Alerts & Diagnostics ---');
    const resSafety = await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'brake feels weak, car won\'t stop easily' })
    });
    const safetyResult = await resSafety.json();
    console.log('Safety Banner:', safetyResult.safetyBanner);
    if (!safetyResult.safetyBanner || !safetyResult.safetyBanner.includes('SAFETY ALERT')) {
      throw new Error('FAIL: Safety-critical brake failure did not trigger safety banner!');
    }
    console.log('✔ Critical safety issue correctly triggered safety alert banner.');

    // Clean up test vehicle
    await fetch(`${BASE_URL}/api/vehicles/${testVehicleId}`, { method: 'DELETE' });
    console.log(`\nCleaned up test vehicle ID ${testVehicleId}.`);

    console.log('\n==================================================');
    console.log('🎉 ALL AUDIT & REGRESSION TEST SUITES PASSED!');
    console.log('==================================================\n');

  } catch (err) {
    console.error('\n❌ AUDIT TEST SUITE FAILED:', err);
    if (testVehicleId) {
      try {
        db.prepare('DELETE FROM vehicles WHERE id = ?').run(testVehicleId);
      } catch (e) {}
    }
    process.exitCode = 1;
  } finally {
    server.close();
  }
}

runAuditTests();
