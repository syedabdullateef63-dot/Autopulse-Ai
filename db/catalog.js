// db/catalog.js — Vehicle catalog database access and fuzzy matching
const db = require('../db');

function initCatalogTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vehicle_catalog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('car', 'bike', 'scooter', 'other')),
      year_from INTEGER,
      year_to INTEGER,
      fuel_options TEXT NOT NULL, -- JSON array of strings: e.g. ["petrol", "diesel"]
      service_interval_km INTEGER DEFAULT 10000,
      service_interval_months INTEGER DEFAULT 12,
      cost_category TEXT DEFAULT 'car' -- 'car' | 'two-wheeler' | 'luxury'
    );

    CREATE TABLE IF NOT EXISTS vision_cache (
      image_hash TEXT PRIMARY KEY,
      result_json TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Safe migration for vehicles table: check column existence first
  try {
    const cols = db.prepare("PRAGMA table_info(vehicles)").all().map(c => c.name);
    if (!cols.includes('detection_source')) {
      db.exec("ALTER TABLE vehicles ADD COLUMN detection_source TEXT DEFAULT 'manual';");
    }
    if (!cols.includes('detection_confidence')) {
      db.exec("ALTER TABLE vehicles ADD COLUMN detection_confidence REAL;");
    }
  } catch (err) {
    console.error('Error applying vehicles migration:', err.message);
  }
}

// Normalize a search string for fuzzy comparison
function normalizeStr(str) {
  if (!str) return '';
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Finds a matching catalog item for a given brand and model.
 * 1. Exact case-insensitive brand & model match
 * 2. Model exact match with brand contained
 * 3. Fuzzy substring / token overlap match
 */
function findCatalogMatch(brand, model) {
  if (!model) return null;
  const cleanBrand = (brand || '').trim();
  const cleanModel = model.trim();

  // 1. Exact match
  if (cleanBrand) {
    const exact = db.prepare(`
      SELECT * FROM vehicle_catalog 
      WHERE LOWER(brand) = LOWER(?) AND LOWER(model) = LOWER(?)
      LIMIT 1
    `).get(cleanBrand, cleanModel);
    if (exact) return formatCatalogRow(exact);
  }

  // 2. Model match regardless of exact brand casing or minor brand discrepancy
  const modelMatch = db.prepare(`
    SELECT * FROM vehicle_catalog 
    WHERE LOWER(model) = LOWER(?)
    LIMIT 1
  `).get(cleanModel);
  if (modelMatch) return formatCatalogRow(modelMatch);

  // 3. Normalized fuzzy token search across all catalog entries
  const allEntries = db.prepare('SELECT * FROM vehicle_catalog').all();
  const normTargetBrand = normalizeStr(cleanBrand);
  const normTargetModel = normalizeStr(cleanModel);
  const normTargetCombined = normalizeStr(`${cleanBrand} ${cleanModel}`);

  let bestEntry = null;
  let highestScore = 0;

  for (const entry of allEntries) {
    const normEntryBrand = normalizeStr(entry.brand);
    const normEntryModel = normalizeStr(entry.model);
    const normEntryCombined = normalizeStr(`${entry.brand} ${entry.model}`);

    let score = 0;
    if (normTargetCombined === normEntryCombined) {
      score = 100;
    } else if (normTargetModel === normEntryModel) {
      score = 80;
    } else if (normEntryCombined.includes(normTargetModel) || normTargetModel.includes(normEntryModel)) {
      score = 60;
    } else if (normTargetCombined.includes(normEntryModel)) {
      score = 50;
    }

    if (normTargetBrand && normEntryBrand === normTargetBrand) {
      score += 20;
    }

    if (score > highestScore) {
      highestScore = score;
      bestEntry = entry;
    }
  }

  if (highestScore >= 50 && bestEntry) {
    return formatCatalogRow(bestEntry);
  }

  return null;
}

function formatCatalogRow(row) {
  if (!row) return null;
  let fuelOptions = ['petrol'];
  try {
    fuelOptions = JSON.parse(row.fuel_options);
  } catch (e) {
    fuelOptions = [row.fuel_options];
  }

  return {
    id: row.id,
    brand: row.brand,
    model: row.model,
    category: row.category,
    year_from: row.year_from,
    year_to: row.year_to,
    fuel_options: fuelOptions,
    service_interval_km: row.service_interval_km,
    service_interval_months: row.service_interval_months,
    cost_category: row.cost_category
  };
}

function getAllCatalog() {
  return db.prepare('SELECT * FROM vehicle_catalog ORDER BY brand, model').all().map(formatCatalogRow);
}

module.exports = {
  initCatalogTable,
  findCatalogMatch,
  getAllCatalog
};
