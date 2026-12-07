// scripts/test_comprehensive_fixes.js
// Automated verification suite for AutoPulse AI Vehicle Health Platform fixes
const db = require('../db');
const { calculateHealthScore, getDataCompleteness } = require('../services/healthScore');
const { predictMaintenance } = require('../services/predictiveMaintenance');
const { processSymptomReport } = require('../services/symptomAnalysis');
const { syncReminders, getActiveReminders, completeReminder, dismissReminder } = require('../services/reminders');
const { predictFailureRisk } = require('../services/mlPredictor');
const { validateVehicleCatalog } = require('../services/vehicleCatalog');
const { getLatestServicesByType } = require('../services/maintenanceUtils');

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  } else {
    console.log(`✅ PASS: ${message}`);
    passedTests++;
  }
}

async function runTests() {
  console.log('====================================================');
  console.log('🚀 Running AutoPulse AI Comprehensive Fix Verification');
  console.log('====================================================\n');

  // Clean up any old test vehicles
  db.prepare("DELETE FROM vehicles WHERE brand = 'TestBrand' OR model = 'TestModel' OR model = 'CorollaTest'").run();

  // -----------------------------------------------------------------
  // SCENARIO 1: Vehicle with NO service history
  // -----------------------------------------------------------------
  console.log('--- Test 1: Vehicle with NO service history ---');
  const v1Info = db.prepare(`
    INSERT INTO vehicles (brand, model, year, fuel_type, current_mileage, is_custom)
    VALUES ('Toyota', 'Corolla', 2019, 'petrol', 125430, 0)
  `).run();
  const v1Id = v1Info.lastInsertRowid;
  db.prepare("INSERT INTO mileage_logs (vehicle_id, mileage) VALUES (?, ?)").run(v1Id, 125430);

  const comp1 = getDataCompleteness(v1Id);
  assert(comp1.counts.services === 0, 'No service records counted');
  assert(comp1.confidence === 'Low' || comp1.confidence === 'None', 'Confidence is Low or None with 0 service records');
  assert(typeof comp1.confidenceExplanation === 'string' && comp1.confidenceExplanation.includes('0 records'), 'Confidence explanation explains 0 service records');

  const preds1 = await predictMaintenance(v1Id);
  assert(preds1.length > 0, 'Predictions generated for standard components');
  const oilPred1 = preds1.find(p => p.component === 'oil_change');
  assert(oilPred1.lastServiceDisplay === 'No service recorded', 'Displays "No service recorded" when history is absent');
  assert(oilPred1.status === 'Unknown', 'Status is "Unknown" without service history');
  assert(oilPred1.riskLevel === 'Unverified', 'Risk level is "Unverified" when no history exists');
  assert(oilPred1.earliestDeadline.deadlineDisplay === 'Unknown', 'Earliest deadline is "Unknown" without verified history');

  // -----------------------------------------------------------------
  // SCENARIO 2: Vehicle with verified service history (e.g. 120,000 km on 2026-07-15)
  // -----------------------------------------------------------------
  console.log('\n--- Test 2: Vehicle with verified service history ---');
  db.prepare(`
    INSERT INTO service_records (vehicle_id, type, date, mileage, cost, notes)
    VALUES (?, 'oil change', '2026-07-15', 120000, 2500, 'Synthetic oil and OEM filter replacement')
  `).run(v1Id);
  db.prepare(`
    INSERT INTO service_records (vehicle_id, type, date, mileage, cost, notes)
    VALUES (?, 'brake inspection', '2026-07-15', 120000, 1200, 'Front and rear pads inspected at 60% life')
  `).run(v1Id);

  const preds2 = await predictMaintenance(v1Id);
  const oilPred2 = preds2.find(p => p.component === 'oil_change');
  assert(oilPred2.lastServiceDate === '2026-07-15', 'Oil change last service date recorded correctly');
  assert(oilPred2.lastServiceMileage === 120000, 'Oil change last service mileage recorded correctly');
  assert(oilPred2.kmSinceService === 5430, `Distance since service calculated: ${oilPred2.kmSinceService} km (125430 - 120000)`);
  assert(oilPred2.nextDueKm === 130000, 'Next due km correctly calculated as 130,000 km (interval 10,000 km)');
  assert(oilPred2.earliestDeadline != null, 'Earliest deadline calculated from actual records');
  assert(oilPred2.costFormatted.includes('₹'), 'Cost formatted as a range with rupee symbol');

  // -----------------------------------------------------------------
  // SCENARIO 3: General service notes mapping (without assuming all components serviced)
  // -----------------------------------------------------------------
  console.log('\n--- Test 3: General service component mapping integrity ---');
  const vGenInfo = db.prepare(`
    INSERT INTO vehicles (brand, model, year, fuel_type, current_mileage, is_custom)
    VALUES ('Toyota', 'Corolla', 2020, 'petrol', 50000, 0)
  `).run();
  const vGenId = vGenInfo.lastInsertRowid;
  // General service with specific notes for oil and brakes only
  db.prepare(`
    INSERT INTO service_records (vehicle_id, type, date, mileage, cost, notes)
    VALUES (?, 'general service', '2026-06-01', 45000, 4500, 'Oil replaced, brake pads checked')
  `).run(vGenId);

  const latestGen = getLatestServicesByType(vGenId);
  assert(latestGen['oil_change'] != null, 'General service notes mapped oil_change');
  assert(latestGen['brake_inspection'] != null, 'General service notes mapped brake_inspection');
  assert(latestGen['spark_plugs'] == null, 'Did NOT invent service record for spark_plugs');
  assert(latestGen['coolant_check'] == null, 'Did NOT invent service record for coolant_check');

  // -----------------------------------------------------------------
  // SCENARIO 4: Critical brake symptom triggers safety alert & score override
  // -----------------------------------------------------------------
  console.log('\n--- Test 4: Critical brake symptom triggers ---');
  const symResult = await processSymptomReport(v1Id, 'My brake feels weak and pedal is spongy');
  assert(symResult.symptoms.includes('brake feels weak') || symResult.symptoms.includes('spongy brake pedal'), 'Extracted brake symptom');
  assert(symResult.safetyBanner != null && symResult.safetyBanner.includes('BRAKE SAFETY ALERT'), 'Immediate brake safety alert banner triggered');
  assert(symResult.analysis.every(a => a.status === 'Unconfirmed' && a.isConfirmed === false), 'All diagnostic causes labeled "Unconfirmed"');

  const healthScore = calculateHealthScore(v1Id);
  assert(healthScore.hasSafetyAlert === true, 'Health score reflects critical safety alert');
  assert(healthScore.score === 38, `Score capped at 38 due to critical safety override (got ${healthScore.score})`);
  assert(healthScore.isOverrideActive === true, 'Override active flag set');
  assert(healthScore.scoreType === 'Estimated Screening Indicator', 'Score labeled as Estimated Screening Indicator');

  // Verify deductions reconciliation: 100 - sum(deductions) == overallScore (38)
  const sumDeductions = healthScore.factors.reduce((sum, f) => sum + f.deduction, 0);
  assert(100 - sumDeductions === healthScore.score, `Deductions fully reconciled: 100 - ${sumDeductions} == ${healthScore.score}`);
  assert(healthScore.factors.some(f => f.component === 'safety_override'), 'Includes explicit safety override factor');

  // -----------------------------------------------------------------
  // SCENARIO 5: Engine overheating & engine knocking symptom triggers
  // -----------------------------------------------------------------
  console.log('\n--- Test 5: Engine overheating & knocking alerts ---');
  const heatReport = await processSymptomReport(v1Id, 'Engine overheating with steam');
  assert(heatReport.safetyBanner.includes('COOLING SYSTEM ALERT'), 'Engine overheating triggered cooling system alert');

  const knockReport = await processSymptomReport(v1Id, 'Hearing loud engine knocking sound');
  assert(knockReport.safetyBanner.includes('ENGINE INSPECTION RECOMMENDED'), 'Engine knocking triggered engine inspection recommendation');

  // -----------------------------------------------------------------
  // SCENARIO 6: Reminder Deduplication, Snooze & Completion Persistence
  // -----------------------------------------------------------------
  console.log('\n--- Test 6: Reminders Deduplication, Persistence & Safety Confirmation ---');
  await syncReminders(v1Id);
  const activeReminders = getActiveReminders(v1Id);
  
  // Verify brake reminders are deduplicated
  const brakeReminders = activeReminders.filter(r => r.type === 'brake_inspection' || r.type === 'critical_brakes');
  assert(brakeReminders.length === 1, `Brake reminders deduplicated (expected 1, got ${brakeReminders.length})`);
  
  // Verify due formatting
  const critBrake = brakeReminders[0];
  assert(critBrake.dueDisplay.includes('Due: Before next drive'), `Formatted due text: "${critBrake.dueDisplay}"`);
  assert(critBrake.dueDisplay.includes('Current Odometer: 1,25,430 km'), 'Current odometer formatted with Indian comma grouping');

  // Verify completion requires confirmation for critical reminder
  const completeWithoutConfirm = completeReminder(critBrake.id, false);
  assert(completeWithoutConfirm.requiresConfirmation === true, 'Cannot resolve critical safety reminder without confirmation');
  
  // Confirm and complete
  const completeWithConfirm = completeReminder(critBrake.id, true);
  assert(completeWithConfirm.ok === true, 'Critical reminder completed with confirmation');

  // Verify it stays completed after re-syncing
  await syncReminders(v1Id);
  const reloadedReminders = getActiveReminders(v1Id);
  assert(!reloadedReminders.some(r => r.id === critBrake.id), 'Completed reminder persists and is not resurrected');

  // Test Snooze on a document or maintenance reminder
  let docReminder = activeReminders.find(r => r.category === 'document');
  if (!docReminder) {
    db.prepare("INSERT INTO reminders (vehicle_id, type, due_date, status) VALUES (?, 'insurance', '2026-12-31', 'active')").run(v1Id);
    docReminder = getActiveReminders(v1Id).find(r => r.type === 'insurance');
  }
  dismissReminder(docReminder.id);
  // Verify snoozed reminder does not appear in active reminders
  const afterSnooze = getActiveReminders(v1Id);
  assert(!afterSnooze.some(r => r.id === docReminder.id), 'Snoozed reminder excluded from active reminders');

  // Verify snooze persists across syncReminders
  await syncReminders(v1Id);
  const afterSyncSnooze = getActiveReminders(v1Id);
  assert(!afterSyncSnooze.some(r => r.id === docReminder.id), 'Snooze persists across page refresh / syncReminders');

  // -----------------------------------------------------------------
  // SCENARIO 7: ML Failure Risk Model Execution
  // -----------------------------------------------------------------
  console.log('\n--- Test 7: ML Random Forest Failure Risk Prediction ---');
  const mlResult = await predictFailureRisk({
    vehicle_age: 5,
    current_mileage: 125430,
    fuel_type: 'petrol',
    component: 'oil_change',
    usage_rate: 1200,
    km_since_service: 5430,
    months_since_service: 4,
    interval_km: 10000
  });
  assert(mlResult != null, 'Python ML predictor executed successfully');
  assert(['Low', 'Medium', 'High'].includes(mlResult.risk_level), `ML returned valid risk level: ${mlResult.risk_level}`);
  assert(typeof mlResult.risk_score === 'number' && mlResult.risk_score >= 0 && mlResult.risk_score <= 100, `Valid risk score: ${mlResult.risk_score}`);
  assert(typeof mlResult.failure_probability === 'number' && mlResult.failure_probability >= 0 && mlResult.failure_probability <= 1, `ML returned failure_probability: ${mlResult.failure_probability}`);
  assert(mlResult.source === 'ml', `ML source verified: ${mlResult.source}`);

  // -----------------------------------------------------------------
  // SCENARIO 8: Multi-Vehicle Data Isolation
  // -----------------------------------------------------------------
  console.log('\n--- Test 8: Multi-Vehicle Data Isolation ---');
  const v2Info = db.prepare(`
    INSERT INTO vehicles (brand, model, year, fuel_type, current_mileage, is_custom)
    VALUES ('Honda', 'City', 2021, 'petrol', 35000, 0)
  `).run();
  const v2Id = v2Info.lastInsertRowid;
  db.prepare("INSERT INTO mileage_logs (vehicle_id, mileage) VALUES (?, ?)").run(v2Id, 35000);

  const v1Health = calculateHealthScore(v1Id);
  const v2Health = calculateHealthScore(v2Id);
  assert(v1Health.score !== v2Health.score, 'Vehicle 1 and Vehicle 2 have completely independent health scores');
  assert(v2Health.hasSafetyAlert === false, 'Vehicle 2 has no safety alert (isolated from Vehicle 1 symptoms)');

  // -----------------------------------------------------------------
  // SCENARIO 9: Catalog Validation for Toyota Corolla
  // -----------------------------------------------------------------
  console.log('\n--- Test 9: Catalog Validation for Toyota Corolla ---');
  const corollaCheck = validateVehicleCatalog('Toyota', 'Corolla', 2019, 'petrol', false);
  assert(corollaCheck.valid === true, 'Toyota Corolla 2019 Petrol is valid in vehicle catalog');

  // -----------------------------------------------------------------
  // Clean up test data
  // -----------------------------------------------------------------
  db.prepare("DELETE FROM vehicles WHERE id IN (?, ?, ?)").run(v1Id, vGenId, v2Id);

  console.log('\n====================================================');
  console.log(`🎉 ALL ${passedTests}/${totalTests} TESTS PASSED SUCCESSFULLY!`);
  console.log('====================================================');
}

runTests().catch(err => {
  console.error('\n❌ TEST SUITE FAILED:', err);
  process.exit(1);
});

