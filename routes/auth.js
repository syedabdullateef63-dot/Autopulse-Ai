// routes/auth.js — register, login, logout, session check and profile management.
const express = require('express');
const db = require('../db');
const A = require('../services/auth');

const router = express.Router();
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const pub = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone || '', created_at: u.created_at });
const str = (v) => String(v ?? '').trim();

// Vehicles saved before login existed have no owner. The first account to register or log in
// while NO vehicle is owned by anyone adopts them, so existing demo data is not lost.
function adoptUnownedVehicles(userId) {
  if (db.prepare('SELECT 1 FROM vehicles WHERE user_id IS NOT NULL LIMIT 1').get()) return;
  db.prepare('UPDATE vehicles SET user_id = ? WHERE user_id IS NULL').run(userId);
}

router.post('/auth/register', (req, res) => {
  const name = str(req.body?.name), email = str(req.body?.email).toLowerCase(), phone = str(req.body?.phone);
  const password = req.body?.password;
  const err = A.V.name(name) || A.V.email(email) || A.V.password(password) || (phone ? A.V.phone(phone) : null);
  if (err) return bad(res, err);
  if (db.prepare('SELECT 1 FROM users WHERE LOWER(email) = ?').get(email)) return bad(res, 'Email already registered', 409);

  const info = db.prepare('INSERT INTO users (name, email, password_hash, phone) VALUES (?,?,?,?)')
    .run(name, email, A.hashPassword(password), phone || null);
  const id = Number(info.lastInsertRowid);
  adoptUnownedVehicles(id);

  A.setSessionCookie(req, res, A.createSession(id));
  res.status(201).json(pub(db.prepare('SELECT * FROM users WHERE id = ?').get(id)));
});

router.post('/auth/login', (req, res) => {
  const email = str(req.body?.email).toLowerCase(), password = req.body?.password;
  const key = `${req.ip}|${email}`;
  if (A.loginLimiter.blocked(key)) return bad(res, 'Too many failed attempts. Try again in 15 minutes.', 429);

  const user = email ? db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(email) : null;
  const result = user ? A.verifyPassword(password, user.password_hash)
                      : (A.verifyPassword(String(password ?? ''), A.DUMMY_HASH), { ok: false });
  if (!user || !result.ok) { A.loginLimiter.fail(key); return bad(res, 'Invalid email or password', 401); }

  A.loginLimiter.reset(key);
  if (result.legacy) db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(A.hashPassword(password), user.id);
  adoptUnownedVehicles(user.id);
  A.setSessionCookie(req, res, A.createSession(user.id));
  res.json(pub(user));
});

router.post('/auth/logout', (req, res) => {
  A.destroySession(req);
  A.clearSessionCookie(req, res);
  res.json({ ok: true });
});

router.get('/auth/me', A.requireAuth, (req, res) => res.json(pub(req.user)));

// ---------- Profile management ----------
router.get('/profile', A.requireAuth, (req, res) => {
  const n = Number(db.prepare('SELECT COUNT(*) AS c FROM vehicles WHERE user_id = ?').get(req.user.id).c);
  res.json({ ...pub(req.user), vehicle_count: n });
});

router.put('/profile', A.requireAuth, (req, res) => {
  const name = str(req.body?.name), phone = str(req.body?.phone);
  const err = A.V.name(name) || (phone ? A.V.phone(phone) : null);
  if (err) return bad(res, err);
  db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name, phone || null, req.user.id);
  res.json(pub(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)));
});

router.post('/profile/password', A.requireAuth, (req, res) => {
  const { current_password: cur, new_password: next } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!A.verifyPassword(cur, user.password_hash).ok) return bad(res, 'Current password is incorrect', 403);
  const err = A.V.password(next);
  if (err) return bad(res, err.replace('Password', 'New password'));
  if (next === cur) return bad(res, 'New password must be different from the current one');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(A.hashPassword(next), user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(user.id, req.sessionHash); // sign out other devices
  res.json({ ok: true });
});

module.exports = router;
