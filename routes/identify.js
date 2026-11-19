// routes/identify.js — Endpoints for vehicle photo detection & odometer scanning
const express = require('express');
const multer = require('multer');
const { identifyVehiclePhoto, readOdometerPhoto } = require('../services/vehicleVision');
const { findCatalogMatch } = require('../db/catalog');

const router = express.Router();

// Multer memory storage (Max 8 MB, jpeg/png/webp only)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }, // 8 MB
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid image format. Allowed formats: JPEG, PNG, WEBP.'));
    }
  }
});

// Simple in-memory sliding window rate limiter (10 requests per hour per IP/user)
const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const RATE_LIMIT_MAX = 10;

function checkRateLimit(req, res, next) {
  const clientKey = req.ip || req.headers['x-forwarded-for'] || 'anonymous';
  const now = Date.now();
  
  let records = rateLimitMap.get(clientKey) || [];
  // Retain only requests within current window
  records = records.filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS);

  if (records.length >= RATE_LIMIT_MAX) {
    return res.status(429).json({
      detected: false,
      error: 'Rate limit exceeded (maximum 10 vehicle photo requests per hour). Please enter vehicle details manually or try again later.'
    });
  }

  records.push(now);
  rateLimitMap.set(clientKey, records);
  next();
}

/**
 * POST /api/vehicles/identify
 * Multipart photo upload ("photo")
 */
router.post('/identify', checkRateLimit, (req, res, next) => {
  upload.single('photo')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ detected: false, error: 'Photo exceeds maximum allowed size of 8 MB.' });
      }
      return res.status(400).json({ detected: false, error: `Upload error: ${err.message}` });
    } else if (err) {
      return res.status(400).json({ detected: false, error: err.message });
    }
    next();
  });
}, async (req, res) => {
  if (!req.file || !req.file.buffer) {
    return res.status(400).json({ detected: false, error: 'No photo provided. Please select or capture an image.' });
  }

  try {
    const visionResult = await identifyVehiclePhoto(req.file.buffer);

    if (!visionResult || !visionResult.detected || !visionResult.brand) {
      return res.json({
        detected: false,
        confidence: visionResult?.confidence || 0,
        is_vehicle: visionResult?.is_vehicle ?? false,
        message: visionResult?.error || "Couldn't identify this vehicle. Please enter details manually."
      });
    }

    // Enrich primary detection from local vehicle_catalog database
    const catalogSpec = findCatalogMatch(visionResult.brand, visionResult.model);

    // Enrich any alternative candidates from local vehicle_catalog
    const enrichedAlternatives = (visionResult.alternatives || []).map(alt => {
      const match = findCatalogMatch(alt.brand, alt.model);
      return {
        brand: alt.brand,
        model: alt.model,
        confidence: alt.confidence,
        spec: match || null
      };
    });

    const responsePayload = {
      detected: true,
      confidence: visionResult.confidence,
      category: catalogSpec?.category || visionResult.category || 'car',
      brand: catalogSpec?.brand || visionResult.brand,
      model: catalogSpec?.model || visionResult.model,
      year_from: catalogSpec?.year_from || visionResult.year_from || null,
      year_to: catalogSpec?.year_to || visionResult.year_to || null,
      fuel_hint: visionResult.fuel_hint || null,
      fuel_options: catalogSpec?.fuel_options || (visionResult.fuel_hint ? [visionResult.fuel_hint] : ['petrol']),
      service_interval_km: catalogSpec?.service_interval_km || 10000,
      cost_category: catalogSpec?.cost_category || 'car',
      spec: catalogSpec,
      alternatives: enrichedAlternatives,
      cached: Boolean(visionResult.cached)
    };

    res.json(responsePayload);
  } catch (err) {
    console.error('Error in /api/vehicles/identify:', err);
    res.status(500).json({
      detected: false,
      error: 'Identification service temporarily unavailable. Please enter vehicle details manually.'
    });
  }
});

/**
 * POST /api/vehicles/read-odometer
 * Stretch goal: Read odometer numbers from photo
 */
router.post('/read-odometer', checkRateLimit, (req, res, next) => {
  upload.single('odometer_photo')(req, res, (err) => {
    if (err) return res.status(400).json({ detected: false, error: err.message });
    next();
  });
}, async (req, res) => {
  if (!req.file || !req.file.buffer) {
    return res.status(400).json({ detected: false, error: 'No odometer photo provided.' });
  }

  try {
    const odoResult = await readOdometerPhoto(req.file.buffer);
    res.json(odoResult);
  } catch (err) {
    console.error('Error in /api/vehicles/read-odometer:', err);
    res.status(500).json({ detected: false, error: 'Odometer scan failed. Please type reading manually.' });
  }
});

module.exports = router;
