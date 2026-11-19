// test_innova_case.js — Verification of the Toyota Innova Hycross test case and all 8 requirements
const http = require('http');
const app = require('./server.js');
const db = require('./db');
const { calculateUsageRateDetailed } = require('./services/healthScore');
const { predictMaintenance } = require('./services/predictiveMaintenance');

const PORT = 3004;
const BASE_URL = `http://localhost:${PORT}`;

async function runInnovaTestCase() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(PORT, resolve));
  console.log(`\n===============================================================`);
  console.log(`🧪 TESTING TOYOTA INNOVA HYCROSS VEHICLE HEALTH AUDIT TEST CASE`);
  console.log(`===============================================================\n`);

  let vehicleId = null;

  try {
    // -------------------------------------------------------------------------
    // CLEANUP: Ensure no existing test vehicle with same identity
    // -------------------------------------------------------------------------
    const existing = db.prepare("SELECT id FROM vehicles WHERE LOWER(TRIM(brand)) = 'toyota' AND LOWER(TRIM(model)) = 'innova hycross'").all();
    for (const v of existing) {
      db.prepare('DELETE FROM reminders WHERE vehicle_id = ?').run(v.id);
      db.prepare('DELETE FROM health_scores WHERE vehicle_id = ?').run(v.id);
      db.prepare('DELETE FROM diagnoses WHERE report_id IN (SELECT id FROM symptom_reports WHERE vehicle_id = ?)').run(v.id);
      db.prepare('DELETE FROM symptom_reports WHERE vehicle_id = ?').run(v.id);
      db.prepare('DELETE FROM service_records WHERE vehicle_id = ?').run(v.id);
      db.prepare('DELETE FROM mileage_logs WHERE vehicle_id = ?').run(v.id);
      db.prepare('DELETE FROM vehicles WHERE id = ?').run(v.id);
    }

    // -------------------------------------------------------------------------
    // SETUP: Create Vehicle: Toyota Innova Hycross, 2022, Petrol, 45,000 km
    // -------------------------------------------------------------------------
    console.log('--- STEP 1: Creating Toyota Innova Hycross (45,000 km, Petrol, 2022) ---');
    const resCreate = await fetch(`${BASE_URL}/api/vehicles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: 'Toyota',
        model: 'Innova Hycross',
        year: 2022,
        fuel_type: 'petrol',
        current_mileage: 45000
      })
    });
    const vehicle = await resCreate.json();
    vehicleId = vehicle.id;
    console.log(`✔ Created vehicle ID ${vehicleId}: ${vehicle.brand} ${vehicle.model} (${vehicle.year}) at ${vehicle.current_mileage} km`);

    // Set updated_at to report date: 15 October 2026
    db.prepare("UPDATE vehicles SET updated_at = '2026-10-15 10:00:00' WHERE id = ?").run(vehicleId);
    db.prepare("UPDATE mileage_logs SET logged_at = '2026-10-15 10:00:00' WHERE vehicle_id = ? AND mileage = 45000").run(vehicleId);

    // -------------------------------------------------------------------------
    // SETUP: Log Last recorded oil change: 15 September 2026 at 38,000 km
    // -------------------------------------------------------------------------
    console.log('\n--- STEP 2: Logging oil change on 15 Sept 2026 at 38,000 km ---');
    const resService = await fetch(`${BASE_URL}/api/vehicles/${vehicleId}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'oil change',
        date: '2026-09-15',
        mileage: 38000,
        cost: 2800,
        notes: 'Toyota Genuine Motor Oil 0W-20 & OEM oil filter'
      })
    });
    const service = await resService.json();
    console.log(`✔ Logged service ID ${service.id}: ${service.type} at ${service.mileage} km on ${service.date}`);

    // -------------------------------------------------------------------------
    // SETUP: Log Symptom: Engine overheating (Coolant leak, High severity)
    // -------------------------------------------------------------------------
    console.log('\n--- STEP 3: Submitting symptom: "Engine overheating" ---');
    const resSymptom = await fetch(`${BASE_URL}/api/vehicles/${vehicleId}/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Engine overheating, temperature gauge in red, coolant boiling'
      })
    });
    const symptomRes = await resSymptom.json();
    console.log(`✔ Extracted symptoms:`, symptomRes.symptoms);
    
    // Set symptom report created_at to 15 October 2026
    if (symptomRes.reportId) {
      db.prepare("UPDATE symptom_reports SET created_at = '2026-10-15 10:30:00' WHERE id = ?").run(symptomRes.reportId);
    }
    
    const coolantDiag = symptomRes.analysis.find(d => d.cause.toLowerCase().includes('coolant') || d.component === 'cooling');
    if (!coolantDiag) {
      throw new Error('FAIL: Coolant leak diagnosis not extracted from engine overheating symptom!');
    }
    console.log(`✔ Verified Diagnosis: Cause: "${coolantDiag.cause}", Component: "${coolantDiag.component}", Urgency: "${coolantDiag.urgency}"`);

    // -------------------------------------------------------------------------
    // VERIFICATION 1: Usage Rate (Requirement 2)
    // -------------------------------------------------------------------------
    console.log('\n--- VERIFICATION 1: Usage Rate Calculation from Actual Dated Readings ---');
    const usageData = calculateUsageRateDetailed(vehicleId);
    console.log(`  Usage Rate: ${usageData.rate} km/month (${usageData.status})`);
    console.log(`  Explanation: ${usageData.explanation}`);
    
    if (usageData.isEstimated) {
      throw new Error(`FAIL: Usage rate should be calculated from dated readings, but was marked estimated!`);
    }
    if (usageData.rate < 6000 || usageData.rate > 8000) {
      throw new Error(`FAIL: Expected usage rate around 7,000 km/month (7,000 km driven in 30 days), got ${usageData.rate}`);
    }
    if (usageData.rate === 1000) {
      throw new Error(`FAIL: Usage rate falsely defaulted to 1,000 km/month!`);
    }
    console.log('✔ PASSED: Usage rate accurately calculated from actual dated odometer readings (7,000 km in 30 days = ~7,000 km/month).');

    // -------------------------------------------------------------------------
    // VERIFICATION 2: Maintenance Predictions (Requirement 1 & 3)
    // -------------------------------------------------------------------------
    console.log('\n--- VERIFICATION 2: Maintenance Predictions & Earliest Applicable Deadline ---');
    const resPreds = await fetch(`${BASE_URL}/api/vehicles/${vehicleId}/predictions`);
    const preds = await resPreds.json();
    
    const oilPred = preds.find(p => p.component === 'oil_change');
    if (!oilPred) throw new Error('FAIL: Oil change prediction not found!');

    console.log('Oil change prediction:');
    console.log(`  - Distance since service: ${oilPred.kmSinceService} km`);
    console.log(`  - Distance remaining: ${oilPred.kmRemaining} km`);
    console.log(`  - Next due km: ${oilPred.nextDueKm} km`);
    console.log(`  - Next due calendar date: ${oilPred.nextDueDate}`);
    console.log(`  - Earliest deadline:`, oilPred.earliestDeadline);
    console.log(`  - Status: ${oilPred.statusDisplay}`);

    // Assertions for oil change:
    if (oilPred.kmSinceService !== 7000) {
      throw new Error(`FAIL: Distance since service expected 7,000 km, got ${oilPred.kmSinceService}`);
    }
    if (oilPred.kmRemaining !== 3000) {
      throw new Error(`FAIL: Remaining distance expected 3,000 km, got ${oilPred.kmRemaining}`);
    }
    if (oilPred.nextDueKm !== 48000) {
      throw new Error(`FAIL: Next due km expected 48,000 km (38,000 + 10,000), got ${oilPred.nextDueKm}`);
    }
    if (oilPred.nextDueDate !== '2027-09-15') {
      throw new Error(`FAIL: Next due date expected 2027-09-15 (12 months from 2026-09-15), got ${oilPred.nextDueDate}`);
    }
    if (oilPred.earliestDeadline.type !== 'mileage') {
      throw new Error(`FAIL: Earliest deadline should be 'mileage' (due at ~late Oct 2026 at 7,000 km/mo vs Sep 2027 calendar)!`);
    }
    console.log('✔ PASSED: Oil change calculations (7,000 km since service, 3,000 km remaining, due at 48,000 km) and earliest applicable deadline verified.');

    // Assertions for unrecorded components (brakes, battery, coolant, tyres, filters)
    console.log('\n--- VERIFICATION 3: Missing Service History (Requirement 3) ---');
    const unrecordedComponents = ['brake_inspection', 'battery_check', 'coolant_check', 'tyre_rotation', 'filter_change'];
    for (const compName of unrecordedComponents) {
      const pred = preds.find(p => p.component === compName);
      if (!pred) throw new Error(`FAIL: Missing prediction for ${compName}`);
      console.log(`  [${compName}]: Status: "${pred.statusDisplay}", Due: "${pred.dueDisplay}", Risk: "${pred.riskLevel}", NextDueDate: ${pred.nextDueDate}`);
      
      if (compName === 'coolant_check') {
        if (pred.status !== 'Inspect now') {
          throw new Error(`FAIL: Component ${compName} with active symptom should have status 'Inspect now', got '${pred.status}'`);
        }
      } else if (pred.status !== 'Unknown') {
        throw new Error(`FAIL: Unrecorded component ${compName} should have status 'Unknown', got '${pred.status}'`);
      }
      if (pred.nextDueDate !== null) {
        throw new Error(`FAIL: Invented exact due date (${pred.nextDueDate}) for unrecorded component ${compName}!`);
      }
      if (pred.isOverdue) {
        throw new Error(`FAIL: Unrecorded component ${compName} marked overdue without service records!`);
      }
      if (pred.riskLevel === 'Low') {
        throw new Error(`FAIL: Unrecorded component ${compName} falsely marked 'Low' risk without supporting evidence!`);
      }
    }
    console.log('✔ PASSED: All unrecorded maintenance displayed as "Unknown — service history unavailable" with no invented due dates or false low-risk claims.');

    // -------------------------------------------------------------------------
    // VERIFICATION 4: Health Score & Safety Override (Requirement 4)
    // -------------------------------------------------------------------------
    console.log('\n--- VERIFICATION 4: Health Score & Active Critical Safety Override ---');
    const resHealth = await fetch(`${BASE_URL}/api/vehicles/${vehicleId}/health`);
    const health = await resHealth.json();

    console.log(`  Overall Health Score: ${health.score}/100`);
    console.log(`  Health Band: ${health.band}`);
    console.log(`  Safety Alert Active: ${health.hasSafetyAlert}`);
    console.log(`  Safety Warning: ${health.safetyWarning}`);
    console.log('  Component breakdown:', health.breakdown.components);

    if (health.band === 'Good' || health.band === 'Fair') {
      throw new Error(`FAIL: Vehicle with active engine overheating/coolant leak falsely rated '${health.band}'!`);
    }
    if (health.score >= 50) {
      throw new Error(`FAIL: Vehicle health score (${health.score}) not capped to Critical band (<50) during active coolant leak!`);
    }
    if (!health.hasSafetyAlert) {
      throw new Error('FAIL: Active high-urgency coolant leak / overheating did not trigger prominent safety alert!');
    }
    if (health.breakdown.components.cooling > 35) {
      throw new Error(`FAIL: Cooling component score (${health.breakdown.components.cooling}%) claimed healthy despite active leak!`);
    }
    if (health.breakdown.components.engine > 70) {
      throw new Error(`FAIL: Engine component score (${health.breakdown.components.engine}%) did not reflect overheating thermal stress!`);
    }
    console.log('✔ PASSED: Active high-severity symptom correctly generated prominent safety alert, dropped cooling to Critical level, and restricted vehicle to Critical band (NOT "Good").');

    // -------------------------------------------------------------------------
    // VERIFICATION 5: Repair Costs (Requirement 5)
    // -------------------------------------------------------------------------
    console.log('\n--- VERIFICATION 5: Repair Cost Metadata & Fallback ---');
    for (const p of preds) {
      console.log(`  - [${p.component}] Cost: "${p.costFormatted}", Currency: ${p.costCurrency}, Source: "${p.costSource}", LabourIncl: ${p.costLabourIncluded}`);
      if (!p.costFormatted) {
        throw new Error(`FAIL: Component ${p.component} missing costFormatted!`);
      }
      if (p.costCurrency !== 'INR (₹)') {
        throw new Error(`FAIL: Expected currency INR (₹), got ${p.costCurrency}`);
      }
    }
    console.log('✔ PASSED: Repair costs include currency INR (₹), source, labour/tax status, and standard quotation fallback.');

    // -------------------------------------------------------------------------
    // VERIFICATION 6: Reminders (Requirement 6)
    // -------------------------------------------------------------------------
    console.log('\n--- VERIFICATION 6: Reminders & No Guessed Expiry Dates ---');
    const resReminders = await fetch(`${BASE_URL}/api/vehicles/${vehicleId}/reminders`);
    const reminders = await resReminders.json();

    console.log(`  Active reminders count: ${reminders.length}`);
    for (const r of reminders) {
      console.log(`  - [${r.type}] Category: ${r.category} (${r.categoryLabel}), Due: ${r.due_mileage || ''} ${r.due_date || ''}`);
      if (r.type === 'insurance' || r.type === 'puc') {
        throw new Error(`FAIL: Guessed expiry date reminder generated for ${r.type} without recorded document!`);
      }
    }
    console.log('✔ PASSED: No fake guessed insurance or PUC expiry dates generated.');

    // -------------------------------------------------------------------------
    // VERIFICATION 7: Report Consistency (Requirement 7)
    // -------------------------------------------------------------------------
    console.log('\n--- VERIFICATION 7: Full Report Consistency Across All Modules ---');
    const resReport = await fetch(`${BASE_URL}/api/vehicles/${vehicleId}/report`);
    const report = await resReport.json();

    console.log(`  Report Vehicle: ${report.vehicle.brand} ${report.vehicle.model} (${report.vehicle.current_mileage} km)`);
    console.log(`  Report Health Score: ${report.health.score} (${report.health.band})`);
    console.log(`  Report Safety Warning: ${report.health.safetyWarning ? 'Present' : 'Absent'}`);
    console.log(`  Report Predictions Count: ${report.predictions.length}`);
    console.log(`  Report Services Count: ${report.recentServices.length}`);
    console.log(`  Report Symptoms Count: ${report.recentSymptoms.length}`);

    if (report.vehicle.current_mileage !== 45000) {
      throw new Error(`FAIL: Report vehicle mileage mismatch: ${report.vehicle.current_mileage}`);
    }
    if (report.health.score !== health.score) {
      throw new Error(`FAIL: Report score (${report.health.score}) does not match health endpoint score (${health.score})`);
    }
    if (report.health.band !== health.band) {
      throw new Error(`FAIL: Report band (${report.health.band}) does not match health endpoint band (${health.band})`);
    }
    if (report.health.hasSafetyAlert !== true) {
      throw new Error(`FAIL: Report missing critical safety alert!`);
    }
    if (report.recentServices.length === 0 || report.recentServices[0].mileage !== 38000) {
      throw new Error(`FAIL: Report missing 38,000 km service record!`);
    }
    console.log('✔ PASSED: Report data strictly matches database and calculation engine.');

    // -------------------------------------------------------------------------
    // VERIFICATION 8: Edge Cases — Conflicting Dates, Insufficient History & Overdue (Requirement 8)
    // -------------------------------------------------------------------------
    console.log('\n--- VERIFICATION 8: Edge Cases (Conflicting Dates, Insufficient History, Overdue) ---');
    
    // 8a. Conflicting / Decreasing Odometer Readings (Rollback detection)
    console.log('  Testing odometer inconsistency detection...');
    db.prepare("INSERT INTO mileage_logs (vehicle_id, mileage, logged_at) VALUES (?, ?, ?)").run(vehicleId, 32000, '2026-10-01 10:00:00');
    const inconsistentUsage = calculateUsageRateDetailed(vehicleId);
    console.log(`  Inconsistent Usage Status: "${inconsistentUsage.status}"`);
    console.log(`  Explanation: "${inconsistentUsage.explanation}"`);
    if (!inconsistentUsage.hasInconsistency) {
      throw new Error('FAIL: Odometer decrease (38,000 -> 32,000) was not flagged as inconsistent!');
    }
    console.log('  ✔ Correctly flagged inconsistent historical odometer readings.');
    db.prepare("DELETE FROM mileage_logs WHERE vehicle_id = ? AND mileage = 32000").run(vehicleId);

    // 8b. Insufficient History Fallback
    console.log('  Testing insufficient history detection...');
    const resCleanVeh = await fetch(`${BASE_URL}/api/vehicles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand: 'Honda', model: 'Elevate', year: 2023, fuel_type: 'petrol', current_mileage: 12000 })
    });
    const cleanVeh = await resCleanVeh.json();
    const cleanUsage = calculateUsageRateDetailed(cleanVeh.id);
    console.log(`  Clean Vehicle Usage Status: "${cleanUsage.status}"`);
    if (!cleanUsage.isEstimated) {
      throw new Error('FAIL: Clean vehicle with only 1 log should be marked as estimated!');
    }
    console.log('  ✔ Correctly flagged insufficient historical data with benchmark fallback.');
    await fetch(`${BASE_URL}/api/vehicles/${cleanVeh.id}`, { method: 'DELETE' });

    // 8c. Overdue Maintenance Transition
    console.log('  Testing overdue maintenance calculation when odometer passes 48,000 km...');
    await fetch(`${BASE_URL}/api/vehicles/${vehicleId}/mileage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mileage: 50000 })
    });
    const resOverduePreds = await fetch(`${BASE_URL}/api/vehicles/${vehicleId}/predictions`);
    const overduePreds = await resOverduePreds.json();
    const overdueOil = overduePreds.find(p => p.component === 'oil_change');
    console.log(`  At 50,000 km -> Oil Change Status: "${overdueOil.status}", Km Overdue: ${overdueOil.kmOverdue} km, IsOverdue: ${overdueOil.isOverdue}`);
    if (!overdueOil.isOverdue || overdueOil.kmOverdue !== 2000 || overdueOil.status !== 'Overdue') {
      throw new Error(`FAIL: Expected oil change overdue by 2,000 km at 50,000 km, got overdue=${overdueOil.isOverdue}, kmOverdue=${overdueOil.kmOverdue}`);
    }
    console.log('  ✔ Correctly transitioned to Overdue with exactly 2,000 km overdue (50,000 - 48,000).');

    // Clean up
    await fetch(`${BASE_URL}/api/vehicles/${vehicleId}`, { method: 'DELETE' });
    console.log('\nCleaned up test vehicle.');
    console.log('\n===============================================================');
    console.log('🎉 ALL 8 REQUIREMENTS AND EDGE CASES VERIFIED SUCCESSFULLY!');
    console.log('===============================================================\n');

  } catch (err) {
    console.error('\n❌ TEST CASE FAILED:', err);
    process.exitCode = 1;
  } finally {
    server.close();
  }
}

runInnovaTestCase();
