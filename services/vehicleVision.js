// services/vehicleVision.js — Photo identification using Sharp and Anthropic Claude Vision
const crypto = require('crypto');
const sharp = require('sharp');
const db = require('../db');
let Anthropic = null;
try {
  Anthropic = require('@anthropic-ai/sdk');
} catch (e) {
  // Graceful fallback if SDK not available
}

// In-memory or customizable provider function for easy swapping or mocking
let customVisionProvider = null;

function setVisionProvider(fn) {
  customVisionProvider = fn;
}

/**
 * Resizes an image buffer to max 1024px and converts to JPEG quality 80.
 * Memory-only, no disk storage.
 */
async function preprocessImage(imageBuffer) {
  return await sharp(imageBuffer)
    .rotate() // auto-orient based on EXIF
    .resize(640, 640, {
      fit: 'inside',
      withoutEnlargement: true
    })
    .jpeg({ quality: 75 })
    .toBuffer();
}

/**
 * Computes SHA-256 hash of a buffer.
 */
function hashBuffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Calls DeepSeek Vision API using the OpenAI-compatible endpoint.
 */
async function callDeepSeekVision(jpegBuffer, systemPrompt, userInstruction, apiKey) {
  const model = process.env.DEEPSEEK_VISION_MODEL || 'deepseek-flash';
  const base64Data = jpegBuffer.toString('base64');

  const res = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model,
      max_tokens: 1024,
      temperature: 0.1,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: [
            { type: 'text', text: userInstruction || 'Identify this vehicle and return pure JSON only.' },
            {
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${base64Data}` }
            }
          ]
        }
      ]
    })
  });

  if (res.status === 402) {
    throw new Error('DeepSeek API returned 402 Insufficient Balance. Please recharge your DeepSeek account balance at platform.deepseek.com, or enter vehicle details manually below.');
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`DeepSeek API error (${res.status}): ${errText}`);
  }

  const json = await res.json();
  return json.choices?.[0]?.message?.content || '';
}

/**
 * Calls Anthropic Vision API using Anthropic SDK.
 */
async function callAnthropicVision(jpegBuffer, systemPrompt, userInstruction, apiKey) {
  if (!Anthropic) {
    throw new Error('Anthropic SDK is not installed.');
  }

  const anthropic = new Anthropic({ apiKey });
  const base64Data = jpegBuffer.toString('base64');

  const response = await anthropic.messages.create({
    model: process.env.ANTHROPIC_VISION_MODEL || 'claude-sonnet-5-5',
    max_tokens: 1024,
    temperature: 0.1,
    system: systemPrompt,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: base64Data
            }
          },
          {
            type: 'text',
            text: userInstruction || 'Identify this vehicle and return pure JSON only.'
          }
        ]
      }
    ]
  });

  return response.content?.[0]?.text || '';
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
  'gemini-3.8-flash'
];

/**
 * Calls Google Gemini Flash Vision API with automatic retry and model failover on 503/429.
 */
async function callGeminiVision(jpegBuffer, systemPrompt, userInstruction, apiKey) {
  const preferredModel = process.env.GEMINI_VISION_MODEL || 'gemini-3.5-flash';
  const base64Data = jpegBuffer.toString('base64');
  
  // Build ordered list of models to try, placing preferredModel first
  const modelsToTry = [preferredModel, ...GEMINI_FALLBACK_MODELS.filter(m => m !== preferredModel)];
  
  let lastError = null;

  for (const model of modelsToTry) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    
    // Allow up to 2 attempts per model if 503 (high demand) or 429
    for (let attempt = 1; attempt <= 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 35000);

      try {
        const res = await fetch(url, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: `${systemPrompt}\n\n${userInstruction || 'Identify this vehicle and return pure JSON only.'}` },
                { inline_data: { mime_type: 'image/jpeg', data: base64Data } }
              ]
            }],
            generationConfig: {
              temperature: 0.1
            }
          })
        });

        if (res.ok) {
          const json = await res.json();
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            return text;
          }
        }

        const errText = await res.text().catch(() => '');
        lastError = new Error(`Google Gemini API error (${res.status}): ${errText}`);

        // If high demand (503) or rate limit (429), pause briefly before retry or next model
        if (res.status === 503 || res.status === 429) {
          console.warn(`Gemini model ${model} returned ${res.status} (attempt ${attempt}/2). Retrying or cascading...`);
          await new Promise(r => setTimeout(r, 600 * attempt));
          continue; // try 2nd attempt or fall through to next model
        }

        // If client error other than 503/429 (e.g. 400 Bad Request or 403 Invalid Key), don't loop endlessly
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          throw lastError;
        }

        break; // break to next model in list
      } catch (err) {
        lastError = err;
        if (err.name === 'AbortError') {
          console.warn(`Gemini request to ${model} timed out. Trying next fallback model...`);
          break;
        }
        if (err.message && err.message.includes('403')) {
          throw err;
        }
      } finally {
        clearTimeout(timer);
      }
    }
  }

  throw lastError || new Error('All Gemini vision models are temporarily unavailable. Please enter details manually.');
}

/**
 * Universal Vision Provider: Automatically routes to Google Gemini Flash, DeepSeek or Anthropic based on API key.
 */
async function callClaudeVision(jpegBuffer, systemPrompt, userInstruction) {
  if (customVisionProvider) {
    return await customVisionProvider(jpegBuffer, systemPrompt, userInstruction);
  }

  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const deepseekKey = (process.env.DEEPSEEK_API_KEY || '').trim();
  const anthropicKey = (process.env.ANTHROPIC_API_KEY || '').trim();

  // If Gemini key is set or key starts with AQ. or AIza
  if (geminiKey || anthropicKey.startsWith('AQ.') || anthropicKey.startsWith('AIza')) {
    const key = geminiKey || anthropicKey;
    return await callGeminiVision(jpegBuffer, systemPrompt, userInstruction, key);
  }

  // If explicit DeepSeek key or key is a 32-hex DeepSeek key
  if (deepseekKey || (anthropicKey.startsWith('sk-') && !anthropicKey.startsWith('sk-ant-'))) {
    const key = deepseekKey || anthropicKey;
    return await callDeepSeekVision(jpegBuffer, systemPrompt, userInstruction, key);
  }

  if (anthropicKey.startsWith('sk-ant-')) {
    return await callAnthropicVision(jpegBuffer, systemPrompt, userInstruction, anthropicKey);
  }

  throw new Error('No valid AI vision API key found. Please set GEMINI_API_KEY, DEEPSEEK_API_KEY, or ANTHROPIC_API_KEY in your .env file, or enter details manually below.');
}

/**
 * Parses JSON response, safely stripping markdown code fences.
 */
function parseJsonFences(rawText) {
  if (!rawText) return null;
  let cleaned = rawText.trim();
  // Strip ```json and ```
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    // Attempt to extract JSON bracketed substring if extra commentary exists
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]);
    }
    throw err;
  }
}

const VEHICLE_SYSTEM_PROMPT = `You are a vehicle identification expert. Analyze the uploaded photograph and identify the vehicle.
Respond ONLY with a valid, raw JSON object (no markdown, no code fences, no extra text) matching this schema:
{
  "is_vehicle": boolean,
  "category": "car" | "bike" | "scooter" | "other",
  "brand": string,
  "model": string,
  "year_from": integer | null,
  "year_to": integer | null,
  "fuel_hint": "petrol" | "diesel" | "cng" | "ev" | null,
  "confidence": number, // between 0.0 and 1.0
  "alternatives": [
    { "brand": string, "model": string, "confidence": number }
  ]
}

STRICT INSTRUCTIONS:
1. If the photo does not clearly depict an automotive vehicle (e.g. food, scenery, person, building, animal), set "is_vehicle": false, "confidence": 0, "brand": "", "model": "", and empty "alternatives": [].
2. Lower your confidence significantly (e.g. < 0.6) when lighting is poor, the vehicle is partially obscured, heavily customized, or from an ambiguous angle.
3. Never guess exact badges, trims, or model variants that are not distinctly visible.
4. If multiple models look similar (e.g. Swift vs Baleno, Creta vs Seltos), list the closest runner-ups in "alternatives" sorted by confidence descending.
5. "confidence" must be a float between 0.0 and 1.0.`;

/**
 * Preprocesses odometer images preserving higher resolution and sharpness for OCR digits.
 */
async function preprocessOdometerImage(imageBuffer) {
  return await sharp(imageBuffer)
    .rotate() // auto-orient based on EXIF
    .resize(1280, 1280, {
      fit: 'inside',
      withoutEnlargement: true
    })
    .sharpen({ sigma: 1.0 })
    .jpeg({ quality: 85 })
    .toBuffer();
}

/**
 * Robustly parses mileage numbers handling strings, commas, decimals, units (km/miles), etc.
 */
function parseMileage(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return !isNaN(val) && val >= 0 ? Math.round(val) : null;
  }
  const cleaned = String(val)
    .replace(/,/g, '')
    .replace(/[^\d.]/g, '')
    .trim();
  const num = parseFloat(cleaned);
  return !isNaN(num) && num >= 0 ? Math.round(num) : null;
}

const ODOMETER_SYSTEM_PROMPT = `You are an optical character recognition (OCR) expert specializing in automotive instrument clusters and odometers.
Read the numeric odometer reading from the vehicle dashboard or instrument cluster.
Respond ONLY with a valid, raw JSON object (no markdown, no code fences, no extra text) matching this schema:
{
  "is_odometer": boolean,
  "mileage": number | null,
  "unit": "km" | "miles",
  "confidence": number, // between 0.0 and 1.0
  "reading_type": "digital" | "analog"
}

INSTRUCTIONS:
1. Locate the cumulative total odometer reading (often labeled 'ODO', 'TOTAL', or the primary 4 to 7 digit display on the cluster).
2. Distinguish the total odometer from trip meters (labeled 'TRIP A', 'TRIP B', usually 1 to 4 digits with decimals). If both exist, extract the total odometer. If only one mileage readout is visible, extract it.
3. Extract digits accurately, ignoring any commas or formatting (e.g. return 48250 for "48,250" or "48250 km").
4. If an analog odometer has a 10th-decimal white/red digit, round to the nearest whole integer.
5. Ignore speedometer speed (0-220), tachometer RPM, fuel, temperature, and clock.
6. If numbers representing vehicle distance/mileage are visible, set "is_odometer": true and return the numeric mileage.`;

/**
 * Main function to identify a vehicle from an uploaded image buffer.
 */
async function identifyVehiclePhoto(rawBuffer) {
  // 1. Resize and convert to standardized JPEG in memory
  const jpegBuffer = await preprocessImage(rawBuffer);
  const imageHash = hashBuffer(jpegBuffer);

  // 2. Check SQLite cache
  try {
    const cached = db.prepare('SELECT result_json FROM vision_cache WHERE image_hash = ?').get(imageHash);
    if (cached?.result_json) {
      const parsed = JSON.parse(cached.result_json);
      return { ...parsed, cached: true };
    }
  } catch (err) {
    console.error('Vision cache lookup error:', err.message);
  }

  // 3. Call Claude Vision
  let rawText = '';
  try {
    rawText = await callClaudeVision(jpegBuffer, VEHICLE_SYSTEM_PROMPT, 'Identify this vehicle from the image.');
  } catch (err) {
    return {
      detected: false,
      is_vehicle: false,
      confidence: 0,
      error: err.message || 'Vision service error'
    };
  }

  // 4. Parse JSON
  let data = null;
  try {
    data = parseJsonFences(rawText);
  } catch (err) {
    return {
      detected: false,
      is_vehicle: false,
      confidence: 0,
      error: 'Malformed JSON response from vision model'
    };
  }

  if (!data || typeof data !== 'object') {
    return { detected: false, is_vehicle: false, confidence: 0 };
  }

  const isVehicle = Boolean(data.is_vehicle);
  const confidence = Math.max(0, Math.min(1, Number(data.confidence) || 0));

  const result = {
    detected: isVehicle && confidence >= 0.2,
    is_vehicle: isVehicle,
    category: data.category || 'car',
    brand: (data.brand || '').trim(),
    model: (data.model || '').trim(),
    year_from: data.year_from || null,
    year_to: data.year_to || null,
    fuel_hint: data.fuel_hint || null,
    confidence: confidence,
    alternatives: Array.isArray(data.alternatives)
      ? data.alternatives.map(a => ({
          brand: (a.brand || '').trim(),
          model: (a.model || '').trim(),
          confidence: Math.max(0, Math.min(1, Number(a.confidence) || 0))
        }))
      : []
  };

  // 5. Store in cache
  try {
    db.prepare('INSERT OR REPLACE INTO vision_cache (image_hash, result_json) VALUES (?, ?)')
      .run(imageHash, JSON.stringify(result));
  } catch (err) {
    console.error('Vision cache save error:', err.message);
  }

  return result;
}

/**
 * Stretch goal: Read odometer numbers from dashboard photo.
 */
async function readOdometerPhoto(rawBuffer) {
  // Use higher resolution and sharpening for dashboard digit recognition
  const jpegBuffer = await preprocessOdometerImage(rawBuffer);
  const imageHash = hashBuffer(jpegBuffer);

  // Check cache first
  try {
    const cached = db.prepare('SELECT result_json FROM vision_cache WHERE image_hash = ?').get(imageHash);
    if (cached?.result_json) {
      const parsed = JSON.parse(cached.result_json);
      if (parsed.detected && parsed.mileage !== null) {
        return { ...parsed, cached: true };
      }
    }
  } catch (err) {
    // continue
  }

  let rawText = '';
  try {
    rawText = await callClaudeVision(jpegBuffer, ODOMETER_SYSTEM_PROMPT, 'Read the cumulative total odometer reading from this dashboard photo.');
  } catch (err) {
    return {
      detected: false,
      mileage: null,
      confidence: 0,
      error: err.message || 'Vision service error'
    };
  }

  let data = null;
  try {
    data = parseJsonFences(rawText);
  } catch (err) {
    return {
      detected: false,
      mileage: null,
      confidence: 0,
      error: 'Malformed JSON from odometer vision model'
    };
  }

  const isOdometer = Boolean(data?.is_odometer);
  const mileage = parseMileage(data?.mileage);
  const confidence = Math.max(0, Math.min(1, Number(data?.confidence) || 0));

  const detected = mileage !== null && mileage >= 0 && (isOdometer || confidence >= 0.2);

  const result = {
    detected: detected,
    mileage: mileage,
    unit: data?.unit || 'km',
    confidence: confidence,
    reading_type: data?.reading_type || 'digital',
    message: detected ? null : (data?.message || 'Could not distinguish odometer digits clearly. Please enter reading manually.')
  };

  if (detected) {
    try {
      db.prepare('INSERT OR REPLACE INTO vision_cache (image_hash, result_json) VALUES (?, ?)')
        .run(imageHash, JSON.stringify(result));
    } catch (err) {
      // ignore cache error
    }
  }

  return result;
}

module.exports = {
  identifyVehiclePhoto,
  readOdometerPhoto,
  setVisionProvider,
  preprocessImage,
  hashBuffer,
  parseJsonFences
};
