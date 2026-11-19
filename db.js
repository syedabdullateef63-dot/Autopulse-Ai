// db.js — opens the SQLite file and creates tables if they don't exist.
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('vehicle-health.db');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  year INTEGER NOT NULL,
  fuel_type TEXT NOT NULL CHECK (fuel_type IN ('petrol','diesel','cng','ev')),
  current_mileage INTEGER NOT NULL DEFAULT 0,
  image_url TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS mileage_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  mileage INTEGER NOT NULL,
  logged_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS service_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  date TEXT NOT NULL,
  mileage INTEGER NOT NULL,
  cost INTEGER,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS symptom_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  raw_text TEXT NOT NULL,
  extracted_symptoms TEXT, -- JSON array
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS diagnoses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id INTEGER NOT NULL REFERENCES symptom_reports(id) ON DELETE CASCADE,
  cause TEXT NOT NULL,
  component TEXT NOT NULL,
  confidence REAL NOT NULL,
  urgency TEXT NOT NULL CHECK (urgency IN ('Low','Medium','High')),
  cost_min INTEGER,
  cost_max INTEGER,
  action TEXT,
  explanation TEXT
);

CREATE TABLE IF NOT EXISTS health_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  breakdown TEXT NOT NULL, -- JSON
  computed_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  due_mileage INTEGER,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','snoozed','completed')),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS maintenance_rules (
  component TEXT NOT NULL,
  fuel_type TEXT NOT NULL,
  interval_km INTEGER NOT NULL,
  interval_months INTEGER NOT NULL,
  PRIMARY KEY (component, fuel_type)
);

CREATE TABLE IF NOT EXISTS cost_table (
  component TEXT NOT NULL,
  vehicle_category TEXT NOT NULL, -- 'car', 'two-wheeler'
  cost_min INTEGER NOT NULL,
  cost_max INTEGER NOT NULL,
  PRIMARY KEY (component, vehicle_category)
);

CREATE TABLE IF NOT EXISTS symptom_kb (
  symptom TEXT NOT NULL,
  cause TEXT NOT NULL,
  component TEXT NOT NULL,
  severity_weight REAL NOT NULL,
  PRIMARY KEY (symptom, cause)
);
`);

try {
  db.exec('ALTER TABLE diagnoses ADD COLUMN action TEXT;');
} catch (e) {
  // column already exists
}

try {
  db.exec('ALTER TABLE vehicles ADD COLUMN image_url TEXT;');
} catch (e) {
  // column already exists
}

try {
  db.exec('ALTER TABLE vehicles ADD COLUMN is_custom INTEGER DEFAULT 0;');
} catch (e) {
  // column already exists
}

try {
  db.exec('ALTER TABLE reminders ADD COLUMN snoozed_until TEXT;');
} catch (e) {
  // column already exists
}


try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vehicle_image_cache (
      query TEXT PRIMARY KEY,
      image_url TEXT NOT NULL,
      title TEXT,
      source TEXT DEFAULT 'wikimedia',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
} catch (e) {}

// Clean up any historical empty or duplicate symptom reports in the database
try {
  const emptyReports = db.prepare("SELECT id FROM symptom_reports WHERE extracted_symptoms = '[]' OR extracted_symptoms IS NULL").all();
  for (const r of emptyReports) {
    db.prepare('DELETE FROM diagnoses WHERE report_id = ?').run(r.id);
    db.prepare('DELETE FROM symptom_reports WHERE id = ?').run(r.id);
  }
  
  const allReports = db.prepare("SELECT id, vehicle_id, raw_text, extracted_symptoms, created_at FROM symptom_reports ORDER BY created_at DESC").all();
  const seen = new Set();
  for (const r of allReports) {
    try {
      const syms = JSON.parse(r.extracted_symptoms || '[]');
      const key = `${r.vehicle_id}:${syms.sort().join('|')}`;
      if (seen.has(key)) {
        db.prepare('DELETE FROM diagnoses WHERE report_id = ?').run(r.id);
        db.prepare('DELETE FROM symptom_reports WHERE id = ?').run(r.id);
      } else {
        seen.add(key);
      }
    } catch (e) {}
  }
} catch (e) {
  // silent
}

// Safe migration: ensure score in health_scores is nullable for vehicles with insufficient data
try {
  const tableInfo = db.prepare('PRAGMA table_info(health_scores)').all();
  const scoreCol = tableInfo.find(c => c.name === 'score');
  if (scoreCol && scoreCol.notnull === 1) {
    db.exec(`
      CREATE TABLE health_scores_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
        score INTEGER,
        breakdown TEXT NOT NULL,
        computed_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO health_scores_v2 (id, vehicle_id, score, breakdown, computed_at)
        SELECT id, vehicle_id, score, breakdown, computed_at FROM health_scores;
      DROP TABLE health_scores;
      ALTER TABLE health_scores_v2 RENAME TO health_scores;
    `);
  }
} catch (e) {
  console.warn('health_scores migration notice:', e.message);
}

// Maintenance intervals and rules per fuel type (ICE vs EV)
try {
  // Remove non-applicable legacy rules for EV
  db.prepare("DELETE FROM maintenance_rules WHERE fuel_type = 'ev' AND (component = 'oil_change' OR component = 'spark_plugs' OR (interval_km = 0 AND interval_months = 0))").run();

  const insertRule = db.prepare('INSERT OR REPLACE INTO maintenance_rules (component, fuel_type, interval_km, interval_months) VALUES (?, ?, ?, ?)');
  const standardRules = [
    // Oil change: petrol, diesel, cng (NEVER ev)
    ['oil_change', 'petrol', 10000, 12],
    ['oil_change', 'diesel', 10000, 12],
    ['oil_change', 'cng', 10000, 12],

    // Tyre rotation: all vehicles
    ['tyre_rotation', 'petrol', 10000, 12],
    ['tyre_rotation', 'diesel', 10000, 12],
    ['tyre_rotation', 'cng', 10000, 12],
    ['tyre_rotation', 'ev', 10000, 12],

    // Cabin / air filter:
    ['filter_change', 'petrol', 10000, 12],
    ['filter_change', 'diesel', 10000, 12],
    ['filter_change', 'cng', 10000, 12],
    ['filter_change', 'ev', 15000, 12],

    // Brake inspection:
    ['brake_inspection', 'petrol', 10000, 6],
    ['brake_inspection', 'diesel', 10000, 6],
    ['brake_inspection', 'cng', 10000, 6],
    ['brake_inspection', 'ev', 10000, 12],

    // 12V Auxiliary Battery:
    ['battery_check', 'petrol', 10000, 6],
    ['battery_check', 'diesel', 10000, 6],
    ['battery_check', 'cng', 10000, 6],
    ['battery_check', 'ev', 10000, 12],

    // Coolant (Radiator on ICE, Thermal management on EV):
    ['coolant_check', 'petrol', 40000, 24],
    ['coolant_check', 'diesel', 40000, 24],
    ['coolant_check', 'cng', 40000, 24],
    ['coolant_check', 'ev', 50000, 36],

    // Spark plugs (petrol/cng only):
    ['spark_plugs', 'petrol', 30000, 36],
    ['spark_plugs', 'cng', 30000, 36],

    // EV-specific maintenance routines:
    ['traction_battery_check', 'ev', 20000, 24],
    ['motor_inspection', 'ev', 40000, 36],
    ['charging_port_check', 'ev', 20000, 24],
    ['suspension_check', 'ev', 20000, 24]
  ];
  for (const r of standardRules) {
    insertRule.run(...r);
  }

  // Cost table entries for EV maintenance
  const insertCost = db.prepare('INSERT OR REPLACE INTO cost_table (component, vehicle_category, cost_min, cost_max) VALUES (?, ?, ?, ?)');
  const evCosts = [
    ['traction_battery_check', 'car', 1200, 3000],
    ['motor_inspection', 'car', 1500, 3500],
    ['charging_port_check', 'car', 800, 2000],
    ['suspension_check', 'car', 600, 1800],
    ['ac_heat_pump', 'car', 1500, 4500],
    ['battery_coolant', 'car', 1500, 3500]
  ];
  for (const c of evCosts) {
    insertCost.run(...c);
  }
} catch (e) {
  // silent
}

module.exports = db;

