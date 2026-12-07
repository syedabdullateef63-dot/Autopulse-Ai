// services/auth.js — password hashing (scrypt), cookie sessions, validation, login rate limiting.
// No extra dependencies: uses Node's built-in crypto only.
const crypto = require('crypto');
const db = require('../db');

const COOKIE = 'ap_session';
const SESSION_DAYS = 7;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---- schema: users.phone column, vehicles.user_id column + sessions table (safe to run on every start) ----
function initAuthSchema() {
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('phone')) db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
  const vCols = db.prepare('PRAGMA table_info(vehicles)').all().map((c) => c.name);
  if (!vCols.includes('user_id')) db.exec('ALTER TABLE vehicles ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
  db.exec(`CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    expires_at TEXT NOT NULL
  )`);
  db.exec("DELETE FROM sessions WHERE expires_at <= datetime('now')");
}

// ---- passwords ----
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
const DUMMY_HASH = hashPassword('dummy-password-for-timing');

// Returns { ok, legacy }. legacy=true means the stored hash is the old unsalted SHA-256
// (accepted once, then upgraded to scrypt by the login route).
function verifyPassword(pw, stored) {
  if (typeof pw !== 'string' || typeof stored !== 'string') return { ok: false, legacy: false };
  if (stored.startsWith('scrypt$')) {
    const [, saltHex, hashHex] = stored.split('$');
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), expected.length);
    return { ok: crypto.timingSafeEqual(actual, expected), legacy: false };
  }
  const a = Buffer.from(sha256(pw));
  const b = Buffer.from(stored);
  return { ok: a.length === b.length && crypto.timingSafeEqual(a, b), legacy: true };
}

// ---- sessions (random token in an HttpOnly cookie; only its hash is stored) ----
function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,datetime('now', ?))")
    .run(sha256(token), userId, `+${SESSION_DAYS} days`);
  return token;
}
function cookieFlags(req) {
  const secure = process.env.COOKIE_SECURE === '1' || req.secure ? '; Secure' : '';
  return `; HttpOnly; SameSite=Lax; Path=/${secure}`;
}
function setSessionCookie(req, res, token) {
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Max-Age=${SESSION_DAYS * 86400}${cookieFlags(req)}`);
}
function clearSessionCookie(req, res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Max-Age=0${cookieFlags(req)}`);
}
function destroySession(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}
function requireAuth(req, res, next) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  const row = token && db.prepare(
    `SELECT u.id, u.name, u.email, u.phone, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > datetime('now')`).get(sha256(token));
  if (!row) return res.status(401).json({ error: 'Please log in to continue' });
  req.user = row;
  req.sessionHash = sha256(token);
  next();
}

// ---- login throttling: 10 failed attempts per 15 min per IP+email ----
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000, MAX_FAILS = 10;
const loginLimiter = {
  blocked(key) {
    const a = attempts.get(key);
    if (!a) return false;
    if (Date.now() > a.resetAt) { attempts.delete(key); return false; }
    return a.count >= MAX_FAILS;
  },
  fail(key) {
    const a = attempts.get(key);
    if (!a || Date.now() > a.resetAt) attempts.set(key, { count: 1, resetAt: Date.now() + WINDOW_MS });
    else a.count++;
  },
  reset(key) { attempts.delete(key); },
};

// ---- validation (return an error string, or null when valid) ----
const V = {
  name: (s) => (s.length < 2 || s.length > 60 ? 'Name must be 2 to 60 characters' : null),
  email: (s) => (s.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? 'Enter a valid email address' : null),
  phone: (s) => (!/^\+?[0-9 ()-]{7,20}$/.test(s) ? 'Enter a valid phone number (7 to 20 digits)' : null),
  password: (s) => (typeof s !== 'string' || s.length < 8 || s.length > 128 ? 'Password must be 8 to 128 characters' : null),
};

module.exports = { initAuthSchema, hashPassword, verifyPassword, DUMMY_HASH, createSession, setSessionCookie,
  clearSessionCookie, destroySession, requireAuth, loginLimiter, V };
