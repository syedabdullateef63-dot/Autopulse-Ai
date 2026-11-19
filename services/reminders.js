// services/reminders.js — Personalized reminders system
const db = require('../db');
const { predictMaintenance } = require('./predictiveMaintenance');
const { addCalendarMonths } = require('./maintenanceUtils');

const REMINDER_TYPES = [
  { type: 'oil_change', component: 'oil_change', label: 'Oil Change' },
  { type: 'brake_inspection', component: 'brake_inspection', label: 'Brake Inspection' },
  { type: 'battery_check', component: 'battery_check', label: 'Battery Check' },
  { type: 'tyre_rotation', component: 'tyre_rotation', label: 'Tyre Rotation' },
  { type: 'filter_change', component: 'filter_change', label: 'Filter Change' },
  { type: 'coolant_check', component: 'coolant_check', label: 'Coolant Check' },
  { type: 'insurance', component: null, label: 'Insurance Renewal', months: 12 },
  { type: 'puc', component: null, label: 'PUC / Emission Test', months: 6 },
  { type: 'general_service', component: null, label: 'General Service', months: 12 }
];

function getVehicle(vehicleId) {
  return db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
}

function getReminders(vehicleId) {
  return db.prepare('SELECT * FROM reminders WHERE vehicle_id = ? ORDER BY due_date ASC').all(vehicleId);
}

async function syncReminders(vehicleId) {
  try {
    const vehicle = getVehicle(vehicleId);
    if (!vehicle) return;

    // 1. Fetch active High/Critical severity symptom diagnoses
    const activeHighDiagnoses = db.prepare(`
      SELECT d.cause, d.component, d.urgency, d.action
      FROM diagnoses d
      JOIN symptom_reports sr ON d.report_id = sr.id
      WHERE sr.vehicle_id = ? AND (d.urgency = 'High' OR d.urgency = 'Critical')
      ORDER BY d.id DESC
    `).all(vehicleId);

    const diagComps = new Set(activeHighDiagnoses.map(d => d.component));

    // Handle Critical Symptom Reminders first (merges duplicate symptom alerts)
    const seenDiagComps = new Set();
    for (const diag of activeHighDiagnoses) {
      if (seenDiagComps.has(diag.component)) continue;
      seenDiagComps.add(diag.component);
      
      const remType = `critical_${diag.component}`;
      const existing = db.prepare('SELECT * FROM reminders WHERE vehicle_id = ? AND type = ?').get(vehicleId, remType);
      if (!existing) {
        db.prepare("INSERT INTO reminders (vehicle_id, type, due_mileage, due_date, status) VALUES (?, ?, ?, 'Before next drive', 'active')")
          .run(vehicleId, remType, vehicle.current_mileage);
      } else if (existing.status === 'snoozed') {
        // If snoozed, revive only if snooze time expired
        if (existing.snoozed_until && new Date().toISOString() > existing.snoozed_until) {
          db.prepare("UPDATE reminders SET status = 'active', snoozed_until = NULL, due_mileage = ?, due_date = 'Before next drive' WHERE id = ?")
            .run(vehicle.current_mileage, existing.id);
        }
      } else if (existing.status !== 'completed') {
        db.prepare("UPDATE reminders SET due_mileage = ?, due_date = 'Before next drive' WHERE id = ?")
          .run(vehicle.current_mileage, existing.id);
      }
    }

    // If previous symptom reminders are no longer active in diagnoses, complete them
    const existingCritical = db.prepare("SELECT * FROM reminders WHERE vehicle_id = ? AND type LIKE 'critical_%' AND status = 'active'").all(vehicleId);
    for (const cr of existingCritical) {
      const comp = cr.type.replace(/^critical_/, '');
      if (!seenDiagComps.has(comp)) {
        db.prepare("UPDATE reminders SET status = 'completed' WHERE id = ?").run(cr.id);
      }
    }

    // 2. Scheduled maintenance predictions
    const predictions = await predictMaintenance(vehicleId);
    
    for (const pred of predictions) {
      // Merge: if a critical symptom already covers this component, don't create duplicate routine reminders
      if (pred.component === 'brake_inspection' && diagComps.has('brakes')) continue;
      if (pred.component === 'oil_change' && diagComps.has('engine')) continue;
      if (pred.component === 'coolant_check' && diagComps.has('cooling')) continue;

      const isUrgent = pred.isOverdue || pred.status === 'Inspect now' || pred.urgency === 'Immediate' || pred.status === 'Due Soon' || pred.riskLevel === 'High';
      const existing = db.prepare('SELECT * FROM reminders WHERE vehicle_id = ? AND type = ?').get(vehicleId, pred.component);
      
      if (isUrgent) {
        const dueDate = pred.nextDueDate || (pred.isOverdue ? 'Overdue' : null);
        const dueMileage = pred.nextDueKm || null;
        
        if (!existing) {
          db.prepare("INSERT INTO reminders (vehicle_id, type, due_mileage, due_date, status) VALUES (?, ?, ?, ?, 'active')")
            .run(vehicleId, pred.component, dueMileage, dueDate);
        } else if (existing.status === 'snoozed') {
          if (existing.snoozed_until && new Date().toISOString() > existing.snoozed_until) {
            db.prepare("UPDATE reminders SET status = 'active', snoozed_until = NULL, due_mileage = ?, due_date = ? WHERE id = ?")
              .run(dueMileage, dueDate, existing.id);
          }
        } else if (existing.status !== 'completed') {
          db.prepare('UPDATE reminders SET due_mileage = ?, due_date = ? WHERE id = ?')
            .run(dueMileage, dueDate, existing.id);
        }
      } else if (existing && existing.status === 'active' && pred.status === 'Upcoming') {
        db.prepare("UPDATE reminders SET status = 'completed' WHERE id = ?").run(existing.id);
      }
    }

    // 3. Document renewals
    const services = db.prepare('SELECT type, date FROM service_records WHERE vehicle_id = ? ORDER BY date DESC').all(vehicleId);
    const docServices = {
      insurance: services.find(s => s.type.toLowerCase().includes('insurance')),
      puc: services.find(s => s.type.toLowerCase().includes('puc') || s.type.toLowerCase().includes('emission'))
    };

    for (const docType of ['insurance', 'puc']) {
      const sRec = docServices[docType];
      const existing = db.prepare("SELECT * FROM reminders WHERE vehicle_id = ? AND type = ?").get(vehicleId, docType);
      if (sRec && sRec.date) {
        const months = docType === 'insurance' ? 12 : 6;
        const expiry = addCalendarMonths(sRec.date, months);
        if (!existing) {
          db.prepare("INSERT INTO reminders (vehicle_id, type, due_date, status) VALUES (?, ?, ?, 'active')")
            .run(vehicleId, docType, expiry);
        } else if (existing.status !== 'completed' && existing.status !== 'snoozed') {
          db.prepare("UPDATE reminders SET due_date = ? WHERE id = ?").run(expiry, existing.id);
        }
      }
    }

    // 4. Missing documents
    const hasInsurance = !!docServices.insurance;
    const hasPuc = !!docServices.puc;
    const missingDocType = 'missing_documents';
    const existingMissing = db.prepare("SELECT * FROM reminders WHERE vehicle_id = ? AND type = ?").get(vehicleId, missingDocType);

    if (!hasInsurance || !hasPuc) {
      if (!existingMissing) {
        db.prepare("INSERT INTO reminders (vehicle_id, type, due_date, status) VALUES (?, ?, 'Action required', 'active')")
          .run(vehicleId, missingDocType);
      } else if (existingMissing.status === 'active') {
        db.prepare("UPDATE reminders SET due_date = 'Action required' WHERE id = ?").run(existingMissing.id);
      }
    } else if (existingMissing && existingMissing.status === 'active') {
      db.prepare("UPDATE reminders SET status = 'completed' WHERE id = ?").run(existingMissing.id);
    }
  } catch (err) {
    if (err.code === 'ERR_SQLITE_ERROR' && (err.message || '').includes('FOREIGN KEY')) {
      return;
    }
    console.error('Error in syncReminders:', err);
  }
}

async function createRemindersForVehicle(vehicleId) {
  return syncReminders(vehicleId);
}

async function checkAndUpdateReminders(vehicleId) {
  return syncReminders(vehicleId);
}

function enrichReminder(r) {
  const isDoc = (r.type === 'insurance' || r.type === 'puc' || r.type === 'registration' || r.type.startsWith('missing_'));
  const isCritical = r.type.startsWith('critical_');
  
  const typeLabels = {
    'oil_change': 'Engine Oil & Filter Renewal',
    'brake_inspection': 'Brake System Inspection',
    'battery_check': 'Battery Health Check',
    'tyre_rotation': 'Tyre Rotation & Alignment',
    'filter_change': 'Cabin & Engine Air Filters',
    'coolant_check': 'Cooling System & Antifreeze',
    'insurance': 'Motor Insurance Renewal',
    'puc': 'PUC / Emission Certificate',
    'general_service': 'Periodic General Service',
    'missing_documents': 'Add insurance and PUC to track renewals',
    'critical_brakes': 'Brake inspection required immediately',
    'critical_engine': 'Engine inspection required immediately',
    'critical_cooling': 'Cooling inspection required immediately'
  };

  let label = typeLabels[r.type];
  if (!label) {
    if (isCritical) {
      const comp = r.type.replace(/^critical_/, '');
      label = `${comp.charAt(0).toUpperCase() + comp.slice(1)} inspection required immediately`;
    } else {
      label = r.type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
    }
  }

  let explanation = '';
  if (r.type === 'missing_documents') {
    explanation = 'Document tracking active. Upload insurance policy and PUC certificate to ensure regulatory compliance.';
  } else if (isCritical) {
    explanation = 'Active high-severity safety symptom detected. Perform inspection before next drive.';
  } else if (isDoc) {
    explanation = 'Official certificate expiry calculated from logged document record.';
  } else {
    explanation = 'Estimated service deadline based on vehicle mileage and wear schedule.';
  }

  let dueDisplay = '';
  if (r.due_date === 'Before next drive') {
    dueDisplay = `Due: Before next drive | Current Odometer: ${r.due_mileage ? Number(r.due_mileage).toLocaleString('en-IN') + ' km' : 'Recorded'}`;
  } else if (r.due_date && r.due_mileage) {
    dueDisplay = `Due: ${r.due_date} | Target: ${Number(r.due_mileage).toLocaleString('en-IN')} km`;
  } else if (r.due_date) {
    dueDisplay = `Due: ${r.due_date}`;
  } else if (r.due_mileage) {
    dueDisplay = `Due at ${Number(r.due_mileage).toLocaleString('en-IN')} km | Date unknown`;
  } else {
    dueDisplay = 'Due: Date unknown | Awaiting service history';
  }

  return {
    ...r,
    label,
    dueDisplay,
    category: isDoc ? 'document' : 'maintenance',
    categoryLabel: isCritical ? 'CRITICAL ALERT' : (isDoc ? 'Document Renewal' : 'Estimated Maintenance'),
    isDocument: isDoc,
    isCritical,
    isEstimated: !isDoc && !isCritical,
    explanation
  };
}

function dismissReminder(reminderId) {
  const rem = db.prepare('SELECT * FROM reminders WHERE id = ?').get(reminderId);
  if (!rem) return { error: 'Reminder not found' };
  
  const isCritical = rem.type.startsWith('critical_');
  // Critical safety warnings cannot be permanently hidden through snooze.
  // Set temporary 24-hour snooze for critical alerts; 7 days for normal reminders.
  const snoozeDays = isCritical ? 1 : 7;
  const snoozeUntil = new Date(Date.now() + snoozeDays * 24 * 60 * 60 * 1000).toISOString();
  
  db.prepare("UPDATE reminders SET status = 'snoozed', snoozed_until = ? WHERE id = ?").run(snoozeUntil, reminderId);
  return { ok: true, isCritical, snoozedUntil: snoozeUntil };
}

function completeReminder(reminderId, confirmed = false) {
  const rem = db.prepare('SELECT * FROM reminders WHERE id = ?').get(reminderId);
  if (!rem) return { error: 'Reminder not found' };

  const isCritical = rem.type.startsWith('critical_');
  if (isCritical && !confirmed) {
    return { 
      error: 'Confirmation required: A qualified mechanic must physically inspect or repair this critical safety issue before marking it resolved.',
      requiresConfirmation: true 
    };
  }

  db.prepare("UPDATE reminders SET status = 'completed', snoozed_until = NULL WHERE id = ?").run(reminderId);
  
  // If completing a recurring renewal (e.g. insurance, PUC), schedule the next cycle
  const renewalDef = REMINDER_TYPES.find(r => r.type === rem.type && !r.component);
  if (renewalDef) {
    const nextDue = addCalendarMonths(new Date().toISOString().slice(0, 10), renewalDef.months || 12);
    db.prepare("INSERT INTO reminders (vehicle_id, type, due_date, status) VALUES (?, ?, ?, 'active')")
      .run(rem.vehicle_id, rem.type, nextDue);
  }
  return { ok: true, isCritical };
}

function getActiveReminders(vehicleId) {
  const now = new Date().toISOString();
  // Revive any snoozed reminders whose snooze period has expired
  db.prepare("UPDATE reminders SET status = 'active', snoozed_until = NULL WHERE vehicle_id = ? AND status = 'snoozed' AND snoozed_until IS NOT NULL AND snoozed_until <= ?")
    .run(vehicleId, now);

  return db.prepare("SELECT * FROM reminders WHERE vehicle_id = ? AND status = 'active' ORDER BY due_date ASC")
    .all(vehicleId)
    .map(enrichReminder);
}

function getReminders(vehicleId) {
  return db.prepare("SELECT * FROM reminders WHERE vehicle_id = ? ORDER BY due_date ASC")
    .all(vehicleId)
    .map(enrichReminder);
}

function getUpcomingReminders(vehicleId, days = 30) {
  const futureDate = new Date();
  futureDate.setDate(futureDate.getDate() + days);
  const futureDateStr = futureDate.toISOString().slice(0, 10);
  
  return db.prepare("SELECT * FROM reminders WHERE vehicle_id = ? AND status = 'active' AND due_date <= ? ORDER BY due_date ASC")
    .all(vehicleId, futureDateStr)
    .map(enrichReminder);
}

module.exports = {
  syncReminders,
  createRemindersForVehicle,
  checkAndUpdateReminders,
  getReminders,
  getActiveReminders,
  getUpcomingReminders,
  dismissReminder,
  completeReminder
};