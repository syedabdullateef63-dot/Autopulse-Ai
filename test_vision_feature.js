// test_vision_feature.js — Comprehensive verification of vehicle photo detection, catalog enrichment & OCR
const http = require('http');
const sharp = require('sharp');
const app = require('./server');
const db = require('./db');
const { setVisionProvider, preprocessImage, hashBuffer } = require('./services/vehicleVision');
const { findCatalogMatch } = require('./db/catalog');

const PORT = 3008;
const BASE_URL = `http://localhost:${PORT}`;

async function generateSampleImage(color = '#3b82f6', width = 400, height = 300) {
  const svg = `<svg width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="50%" fill="#ffffff" font-size="24" text-anchor="middle" dominant-baseline="middle">Test Vehicle</text></svg>`;
  return await sharp(Buffer.from(svg)).jpeg().toBuffer();
}

async function runVisionTests() {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(PORT, resolve));
  console.log(`\n===============================================================`);
  console.log(`🧪 TESTING VEHICLE PHOTO DETECTION & CATALOG ENRICHMENT SUITE`);
  console.log(`===============================================================\n`);

  let passed = 0;
  let total = 0;

  function assert(condition, message) {
    total++;
    if (!condition) {
      console.error(`❌ FAILED: ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
    passed++;
    console.log(`✔ PASSED: ${message}`);
  }

  try {
    const testImage = await generateSampleImage('#1e293b');

    // -------------------------------------------------------------------------
    // TEST 1: Database Catalog Matching & Safe Migration
    // -------------------------------------------------------------------------
    console.log('--- TEST 1: Catalog Fuzzy Matching ---');
    const cretaMatch = findCatalogMatch('Hyundai', 'Creta');
    assert(cretaMatch !== null && cretaMatch.brand === 'Hyundai' && cretaMatch.model === 'Creta', 'Found exact catalog match for Hyundai Creta');
    assert(cretaMatch.cost_category === 'car', 'Creta has cost_category "car"');

    const activaMatch = findCatalogMatch('Honda', 'Activa');
    assert(activaMatch !== null && activaMatch.category === 'scooter', 'Found catalog match for Honda Activa with category "scooter"');
    assert(activaMatch.cost_category === 'two-wheeler', 'Activa maps to "two-wheeler" cost_category');

    const fuzzyMatch = findCatalogMatch('Tata', 'nexon ev');
    assert(fuzzyMatch !== null && fuzzyMatch.model === 'Nexon', 'Fuzzy match correctly mapped "nexon ev" to "Nexon"');

    // -------------------------------------------------------------------------
    // TEST 2: High Confidence Vehicle Detection (>= 0.80)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 2: High Confidence Detection (>= 0.80) ---');
    setVisionProvider(async () => {
      return JSON.stringify({
        is_vehicle: true,
        category: 'car',
        brand: 'Hyundai',
        model: 'Creta',
        year_from: 2020,
        year_to: 2023,
        fuel_hint: 'petrol',
        confidence: 0.93,
        alternatives: [
          { brand: 'Kia', model: 'Seltos', confidence: 0.72 }
        ]
      });
    });

    const formDataHigh = new FormData();
    formDataHigh.append('photo', new Blob([testImage], { type: 'image/jpeg' }), 'creta.jpg');

    const resHigh = await fetch(`${BASE_URL}/api/vehicles/identify`, {
      method: 'POST',
      body: formDataHigh
    });
    const dataHigh = await resHigh.json();

    assert(dataHigh.detected === true, 'High confidence detection returns detected: true');
    assert(dataHigh.confidence >= 0.80, `Confidence is ${dataHigh.confidence} (>= 0.80)`);
    assert(dataHigh.brand === 'Hyundai' && dataHigh.model === 'Creta', 'Brand and model correctly identified');
    assert(dataHigh.spec !== null && dataHigh.cost_category === 'car', 'Enriched with spec and cost_category from catalog');
    assert(dataHigh.alternatives.length > 0 && dataHigh.alternatives[0].model === 'Seltos', 'Enriched alternatives included Seltos');

    // -------------------------------------------------------------------------
    // TEST 3: Caching by Image Hash
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 3: Vision Cache by Image Hash ---');
    // Change provider to throw, but since same image is sent, it should hit SQLite cache!
    setVisionProvider(async () => {
      throw new Error('Should not be called because cache should hit!');
    });

    const resCache = await fetch(`${BASE_URL}/api/vehicles/identify`, {
      method: 'POST',
      body: formDataHigh
    });
    const dataCache = await resCache.json();
    assert(dataCache.detected === true, 'Cache hit returns detected vehicle');
    assert(dataCache.cached === true, 'Result flagged as cached');

    // -------------------------------------------------------------------------
    // TEST 4: Medium Confidence Detection (0.50 - 0.80) with Alternatives
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 4: Medium Confidence Detection (0.50 - 0.80) ---');
    const imageMed = await generateSampleImage('#475569');
    setVisionProvider(async () => {
      return JSON.stringify({
        is_vehicle: true,
        category: 'car',
        brand: 'Maruti Suzuki',
        model: 'Swift',
        year_from: 2018,
        year_to: 2024,
        fuel_hint: 'petrol',
        confidence: 0.68,
        alternatives: [
          { brand: 'Maruti Suzuki', model: 'Baleno', confidence: 0.62 },
          { brand: 'Hyundai', model: 'i20', confidence: 0.58 }
        ]
      });
    });

    const formMed = new FormData();
    formMed.append('photo', new Blob([imageMed], { type: 'image/jpeg' }), 'swift.jpg');
    const resMed = await fetch(`${BASE_URL}/api/vehicles/identify`, {
      method: 'POST',
      body: formMed
    });
    const dataMed = await resMed.json();
    assert(dataMed.detected === true, 'Medium confidence returns detected: true');
    assert(dataMed.confidence >= 0.50 && dataMed.confidence < 0.80, `Confidence is ${dataMed.confidence} (0.50 - 0.80)`);
    assert(dataMed.alternatives.length >= 2, 'Returns top candidate alternatives for user selection');

    // -------------------------------------------------------------------------
    // TEST 5: Low Confidence (< 0.50) Detection
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 5: Low Confidence Detection (< 0.50) ---');
    const imageLow = await generateSampleImage('#64748b');
    setVisionProvider(async () => {
      return JSON.stringify({
        is_vehicle: true,
        category: 'car',
        brand: 'Unknown',
        model: 'Sedan',
        year_from: null,
        year_to: null,
        fuel_hint: null,
        confidence: 0.35,
        alternatives: []
      });
    });

    const formLow = new FormData();
    formLow.append('photo', new Blob([imageLow], { type: 'image/jpeg' }), 'blurry.jpg');
    const resLow = await fetch(`${BASE_URL}/api/vehicles/identify`, {
      method: 'POST',
      body: formLow
    });
    const dataLow = await resLow.json();
    assert(dataLow.confidence < 0.50, 'Low confidence detected correctly');

    // -------------------------------------------------------------------------
    // TEST 6: Non-Vehicle Image
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 6: Non-Vehicle Image Handling ---');
    const imageNonVehicle = await generateSampleImage('#ef4444');
    setVisionProvider(async () => {
      return JSON.stringify({
        is_vehicle: false,
        category: 'other',
        brand: '',
        model: '',
        confidence: 0,
        alternatives: []
      });
    });

    const formNon = new FormData();
    formNon.append('photo', new Blob([imageNonVehicle], { type: 'image/jpeg' }), 'food.jpg');
    const resNon = await fetch(`${BASE_URL}/api/vehicles/identify`, {
      method: 'POST',
      body: formNon
    });
    const dataNon = await resNon.json();
    assert(dataNon.detected === false, 'Non-vehicle returns detected: false');
    assert(dataNon.is_vehicle === false, 'is_vehicle is false');

    // -------------------------------------------------------------------------
    // TEST 7: Malformed JSON from Model
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 7: Malformed Model Response Handling ---');
    const imageMalformed = await generateSampleImage('#f59e0b');
    setVisionProvider(async () => {
      return 'Here is the vehicle: {"brand": "Honda", model: UNQUOTED_BROKEN_SYNTAX';
    });

    const formMal = new FormData();
    formMal.append('photo', new Blob([imageMalformed], { type: 'image/jpeg' }), 'broken.jpg');
    const resMal = await fetch(`${BASE_URL}/api/vehicles/identify`, {
      method: 'POST',
      body: formMal
    });
    const dataMal = await resMal.json();
    assert(dataMal.detected === false, 'Malformed model response gracefully returns detected: false');

    // -------------------------------------------------------------------------
    // TEST 8: API Failure / Missing Key
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 8: Upstream API Failure Handling ---');
    const imageErr = await generateSampleImage('#8b5cf6');
    setVisionProvider(async () => {
      throw new Error('Connection refused by upstream vision gateway');
    });

    const formErr = new FormData();
    formErr.append('photo', new Blob([imageErr], { type: 'image/jpeg' }), 'error.jpg');
    const resErr = await fetch(`${BASE_URL}/api/vehicles/identify`, {
      method: 'POST',
      body: formErr
    });
    const dataErr = await resErr.json();
    assert(dataErr.detected === false, 'Upstream failure safely handled without crashing');

    // -------------------------------------------------------------------------
    // TEST 9: Odometer OCR Endpoint (Stretch)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 9: Odometer Photo OCR ---');
    const imageOdo = await generateSampleImage('#0ea5e9');
    setVisionProvider(async () => {
      return JSON.stringify({
        is_odometer: true,
        mileage: 48500,
        unit: 'km',
        confidence: 0.95,
        reading_type: 'digital'
      });
    });

    const formOdo = new FormData();
    formOdo.append('odometer_photo', new Blob([imageOdo], { type: 'image/jpeg' }), 'odometer.jpg');
    const resOdo = await fetch(`${BASE_URL}/api/vehicles/read-odometer`, {
      method: 'POST',
      body: formOdo
    });
    const dataOdo = await resOdo.json();
    assert(dataOdo.detected === true, 'Odometer detected successfully');
    assert(dataOdo.mileage === 48500, 'Mileage number 48500 extracted');
    assert(dataOdo.confidence >= 0.9, 'High confidence odometer reading');

    // -------------------------------------------------------------------------
    // TEST 10: Vehicle Registration with detection_source & detection_confidence
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 10: Saving Vehicle with Detection Metadata ---');
    const resSave = await fetch(`${BASE_URL}/api/vehicles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: 'Hyundai',
        model: 'Creta',
        year: 2022,
        fuel_type: 'petrol',
        current_mileage: 32000,
        detection_source: 'photo',
        detection_confidence: 0.93
      })
    });
    const savedVehicle = await resSave.json();
    assert(savedVehicle.id > 0, 'Vehicle saved successfully');
    assert(savedVehicle.detection_source === 'photo', 'detection_source stored as "photo"');
    assert(savedVehicle.detection_confidence === 0.93, 'detection_confidence stored as 0.93');

    // Clean up test vehicle
    db.prepare('DELETE FROM reminders WHERE vehicle_id = ?').run(savedVehicle.id);
    db.prepare('DELETE FROM health_scores WHERE vehicle_id = ?').run(savedVehicle.id);
    db.prepare('DELETE FROM mileage_logs WHERE vehicle_id = ?').run(savedVehicle.id);
    db.prepare('DELETE FROM vehicles WHERE id = ?').run(savedVehicle.id);

    console.log(`\n===============================================================`);
    console.log(`🎉 ALL ${passed} OF ${total} VISION FEATURE TESTS PASSED!`);
    console.log(`===============================================================\n`);
  } finally {
    server.close();
  }
}

if (require.main === module) {
  runVisionTests().then(() => process.exit(0)).catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { runVisionTests };
