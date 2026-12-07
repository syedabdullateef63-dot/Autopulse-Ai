// auth.js — login / register screen, profile page and logout. Exposes window.Auth for app.js.
(function () {
  let currentUser = null;
  let afterLogin = null;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function call(path, method = 'GET', body) {
    const res = await fetch('/api' + path, {
      method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null; try { data = await res.json(); } catch (_) {}
    if (!res.ok) { const e = new Error((data && data.error) || 'Something went wrong'); e.status = res.status; throw e; }
    return data;
  }

  // ---------- markup (injected, so index.html only needs two tags) ----------
  const overlay = document.createElement('div');
  overlay.id = 'authOverlay'; overlay.className = 'auth-overlay';
  overlay.innerHTML = `
    <div class="auth-card" id="authCard" hidden>
      <div class="auth-brand">AutoPulse AI</div>
      <p class="auth-sub">Vehicle health &amp; maintenance. Log in to see your vehicles.</p>
      <div class="auth-tabs">
        <button type="button" data-tab="login" class="active">Log in</button>
        <button type="button" data-tab="register">Create account</button>
      </div>
      <form id="authLogin" class="auth-form" autocomplete="on">
        <label>Email<input type="email" name="email" autocomplete="email" required></label>
        <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
        <button class="auth-btn" type="submit">Log in</button>
      </form>
      <form id="authRegister" class="auth-form" autocomplete="on" hidden>
        <label>Full name<input type="text" name="name" autocomplete="name" minlength="2" maxlength="60" required></label>
        <label>Email<input type="email" name="email" autocomplete="email" required></label>
        <label>Phone (optional)<input type="tel" name="phone" autocomplete="tel" placeholder="+91 98765 43210"></label>
        <label>Password<input type="password" name="password" autocomplete="new-password" minlength="8" required></label>
        <p class="auth-hint">At least 8 characters.</p>
        <label>Confirm password<input type="password" name="confirm" autocomplete="new-password" minlength="8" required></label>
        <button class="auth-btn" type="submit">Create account</button>
      </form>
      <p class="auth-msg" id="authMsg" role="alert"></p>
    </div>`;
  document.body.appendChild(overlay);

  const modal = document.createElement('div');
  modal.id = 'profileModal'; modal.className = 'auth-overlay'; modal.hidden = true;
  modal.innerHTML = `
    <div class="auth-card profile-card">
      <div class="profile-head"><h2>My Profile</h2><button class="profile-x" id="profileClose" aria-label="Close">&times;</button></div>
      <div class="profile-stats">
        <div><b id="pfVehicles">0</b><span>Vehicles</span></div>
        <div><b id="pfSince">-</b><span>Member since</span></div>
      </div>
      <form id="profileForm" class="auth-form">
        <label>Full name<input type="text" name="name" minlength="2" maxlength="60" required></label>
        <label>Email<input type="email" name="email" disabled></label>
        <label>Phone<input type="tel" name="phone" placeholder="+91 98765 43210"></label>
        <button class="auth-btn" type="submit">Save profile</button>
      </form>
      <p class="auth-msg" id="profileMsg" role="alert"></p>
      <h3>Change password</h3>
      <form id="passwordForm" class="auth-form">
        <label>Current password<input type="password" name="current" autocomplete="current-password" required></label>
        <label>New password<input type="password" name="next" autocomplete="new-password" minlength="8" required></label>
        <label>Confirm new password<input type="password" name="confirm" autocomplete="new-password" minlength="8" required></label>
        <button class="auth-btn ghost" type="submit">Change password</button>
      </form>
      <p class="auth-msg" id="passwordMsg" role="alert"></p>
      <div class="profile-actions"><button class="auth-btn danger" id="profileLogout" type="button">Log out</button></div>
    </div>`;
  document.body.appendChild(modal);

  function msg(id, text, ok) { const el = $(id); el.textContent = text || ''; el.className = 'auth-msg' + (ok ? ' ok' : ''); }
  function busy(form, on) { const b = form.querySelector('button[type=submit]'); if (b) b.disabled = on; }

  // ---------- login / register ----------
  function setTab(tab) {
    overlay.querySelectorAll('.auth-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    $('authLogin').hidden = tab !== 'login';
    $('authRegister').hidden = tab !== 'register';
    msg('authMsg', '');
  }
  overlay.querySelectorAll('.auth-tabs button').forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));

  function finishLogin(user) {
    setUser(user);
    overlay.hidden = true;
    const cb = afterLogin; afterLogin = null;
    if (cb) cb();
  }
  $('authLogin').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; busy(f, true); msg('authMsg', '');
    try { finishLogin(await call('/auth/login', 'POST', { email: f.email.value, password: f.password.value })); f.reset(); }
    catch (err) { msg('authMsg', err.message); }
    busy(f, false);
  };
  $('authRegister').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; msg('authMsg', '');
    if (f.password.value !== f.confirm.value) return msg('authMsg', 'Passwords do not match');
    busy(f, true);
    try {
      finishLogin(await call('/auth/register', 'POST', { name: f.name.value, email: f.email.value, phone: f.phone.value, password: f.password.value }));
      f.reset();
    } catch (err) { msg('authMsg', err.message); }
    busy(f, false);
  };

  // ---------- header user menu ----------
  const menu = document.createElement('div');
  menu.className = 'user-menu'; menu.hidden = true;
  menu.innerHTML = `
    <button type="button" class="user-menu-btn" id="userMenuBtn" aria-haspopup="true" aria-expanded="false">
      <span class="user-avatar" id="userAvatar">?</span><span class="nm" id="userName"></span>
    </button>
    <div class="user-menu-panel" id="userMenuPanel" hidden>
      <div class="who" id="userWho"></div>
      <button type="button" id="menuProfile">My profile</button>
      <button type="button" id="menuLogout">Log out</button>
    </div>`;
  const themeBtn = $('themeToggleBtn');
  if (themeBtn && themeBtn.parentNode) themeBtn.parentNode.insertBefore(menu, themeBtn);
  else document.body.appendChild(menu);

  function setUser(u) {
    currentUser = u;
    menu.hidden = !u;
    if (!u) return;
    $('userAvatar').textContent = (u.name || u.email || '?').trim().charAt(0).toUpperCase();
    $('userName').textContent = (u.name || '').split(' ')[0];
    $('userWho').innerHTML = esc(u.email);
  }
  const panel = $('userMenuPanel');
  const closeMenu = () => { panel.hidden = true; $('userMenuBtn').setAttribute('aria-expanded', 'false'); };
  $('userMenuBtn').onclick = (e) => { e.stopPropagation(); panel.hidden = !panel.hidden; $('userMenuBtn').setAttribute('aria-expanded', String(!panel.hidden)); };
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); closeProfile(); } });

  async function logout() {
    try { await call('/auth/logout', 'POST'); } catch (_) {}
    location.reload();
  }
  $('menuLogout').onclick = logout;
  $('profileLogout').onclick = logout;

  // ---------- profile page ----------
  async function openProfile() {
    closeMenu(); msg('profileMsg', ''); msg('passwordMsg', ''); $('passwordForm').reset();
    modal.hidden = false;
    try {
      const p = await call('/profile');
      const f = $('profileForm');
      f.name.value = p.name; f.email.value = p.email; f.phone.value = p.phone || '';
      $('pfVehicles').textContent = p.vehicle_count;
      $('pfSince').textContent = new Date(String(p.created_at).replace(' ', 'T') + 'Z').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
    } catch (err) { msg('profileMsg', err.message); }
  }
  function closeProfile() { modal.hidden = true; }
  $('menuProfile').onclick = openProfile;
  $('profileClose').onclick = closeProfile;
  modal.addEventListener('mousedown', (e) => { if (e.target === modal) closeProfile(); });

  $('profileForm').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; busy(f, true); msg('profileMsg', '');
    try { setUser(await call('/profile', 'PUT', { name: f.name.value, phone: f.phone.value })); msg('profileMsg', 'Profile saved.', true); }
    catch (err) { msg('profileMsg', err.message); }
    busy(f, false);
  };
  $('passwordForm').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; msg('passwordMsg', '');
    if (f.next.value !== f.confirm.value) return msg('passwordMsg', 'New passwords do not match');
    busy(f, true);
    try { await call('/profile/password', 'POST', { current_password: f.current.value, new_password: f.next.value }); f.reset(); msg('passwordMsg', 'Password changed. Other devices were signed out.', true); }
    catch (err) { msg('passwordMsg', err.message); }
    busy(f, false);
  };

  // ---------- public API used by app.js ----------
  window.Auth = {
    async check() {                       // returns the logged-in user, or null
      try { const u = await call('/auth/me'); setUser(u); overlay.hidden = true; return u; }
      catch (_) { return null; }
    },
    showLogin(cb, note) {                 // show the login screen; cb runs after a successful login
      afterLogin = cb || null; setUser(null); closeProfile();
      $('authCard').hidden = false; overlay.hidden = false; setTab('login'); msg('authMsg', note || '');
    },
    sessionExpired() { if (overlay.hidden) this.showLogin(() => location.reload(), 'Your session expired. Please log in again.'); },
    get user() { return currentUser; },
  };
})();
