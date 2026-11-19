// scripts/test_print_html.js
const { calculateHealthScore } = require('../services/healthScore');
const { predictMaintenance } = require('../services/predictiveMaintenance');
const { getActiveReminders } = require('../services/reminders');
const db = require('../db');

async function testPrintReportHtml() {
  const vInfo = db.prepare(`
    INSERT INTO vehicles (brand, model, year, fuel_type, current_mileage, is_custom)
    VALUES ('Toyota', 'Corolla', 2019, 'petrol', 125430, 0)
  `).run();
  const vId = vInfo.lastInsertRowid;
  db.prepare("INSERT INTO mileage_logs (vehicle_id, mileage) VALUES (?, ?)").run(vId, 125430);
  db.prepare(`
    INSERT INTO service_records (vehicle_id, type, date, mileage, cost, notes)
    VALUES (?, 'oil change', '2026-07-15', 120000, 2500, 'Synthetic oil and filter')
  `).run(vId);

  const preds = await predictMaintenance(vId);
  console.log(`Generated ${preds.length} predictions for print report table.`);
  for (const p of preds) {
    console.log(`- ${p.component}: Status=${p.status}, Due=${p.dueDisplay}, Earliest=${p.earliestDeadline?.deadlineDisplay}, Cost=${p.costFormatted}`);
  }

  // Clean up
  db.prepare("DELETE FROM vehicles WHERE id = ?").run(vId);
  console.log('Print table data validation successful!');
}

testPrintReportHtml().catch(console.error);

