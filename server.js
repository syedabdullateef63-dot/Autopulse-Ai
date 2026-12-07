// server.js — Express app: vehicles, mileage, service history, health, predictions, symptoms, reminders.
try { require('dotenv').config(); } catch (e) {}
const express = require('express');
const db = require('./db');
const { initCatalogTable } = require('./db/catalog');
initCatalogTable();

const { calculateHealthScore, saveHealthScore, getDataCompleteness } = require('./services/healthScore');
const { predictMaintenance, normalizeServiceType } = require('./services/predictiveMaintenance');
const { checkMileageSanity } = require('./services/maintenanceUtils');
const { processSymptomReport } = require('./services/symptomAnalysis');
const { createRemindersForVehicle, checkAndUpdateReminders, getActiveReminders, dismissReminder, completeReminder } = require('./services/reminders');
const { validateVehicleCatalog, CATALOG, normalizeWords, formatComponentName } = require('./services/vehicleCatalog');
const identifyRouter = require('./routes/identify');
const authRouter = require('./routes/auth');
const { initAuthSchema, requireAuth } = require('./services/auth');
initAuthSchema();

const app = express();
app.use(express.json());
app.use(express.static('public'));
app.use('/api', authRouter);          // /api/auth/* and /api/profile (public: register, login; others protect themselves)
app.use('/api', requireAuth);         // everything below this line needs a logged-in user
app.use('/api/vehicles', identifyRouter);

const FUELS = ['petrol', 'diesel', 'cng', 'ev'];
const SERVICE_TYPES = [
  'general service',
  'oil change',
  'brake inspection',
  'brake replacement',
  'battery check',
  'battery replacement',
  'tyre rotation',
  'tyre change',
  'filter change',
  'coolant check',
  'spark plugs',
  'major repair'
];

const bad = (res, msg) => res.status(400).json({ error: msg });
const isInt = (n) => Number.isInteger(n) && n >= 0;
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

function getVehicle(req, res) {
  // Ownership: a vehicle is only visible to the user who added it.
  const v = db.prepare('SELECT * FROM vehicles WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!v) res.status(404).json({ error: 'Vehicle not found' });
  return v;
}

// ---------- Auth & profile: see routes/auth.js and services/auth.js ----------

// ---------- Vehicle Photo Intelligence (Wikimedia / Wikipedia Automotive Engine) ----------
async function fetchWikiImage(brand, model) {
  const cleanBrand = (brand || '').trim();
  const cleanModel = (model || '').trim();
  if (!cleanBrand && !cleanModel) return null;
  const cacheKey = `${cleanBrand} ${cleanModel}`.toLowerCase().replace(/\s+/g, ' ').trim();

  // 1. Check local SQLite cache first (instant zero-latency lookup)
  try {
    const cached = db.prepare('SELECT image_url FROM vehicle_image_cache WHERE query = ?').get(cacheKey);
    if (cached?.image_url) {
      return cached.image_url;
    }
  } catch (err) {
    console.error('Image cache lookup error:', err.message);
  }

  // 2. Query Wikipedia Pageimages API
  const queries = [
    `${cleanBrand} ${cleanModel}`,
    cleanModel
  ];

  const brandLower = cleanBrand.toLowerCase();
  const modelLower = cleanModel.toLowerCase();
  const tokens = modelLower.split(/[\s-]+/).filter(t => t.length > 0);

  let bestMatch = null;

  for (const q of queries) {
    if (!q || q.length < 2) continue;
    try {
      const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages&piprop=thumbnail|original&pithumbsize=1000&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=10`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'VehicleHealthApp/1.0 (Automotive Diagnostics; contact@vehiclehealth.local)'
        },
        signal: AbortSignal.timeout(3500)
      });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('json')) continue;
      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {});

      const scored = [];
      for (const p of pages) {
        const thumb = p.thumbnail?.source || p.original?.source;
        if (!thumb) continue;
        const thumbLower = thumb.toLowerCase();
        if (thumbLower.includes('.svg') || thumbLower.includes('logo') || thumbLower.includes('icon')) continue;

        let score = 0;
        const titleLower = (p.title || '').toLowerCase();

        // Discard non-vehicle articles
        if (titleLower.startsWith('list of') || titleLower.includes('motorcycle and scooter') || titleLower.includes('manufacturing plant') || titleLower.includes('division')) {
          score -= 50;
        }

        if (titleLower === cacheKey) score += 100;
        if (titleLower.includes(cacheKey)) score += 60;
        if (titleLower.includes(modelLower)) score += 50;

        for (const t of tokens) {
          if (titleLower.includes(t)) {
            score += (t.length >= 4 ? 25 : 5);
          }
        }

        if (titleLower.includes(brandLower)) score += 10;

        if (score > 0) {
          scored.push({ title: p.title, thumb, score });
        }
      }

      scored.sort((a, b) => b.score - a.score);
      if (scored.length && scored[0].score > 0) {
        bestMatch = scored[0];
        break;
      }
    } catch (e) {
      // ignore timeout and try next query
    }
  }

  // 3. Cache result in SQLite and return
  if (bestMatch?.thumb) {
    try {
      db.prepare('INSERT OR REPLACE INTO vehicle_image_cache (query, image_url, title, source) VALUES (?, ?, ?, ?)')
        .run(cacheKey, bestMatch.thumb, bestMatch.title, 'wikimedia');
    } catch (err) {
      console.error('Image cache save error:', err.message);
    }
    return bestMatch.thumb;
  }

  return null;
}

// ---------- Vehicles ----------
app.get('/api/vehicles', (req, res) => {
  res.json(db.prepare('SELECT * FROM vehicles WHERE user_id = ? ORDER BY id').all(req.user.id));
});

app.get('/api/vehicle-image', async (req, res) => {
  const brand = (req.query.brand || '').trim();
  const model = (req.query.model || '').trim();
  if (!brand && !model) return res.json({ url: null, found: false });
  try {
    const url = await fetchWikiImage(brand, model);
    res.json({ url, found: !!url });
  } catch (err) {
    res.json({ url: null, found: false, error: err.message });
  }
});

app.get('/api/vehicle-catalog', (req, res) => {
  res.json(CATALOG);
});

function validateVehicle(b) {
  if (!b.brand?.trim() || !b.model?.trim()) return 'Brand and model are required';
  if (b.brand.trim().length > 100 || b.model.trim().length > 100) return 'Brand and model must be under 100 characters';
  const thisYear = new Date().getFullYear();
  const yearNum = Number(b.year);
  if (!Number.isInteger(yearNum) || yearNum < 1980 || yearNum > thisYear + 1) return 'Enter a valid year';
  b.year = yearNum;
  if (!FUELS.includes(b.fuel_type)) return 'Fuel type must be petrol, diesel, cng or ev';
  const mileageNum = Number(b.current_mileage);
  if (!isInt(mileageNum)) return 'Mileage must be a whole number, 0 or more';
  b.current_mileage = mileageNum;
  if (b.current_mileage > 2000000) return 'Mileage cannot exceed 2,000,000 km';

  const sanityWarning = checkMileageSanity(b.year, b.current_mileage);
  b._mileageWarning = sanityWarning;

  const isCustom = !!(b.is_custom || b.isCustom || b.custom);
  const cat = validateVehicleCatalog(b.brand, b.model, b.year, b.fuel_type, isCustom);
  if (!cat.valid) {
    return cat.error;
  }
  if (cat.normalizedBrand) b.brand = cat.normalizedBrand;
  if (cat.normalizedModel) b.model = cat.normalizedModel;

  return null;
}

app.post('/api/vehicles', async (req, res) => {
  const b = req.body;
  const err = validateVehicle(b);
  if (err) return bad(res, err);
  
  const dup = db.prepare('SELECT id FROM vehicles WHERE LOWER(TRIM(brand)) = LOWER(?) AND LOWER(TRIM(model)) = LOWER(?) AND year = ? AND fuel_type = ? AND current_mileage = ? AND user_id = ?')
    .get(b.brand.trim(), b.model.trim(), b.year, b.fuel_type, b.current_mileage, req.user.id);
  if (dup) return bad(res, `An identical vehicle (${b.brand.trim()} ${b.model.trim()}, ${b.year}, ${b.fuel_type} at ${b.current_mileage} km) is already registered`);

  let imageUrl = (typeof b.image_url === 'string' && b.image_url.trim()) ? b.image_url.trim() : null;
  if (!imageUrl) {
    try {
      imageUrl = null; // built-in vector illustrations are used instead of web photos
    } catch (e) {}
  }

  const isCustomVal = (b.is_custom || b.isCustom || b.custom) ? 1 : 0;
  const detectionSource = b.detection_source === 'photo' ? 'photo' : 'manual';
  const detectionConf = b.detection_confidence != null ? Number(b.detection_confidence) : null;
  const info = db.prepare('INSERT INTO vehicles (user_id, brand, model, year, fuel_type, current_mileage, image_url, is_custom, detection_source, detection_confidence) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(req.user.id, b.brand.trim(), b.model.trim(), b.year, b.fuel_type, b.current_mileage, imageUrl, isCustomVal, detectionSource, detectionConf);
  db.prepare('INSERT INTO mileage_logs (vehicle_id, mileage) VALUES (?,?)').run(info.lastInsertRowid, b.current_mileage);
  
  const health = calculateHealthScore(info.lastInsertRowid);
  saveHealthScore(info.lastInsertRowid, health);
  await createRemindersForVehicle(info.lastInsertRowid);
  
  const created = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ ...created, mileage_warning: b._mileageWarning || null });
});

app.put('/api/vehicles/:id', async (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  const b = { ...v, ...req.body };
  const err = validateVehicle(b);
  if (err) return bad(res, err);
  
  let imageUrl = (typeof b.image_url === 'string') ? (b.image_url.trim() || null) : (b.image_url === null ? null : v.image_url);
  if (!imageUrl && (b.brand !== v.brand || b.model !== v.model || !v.image_url)) {
    try {
      imageUrl = null; // built-in vector illustrations are used instead of web photos
    } catch (e) {}
  }

  const isCustomVal = (b.is_custom !== undefined) ? (b.is_custom ? 1 : 0) : (v.is_custom || 0);
  const detectionSource = b.detection_source !== undefined ? b.detection_source : (v.detection_source || 'manual');
  const detectionConf = b.detection_confidence !== undefined ? b.detection_confidence : (v.detection_confidence || null);
  db.prepare('UPDATE vehicles SET brand=?, model=?, year=?, fuel_type=?, current_mileage=?, image_url=?, is_custom=?, detection_source=?, detection_confidence=?, updated_at=CURRENT_TIMESTAMP WHERE id=?')
    .run(b.brand.trim(), b.model.trim(), b.year, b.fuel_type, b.current_mileage, imageUrl, isCustomVal, detectionSource, detectionConf, v.id);
  if (b.current_mileage !== v.current_mileage) {
    db.prepare('INSERT INTO mileage_logs (vehicle_id, mileage) VALUES (?,?)').run(v.id, b.current_mileage);
  }
  const health = calculateHealthScore(v.id);
  saveHealthScore(v.id, health);
  await checkAndUpdateReminders(v.id);
  const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(v.id);
  res.json({ ...updated, mileage_warning: b._mileageWarning || null });
});


app.delete('/api/vehicles/:id', (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  try {
    db.prepare('DELETE FROM reminders WHERE vehicle_id = ?').run(v.id);
    db.prepare('DELETE FROM health_scores WHERE vehicle_id = ?').run(v.id);
    db.prepare('DELETE FROM diagnoses WHERE report_id IN (SELECT id FROM symptom_reports WHERE vehicle_id = ?)').run(v.id);
    db.prepare('DELETE FROM symptom_reports WHERE vehicle_id = ?').run(v.id);
    db.prepare('DELETE FROM service_records WHERE vehicle_id = ?').run(v.id);
    db.prepare('DELETE FROM mileage_logs WHERE vehicle_id = ?').run(v.id);
    db.prepare('DELETE FROM vehicles WHERE id = ?').run(v.id);
    res.status(204).end();
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete vehicle: ' + err.message });
  }
});

// ---------- Mileage ----------
app.post('/api/vehicles/:id/mileage', async (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  const m = req.body.mileage;
  if (!isInt(m)) return bad(res, 'Mileage must be a whole number');
  if (m > 2000000) return bad(res, 'Mileage cannot exceed 2,000,000 km');
  if (m < v.current_mileage) return bad(res, `Mileage can't be lower than the last reading (${v.current_mileage} km)`);
  if (m !== v.current_mileage) {
    db.prepare('INSERT INTO mileage_logs (vehicle_id, mileage) VALUES (?,?)').run(v.id, m);
    db.prepare('UPDATE vehicles SET current_mileage=?, updated_at=CURRENT_TIMESTAMP WHERE id=?').run(m, v.id);
  }
  const health = calculateHealthScore(v.id);
  saveHealthScore(v.id, health);
  await checkAndUpdateReminders(v.id);
  res.json(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(v.id));
});

// ---------- Service history ----------
function validateService(b, vehicle) {
  const norm = normalizeServiceType(b.type);
  const validNorms = SERVICE_TYPES.map(t => normalizeServiceType(t));
  if (!SERVICE_TYPES.includes(b.type) && !validNorms.includes(norm)) return 'Pick a valid service type';
  if (!isDate(b.date)) return 'Enter a valid date';
  if (b.date > new Date().toISOString().slice(0, 10)) return "Date can't be in the future";
  if (!isInt(b.mileage)) return 'Mileage must be a whole number';
  if (b.mileage > vehicle.current_mileage) return `Service mileage can't exceed the vehicle's current mileage (${vehicle.current_mileage} km). Update mileage first.`;
  if (b.cost != null && b.cost !== '' && !isInt(b.cost)) return 'Cost must be a whole number';
  if (b.notes && b.notes.length > 500) return 'Notes must be under 500 characters';
  return null;
}

app.get('/api/vehicles/:id/services', (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  res.json(db.prepare('SELECT * FROM service_records WHERE vehicle_id=? ORDER BY date DESC, id DESC').all(v.id));
});

app.post('/api/vehicles/:id/services', async (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  const b = req.body;
  const err = validateService(b, v);
  if (err) return bad(res, err);
  
  const dup = db.prepare('SELECT id FROM service_records WHERE vehicle_id = ? AND type = ? AND date = ? AND mileage = ?')
    .get(v.id, b.type, b.date, b.mileage);
  if (dup) return bad(res, `A service record with type "${b.type}" on ${b.date} at ${b.mileage} km already exists`);

  const info = db.prepare('INSERT INTO service_records (vehicle_id, type, date, mileage, cost, notes) VALUES (?,?,?,?,?,?)')
    .run(v.id, b.type, b.date, b.mileage, b.cost === '' ? null : b.cost ?? null, b.notes || null);
  
  const health = calculateHealthScore(v.id);
  saveHealthScore(v.id, health);
  await checkAndUpdateReminders(v.id);
  
  res.status(201).json(db.prepare('SELECT * FROM service_records WHERE id=?').get(info.lastInsertRowid));
});

app.put('/api/vehicles/:id/services/:sid', async (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  const s = db.prepare('SELECT * FROM service_records WHERE id=? AND vehicle_id=?').get(req.params.sid, v.id);
  if (!s) return res.status(404).json({ error: 'Service record not found' });
  const b = { ...s, ...req.body };
  const err = validateService(b, v);
  if (err) return bad(res, err);
  
  const dup = db.prepare('SELECT id FROM service_records WHERE vehicle_id = ? AND type = ? AND date = ? AND mileage = ? AND id != ?')
    .get(v.id, b.type, b.date, b.mileage, s.id);
  if (dup) return bad(res, `A service record with type "${b.type}" on ${b.date} at ${b.mileage} km already exists`);

  db.prepare('UPDATE service_records SET type=?, date=?, mileage=?, cost=?, notes=? WHERE id=?')
    .run(b.type, b.date, b.mileage, b.cost === '' ? null : b.cost ?? null, b.notes || null, s.id);
  
  const health = calculateHealthScore(v.id);
  saveHealthScore(v.id, health);
  await checkAndUpdateReminders(v.id);
  
  res.json(db.prepare('SELECT * FROM service_records WHERE id=?').get(s.id));
});

app.delete('/api/vehicles/:id/services/:sid', async (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  const r = db.prepare('DELETE FROM service_records WHERE id=? AND vehicle_id=?').run(req.params.sid, v.id);
  if (!r.changes) return res.status(404).json({ error: 'Service record not found' });
  
  const health = calculateHealthScore(v.id);
  saveHealthScore(v.id, health);
  await checkAndUpdateReminders(v.id);
  
  res.status(204).end();
});

app.get('/api/service-types', (req, res) => res.json(SERVICE_TYPES));

// ---------- Symptoms ----------
app.get('/api/vehicles/:id/symptoms', (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  const rawList = db.prepare('SELECT * FROM symptom_reports WHERE vehicle_id=? ORDER BY created_at DESC LIMIT 25').all(v.id);
  const seen = new Set();
  const list = [];
  for (const s of rawList) {
    try {
      const parsed = JSON.parse(s.extracted_symptoms || '[]');
      if (!parsed.length) continue;
      const key = parsed.sort().join('|');
      if (!seen.has(key)) {
        seen.add(key);
        list.push(s);
      }
    } catch (e) {
      const key = s.raw_text.toLowerCase().trim();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(s);
      }
    }
    if (list.length >= 10) break;
  }
  res.json(list);
});

app.post('/api/vehicles/:id/symptoms', async (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  const { text } = req.body;
  if (!text?.trim()) return bad(res, 'Symptom text is required');
  try {
    const result = await processSymptomReport(v.id, text.trim());
    const health = calculateHealthScore(v.id);
    saveHealthScore(v.id, health);
    await checkAndUpdateReminders(v.id);
    res.json(result);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Symptom analysis failed' });
  }
});

// ---------- Health Score ----------
app.get('/api/vehicles/:id/health', (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  try {
    const result = calculateHealthScore(v.id);
    saveHealthScore(v.id, result);
    res.json(result);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Health score calculation failed' });
  }
});

// ---------- Predictions ----------
app.get('/api/vehicles/:id/predictions', async (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  try {
    const predictions = await predictMaintenance(v.id);
    res.json(predictions);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Prediction failed' });
  }
});

// ---------- Full Report ----------
const reportHandler = async (req, res) => {
  const v = getVehicle(req, res); if (!v) return;
  try {
    const completeness = getDataCompleteness(v.id);
    
    // Rule 5: If completeness is "none", show "Report not available yet" state with missing checklist
    if (completeness.overall === 'none') {
      return res.json({
        reportAvailable: false,
        completeness,
        vehicle: {
          ...v,
          brand: normalizeWords(v.brand),
          model: normalizeWords(v.model)
        },
        missingInputs: [
          { key: 'service', title: 'Add a service record', desc: 'Log at least one historical or recent service' },
          { key: 'mileage', title: 'Log multiple odometer readings', desc: 'At least 2 readings separated by 14 days are needed for driving rate' },
          { key: 'symptoms', title: 'Record symptoms (optional)', desc: 'Report any current issues or unusual vehicle behavior' }
        ],
        generatedAt: new Date().toISOString()
      });
    }

    await checkAndUpdateReminders(v.id);
    const health = calculateHealthScore(v.id);
    saveHealthScore(v.id, health);
    const predictions = await predictMaintenance(v.id);
    const reminders = getActiveReminders(v.id);
    const services = db.prepare('SELECT * FROM service_records WHERE vehicle_id=? ORDER BY date DESC, mileage DESC LIMIT 10').all(v.id);
    const rawSymptoms = db.prepare('SELECT * FROM symptom_reports WHERE vehicle_id=? ORDER BY created_at DESC LIMIT 20').all(v.id);
    const seenSymptomKeys = new Set();
    const symptoms = [];
    for (const s of rawSymptoms) {
      try {
        const parsed = JSON.parse(s.extracted_symptoms || '[]');
        if (!parsed.length) continue;
        const key = parsed.sort().join('|');
        if (!seenSymptomKeys.has(key)) {
          seenSymptomKeys.add(key);
          symptoms.push(s);
        }
      } catch (err) {
        const key = s.raw_text.toLowerCase().trim();
        if (!seenSymptomKeys.has(key)) {
          seenSymptomKeys.add(key);
          symptoms.push(s);
        }
      }
      if (symptoms.length >= 5) break;
    }
    
    const checkCatalog = validateVehicleCatalog(v.brand, v.model, v.year, v.fuel_type, false);
    const catalogWarning = !checkCatalog.valid ? checkCatalog.error : null;

    res.json({
      reportAvailable: true,
      dataSource: 'User-entered service history and mileage',
      completeness,
      vehicle: {
        ...v,
        brand: normalizeWords(v.brand),
        model: normalizeWords(v.model)
      },
      health,
      predictions,
      reminders,
      recentServices: services,
      recentSymptoms: symptoms,
      catalogWarning,
      generatedAt: new Date().toISOString()
    });

  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Report generation failed' });
  }
};
app.get('/api/vehicles/:id/report', reportHandler);

// Downloadable PDF built from the same data as the on-screen report
app.get('/api/vehicles/:id/report.pdf', async (req, res) => {
  let payload = null, failure = null;
  const capture = { status(c) { failure = c; return capture; }, json(d) { payload = d; return capture; } };
  await reportHandler(req, capture);
  if (!payload || failure) return res.status(failure || 500).json(payload || { error: 'Report generation failed' });
  const v = payload.vehicle || {};
  const name = `AutoPulse-${String(v.brand || 'vehicle')}-${String(v.model || '')}`.replace(/[^\w]+/g, '-').replace(/-+$/, '');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${name}-report.pdf"`);
  require('./services/reportPdf').buildReportPdf(payload, res);
});

// ---------- Reminders ----------
app.get('/api/vehicles/:id/reminders', async (req, res) => {
  try {
    const v = getVehicle(req, res); if (!v) return;
    await checkAndUpdateReminders(v.id);
    const reminders = getActiveReminders(v.id);
    res.json(reminders);
  } catch (err) {
    console.error('Error fetching reminders:', err);
    res.status(500).json({ error: 'Failed to fetch reminders' });
  }
});

// A reminder can only be changed by the owner of its vehicle.
const ownsReminder = (req) => !!db.prepare(
  'SELECT 1 FROM reminders r JOIN vehicles v ON v.id = r.vehicle_id WHERE r.id = ? AND v.user_id = ?').get(req.params.id, req.user.id);

app.post('/api/reminders/:id/dismiss', (req, res) => {
  if (!ownsReminder(req)) return res.status(404).json({ error: 'Reminder not found' });
  const result = dismissReminder(req.params.id);
  res.json(result);
});

app.post('/api/reminders/:id/complete', (req, res) => {
  if (!ownsReminder(req)) return res.status(404).json({ error: 'Reminder not found' });
  const confirmed = req.body?.confirmed === true;
  const result = completeReminder(req.params.id, confirmed);
  if (result.error) {
    return res.status(400).json(result);
  }
  res.json(result);
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => console.log(`Running on http://localhost:${PORT}`));
}
module.exports = app;