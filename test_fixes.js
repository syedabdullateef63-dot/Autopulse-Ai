// test_fixes.js — Automated verification of all 7 requirements
const http = require('http');
const app = require('./server.js');
const db = require('./db');

async function runTests() {
  const server = http.createServer(app);
  
  await new Promise((resolve) => server.listen(3002, resolve));
  console.log('Testing server running on port 3002...');

  try {
    // 1. Create a fresh test vehicle at 45,000 km with NO service history
    console.log('\n--- TEST 1: Vehicle at 45,000 km with NO service history ---');
    const resCreate = await fetch('http://localhost:3002/api/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: 'Hyundai',
        model: 'Creta',
        year: 2020,
        fuel_type: 'petrol',
        current_mileage: 45000
      })
    });
    const vehicle = await resCreate.json();
    console.log(`Created test vehicle ID ${vehicle.id}: ${vehicle.brand} ${vehicle.model} at ${vehicle.current_mileage} km`);

    // Check predictions
    const resPreds = await fetch(`http://localhost:3002/api/vehicles/${vehicle.id}/predictions`);
    const preds = await resPreds.json();

    console.log(`Received ${preds.length} maintenance predictions:`);
    for (const p of preds) {
      console.log(`  - [${p.component}] Status: ${p.status}, Due: ${p.nextDueKm} km, Overdue: ${p.kmOverdue} km, IsOverdue: ${p.isOverdue}, LastService: ${p.lastServiceDate}, EstCost: ₹${p.costMin}-₹${p.costMax}`);
      
      // ASSERTIONS
      if (p.isOverdue) {
        throw new Error(`FAIL: Component ${p.component} marked overdue with no service history!`);
      }
      if (p.kmOverdue !== 0) {
        throw new Error(`FAIL: Impossible overdue km (${p.kmOverdue}) for ${p.component}!`);
      }
      if (p.lastServiceDate !== null) {
        throw new Error(`FAIL: Last service date should be null, got ${p.lastServiceDate}`);
      }
      if (p.kmSinceService !== null) {
        throw new Error(`FAIL: Km since service should be null, got ${p.kmSinceService}`);
      }
      if (p.costMin <= 0 || p.costMax <= 0) {
        throw new Error(`FAIL: Cost range is ₹0–₹0 for ${p.component}!`);
      }
      if (p.currentMileage > p.nextDueKm) {
        throw new Error(`FAIL: Current mileage passed due mileage without being overdue!`);
      }
    }
    console.log('✔ PASSED: No impossible "35,000 km overdue" or overdue items on clean vehicle at 45,000 km.');

    // Check Health Score
    console.log('\n--- TEST 2: Health Score consistency (No 0% components without evidence) ---');
    const resHealth = await fetch(`http://localhost:3002/api/vehicles/${vehicle.id}/health`);
    const health = await resHealth.json();
    console.log(`Overall Health Score: ${health.score}/100 (${health.band})`);
    console.log('Components Breakdown:', health.breakdown.components);
    
    for (const [comp, score] of Object.entries(health.breakdown.components)) {
      if (score === 0) {
        throw new Error(`FAIL: Component ${comp} is 0% without any failure evidence!`);
      }
      if (score < 50) {
        throw new Error(`FAIL: Component ${comp} unexpectedly low (${score}%) without evidence!`);
      }
    }
    if (health.score < 70) {
      throw new Error(`FAIL: Overall score unexpectedly low (${health.score}) for undamaged vehicle!`);
    }
    console.log('✔ PASSED: Component health scores are healthy/neutral, none are 0%.');

    // Check Full Report consistency
    console.log('\n--- TEST 3: Full Report consistency ---');
    const resReport = await fetch(`http://localhost:3002/api/vehicles/${vehicle.id}/report`);
    const report = await resReport.json();
    if (report.vehicle.current_mileage !== 45000) {
      throw new Error(`FAIL: Report mileage mismatch: ${report.vehicle.current_mileage}`);
    }
    if (report.health.score !== health.score) {
      throw new Error(`FAIL: Report health score ${report.health.score} does not match dashboard health score ${health.score}`);
    }
    console.log('✔ PASSED: Report matches dashboard data and calculations.');

    // Check Symptom Analysis
    console.log('\n--- TEST 4: Symptom Analysis with action & cost estimates ---');
    const resSymptom = await fetch(`http://localhost:3002/api/vehicles/${vehicle.id}/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'engine making unusual noise, brake feels weak, mileage decreased'
      })
    });
    const symptomResult = await resSymptom.json();
    console.log(`Detected symptoms:`, symptomResult.symptoms);
    console.log(`Diagnoses count:`, symptomResult.analysis.length);
    
    if (symptomResult.analysis.length === 0) {
      throw new Error('FAIL: No diagnoses returned for valid symptom input!');
    }
    for (const d of symptomResult.analysis) {
      console.log(`  - Cause: "${d.cause}", Component: "${d.component}", Urgency: ${d.urgency}, Est: ₹${d.costMin}-₹${d.costMax}`);
      console.log(`    Action: "${d.action}"`);
      if (!d.cause) throw new Error('FAIL: Diagnosis missing cause!');
      if (!d.component) throw new Error('FAIL: Diagnosis missing component!');
      if (!d.urgency) throw new Error('FAIL: Diagnosis missing urgency!');
      if (!d.action) throw new Error('FAIL: Diagnosis missing recommended action!');
      if (d.costMin <= 0 || d.costMax <= 0) throw new Error(`FAIL: Invalid cost for ${d.cause}: ₹${d.costMin}-₹${d.costMax}`);
    }
    console.log('✔ PASSED: Symptom analysis returned possible causes, components, urgency, actions, and costs.');

    // Check dynamic health update after symptoms
    console.log('\n--- TEST 5: Health score dynamic update after symptoms ---');
    const resHealthAfterSymptom = await fetch(`http://localhost:3002/api/vehicles/${vehicle.id}/health`);
    const healthAfterSymptom = await resHealthAfterSymptom.json();
    console.log(`Health score before: ${health.score} -> after symptoms: ${healthAfterSymptom.score}`);
    if (healthAfterSymptom.score >= health.score) {
      throw new Error('FAIL: Health score did not reflect reported symptoms!');
    }
    console.log('✔ PASSED: Health score adjusted downwards dynamically based on symptoms.');

    // Check actual service logging and overdue calculations
    console.log('\n--- TEST 6: Service logging and overdue calculations ---');
    // Case A: Service done at 40,000 km (interval 10,000 km -> due at 50,000 km -> current 45,000 km -> NOT overdue)
    await fetch(`http://localhost:3002/api/vehicles/${vehicle.id}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'oil change',
        date: '2026-08-01',
        mileage: 40000,
        cost: 2500,
        notes: 'Castrol synthetic 5W30'
      })
    });
    
    const resPredsAfterService = await fetch(`http://localhost:3002/api/vehicles/${vehicle.id}/predictions`);
    const predsAfterService = await resPredsAfterService.json();
    const oilPred = predsAfterService.find(p => p.component === 'oil_change');
    console.log('Oil change prediction after service at 40,000 km:');
    console.log(`  Km since service: ${oilPred.kmSinceService} km`);
    console.log(`  Next due km: ${oilPred.nextDueKm} km`);
    console.log(`  Km overdue: ${oilPred.kmOverdue} km`);
    console.log(`  Status: ${oilPred.status}`);
    
    if (oilPred.kmSinceService !== 5000) {
      throw new Error(`FAIL: Expected kmSinceService to be 5,000 km, got ${oilPred.kmSinceService}`);
    }
    if (oilPred.nextDueKm !== 50000) {
      throw new Error(`FAIL: Expected nextDueKm to be 50,000 km, got ${oilPred.nextDueKm}`);
    }
    if (oilPred.kmOverdue !== 0 || oilPred.isOverdue) {
      throw new Error(`FAIL: Oil change should NOT be overdue when current (45,000) < due (50,000)!`);
    }
    console.log('✔ PASSED: Km since service (5,000 km) and Next due (50,000 km) are mathematically exact!');

    // Case B: Now update odometer to 52,000 km -> past due by 2,000 km -> OVERDUE
    console.log('\n--- TEST 7: Updating odometer to 52,000 km to verify overdue transition ---');
    await fetch(`http://localhost:3002/api/vehicles/${vehicle.id}/mileage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mileage: 52000 })
    });
    
    const resPredsOverdue = await fetch(`http://localhost:3002/api/vehicles/${vehicle.id}/predictions`);
    const predsOverdue = await resPredsOverdue.json();
    const oilOverdue = predsOverdue.find(p => p.component === 'oil_change');
    console.log('Oil change prediction at 52,000 km:');
    console.log(`  Km since service: ${oilOverdue.kmSinceService} km`);
    console.log(`  Next due km: ${oilOverdue.nextDueKm} km`);
    console.log(`  Km overdue: ${oilOverdue.kmOverdue} km`);
    console.log(`  Status: ${oilOverdue.status}`);
    console.log(`  Is overdue: ${oilOverdue.isOverdue}`);
    
    if (!oilOverdue.isOverdue) {
      throw new Error('FAIL: Expected oil change to be overdue at 52,000 km!');
    }
    if (oilOverdue.kmOverdue !== 2000) {
      throw new Error(`FAIL: Expected kmOverdue to be exactly 2,000 km, got ${oilOverdue.kmOverdue}`);
    }
    if (oilOverdue.status !== 'Overdue') {
      throw new Error(`FAIL: Expected status to be 'Overdue', got ${oilOverdue.status}`);
    }
    console.log('✔ PASSED: Exact overdue calculation (52,000 - 50,000 = 2,000 km overdue)!');

    // Clean up test vehicle
    await fetch(`http://localhost:3002/api/vehicles/${vehicle.id}`, { method: 'DELETE' });
    console.log('\nCleaned up test vehicle.');

    // --- TEST 8: ISSUE 1 — Vehicle data validation and normalization ---
    console.log('\n--- TEST 8: Issue 1 — Vehicle catalog validation & normalization ---');
    // A: Brand/model mismatch: "honda xuv700 (2019)"
    const resMismatch = await fetch('http://localhost:3002/api/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: 'honda',
        model: 'xuv700',
        year: 2019,
        fuel_type: 'petrol',
        current_mileage: 90000
      })
    });
    if (resMismatch.status !== 400) {
      throw new Error(`FAIL: Expected 400 for honda xuv700, got ${resMismatch.status}`);
    }
    const errMismatch = await resMismatch.json();
    console.log('  Mismatch warning:', errMismatch.error);
    if (!errMismatch.error.includes('Mahindra') || !errMismatch.error.includes('2021')) {
      throw new Error(`FAIL: Warning does not state XUV700 is made by Mahindra and launched in 2021: ${errMismatch.error}`);
    }

    // B: Correct make, but year before launch: "Mahindra xuv700 2019"
    const resEarlyYear = await fetch('http://localhost:3002/api/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: 'Mahindra',
        model: 'XUV700',
        year: 2019,
        fuel_type: 'diesel',
        current_mileage: 20000
      })
    });
    if (resEarlyYear.status !== 400) {
      throw new Error(`FAIL: Expected 400 for Mahindra XUV700 2019, got ${resEarlyYear.status}`);
    }
    const errEarlyYear = await resEarlyYear.json();
    console.log('  Early year warning:', errEarlyYear.error);
    if (!errEarlyYear.error.includes('2021')) {
      throw new Error(`FAIL: Early year warning missing 2021 launch year info: ${errEarlyYear.error}`);
    }

    // C: Custom / other vehicle override allowed
    const resCustom = await fetch('http://localhost:3002/api/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: 'honda',
        model: 'xuv700',
        year: 2019,
        fuel_type: 'petrol',
        current_mileage: 90000,
        is_custom: true
      })
    });
    if (resCustom.status !== 201) {
      const err = await resCustom.json();
      throw new Error(`FAIL: Custom vehicle should be allowed, got status ${resCustom.status}: ${err.error}`);
    }
    const customVeh = await resCustom.json();
    console.log(`  Custom vehicle created ID ${customVeh.id}: ${customVeh.brand} ${customVeh.model}`);
    if (customVeh.brand !== 'Honda' || customVeh.model !== 'XUV700') {
      throw new Error(`FAIL: Expected normalized name "Honda XUV700", got "${customVeh.brand} ${customVeh.model}"`);
    }
    await fetch(`http://localhost:3002/api/vehicles/${customVeh.id}`, { method: 'DELETE' });

    // D: Valid vehicle normalization: "mahindra" "xuv700" 2022 -> "Mahindra" "XUV700"
    const resNorm = await fetch('http://localhost:3002/api/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: 'mahindra',
        model: 'xuv700',
        year: 2022,
        fuel_type: 'diesel',
        current_mileage: 35000
      })
    });
    if (resNorm.status !== 201) {
      const err = await resNorm.json();
      throw new Error(`FAIL: Expected valid creation for Mahindra XUV700 2022: ${err.error}`);
    }
    const normVeh = await resNorm.json();
    console.log(`  Normalized vehicle created ID ${normVeh.id}: ${normVeh.brand} ${normVeh.model}`);
    if (normVeh.brand !== 'Mahindra' || normVeh.model !== 'XUV700') {
      throw new Error(`FAIL: Expected "Mahindra XUV700", got "${normVeh.brand} ${normVeh.model}"`);
    }
    await fetch(`http://localhost:3002/api/vehicles/${normVeh.id}`, { method: 'DELETE' });

    console.log('✔ PASSED: Issue 1 — Vehicle data validation and normalization verified.');

    // --- TEST 9: AUDIT SAMPLE VEHICLE (Issues 2, 3, 4, 5, 6, 7 & Final Check 1) ---
    console.log('\n--- TEST 9: Audit Sample Vehicle (90,000 km, 2020 General Service, High Brake Symptoms) ---');
    
    // 1. Create the audited vehicle with custom flag: Honda XUV700 2019 at 90,000 km
    const resSample = await fetch('http://localhost:3002/api/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: 'honda',
        model: 'xuv700',
        year: 2019,
        fuel_type: 'petrol',
        current_mileage: 90000,
        is_custom: true
      })
    });
    const sampleVeh = await resSample.json();
    console.log(`  Created Sample Vehicle ID ${sampleVeh.id}: ${sampleVeh.brand} ${sampleVeh.model} (${sampleVeh.year})`);

    // Verify Issue 1 normalization on display names
    if (sampleVeh.brand !== 'Honda' || sampleVeh.model !== 'XUV700') {
      throw new Error(`FAIL: Vehicle names not properly capitalized/normalized: ${sampleVeh.brand} ${sampleVeh.model}`);
    }

    // 2. Check catalog warning on report
    const resSampleReport1 = await fetch(`http://localhost:3002/api/vehicles/${sampleVeh.id}/report`);
    const sampleReport1 = await resSampleReport1.json();
    console.log(`  Catalog warning on report: "${sampleReport1.catalogWarning}"`);
    if (!sampleReport1.catalogWarning || !sampleReport1.catalogWarning.includes('Mahindra') || !sampleReport1.catalogWarning.includes('2021')) {
      throw new Error(`FAIL: Expected make/model/year mismatch warning on report: ${sampleReport1.catalogWarning}`);
    }

    // 3. Log historical general service @ 4,000 km on 2020-12-23
    console.log('  Logging General Service @ 4,000 km on 2020-12-23...');
    await fetch(`http://localhost:3002/api/vehicles/${sampleVeh.id}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'general service',
        date: '2020-12-23',
        mileage: 4000,
        cost: 5500,
        notes: 'Initial standard periodic general service'
      })
    });

    // 4. Submit user symptoms: spongy brake pedal, weak brakes, gear slipping, steering vibration, burning smell
    console.log('  Submitting audit symptoms...');
    const resAuditSymptoms = await fetch(`http://localhost:3002/api/vehicles/${sampleVeh.id}/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'spongy brake pedal, weak brakes, gear slipping, steering vibration, burning smell'
      })
    });
    const auditSymptomsRes = await resAuditSymptoms.json();
    console.log(`  Extracted symptoms:`, auditSymptomsRes.symptoms);

    // 5. Verify Issue 2 & Issue 3: Maintenance intervals & General Service attribution
    console.log('  Checking maintenance intervals & history attribution...');
    const resSamplePreds = await fetch(`http://localhost:3002/api/vehicles/${sampleVeh.id}/predictions`);
    const samplePreds = await resSamplePreds.json();

    const standardComponents = ['oil_change', 'filter_change', 'brake_inspection', 'battery_check', 'coolant_check', 'spark_plugs', 'tyre_rotation'];
    for (const cName of standardComponents) {
      const pred = samplePreds.find(p => p.component === cName);
      if (!pred) throw new Error(`FAIL: Missing prediction for standard component: ${cName}`);
      
      // Issue 3: Must NOT say "Service history unavailable" or "Unknown"
      if (!pred.historyAvailable) {
        throw new Error(`FAIL: Component ${cName} ignored general service! historyAvailable is false.`);
      }
      if (!pred.lastServiceDisplay.includes('86,000 km ago') || !pred.lastServiceDisplay.includes('Dec 2020')) {
        throw new Error(`FAIL: Component ${cName} lastServiceDisplay should state '86,000 km ago (Dec 2020). Likely overdue.', got: "${pred.lastServiceDisplay}"`);
      }
      console.log(`    - [${cName}]: LastService: "${pred.lastServiceDisplay}", Status: "${pred.status}", Urgency: "${pred.urgency}", Due: "${pred.dueDisplay}"`);
    }

    // Check oil change overdue computation (Issue 2)
    const sampleOilPred = samplePreds.find(p => p.component === 'oil_change');
    if (!sampleOilPred.isOverdue || sampleOilPred.status !== 'Overdue') {
      throw new Error(`FAIL: Oil change should be Overdue at 90,000 km with last service at 4,000 km! Status: ${sampleOilPred.status}`);
    }
    if (sampleOilPred.kmOverdue <= 70000) {
      throw new Error(`FAIL: Oil change overdue km should be realistic (~76,000-81,000 km), got ${sampleOilPred.kmOverdue}`);
    }
    if (!sampleOilPred.earliestDeadline.deadlineDisplay.includes('Overdue by')) {
      throw new Error(`FAIL: Earliest deadline should state 'Overdue by X km', got "${sampleOilPred.earliestDeadline.deadlineDisplay}"`);
    }
    console.log(`  ✔ Oil Change: Overdue by ${sampleOilPred.kmOverdue.toLocaleString()} km (NOT picking round number like 1,00,000 km)`);

    // 6. Verify Issue 4: Urgency override for active High-severity symptoms & sorting
    console.log('  Checking Issue 4 urgency override and table ordering...');
    const brakePred = samplePreds.find(p => p.component === 'brake_inspection');
    if (brakePred.urgency !== 'Immediate') {
      throw new Error(`FAIL: Brake inspection urgency should be 'Immediate', got '${brakePred.urgency}'`);
    }
    if (brakePred.status !== 'Inspect now') {
      throw new Error(`FAIL: Brake inspection status should be 'Inspect now', got '${brakePred.status}'`);
    }
    if (brakePred.earliestDeadline.deadlineDisplay !== 'Before next drive') {
      throw new Error(`FAIL: Brake inspection deadline should be 'Before next drive', got '${brakePred.earliestDeadline.deadlineDisplay}'`);
    }
    if (!brakePred.costFormatted.toLowerCase().includes('leak') && !brakePred.costFormatted.toLowerCase().includes('rotors')) {
      throw new Error(`FAIL: Brake repair cost should include symptom-linked work, got "${brakePred.costFormatted}"`);
    }
    console.log(`  ✔ Brake Inspection: Urgency='${brakePred.urgency}', Status='${brakePred.status}', Deadline='${brakePred.earliestDeadline.deadlineDisplay}', Cost='${brakePred.costFormatted}'`);

    // Verify ordering: Immediate & Overdue must appear first
    if (samplePreds[0].component !== 'brake_inspection') {
      throw new Error(`FAIL: Immediate brake inspection must appear as first row in maintenance table! First row was: ${samplePreds[0].component}`);
    }
    console.log(`  ✔ Maintenance table ordering verified (Immediate row first).`);

    // 7. Verify Issue 5: Reminders generated from overdue maintenance, critical symptoms, missing documents
    console.log('  Checking Issue 5 reminders generation...');
    const resReminders = await fetch(`http://localhost:3002/api/vehicles/${sampleVeh.id}/reminders`);
    const reminders = await resReminders.json();
    console.log(`  Generated ${reminders.length} reminders:`);
    for (const r of reminders) {
      console.log(`    - [${r.type}] ${r.title} | ${r.due_mileage || ''} ${r.due_date || ''}`);
    }

    const hasBrakeCriticalReminder = reminders.some(r => r.type.includes('brake') || (r.title && r.title.toLowerCase().includes('brake')));
    if (!hasBrakeCriticalReminder) {
      throw new Error('FAIL: Missing critical brake inspection reminder in reminders list!');
    }
    const hasDocReminder = reminders.some(r => r.type === 'missing_documents' || (r.title && r.title.includes('insurance')));
    if (!hasDocReminder) {
      throw new Error('FAIL: Missing document renewal reminder for unrecorded insurance/PUC!');
    }
    const hasOverdueMaintenanceReminder = reminders.some(r => r.type === 'oil_change' || r.type === 'filter_change');
    if (!hasOverdueMaintenanceReminder) {
      throw new Error('FAIL: Missing overdue maintenance reminder!');
    }
    console.log('  ✔ Reminders correctly generated from critical symptoms, overdue maintenance, and missing docs.');

    // 8. Verify Issue 6 & Issue 7: Warning wording and Health score reconciliation
    console.log('  Checking Issue 6 warning wording & Issue 7 score math reconciliation...');
    const resFinalReport = await fetch(`http://localhost:3002/api/vehicles/${sampleVeh.id}/report`);
    const finalReport = await resFinalReport.json();
    const h = finalReport.health;

    // Issue 6 check: Component-specific warning wording
    console.log(`  Safety Warning: "${h.safetyWarning}"`);
    if (!h.hasSafetyAlert) {
      throw new Error('FAIL: Expected active safety alert on sample vehicle with critical brake symptoms!');
    }
    if (!h.safetyWarning.toLowerCase().includes('braking')) {
      throw new Error(`FAIL: Safety warning does not mention braking risk: "${h.safetyWarning}"`);
    }
    if (!Array.isArray(h.probableCauses) || h.probableCauses.length === 0) {
      throw new Error('FAIL: Expected "probableCauses" (unconfirmed) list on health report!');
    }
    console.log(`  Probable causes (unconfirmed):`, h.probableCauses);

    // Issue 7 check: Health score math reconciliation
    console.log(`  Health Score: ${h.score}/100, Calculated: ${h.calculatedScore}, Starting: ${h.startingScore}`);
    console.log(`  Override Notice: "${h.overrideNotice}"`);
    if (h.score !== 38) {
      throw new Error(`FAIL: Critical safety override score should be capped at 38, got ${h.score}`);
    }
    if (!h.overrideNotice.includes('Capped at 38 (critical override)')) {
      throw new Error(`FAIL: Override notice should state 'Capped at 38 (critical override)', got "${h.overrideNotice}"`);
    }

    // Verify mathematical reconciliation
    const totalDeductions = h.factors.reduce((sum, f) => sum + f.deduction, 0);
    console.log(`  Factors count: ${h.factors.length}, Total deductions: -${totalDeductions}`);
    for (const f of h.factors) {
      console.log(`    - [${f.component}] -${f.deduction} pts: ${f.reason}`);
    }
    if (h.startingScore - totalDeductions !== h.calculatedScore) {
      throw new Error(`FAIL: Math does not reconcile! Starting (${h.startingScore}) - Deductions (${totalDeductions}) = ${h.startingScore - totalDeductions}, but calculatedScore is ${h.calculatedScore}`);
    }
    console.log('  ✔ Health score factors reconcile with 100% mathematical accuracy.');

    // Component score variance check: no identical default values (72, 72, 72, 78, 78, 78)
    const compScores = Object.values(h.breakdown.components);
    console.log(`  Component Scores:`, h.breakdown.components);
    const scoreFrequency = {};
    for (const s of compScores) {
      scoreFrequency[s] = (scoreFrequency[s] || 0) + 1;
    }
    for (const [scoreVal, freq] of Object.entries(scoreFrequency)) {
      if (freq > 3) {
        throw new Error(`FAIL: Suspiciously identical component scores: ${freq} components have identical score ${scoreVal}%`);
      }
    }
    console.log('  ✔ Component scores show dynamic physical wear variance (no identical default values).');

    // Clean up sample vehicle
    await fetch(`http://localhost:3002/api/vehicles/${sampleVeh.id}`, { method: 'DELETE' });
    console.log('  Cleaned up sample vehicle.');

    console.log('✔ PASSED: Test 9 — Full audit sample vehicle verified across all 7 issues.');

    console.log('\n========================================');
    console.log('🎉 ALL TEST SUITES PASSED FLAWLESSLY!');
    console.log('========================================');

  } catch (err) {
    console.error('TEST FAILED:', err);
    process.exitCode = 1;
  } finally {
    server.close();
  }
}

runTests();

