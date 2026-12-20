/* ═══════════════════════════════════════════════════════════════════════════
   LUDO · client.js  —  Full-featured vanilla JS game client
   ═══════════════════════════════════════════════════════════════════════════ */

let persistentId = localStorage.getItem('ludoPlayerId');
if (!persistentId) {
  persistentId = 'p_' + crypto.randomUUID();
  localStorage.setItem('ludoPlayerId', persistentId);
}
let myColors = []; 
let myName  = null;
let myDbId  = null;

let boardConfig      = null;   
let currentGameState  = null;   

let cachedShareUrl = window.location.href;

async function initServerNetworkInfo() {
  try {
    const res = await fetch('/api/server-info');
    if (res.ok) {
      const info = await res.json();
      if (info.primaryIp && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        cachedShareUrl = `http://${info.primaryIp}:${info.port || 3000}/play`;
      }
    }
  } catch (e) {
    console.warn('Could not fetch server-info', e);
  }
  const shareInput = $('share-url');
  if (shareInput) shareInput.value = cachedShareUrl;
}

function getShareUrl() {
  return cachedShareUrl || window.location.href;
}

initServerNetworkInfo();

document.addEventListener('DOMContentLoaded', () => {
  initServerNetworkInfo();

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.pubg-slot-btn, .btn, .nav-btn, .glass-btn, .modal-close');
    if (btn && window.SoundFX && window.SoundFX.navClick) {
      window.SoundFX.navClick();
    }
  });

  const copyBtn = $('copy-link-btn');
  const shareInput = $('share-url');
  if (copyBtn && shareInput) {
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(shareInput.value).then(() => {
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
      }).catch(() => {
        shareInput.select();
        document.execCommand('copy');
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
      });
    });
  }
});

const socket = io({ transports: ['websocket', 'polling'] });

socket.on('playSound', name => {
  if (window.SoundFX && window.SoundFX[name]) {
    window.SoundFX[name]();
  }
});

let myRoomId = null;
let authRefreshTried = false;

function identifyPayload() {
  return { persistentId: persistentId, name: myName, dbId: myDbId, roomId: myRoomId || undefined };
}

socket.on('connect', () => {
  if (myName) {
    socket.emit('identify', identifyPayload());
  }
});

// Socket connected before login => handshake had no session cookie.
// Reconnect so the new handshake carries the httpOnly session cookie, then
// the connect handler re-emits identify. Without this the server rejects the
// identity and the player never appears in the lobby (stuck on WAITING).
socket.on('authRefreshRequired', () => {
  if (authRefreshTried) {
    toast('Session could not be verified. Please log in again.', 'warning');
    return;
  }
  authRefreshTried = true;
  socket.disconnect();
  socket.connect();
});

socket.on('identityUpdated', (newId) => {
  persistentId = newId;
  authRefreshTried = false;
});

function newGuestId() {
  return 'p_' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Math.floor(Math.random() * 1e12));
}

function clearLocalAuth() {
  myName = null;
  myDbId = null;
  persistentId = newGuestId();
  localStorage.removeItem('ludoName');
  localStorage.removeItem('ludoDbId');
  localStorage.setItem('ludoPlayerId', persistentId);
  $('auth-stats')?.classList.add('hidden');
  $('reset-pin-section')?.classList.add('hidden');
}

socket.on('forceLogout', (data) => {
  clearLocalAuth();
  toast(data?.reason === 'logged-out-all-devices' ? 'Logged out from all devices' : 'Session ended', 'info');
  showScreen('auth');
  showNormalAuth();
});

socket.on('sessionExpired', () => {
  clearLocalAuth();
  toast('Your 24-hour session expired. Please log in again.', 'warning');
  showScreen('auth');
  showNormalAuth();
});

// 8 Completely distinct, high-contrast vibrant color palettes
const COLORS = {
  Red:    { fill: '#ef4444', dark: '#991b1b', light: '#fca5a5', glow: 'rgba(239,68,68,0.6)', label: 'Crimson' },
  Green:  { fill: '#10b981', dark: '#065f46', light: '#6ee7b7', glow: 'rgba(16,185,129,0.6)', label: 'Emerald' },
  Blue:   { fill: '#2563eb', dark: '#1e40af', light: '#93c5fd', glow: 'rgba(37,99,235,0.6)', label: 'Sapphire' },
  Yellow: { fill: '#eab308', dark: '#854d0e', light: '#fde047', glow: 'rgba(234,179,8,0.6)', label: 'Gold' },
  Purple: { fill: '#8b5cf6', dark: '#5b21b6', light: '#c4b5fd', glow: 'rgba(139,92,246,0.6)', label: 'Amethyst' },
  Orange: { fill: '#f97316', dark: '#9a3412', light: '#fdba74', glow: 'rgba(249,115,22,0.6)', label: 'Blaze' },
  Cyan:   { fill: '#06b6d4', dark: '#155e75', light: '#67e8f9', glow: 'rgba(6,182,212,0.6)', label: 'Turquoise' },
  Pink:   { fill: '#ec4899', dark: '#9d174d', light: '#f9a8d4', glow: 'rgba(236,72,153,0.6)', label: 'Magenta' }
};

const CLIENT_ICONS = {
  swords: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/><path d="M14.5 6.5L18 3h3v3l-3.5 3.5"/><path d="M5 19l4-4"/></svg>`,
  trophy: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.45 1-1 1H8v4h8v-4h-1c-.55 0-1-.45-1-1v-2.34"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>`,
  crown: `<svg class="ui-icon-sm" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z"/><circle cx="12" cy="19" r="1.5"/></svg>`,
  crownLg: `<svg style="width: 44px; height: 44px; color: #d97706;" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z"/><circle cx="12" cy="19" r="1.5"/></svg>`,
  dice: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.5" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.5" fill="currentColor"/></svg>`,
  bot: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16.01"/><line x1="16" y1="16" x2="16" y2="16.01"/></svg>`,
  home: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  trash: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
  check: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  shield: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  target: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`,
  star: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`
};

function getClientTierSvg(tierName) {
  const norm = String(tierName || '').toUpperCase();
  if (norm.includes('CONQUEROR')) {
    return `<svg class="ui-tier-icon" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/><circle cx="12" cy="12" r="3" fill="#ef4444"/></svg>`;
  }
  if (norm.includes('ACE')) {
    return `<svg class="ui-tier-icon" viewBox="0 0 24 24" fill="#f59e0b" stroke="#d97706" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
  }
  if (norm.includes('CROWN')) {
    return `<svg class="ui-tier-icon" viewBox="0 0 24 24" fill="#a855f7" stroke="#7e22ce" stroke-width="1.5"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z"/><circle cx="12" cy="19" r="1.5"/></svg>`;
  }
  if (norm.includes('DIAMOND')) {
    return `<svg class="ui-tier-icon" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2.2"><polygon points="6 3 18 3 22 9 12 22 2 9 6 3"/></svg>`;
  }
  if (norm.includes('PLATINUM')) {
    return `<svg class="ui-tier-icon" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
  }
  if (norm.includes('GOLD')) {
    return `<svg class="ui-tier-icon" viewBox="0 0 24 24" fill="none" stroke="#eab308" stroke-width="2.2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>`;
  }
  if (norm.includes('SILVER')) {
    return `<svg class="ui-tier-icon" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>`;
  }
  return `<svg class="ui-tier-icon" viewBox="0 0 24 24" fill="none" stroke="#b45309" stroke-width="2.2"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`;
}

function updatePinDots(len) {
  const dots = document.querySelectorAll('#pin-dots-preview .pin-dot');
  dots.forEach((dot, idx) => {
    dot.classList.toggle('filled', idx < len);
  });
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const $ = id => document.getElementById(id);
const screens = { auth: $('auth-screen'), lobby: $('lobby-screen'), game: $('game-screen') };
let currentHostId = null;

function showScreen(name) {
  ['auth-screen', 'lobby-screen', 'game-screen'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  });
  const target = document.getElementById(name + '-screen');
  if (target) target.classList.remove('hidden');
  if (window.SoundFX && window.SoundFX.navClick) window.SoundFX.navClick();
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

const TOAST_CONFIG = {
  success: { icon: 'success', color: '#10b981', timer: 2500 },
  error:   { icon: 'error',   color: '#ef4444', timer: 4000 },
  warning: { icon: 'warning', color: '#f59e0b', timer: 3500 },
  info:    { icon: 'info',    color: '#3b82f6', timer: 3000 },
};

function toast(text, icon = 'info') {
  const cfg = TOAST_CONFIG[icon] || TOAST_CONFIG.info;
  if (window.SoundFX && window.SoundFX[icon]) {
    try { window.SoundFX[icon](); } catch (e) {}
  }
  return Swal.mixin({
    toast: true,
    position: 'top-end',
    showConfirmButton: false,
    timer: cfg.timer,
    timerProgressBar: true,
    customClass: { popup: 'ludo-toast' },
    showClass: { popup: 'swal2-show' },
    hideClass: { popup: 'swal2-hide' }
  }).fire({ icon: cfg.icon, title: text, color: cfg.color });
}

function notify(title, options = {}) {
  const { icon = 'info', timer = 4000, text, confirmButtonText = 'OK', html } = options;
  const cfg = TOAST_CONFIG[icon] || TOAST_CONFIG.info;
  return Swal.fire({
    title,
    text,
    html,
    icon: cfg.icon,
    color: cfg.color,
    timer,
    timerProgressBar: true,
    showConfirmButton: !!confirmButtonText,
    confirmButtonText,
    confirmButtonColor: cfg.color,
    customClass: { popup: 'ludo-notify' },
    backdrop: 'rgba(15, 23, 42, 0.35)'
  });
}

// ══════════════════════════════════════════════════════════════════════════════
//  AUTH
// ══════════════════════════════════════════════════════════════════════════════
async function loadPlayersList() {
  try {
    const res = await fetch('/api/players');
    const players = await res.json();
    const select = $('player-select');
    if (!select) return;
    select.innerHTML = '<option value="">-- Select Commander Account --</option><option value="NEW_PLAYER">+ Create New Commander</option>';
    players.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.name;
      const tierBadge = p.tierTitle || p.rankClass || 'Novice';
      opt.textContent = `${p.name} [${tierBadge}] — ${p.gamesWon || 0} Wins`;
      select.appendChild(opt);
    });
  } catch {}
}

// Immediate invocation guarantee
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadPlayersList);
  } else {
    loadPlayersList();
  }
}


$('player-select').addEventListener('change', (e) => {
  const val = e.target.value;
  const nameField = $('player-name-field');
  const pinField = $('player-pin-field');
  const nameInput = $('player-name-input');
  const pinInput = $('player-pin-input');
  const regBtn = $('register-btn');
  const loginBtn = $('login-btn');

  updatePinDots(0);

  if (val === 'NEW_PLAYER') {
    if (nameField) nameField.classList.remove('hidden');
    if (pinField) pinField.classList.remove('hidden');
    nameInput.classList.remove('hidden');
    pinInput.classList.remove('hidden');
    regBtn.classList.remove('hidden');
    loginBtn.classList.add('hidden');
    nameInput.value = '';
    pinInput.value = '';
    nameInput.focus();
  } else if (val) {
    if (nameField) nameField.classList.add('hidden');
    if (pinField) pinField.classList.remove('hidden');
    nameInput.classList.add('hidden');
    pinInput.classList.remove('hidden');
    loginBtn.classList.remove('hidden');
    regBtn.classList.add('hidden');
    pinInput.value = '';
    pinInput.focus();
  } else {
    if (nameField) nameField.classList.add('hidden');
    if (pinField) pinField.classList.add('hidden');
    nameInput.classList.add('hidden');
    pinInput.classList.add('hidden');
    loginBtn.classList.add('hidden');
    regBtn.classList.add('hidden');
  }
});

$('player-pin-input').addEventListener('input', (e) => {
  updatePinDots(e.target.value.length);
});

// Smooth keyboard flow
$('player-name-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('player-pin-input').focus();
  }
});

$('player-pin-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (!$('login-btn').classList.contains('hidden')) {
      $('login-btn').click();
    } else if (!$('register-btn').classList.contains('hidden')) {
      $('register-btn').click();
    }
  }
});

function applyAuthenticated(data) {
  myName = data.name;
  myDbId = Number(data.id) || null;
  persistentId = 'db_' + myDbId;
  localStorage.setItem('ludoPlayerId', persistentId);
  localStorage.setItem('ludoName', myName);
  localStorage.setItem('ludoDbId', myDbId);
  $('auth-stats')?.classList.remove('hidden');
  $('stat-wins').textContent = data.wins ?? 0;
  $('stat-games').textContent = data.gamesPlayed ?? 0;
  authRefreshTried = false;
  // Reconnect so the socket handshake picks up the just-set session cookie;
  // the 'connect' handler then emits identify automatically.
  if (socket.connected) {
    socket.disconnect();
    socket.connect();
  }
  showScreen('lobby');
  $('share-url').value = getShareUrl();
}

function showResetMode(data) {
  $('auth-screen')?.classList.remove('hidden');
  ['player-select', 'player-name-field', 'player-pin-field', 'login-btn', 'register-btn'].forEach(id => $(id)?.classList.add('hidden'));
  const resetBox = $('reset-pin-section');
  if (resetBox) resetBox.classList.remove('hidden');
  $('reset-name-display').textContent = data.player?.name || '';
  $('reset-token').value = data.resetToken || '';
  $('reset-pin-input').value = '';
  $('reset-pin-input').focus();
  toast(data.message || 'Create a new PIN', 'info');
}

function showNormalAuth() {
  $('reset-pin-section')?.classList.add('hidden');
  ['player-select', 'player-name-field', 'player-pin-field'].forEach(id => $(id)?.classList.remove('hidden'));
  ['login-btn', 'register-btn'].forEach(id => $(id)?.classList.add('hidden'));
  loadPlayersList();
  const select = $('player-select');
  if (select) {
    select.value = '';
    select.dispatchEvent(new Event('change'));
  }
}

$('register-btn').addEventListener('click', async () => {
  const name = $('player-name-input').value.trim();
  const pin = $('player-pin-input').value.trim();
  if (!name || !pin) return toast('Please enter a name and PIN', 'warning');
  try {
    const res = await fetch('/api/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, pin })
    });
    const data = await res.json();
    if (!res.ok) return toast(data.error || 'Registration failed', 'error');
    applyAuthenticated(data);
  } catch { toast('Server error', 'error'); }
});

$('login-btn').addEventListener('click', async () => {
  const name = $('player-select').value === 'NEW_PLAYER' ? $('player-name-input').value.trim() : $('player-select').value;
  const pin = $('player-pin-input').value.trim();
  if (!name || !pin) return toast('Please enter a name and PIN', 'warning');
  try {
    const res = await fetch('/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, pin })
    });
    const data = await res.json();
    if (res.status === 403 && data.resetRequired) return showResetMode(data);
    if (!res.ok) return toast(data.error || 'Login failed', 'error');
    applyAuthenticated(data);
  } catch { toast('Server error', 'error'); }
});

const resetPinInput = $('reset-pin-input');
if (resetPinInput) {
  resetPinInput.addEventListener('input', (e) => {
    document.querySelectorAll('#reset-pin-dots .pin-dot').forEach((dot, idx) => {
      dot.classList.toggle('filled', idx < e.target.value.length);
    });
  });
  resetPinInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('reset-pin-btn')?.click();
    }
  });
}

$('reset-pin-btn')?.addEventListener('click', async () => {
  const resetToken = $('reset-token').value.trim();
  const pin = $('reset-pin-input').value.trim();
  if (!resetToken) return toast('Reset session expired. Please log in again.', 'warning');
  if (!/^\d{4}$/.test(pin)) return toast('PIN must be exactly 4 digits', 'warning');
  try {
    const res = await fetch('/api/reset-pin', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetToken, pin })
    });
    const data = await res.json();
    if (!res.ok) return toast(data.error || 'Could not set PIN', 'error');
    showNormalAuth();
    applyAuthenticated(data);
    toast('New PIN saved. Welcome back!', 'success');
  } catch { toast('Server error', 'error'); }
});

$('reset-cancel-btn')?.addEventListener('click', () => {
  showNormalAuth();
  showScreen('auth');
});

const hallOfFameBtn = $('toggle-leaderboard-btn');
if (hallOfFameBtn) {
  hallOfFameBtn.addEventListener('click', (e) => {
    e.preventDefault();
    window.location.href = '/#wall-of-fame';
  });
}

window.addEventListener('load', async () => {
  loadPlayersList();

  // The httpOnly cookie is the source of truth. Restore only if Redis says it is valid.
  try {
    const res = await fetch('/api/me', { credentials: 'same-origin' });
    if (res.ok) {
      applyAuthenticated(await res.json());
    } else {
      clearLocalAuth();
      showScreen('auth');
      showNormalAuth();
    }
  } catch {
    clearLocalAuth();
    showScreen('auth');
    showNormalAuth();
  }

  const switchBtn = $('switch-account-btn');
  if (switchBtn) {
    switchBtn.addEventListener('click', async () => {
      try { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }); } catch {}
      clearLocalAuth();
      showScreen('auth');
      showNormalAuth();
      toast('Logged out of this device', 'info');
    });
  }

  const logoutAllBtn = $('logout-all-btn');
  if (logoutAllBtn) {
    logoutAllBtn.addEventListener('click', async () => {
      if (!window.confirm('Log out from ALL devices? You will need to enter your PIN again.')) return;
      try { await fetch('/api/logout-all', { method: 'POST', credentials: 'same-origin' }); } catch {}
      clearLocalAuth();
      showScreen('auth');
      showNormalAuth();
      toast('Logged out from all devices', 'info');
    });
  }

  const guestBtn = $('guest-btn');
  if (guestBtn) {
    guestBtn.addEventListener('click', async () => {
      const guestName = 'Guest_' + Math.floor(Math.random() * 10000);
      myName = guestName;
      myDbId = null;
      persistentId = newGuestId();
      localStorage.setItem('ludoPlayerId', persistentId);
      localStorage.setItem('ludoName', guestName);
      localStorage.removeItem('ludoDbId');
      $('auth-stats')?.classList.add('hidden');
      if (socket.connected) socket.emit('identify', { persistentId: persistentId, name: guestName, dbId: null, roomId: myRoomId || undefined });
      showScreen('lobby');
      $('share-url').value = getShareUrl();
      toast('Playing as Guest', 'info');
    });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
//  LOBBY
// ══════════════════════════════════════════════════════════════════════════════
$('add-local-btn').addEventListener('click', async () => {
  const loadPlayers = async () => {
    const res = await fetch('/api/players');
    return await res.json();
  };

  const showPlayersModal = async () => {
    try {
      const players = await loadPlayers();
      
      let html = `<div class="local-players-scroll">`;
      if (players && players.length > 0) {
        players.forEach(p => {
          let classColor = '#0284c7';
          let classBg = '#e0f2fe';
          let classBorder = '#bae6fd';
          if (p.rankClass === 'S++') { classColor = '#dc2626'; classBg = '#fef2f2'; classBorder = '#fecaca'; }
          else if (p.rankClass === 'S') { classColor = '#d97706'; classBg = '#fffbeb'; classBorder = '#fde68a'; }
          else if (p.rankClass === 'A') { classColor = '#059669'; classBg = '#ecfdf5'; classBorder = '#a7f3d0'; }
          else if (p.rankClass === 'B') { classColor = '#2563eb'; classBg = '#eff6ff'; classBorder = '#bfdbfe'; }
          else if (p.rankClass === 'C') { classColor = '#475569'; classBg = '#f8fafc'; classBorder = '#e2e8f0'; }

          const initial = (p.name || 'P').charAt(0).toUpperCase();

          html += `
            <div class="local-player-item">
              <div style="display: flex; align-items: center; gap: 12px;">
                <div style="width: 36px; height: 36px; border-radius: 10px; background: linear-gradient(135deg, #0284c7, #2563eb); color: white; display: flex; align-items: center; justify-content: center; font-family: 'Rajdhani', sans-serif; font-weight: 800; font-size: 1.1rem; box-shadow: 0 2px 6px rgba(2, 132, 199, 0.25);">
                  ${initial}
                </div>
                <div class="local-player-info">
                  <span class="local-player-name">${escapeHtml(p.name)}</span>
                  <div class="local-player-meta">
                    <span class="local-badge-wins">${CLIENT_ICONS.trophy} <span>${p.gamesWon ?? 0} Wins</span></span>
                    <span class="local-badge-tier" style="color: ${classColor}; background: ${classBg}; border: 1px solid ${classBorder};">Tier ${p.rankClass || 'C'}</span>
                  </div>
                </div>
              </div>
              <div style="display: flex; gap: 8px; align-items: center;">
                <button type="button" class="btn-local-add" onclick="window.selectLocalPlayer(${p.id}, '${escapeHtml(p.name).replace(/'/g, "\\'")}')">+ Add</button>
                <button type="button" class="btn-local-del" onclick="window.deletePlayer(${p.id}, '${escapeHtml(p.name).replace(/'/g, "\\'")}', event)" title="Delete Player">${CLIENT_ICONS.trash}</button>
              </div>
            </div>
          `;
        });
      } else {
        html += `
          <div style="padding: 24px 16px; text-align: center; color: #64748b; font-size: 0.95rem; font-weight: 600;">
            No saved players found yet. Create a player below!
          </div>
        `;
      }
      html += `</div>`;
      html += `
        <div class="create-local-section">
          <div class="create-local-label">
            <span>+ OR CREATE NEW PLAYER PROFILE</span>
          </div>
          <input type="text" id="new-local-name" class="create-local-input" placeholder="Type new player name..." autocomplete="off">
          <input type="password" id="new-local-pin" class="create-local-input" placeholder="Create 4-digit PIN" inputmode="numeric" maxlength="4" autocomplete="new-password" style="margin-top: 8px;">
        </div>
      `;
      
      window.selectLocalPlayer = (dbId, name) => {
        Swal.close();
        socket.emit('addLocalPlayer', { name, hostId: persistentId, dbId: dbId || null });
      };

      window.deletePlayer = async (dbId, name, e) => {
        if (e) e.stopPropagation();
        const { value: pin, isConfirmed } = await Swal.fire({
          title: 'Delete Player Profile?',
          text: `Enter the 4-digit PIN for "${name || 'this player'}" to confirm permanent deletion:`,
          input: 'password',
          inputAttributes: { maxlength: '4', autocapitalize: 'off', autocorrect: 'off' },
          inputPlaceholder: 'Enter 4-digit PIN (if set)',
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: 'Yes, delete!',
          cancelButtonText: 'Cancel',
          background: '#ffffff',
          color: '#0f172a',
          backdrop: 'rgba(15, 23, 42, 0.45)',
          customClass: {
            popup: 'ludo-modern-modal',
            confirmButton: 'ludo-modal-btn-danger',
            cancelButton: 'ludo-modal-btn-ghost'
          },
          buttonsStyling: false
        });
        if (isConfirmed) {
          try {
            const res = await fetch(`/api/players/${dbId}`, {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ pin: pin || '' })
            });
            const data = await res.json();
            if (!res.ok) {
              return toast(data.error || 'Failed to delete player', 'error');
            }
            toast('Player deleted', 'success');
            setTimeout(() => showPlayersModal(), 300);
          } catch { toast('Failed to delete', 'error'); }
        }
      };

      Swal.fire({
        title: 'Select Local Player',
        html: html,
        showCancelButton: true,
        confirmButtonText: 'Create & Deploy',
        cancelButtonText: 'Close',
        background: '#ffffff',
        color: '#0f172a',
        backdrop: 'rgba(15, 23, 42, 0.45)',
        customClass: {
          popup: 'ludo-modern-modal',
          confirmButton: 'ludo-modal-btn-primary',
          cancelButton: 'ludo-modal-btn-ghost'
        },
        buttonsStyling: false,
        width: 520,
        didOpen: () => {
          const input = document.getElementById('new-local-name');
          if (input) {
            input.addEventListener('keydown', (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                Swal.clickConfirm();
              }
            });
          }
        },
        preConfirm: () => {
          const name = document.getElementById('new-local-name').value.trim();
          const pin = document.getElementById('new-local-pin').value.trim();
          if (!name) {
            Swal.showValidationMessage('Please enter a new name or select one above');
            return false;
          }
          if (!/^\d{4}$/.test(pin)) {
            Swal.showValidationMessage('Create a 4-digit PIN for this profile');
            return false;
          }
          return { name, pin };
        }
      }).then(async (result) => {
        if (result.isConfirmed) {
          try {
            const res = await fetch('/api/register', {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...result.value, createOnly: true })
            });
            const data = await res.json();
            if (!res.ok) return toast(data.error || 'Registration failed', 'error');
            socket.emit('addLocalPlayer', { name: data.name, hostId: persistentId, dbId: data.id || null });
          } catch { toast('Server error', 'error'); }
        }
      });
    } catch (e) {
      toast('Could not load players', 'error');
    }
  };
  
  showPlayersModal();
});

if ($('token-count-slider')) {
  $('token-count-slider').addEventListener('input', (e) => {
    const val = parseInt(e.target.value) || 4;
    if ($('token-count-display')) $('token-count-display').textContent = val;
    socket.emit('updateSettings', { tokensPerPlayer: val });
  });

  $('token-count-slider').addEventListener('change', (e) => {
    const val = parseInt(e.target.value) || 4;
    if ($('token-count-display')) $('token-count-display').textContent = val;
    socket.emit('updateSettings', { tokensPerPlayer: val });
  });
}

if ($('add-bot-btn')) {
  $('add-bot-btn').addEventListener('click', () => {
    socket.emit('addBot');
  });
}

if ($('block-rule-toggle')) {
  $('block-rule-toggle').addEventListener('change', (e) => {
    socket.emit('updateSettings', { enableBlockRule: e.target.checked });
  });
}

socket.on('settingsUpdated', (settings) => {
  if ($('token-count-slider') && settings.tokensPerPlayer !== undefined) {
    $('token-count-slider').value = settings.tokensPerPlayer;
    if ($('token-count-display')) $('token-count-display').textContent = settings.tokensPerPlayer;
  }
  if ($('block-rule-toggle') && settings.enableBlockRule !== undefined) {
    $('block-rule-toggle').checked = settings.enableBlockRule;
  }
});

$('start-btn').addEventListener('click', () => {
  const slider = $('token-count-slider');
  const tokensVal = slider ? (parseInt(slider.value) || 4) : 4;
  const blockVal = $('block-rule-toggle') ? $('block-rule-toggle').checked : true;
  socket.emit('updateSettings', { tokensPerPlayer: tokensVal, enableBlockRule: blockVal });
  socket.emit('startGame', { tokensPerPlayer: tokensVal, enableBlockRule: blockVal });
});

socket.on('lobbyUpdate', (data) => {
  // Never flip away from the board mid-match. gameStarted payloads have no
  // `status`, so also treat a state with `turn` (or a visible game screen)
  // as an active game. Late lobbyUpdates (voice join, stale-socket
  // disconnect, reconnect) previously bounced everyone back to lobby
  // while the server game (and bots) kept playing.
  const gameScreenEl = document.getElementById('game-screen');
  const inActiveGame = !!currentGameState && (
    currentGameState.status === 'PLAYING' ||
    currentGameState.status === 'PAUSED' ||
    currentGameState.status === 'FINISHED' ||
    !!currentGameState.turn ||
    !!(gameScreenEl && !gameScreenEl.classList.contains('hidden'))
  );
  if (inActiveGame) return;
  showScreen('lobby');
  $('share-url').value = getShareUrl();

  if (data && data.tokensPerPlayer !== undefined) {
    if ($('token-count-slider')) $('token-count-slider').value = data.tokensPerPlayer;
    if ($('token-count-display')) $('token-count-display').textContent = data.tokensPerPlayer;
  }
  if (data && data.enableBlockRule !== undefined) {
    if ($('block-rule-toggle')) $('block-rule-toggle').checked = data.enableBlockRule;
  }
  const container = $('lobby-players');
  container.innerHTML = '';
  
  const playersList = Array.isArray(data) ? data : data.players;
  const hostId = Array.isArray(data) ? (playersList[0]?.id) : data.hostId;
  if (hostId) currentHostId = hostId;
  if (data && data.roomId) setMyRoom(data.roomId);

  myColors = playersList.filter(p => !p.isBot && !p.id.startsWith('bot_') && (p.id === persistentId || p.hostId === persistentId)).map(p => p.color);

  const isHost = hostId === persistentId;

  playersList.forEach(p => {
    const c = COLORS[p.color] || { fill: '#888' };
    let owns = '';
    if (p.id === persistentId) owns = ' (You)';
    else if (p.isBot || p.id.startsWith('bot_')) owns = ' (Bot)';
    else if (p.hostId === persistentId) owns = ' (Local)';

    const dc  = !p.connected ? ' · offline' : '';
    
    // In this friendly environment, anyone can edit or kick to avoid stuck lobbies!
    const canEdit = true; 
    
    let colorSelect = `<span style="color:${c.fill};font-weight:700">${p.color || ''}</span>`;
    let removeBtn = '';

    if (canEdit) {
      const allColors = Object.keys(COLORS);
      const takenColors = playersList.filter(x => x.id !== p.id).map(x => x.color);
      let options = '';
      allColors.forEach(colorName => {
        const disabled = takenColors.includes(colorName) ? 'disabled' : '';
        const selected = p.color === colorName ? 'selected' : '';
        const clrInfo = COLORS[colorName];
        const clrLabel = clrInfo && clrInfo.label ? `${colorName} (${clrInfo.label})` : colorName;
        options += `<option value="${colorName}" ${disabled} ${selected}>${clrLabel}</option>`;
      });
      colorSelect = `<select class="glass-input small-select" onchange="window.changePlayerColor('${p.id}', this.value)" style="color:${c.fill};font-weight:800; background: #ffffff; border: 1.5px solid #cbd5e1; padding: 3px 6px; border-radius: 6px; outline: none; margin-left: 8px;">${options}</select>`;
      
      if (p.id !== persistentId) {
        removeBtn = `<button class="pubg-remove-player-btn" onclick="window.removePlayer('${p.id}')" title="Remove Player"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>`;
      }
    }

    const tierName = p.tier || 'PLATINUM';
    const tierSvg = getClientTierSvg(p.tier || p.tierTitle);
    const tierColor = p.tierColor || '#10b981';
    const tierClass = p.tierClass || 'tier-platinum';
    const scoreVal = p.score ? Number(p.score).toLocaleString() : '1,200';
    const winRateVal = p.winRate ?? 50;
    const levelNum = Math.min(99, Math.max(14, Math.round((p.score || 500) / 45)));
    const isThisPlayerHost = (p.id === hostId);

    container.innerHTML += `
      <div class="pubg-operative-card ${tierClass}" style="--player-accent: ${c.fill};">
        <div class="pubg-card-top-strip">
          <span class="pubg-tier-badge" style="color: ${tierColor}; border-color: ${tierColor}88; background: ${tierColor}18;">
            ${tierSvg} <span>${tierName}</span>
          </span>
          ${isThisPlayerHost ? `<span class="pubg-host-badge">SQUAD LEADER</span>` : ''}
        </div>

        <div class="pubg-avatar-wrapper">
          <div class="pubg-avatar-ring" style="border-color: ${c.fill}; box-shadow: 0 0 16px ${c.fill}55;">
            <span style="display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 0 8px ${c.fill});color:${c.fill};">${CLIENT_ICONS.swords}</span>
          </div>
          <span class="pubg-level-tag">LV. ${levelNum}</span>
        </div>

        <div class="pubg-operative-info" style="flex: 1;">
          <div class="pubg-op-name" title="${escapeHtml(p.name)}">
            ${escapeHtml(p.name)} <span class="pubg-you-tag">${owns}</span>
          </div>

          <div class="pubg-badges-row">
            ${p.verified ? `<span class="pubg-verified-badge"><svg class="ui-icon-xs" style="width:10px;height:10px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg> <span>VERIFIED PRO</span></span>` : ''}
            ${p.isBot ? `<span class="pubg-bot-badge">${CLIENT_ICONS.bot} <span>AI • ${p.botTrait || 'TYCOON'}</span></span>` : ''}
          </div>

          <div class="pubg-telemetry-row">
            <span>${CLIENT_ICONS.star} ${scoreVal} RP</span>
            <span>${CLIENT_ICONS.target} ${winRateVal}% WR</span>
            <span class="player-progress" title="Completion">🎯 ${p.progress || 0}%</span>
            ${(p.homeCount || 0) > 0 ? `<span class="home-badge home-badge-inline">🏠 HOME ×${p.homeCount}</span>` : ''}
            <span class="player-ping" data-player-ping="${p.id}" style="color:${(p.ping||0) < 80 ? '#10b981' : (p.ping||0) < 150 ? '#f59e0b' : '#ef4444'};">📶 ${p.ping || 0}ms</span>
            ${p.voiceAvailable ? `<span class="voice-badge-state" data-voice-for="${p.socketId}" style="color:#2563eb;">🎤${p.muted ? ' muted' : ''}</span>` : ''}
          </div>
          <div class="progress-track lobby-progress-track"><span class="progress-bar" style="display:block;width:${Math.min(100, Math.max(0, p.progress || 0))}%;"></span></div>

          <div class="pubg-color-selector">
            <label>TACTICAL SUIT:</label>
            ${colorSelect}
          </div>
        </div>

        <div class="pubg-card-footer">
          <div class="pubg-ready-status">
            <span class="pubg-pulse-dot" style="${!p.connected ? 'background: #ef4444; box-shadow: 0 0 8px #ef4444; animation: none;' : ''}"></span>
            <span class="pubg-ready-text" style="${!p.connected ? 'color: #ef4444;' : ''}">${p.connected ? 'READY' : 'OFFLINE'}</span>
          </div>
          ${removeBtn}
        </div>
      </div>`;
  });

  // Render empty holographic slots up to 4
  const emptyCount = 4 - playersList.length;
  for (let i = 0; i < emptyCount; i++) {
    const slotIdx = playersList.length + i + 1;
    container.innerHTML += `
      <div class="pubg-empty-slot">
        <div class="pubg-slot-num">OPERATIVE 0${slotIdx}</div>
        <div class="pubg-slot-hologram">
          <span class="pubg-holo-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></span>
        </div>
        <div class="pubg-slot-actions">
          <button class="pubg-slot-btn btn-add-local" onclick="window.triggerAddLocal()">+ Local Operative</button>
          <button class="pubg-slot-btn btn-add-bot" onclick="window.triggerAddBot()">${CLIENT_ICONS.bot} <span>+ Tactical AI</span></button>
        </div>
      </div>
    `;
  }
  
  window.triggerAddLocal = () => { $('add-local-btn')?.click(); };
  window.triggerAddBot = () => { $('add-bot-btn')?.click(); };
  
  window.changePlayerColor = (playerId, newColor) => {
    socket.emit('changeColor', { playerId, newColor });
  };
  window.removePlayer = (playerId) => {
    socket.emit('removePlayer', { playerId });
  };
  const isSoloHuman = playersList.filter(p => !p.isBot).length <= 1;
  const canForce = isHost || isSoloHuman;
  if (canForce) {
    $('host-settings')?.classList.remove('hidden');
    if ($('token-count-slider')) $('token-count-slider').disabled = false;
    if ($('block-rule-toggle')) $('block-rule-toggle').disabled = false;
    if ($('force-end-btn')) $('force-end-btn').classList.remove('hidden');
    if ($('force-restart-btn')) $('force-restart-btn').classList.remove('hidden');
  } else {
    $('host-settings')?.classList.remove('hidden');
    if ($('token-count-slider')) $('token-count-slider').disabled = true;
    if ($('block-rule-toggle')) $('block-rule-toggle').disabled = true;
    if ($('force-end-btn')) $('force-end-btn').classList.add('hidden');
    if ($('force-restart-btn')) $('force-restart-btn').classList.add('hidden');
  }

  const amIInLobby = playersList.some(p => p.id === persistentId);
  if ((amIInLobby || !!myName) && playersList.length < 4) {
    $('add-local-btn').classList.remove('hidden');
    if ($('add-bot-btn')) $('add-bot-btn').classList.remove('hidden');
  } else {
    $('add-local-btn').classList.add('hidden');
    if ($('add-bot-btn')) $('add-bot-btn').classList.add('hidden');
  }

  const myLobbyPlayer = playersList.find(function (p) { return p.id === persistentId; });
  const iAmLeader = isHost || (myLobbyPlayer && myLobbyPlayer.isHost) || isSoloHuman;
  if (playersList.length >= 2 && iAmLeader) {
    $('start-btn').classList.remove('hidden');
    if (playersList.length >= 2) $('waiting-text').textContent = `${playersList.length} players ready — you are squad leader, hit DEPLOY`;
  } else if (playersList.length >= 2) {
    $('start-btn').classList.add('hidden');
    $('waiting-text').textContent = `${playersList.length} players ready — waiting for squad leader to deploy…`;
  } else {
    $('start-btn').classList.add('hidden');
    $('waiting-text').textContent = playersList.length === 1
      ? 'Add a bot or local player, or share the link…'
      : 'Waiting for squad to form…';
  }
});

// ══════════════════════════════════════════════════════════════════════════════
//  GAME START
// ══════════════════════════════════════════════════════════════════════════════
async function enterGame(data) {
  if (data && !data.status) data.status = 'PLAYING';
  currentGameState = data;
  myColors = data.players.filter(p => !p.isBot && !p.id.startsWith('bot_') && (p.id === persistentId || p.hostId === persistentId)).map(p => p.color);

  try {
    const res = await fetch('/api/board-config' + (myRoomId ? ('?roomId=' + encodeURIComponent(myRoomId)) : ''));
    boardConfig = await res.json();
  } catch (err) {
    console.warn('Could not fetch /api/board-config, using fallback:', err);
  }
  if (!boardConfig) boardConfig = {};
  if (data.basePos) boardConfig.basePos = data.basePos;
  if (data.triangleDefs) boardConfig.triangleDefs = data.triangleDefs;
  // Per-room seat config wins over the shared fetch (concurrent matches).
  if (data.colorStart) boardConfig.COLOR_START = data.colorStart;
  if (data.homeColumns) boardConfig.HOME_COLUMNS = data.homeColumns;
  if (data.cagePixels) boardConfig.CAGE_PIXELS = data.cagePixels;
  if (data.homePixels) boardConfig.HOME_PIXELS = data.homePixels;
  if (data.roomId) setMyRoom(data.roomId);
  const tokensCount = data.tokensPerPlayer || (data.tokens && Object.values(data.tokens)[0]?.length) || boardConfig.tokensPerPlayer || 4;
  boardConfig.tokensPerPlayer = tokensCount;
  if (currentGameState) currentGameState.tokensPerPlayer = tokensCount;

  try {
    renderBoard(data.players);
    initStatusCards(data.players);
    updateStatusCards(data.players, data.tokens, data.rankings || []);
    updateTokenPositions(data.tokens);
  } catch (renderErr) {
    // Never trap the player in the lobby because of a render error:
    // the game is live on the server, so always show the board screen.
    console.error('Enter-game render failed:', renderErr);
  }
  
  const myPlayer = (data.players || []).find(p => p.id === persistentId);
  const isHost = (myPlayer && myPlayer.isHost) || (currentHostId === persistentId) || (data.hostId && data.hostId === persistentId);
  const isSoloHuman = (data.players || []).filter(p => !p.isBot).length <= 1;
  const canForce = isHost || isSoloHuman;

  if (canForce && $('force-restart-btn')) {
    $('force-restart-btn').classList.remove('hidden');
  } else if ($('force-restart-btn')) {
    $('force-restart-btn').classList.add('hidden');
  }

  if (canForce && $('force-end-btn')) {
    $('force-end-btn').classList.remove('hidden');
  } else if ($('force-end-btn')) {
    $('force-end-btn').classList.add('hidden');
  }

  showScreen('game');
  updateTurnUI(data.turn);
}

socket.on('gameStarted', data => {
  if (typeof Swal !== 'undefined' && Swal.isVisible()) Swal.close();
  if (data.hostId) currentHostId = data.hostId;
  enterGame(data);
});
socket.on('gameStateRecovery', data => {
  if (data.status === 'LOBBY') return;
  enterGame(data).then(() => {
    if (data.status === 'PAUSED') $('pause-overlay').classList.remove('hidden');
    else $('pause-overlay').classList.add('hidden');

    // Check if it's our turn, we've rolled, and we have valid moves
    if (data.hasRolled && data.turn && data.turn.color && myColors.includes(data.turn.color)) {
      if (data.validMoves && data.validMoves.length > 0) {
        highlightTokens(data.validMoves, data.turn.color, data.diceRoll);
      } else {
        $('token-choices').classList.remove('hidden'); 
      }
    }
  });
});

// ══════════════════════════════════════════════════════════════════════════════
//  SVG BOARD RENDERING
// ══════════════════════════════════════════════════════════════════════════════
const SVG_NS = 'http://www.w3.org/2000/svg';
const CELL = 60;
function px(row, col) { return { x: col * CELL, y: row * CELL }; }
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function renderBoard(players) {
  const svg = $('ludo-board');
  svg.innerHTML = '';
  const activeColors = players.map(p => p.color);

  // Background
  svg.appendChild(svgEl('rect', { width: 900, height: 900, fill: 'rgba(255, 255, 255, 0.5)', rx: 16 }));

  // ── Bases ──
  const basePos = (boardConfig && boardConfig.basePos) || { Red: {x:0,y:0}, Green: {x:540,y:0}, Blue: {x:540,y:540}, Yellow: {x:0,y:540} };
  const cornerDefaults = [{x:0,y:0}, {x:540,y:0}, {x:540,y:540}, {x:0,y:540}];
  activeColors.forEach((color, idx) => {
    const bp = basePos[color] || cornerDefaults[idx % 4];
    if (!bp) return;
    const c = COLORS[color] || { fill: '#888' };
    // Outer base
    svg.appendChild(svgEl('rect', {
      x: bp.x+10, y: bp.y+10, width: 340, height: 340,
      fill: c.fill, 'fill-opacity': 0.15, stroke: c.fill, 'stroke-opacity': 0.6,
      rx: 20, 'stroke-width': 2
    }));
    // Inner box
    svg.appendChild(svgEl('rect', {
      x: bp.x+60, y: bp.y+60, width: 240, height: 240,
      fill: 'rgba(255, 255, 255, 0.7)', rx: 16, stroke: c.fill, 'stroke-opacity': 0.5, 'stroke-width': 1
    }));
    
    // Cages using perfectly centered pixel coords
    const cageList = (boardConfig && boardConfig.CAGE_PIXELS && boardConfig.CAGE_PIXELS[color]) || [];
    cageList.slice(0, boardConfig.tokensPerPlayer || 4).forEach(pos => {
      svg.appendChild(svgEl('circle', {
        cx: pos.x, cy: pos.y, r: 26,
        fill: 'rgba(0,0,0,0.03)', stroke: c.fill, 'stroke-opacity': 0.6, 'stroke-width': 2
      }));
    });
  });

  // ── Path squares ──
  boardConfig.COMMON_PATH.forEach((pos, i) => {
    const p = px(pos.row, pos.col);
    let fillColor = 'rgba(255,255,255,0.6)';
    let strokeColor = 'rgba(0,0,0,0.1)';
    for (const [clr, idx] of Object.entries(boardConfig.COLOR_START)) {
      if (idx === i && activeColors.includes(clr)) {
        fillColor = (COLORS[clr] ? COLORS[clr].fill : '#888') + '40';
        strokeColor = COLORS[clr] ? COLORS[clr].fill : '#888';
      }
    }
    svg.appendChild(svgEl('rect', {
      x: p.x + 2, y: p.y + 2, width: 56, height: 56,
      fill: fillColor, stroke: strokeColor, 'stroke-width': 1, rx: 6
    }));
    if ((boardConfig.SAFE_SQUARES || []).includes(i)) {
      const star = svgEl('polygon', {
        points: '30,13 34,23 45,23 36,30 40,41 30,34 20,41 24,30 15,23 26,23',
        transform: `translate(${p.x}, ${p.y})`,
        fill: '#f59e0b',
        stroke: '#d97706',
        'stroke-width': '1.2'
      });
      svg.appendChild(star);
    }
  });

  // ── Home columns ──
  activeColors.forEach(color => {
    const c = COLORS[color] || { fill: '#888' };
    if (!boardConfig.HOME_COLUMNS || !boardConfig.HOME_COLUMNS[color]) return;
    boardConfig.HOME_COLUMNS[color].forEach(pos => {
      const p = px(pos.row, pos.col);
      svg.appendChild(svgEl('rect', {
        x: p.x + 2, y: p.y + 2, width: 56, height: 56,
        fill: c.fill, 'fill-opacity': 0.4, stroke: c.fill, 'stroke-opacity': 0.8,
        rx: 6, 'stroke-width': 1
      }));
    });
  });

  // ── Center home triangle ──
  const cx = 7 * CELL + 30, cy = 7 * CELL + 30;
  const triangleDefs = (boardConfig && boardConfig.triangleDefs) || {
    Red:    `${6*CELL},${6*CELL} ${6*CELL},${9*CELL} ${7.5*CELL},${7.5*CELL}`,
    Green:  `${6*CELL},${6*CELL} ${9*CELL},${6*CELL} ${7.5*CELL},${7.5*CELL}`,
    Blue:   `${9*CELL},${9*CELL} ${9*CELL},${6*CELL} ${7.5*CELL},${7.5*CELL}`,
    Yellow: `${9*CELL},${9*CELL} ${6*CELL},${9*CELL} ${7.5*CELL},${7.5*CELL}`
  };
  const fallbackTris = [
    `${6*CELL},${6*CELL} ${6*CELL},${9*CELL} ${7.5*CELL},${7.5*CELL}`,
    `${6*CELL},${6*CELL} ${9*CELL},${6*CELL} ${7.5*CELL},${7.5*CELL}`,
    `${9*CELL},${9*CELL} ${9*CELL},${6*CELL} ${7.5*CELL},${7.5*CELL}`,
    `${9*CELL},${9*CELL} ${6*CELL},${9*CELL} ${7.5*CELL},${7.5*CELL}`
  ];
  activeColors.forEach((color, idx) => {
    const pts = triangleDefs[color] || fallbackTris[idx % 4];
    const c = COLORS[color] || { fill: '#888' };
    svg.appendChild(svgEl('polygon', {
      points: pts,
      fill: c.fill, 'fill-opacity': 0.6,
      stroke: c.fill, 'stroke-width': 1, 'stroke-opacity': 0.8
    }));
  });
  svg.appendChild(svgEl('circle', {
    cx, cy, r: 25, fill: 'rgba(255,255,255,0.8)', stroke: 'rgba(0,0,0,0.1)', 'stroke-width': 2
  }));
  svg.appendChild(svgEl('text', {
    x: cx, y: cy + 2, fill: 'rgba(0,0,0,0.7)',
    'font-size': 14, 'font-weight': 700, 'text-anchor': 'middle', 'dominant-baseline': 'middle'
  })).textContent = 'HOME';

  // ── Trophy layer ──
  const trophyLayer = svgEl('g', { id: 'trophies-layer' });
  svg.appendChild(trophyLayer);

  // ── Token layer ──
  const tokenLayer = svgEl('g', { id: 'tokens-layer' });
  svg.appendChild(tokenLayer);

  // ── Defs: drop shadow + 3D gradients per active color ──
  const defs = svgEl('defs');
  let defsHtml = `
    <filter id="tokenShadow" x="-50%" y="-50%" width="200%" height="200%">
      <feDropShadow dx="0" dy="3.5" stdDeviation="3.5" flood-color="#0f172a" flood-opacity="0.38"/>
    </filter>
  `;
  activeColors.forEach(color => {
    const c = COLORS[color] || { fill: '#888', dark: '#333', light: '#ddd' };
    defsHtml += `
      <radialGradient id="tokenHead-${color}" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
        <stop offset="35%" stop-color="${c.light || c.fill}"/>
        <stop offset="75%" stop-color="${c.fill}"/>
        <stop offset="100%" stop-color="${c.dark || '#1e293b'}"/>
      </radialGradient>
      <linearGradient id="tokenBody-${color}" x1="20%" y1="0%" x2="80%" y2="100%">
        <stop offset="0%" stop-color="${c.light || c.fill}"/>
        <stop offset="45%" stop-color="${c.fill}"/>
        <stop offset="100%" stop-color="${c.dark || '#0f172a'}"/>
      </linearGradient>
      <linearGradient id="tokenBase-${color}" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.9"/>
        <stop offset="40%" stop-color="${c.light || c.fill}"/>
        <stop offset="100%" stop-color="${c.dark || '#334155'}"/>
      </linearGradient>
    `;
  });
  defs.innerHTML = defsHtml;
  svg.insertBefore(defs, svg.firstChild);

  activeColors.forEach(color => {
    const c = COLORS[color] || { fill: '#888', dark: '#333', light: '#ddd' };
    const numTokens = (currentGameState && currentGameState.tokensPerPlayer) || boardConfig.tokensPerPlayer || 4;
    for (let i = 0; i < numTokens; i++) {
      // Modern sculpted 3D Pawn token
      const group = svgEl('g', {
        id: `token-${color}-${i}`,
        class: 'token', cursor: 'pointer'
      });
      
      const mesh = svgEl('g', {
        class: 'token-mesh',
        filter: 'url(#tokenShadow)'
      });

      // Beveled metallic pedestal base
      const baseOuter = svgEl('ellipse', {
        cx: 0, cy: 15, rx: 15, ry: 5.5,
        fill: `url(#tokenBase-${color})`,
        stroke: 'rgba(255,255,255,0.7)', 'stroke-width': 0.8
      });
      // Inner color-matched platform
      const baseInner = svgEl('ellipse', {
        cx: 0, cy: 13, rx: 12, ry: 4,
        fill: `url(#tokenBody-${color})`,
        stroke: 'rgba(255,255,255,0.4)', 'stroke-width': 0.6
      });
      // Sculpted contoured pawn waist & body
      const bodyPath = svgEl('path', {
        d: "M -9.5,13 C -7.5,9 -4.5,3 -4.5,-2 C -4.5,-6 -5.5,-8 -5.5,-12 C -5.5,-17 -2.5,-21 0,-21 C 2.5,-21 5.5,-17 5.5,-12 C 5.5,-8 4.5,-6 4.5,-2 C 4.5,3 7.5,9 9.5,13 Z",
        fill: `url(#tokenBody-${color})`,
        stroke: 'rgba(255,255,255,0.75)', 'stroke-width': 1.1
      });
      // Specular flank highlight
      const bodyGloss = svgEl('path', {
        d: "M -3.2,-2 C -3.2,3 -5,7 -6.5,10",
        stroke: 'rgba(255,255,255,0.55)', 'stroke-width': 1.5,
        'stroke-linecap': 'round', fill: 'none'
      });
      // Spherical Gem Crown
      const headCircle = svgEl('circle', {
        cx: 0, cy: -14, r: 7.5,
        fill: `url(#tokenHead-${color})`,
        stroke: 'rgba(255,255,255,0.85)', 'stroke-width': 1
      });
      // Specular gloss crescent on crown
      const headGloss = svgEl('ellipse', {
        cx: -2.5, cy: -16.5, rx: 2.8, ry: 1.6,
        fill: 'rgba(255,255,255,0.92)',
        transform: 'rotate(-25 -2.5 -16.5)'
      });
      // Glowing center core jewel / emblem
      const coreHalo = svgEl('circle', {
        cx: 0, cy: 3.5, r: 3,
        fill: '#ffffff', opacity: 0.95
      });
      const coreGem = svgEl('circle', {
        cx: 0, cy: 3.5, r: 1.8,
        fill: c.fill
      });

      mesh.appendChild(baseOuter);
      mesh.appendChild(baseInner);
      mesh.appendChild(bodyPath);
      mesh.appendChild(bodyGloss);
      mesh.appendChild(headCircle);
      mesh.appendChild(headGloss);
      mesh.appendChild(coreHalo);
      mesh.appendChild(coreGem);
      group.appendChild(mesh);

      // Tactical glowing beacon ring for selectable pawns
      const pulseRing = svgEl('circle', {
        class: 'token-pulse-ring',
        cx: 0, cy: 15, r: 17,
        fill: 'none', stroke: '#10b981', 'stroke-width': 2.5
      });
      group.appendChild(pulseRing);

      // Generous transparent touch hit target (r=26)
      const hitArea = svgEl('circle', {
        class: 'token-hit-area',
        cx: 0, cy: 0, r: 26,
        fill: 'transparent', cursor: 'pointer'
      });
      group.appendChild(hitArea);
      
      const onSelect = (e) => {
        if (group.classList.contains('selectable')) {
          if (e) {
            e.preventDefault();
            e.stopPropagation();
          }
          socket.emit('selectToken', { tokenIndex: i });
          clearHighlights();
        }
      };
      group.addEventListener('click', onSelect);
      group.addEventListener('touchend', onSelect);
      tokenLayer.appendChild(group);
    }
  });
}

// ── Token position helpers ───────────────────────────────────────────────────
function stepToCoord(color, step) {
  if (step === 0) return null; 
  if (step >= 1 && step <= 51) {
    const idx = (boardConfig.COLOR_START[color] + step - 1) % 52;
    return boardConfig.COMMON_PATH[idx];
  }
  if (step >= 52 && step <= 56) return boardConfig.HOME_COLUMNS[color][step - 52];
  return {row: 7, col: 7}; 
}

function stepToPixel(color, step, tokenIndex) {
  const safeIdx = Math.max(0, Math.min(5, tokenIndex || 0));
  if (step === 0) {
    const list = (boardConfig && boardConfig.CAGE_PIXELS && boardConfig.CAGE_PIXELS[color]) || [];
    return list[safeIdx] || list[0] || { x: 125, y: 115 };
  }
  if (step === 57) {
    const list = (boardConfig && boardConfig.HOME_PIXELS && boardConfig.HOME_PIXELS[color]) || [];
    return list[safeIdx] || list[0] || { x: 450, y: 450 };
  }
  const coord = stepToCoord(color, step);
  if (!coord) return { x: 450, y: 450 };
  return { x: coord.col * CELL + 30, y: coord.row * CELL + 30 }; // center of cell
}

function getTokenEl(color, idx) { return $(`token-${color}-${idx}`); }

function updateTokenPositions(tokensObj) {
  if (!tokensObj || !boardConfig) return;

  const posMap = {};
  const activeColors = currentGameState.players.map(p => p.color);

  activeColors.forEach(color => {
    if (!tokensObj[color]) return;
    tokensObj[color].forEach((step, i) => {
      const p = stepToPixel(color, step, i);
      const key = `${p.x},${p.y}`;
      if (!posMap[key]) posMap[key] = [];
      posMap[key].push({ color, i, step, px: p });
    });
  });

  Object.values(posMap).forEach(group => {
    const isClustered = group.length > 1;
    group.forEach((t, idx) => {
      const el = getTokenEl(t.color, t.i);
      if (!el) return;
      let ox = 0, oy = 0;
      let scale = 1;
      if (isClustered && t.step > 0 && t.step < 57) {
        const offsets = [[-11, -11], [11, -11], [-11, 11], [11, 11], [0, -14], [0, 14]];
        ox += offsets[idx]?.[0] ?? 0;
        oy += offsets[idx]?.[1] ?? 0;
        scale = 0.82;
      }
      el.setAttribute('transform', `translate(${t.px.x + ox}, ${t.px.y + oy}) scale(${scale})`);
    });
  });
}

// ══════════════════════════════════════════════════════════════════════════════
//  STATUS CARDS & PER-PLAYER DICE
// ══════════════════════════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════════════════════
//  TACTICAL 3D CASINO PHYSICS CANVAS DICE ENGINE
// ══════════════════════════════════════════════════════════════════════════════
const DICE_SIZE = 28;
const s = DICE_SIZE;

// 8 vertices in local object space (Front = -Z, Back = +Z, Top = -Y, Bottom = +Y, Right = +X, Left = -X)
const DICE_BASE_VERTS = [
  [-s, -s, -s], // 0: left,  top,    front
  [ s, -s, -s], // 1: right, top,    front
  [ s,  s, -s], // 2: right, bottom, front
  [-s,  s, -s], // 3: left,  bottom, front
  [-s, -s,  s], // 4: left,  top,    back
  [ s, -s,  s], // 5: right, top,    back
  [ s,  s,  s], // 6: right, bottom, back
  [-s,  s,  s]  // 7: left,  bottom, back
];

// Standard casino layout: opposite sides sum to 7: (1,6), (2,5), (3,4)
// Winding order is counter-clockwise when viewed from OUTSIDE the cube
const DICE_FACES = [
  // Face 1: Front (Z = -s)
  { val: 1, verts: [0, 1, 2, 3], normal: [ 0,  0, -1], uAxis: [ 1,  0,  0], vAxis: [ 0,  1,  0] },
  // Face 6: Back (Z = +s)
  { val: 6, verts: [5, 4, 7, 6], normal: [ 0,  0,  1], uAxis: [-1,  0,  0], vAxis: [ 0,  1,  0] },
  // Face 2: Top (Y = -s)
  { val: 2, verts: [4, 5, 1, 0], normal: [ 0, -1,  0], uAxis: [ 1,  0,  0], vAxis: [ 0,  0, -1] },
  // Face 5: Bottom (Y = +s)
  { val: 5, verts: [3, 2, 6, 7], normal: [ 0,  1,  0], uAxis: [ 1,  0,  0], vAxis: [ 0,  0,  1] },
  // Face 3: Right (X = +s)
  { val: 3, verts: [1, 5, 6, 2], normal: [ 1,  0,  0], uAxis: [ 0,  0,  1], vAxis: [ 0,  1,  0] },
  // Face 4: Left (X = -s)
  { val: 4, verts: [4, 0, 3, 7], normal: [-1,  0,  0], uAxis: [ 0,  0, -1], vAxis: [ 0,  1,  0] }
];

// Target rotations to bring each face cleanly to Front (normal = [0, 0, -1])
const DICE_TARGET_ROTS = {
  1: [0, 0, 0],
  6: [0, Math.PI, 0],
  3: [0, Math.PI / 2, 0],
  4: [0, -Math.PI / 2, 0],
  2: [Math.PI / 2, 0, 0],
  5: [-Math.PI / 2, 0, 0]
};

// Normalized authentic casino pip coordinates inside the face (-0.52 to +0.52)
const DICE_PIPS = {
  1: [[0, 0]],
  2: [[-0.52, -0.52], [0.52, 0.52]],
  3: [[-0.52, -0.52], [0, 0], [0.52, 0.52]],
  4: [[-0.52, -0.52], [0.52, -0.52], [-0.52, 0.52], [0.52, 0.52]],
  5: [[-0.52, -0.52], [0.52, -0.52], [0, 0], [-0.52, 0.52], [0.52, 0.52]],
  6: [[-0.52, -0.52], [-0.52, 0], [-0.52, 0.52], [0.52, -0.52], [0.52, 0], [0.52, 0.52]]
};

const DiceRenderers = {};

function rotate3DPoint([x, y, z], [rx, ry, rz]) {
  const y1 = y * Math.cos(rx) - z * Math.sin(rx);
  const z1 = y * Math.sin(rx) + z * Math.cos(rx);
  const x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
  const z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
  const x3 = x2 * Math.cos(rz) - y1 * Math.sin(rz);
  const y3 = x2 * Math.sin(rz) + y1 * Math.cos(rz);
  return [x3, y3, z2];
}

function drawPhysicalPip(ctx, x, y, r, isAce) {
  ctx.save();

  // Subtle outer soft shadow/indent ring
  ctx.beginPath();
  ctx.arc(x, y + 0.6, r + 0.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
  ctx.fill();

  // Core enamel
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (isAce) {
    const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.08, x, y, r);
    grad.addColorStop(0, '#f43f5e'); // ruby light
    grad.addColorStop(0.65, '#e11d48'); // rich crimson
    grad.addColorStop(1, '#9f1239'); // deep shadow
    ctx.fillStyle = grad;
  } else {
    const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.08, x, y, r);
    grad.addColorStop(0, '#334155'); // slate highlight
    grad.addColorStop(0.7, '#0f172a'); // deep obsidian
    grad.addColorStop(1, '#020617'); // shadow
    ctx.fillStyle = grad;
  }
  ctx.fill();

  // Specular gleam dot
  ctx.beginPath();
  ctx.arc(x - r * 0.32, y - r * 0.32, r * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fill();

  ctx.restore();
}

function render3DCanvasDie(state, rot, bounce = 0) {
  const { ctx, canvas } = state;
  if (!ctx || !canvas) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2 - bounce;

  // Realistic dynamic floor shadow tracking bounce height
  const shadowY = h / 2 + DICE_SIZE * 1.15;
  const shadowScale = Math.max(0.25, 1 - bounce / 28);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, shadowY, DICE_SIZE * 1.25 * shadowScale, DICE_SIZE * 0.38 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(15, 23, 42, ${0.24 * shadowScale})`;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, shadowY, DICE_SIZE * 0.75 * shadowScale, DICE_SIZE * 0.22 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(15, 23, 42, ${0.18 * shadowScale})`;
  ctx.fill();
  ctx.restore();

  // Project 3D vertices with perspective
  const d = 210;
  const projectedVerts = DICE_BASE_VERTS.map(v => {
    const [rx, ry, rz] = rotate3DPoint(v, rot);
    const p = d / (d + rz);
    return [cx + rx * p, cy + ry * p, rz, p];
  });

  // Calculate face depths and screen-space cross product (winding order)
  const visibleFaces = [];
  DICE_FACES.forEach(f => {
    const p0 = projectedVerts[f.verts[0]];
    const p1 = projectedVerts[f.verts[1]];
    const p2 = projectedVerts[f.verts[2]];
    const cross = (p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0]);
    if (cross > 0.05) {
      const tNormal = rotate3DPoint(f.normal, rot);
      const avgZ = f.verts.reduce((sum, idx) => sum + projectedVerts[idx][2], 0) / 4;
      visibleFaces.push({ ...f, avgZ, tNormal });
    }
  });

  // Painter's algorithm: draw further faces (larger avgZ) first, closest faces (smaller avgZ) last
  visibleFaces.sort((a, b) => b.avgZ - a.avgZ);

  // Directional lighting from top-left
  const lightDir = [-0.35, -0.65, -0.68];
  const lLen = Math.hypot(...lightDir);
  const nl = lightDir.map(v => v / lLen);

  visibleFaces.forEach(f => {
    const pts = f.verts.map(i => projectedVerts[i]);
    const dot = f.tNormal[0] * nl[0] + f.tNormal[1] * nl[1] + f.tNormal[2] * nl[2];
    const brightness = Math.max(0.68, Math.min(1.0, 0.86 + dot * 0.22));

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.lineTo(pts[3][0], pts[3][1]);
    ctx.closePath();

    // Fill face with porcelain/ivory acrylic gradient
    const grad = ctx.createLinearGradient(pts[0][0], pts[0][1], pts[2][0], pts[2][1]);
    const cHigh = Math.round(255 * brightness);
    const cLow = Math.round(236 * brightness);
    grad.addColorStop(0, `rgb(${cHigh}, ${cHigh}, ${Math.min(255, cHigh + 2)})`);
    grad.addColorStop(1, `rgb(${cLow}, ${cLow}, ${cLow + 2})`);
    ctx.fillStyle = grad;
    ctx.fill();

    // Solid border definition
    ctx.strokeStyle = `rgba(148, 163, 184, ${0.45 + (1 - brightness) * 0.35})`;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Clip strictly to face polygon so pips never leak outside
    ctx.clip();

    // Draw pips on this face using true 3D surface coordinates
    const pips = DICE_PIPS[f.val] || [];
    const isAce = (f.val === 1);
    pips.forEach(([pu, pv]) => {
      const pip3D = [
        f.normal[0] * DICE_SIZE + f.uAxis[0] * DICE_SIZE * pu + f.vAxis[0] * DICE_SIZE * pv,
        f.normal[1] * DICE_SIZE + f.uAxis[1] * DICE_SIZE * pu + f.vAxis[1] * DICE_SIZE * pv,
        f.normal[2] * DICE_SIZE + f.uAxis[2] * DICE_SIZE * pu + f.vAxis[2] * DICE_SIZE * pv
      ];
      const [rx, ry, rz] = rotate3DPoint(pip3D, rot);
      const p = d / (d + rz);
      const pipX = cx + rx * p;
      const pipY = cy + ry * p;
      const pipR = (isAce ? 6.5 : 4.4) * p;

      drawPhysicalPip(ctx, pipX, pipY, pipR, isAce);
    });

    ctx.restore();
  });
}

function initCanvasDice(playerId, initialVal = 1) {
  const canvas = $(`dice-canvas-${playerId}`);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const target = DICE_TARGET_ROTS[initialVal] || DICE_TARGET_ROTS[1];
  const restingRot = [target[0] - 0.08, target[1] + 0.12, 0];

  DiceRenderers[playerId] = {
    canvas,
    ctx,
    curRot: [...restingRot],
    isRolling: false,
    currentValue: initialVal
  };

  render3DCanvasDie(DiceRenderers[playerId], restingRot, 0);
}

function createDiceHTML(id) {
  return `
    <div class="dice-scene" id="scene-${id}" onclick="handleRollClick('${id}')" title="Click to Roll!">
      <canvas id="dice-canvas-${id}" class="dice-3d-canvas" width="120" height="120"></canvas>
    </div>`;
}

window.handleRollClick = function(playerId) {
  const btn = $(`roll-btn-${playerId}`);
  if (!btn || btn.disabled) {
    wobbleDie(playerId);
    return;
  }
  btn.disabled = true;
  btn.classList.add('disabled');
  const sc = $(`scene-${playerId}`);
  if (sc) sc.classList.remove('can-roll');
  socket.emit('rollDice');
};

function initStatusCards(players) {
  const container = $('player-status-cards');
  container.innerHTML = '';
  
  players.forEach(p => {
    const c = COLORS[p.color] || { fill: '#888' };
    const owns = (p.id === persistentId) ? ' (You)' : '';
    const tierSvg = getClientTierSvg(p.tier || p.tierTitle);
    const tierName = p.tier || 'PLATINUM';
    const verifiedIcon = p.verified ? '<svg class="ui-icon-xs" style="display:inline-block;vertical-align:middle;color:#0284c7;width:12px;height:12px;margin-left:3px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>' : '';
    const botTag = p.isBot ? `<span style="font-size:0.65rem; color:#c084fc; font-weight:800; margin-left:3px; display:inline-flex; align-items:center; gap:2px;">${CLIENT_ICONS.bot} ${p.botTrait || 'AI'}</span>` : '';
    
    // Create card
    const card = document.createElement('div');
    card.className = 'status-card';
    card.id = `status-card-${p.id}`;
    card.style.borderLeftColor = c.fill;
    
    card.innerHTML = `
      <div class="player-info">
        <div class="player-name" style="color:${c.fill}; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
          <span style="font-weight:800;">${escapeHtml(p.name)}${owns}</span>
          ${verifiedIcon}
          ${botTag}
          <span style="font-size: 0.65rem; padding: 1px 6px; border-radius: 4px; background: ${p.tierColor || '#10b981'}22; color: ${p.tierColor || '#10b981'}; border: 1px solid ${p.tierColor || '#10b981'}55; font-weight: 800; font-family:'Rajdhani',sans-serif;">${tierSvg} <span>${tierName}</span></span>
        </div>
        <span class="status-nums">
          <span title="Active" id="active-stat-${p.id}" style="display:inline-flex;align-items:center;gap:3px;">${CLIENT_ICONS.swords} 0</span>
          <span title="Home" id="home-stat-${p.id}" style="display:inline-flex;align-items:center;gap:3px;">${CLIENT_ICONS.home} 0/${boardConfig.tokensPerPlayer}</span>
        </span>
        <span class="home-badge" id="home-badge-${p.id}" style="display:none;">🏠 HOME <span id="home-badge-count-${p.id}"></span></span>
        <span class="progress-wrap" title="Completion">
          <span class="progress-track"><span class="progress-bar" id="progress-bar-${p.id}"></span></span>
          <span class="progress-pct" id="progress-pct-${p.id}">0%</span>
        </span>
      </div>
      <div class="dice-wrapper">
        ${createDiceHTML(p.id)}
      </div>
      <div class="roll-action">
        <button id="roll-btn-${p.id}" class="btn primary small disabled" disabled>Roll</button>
      </div>
    `;
    container.appendChild(card);

    // Initialize 3D canvas die for this player
    initCanvasDice(p.id, p.lastRoll || 1);

    // Bind roll button
    $(`roll-btn-${p.id}`).addEventListener('click', () => {
      handleRollClick(p.id);
    });
  });
}

function updateStatusCards(players, tokens, rankings = []) {
  const total = boardConfig?.tokensPerPlayer || 4;
  const medals = ['#1', '#2', '#3', '#4', '#5', '#6'];
  players.forEach(p => {
    const t = tokens[p.color] || Array(total).fill(0);
    const home = t.filter(s => s === 57).length;
    const active = t.filter(s => s > 0 && s < 57).length;
    const progressSteps = t.reduce((a, s) => a + Math.min(Number(s) || 0, 57), 0);
    const progressPct = total > 0 ? Math.round((progressSteps / (total * 57)) * 100) : 0;

    if ($(`active-stat-${p.id}`)) {
      $(`active-stat-${p.id}`).innerHTML = `${CLIENT_ICONS.swords} ${active}`;
      $(`home-stat-${p.id}`).innerHTML = `${CLIENT_ICONS.home} ${home}/${total}`;
    }
    const homeBadge = $(`home-badge-${p.id}`);
    if (homeBadge) {
      homeBadge.style.display = home > 0 ? 'inline-flex' : 'none';
      const hc = $(`home-badge-count-${p.id}`);
      if (hc) hc.textContent = '×' + home;
    }
    const cardEl = $(`status-card-${p.id}`);
    if (cardEl) cardEl.classList.toggle('has-home', home > 0);
    const bar = $(`progress-bar-${p.id}`);
    if (bar) bar.style.width = progressPct + '%';
    const pct = $(`progress-pct-${p.id}`);
    if (pct) pct.textContent = progressPct + '%';

    const rankObj = rankings.find(r => r.playerId === p.id);
    if (rankObj && $(`rank-badge-${p.id}`)) {
      $(`rank-badge-${p.id}`).textContent = medals[rankObj.rank - 1] || '';
    } else if ($(`rank-badge-${p.id}`)) {
      $(`rank-badge-${p.id}`).textContent = '';
    }
  });

  updateTrophies(rankings);
}

function updateTrophies(rankings) {
  const layer = $('trophies-layer');
  if (!layer) return;
  layer.innerHTML = '';
  
  const CELL = 60;
  const TROPHY_CENTERS = {
    Red: { x: 6.6 * CELL, y: 7.5 * CELL },
    Green: { x: 7.5 * CELL, y: 6.6 * CELL },
    Blue: { x: 8.4 * CELL, y: 7.5 * CELL },
    Yellow: { x: 7.5 * CELL, y: 8.4 * CELL }
  };
  const rankColors = ['#f59e0b', '#94a3b8', '#d97706', '#64748b'];
  rankings.forEach(r => {
    const pos = TROPHY_CENTERS[r.color];
    if (pos) {
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
      const circle = svgEl('circle', {
        cx: 0, cy: 0, r: 16,
        fill: rankColors[r.rank - 1] || '#64748b',
        stroke: '#ffffff', 'stroke-width': 2
      });
      const txt = svgEl('text', {
        x: 0, y: 1, fill: '#ffffff',
        'font-size': 13, 'font-weight': 900, 'font-family': 'Rajdhani, sans-serif',
        'text-anchor': 'middle', 'dominant-baseline': 'middle'
      });
      txt.textContent = '#' + r.rank;
      g.appendChild(circle);
      g.appendChild(txt);
      layer.appendChild(g);
    }
  });
}

let diceAnimationPromise = Promise.resolve();

function wobbleDie(playerId) {
  const state = DiceRenderers[playerId];
  if (!state || state.isRolling) return;
  state.isRolling = true;
  const baseRot = [...state.curRot];
  const startTime = performance.now();
  const dur = 240;

  function wob(now) {
    const elapsed = now - startTime;
    const p = Math.min(1, elapsed / dur);
    if (p < 1) {
      const angle = Math.sin(p * Math.PI * 3) * (1 - p) * 0.22;
      const hop = Math.sin(p * Math.PI) * 4.5;
      render3DCanvasDie(state, [baseRot[0] + angle, baseRot[1] - angle * 0.6, baseRot[2] + angle * 0.3], hop);
      requestAnimationFrame(wob);
    } else {
      render3DCanvasDie(state, baseRot, 0);
      state.curRot = [...baseRot];
      state.isRolling = false;
    }
  }
  requestAnimationFrame(wob);
}

function animatePlayerDice(playerId, roll) {
  return new Promise(resolve => {
    let state = DiceRenderers[playerId];
    if (!state) {
      initCanvasDice(playerId, roll);
      state = DiceRenderers[playerId];
    }
    if (!state) { resolve(); return; }

    if (window.SoundFX && window.SoundFX.rollDice) {
      window.SoundFX.rollDice();
    }

    state.isRolling = true;
    state.currentValue = roll;

    const duration = 720;
    const startTime = performance.now();
    const startRot = [...state.curRot];
    const targetBase = DICE_TARGET_ROTS[roll] || DICE_TARGET_ROTS[1];

    // High angular momentum tumble across X, Y, and Z axes
    // Truly randomized 3D trajectory per roll
    const dirX = Math.random() < 0.5 ? 1 : -1;
    const dirY = Math.random() < 0.5 ? 1 : -1;
    const dirZ = Math.random() < 0.5 ? 1 : -1;
    const turnsX = dirX * (Math.floor(Math.random() * 2) + 2) * Math.PI * 2;
    const turnsY = dirY * (Math.floor(Math.random() * 2) + 2) * Math.PI * 2;
    const turnsZ = dirZ * (Math.floor(Math.random() * 2) + 1) * Math.PI * 2;

    const endRot = [
      targetBase[0] + turnsX,
      targetBase[1] + turnsY,
      targetBase[2] + turnsZ
    ];

    // Subtle isometric resting tilt (crisp front face with 3D bevel sheen)
    const settledRot = [targetBase[0] - 0.08, targetBase[1] + 0.12, 0];

    function frame(now) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Natural kinetic deceleration
      const ease = 1 - Math.pow(1 - progress, 3.2);

      const currentRot = [
        startRot[0] + (endRot[0] - startRot[0]) * ease,
        startRot[1] + (endRot[1] - startRot[1]) * ease,
        startRot[2] + (endRot[2] - startRot[2]) * ease
      ];

      // 3-stage ballistic gravity arc and ground bounce
      let bounce = 0;
      if (progress < 0.55) {
        bounce = 20 * Math.sin((progress / 0.55) * Math.PI);
      } else if (progress < 0.82) {
        bounce = 6 * Math.sin(((progress - 0.55) / 0.27) * Math.PI);
      } else {
        bounce = 1.6 * Math.sin(((progress - 0.82) / 0.18) * Math.PI);
      }

      render3DCanvasDie(state, currentRot, bounce);

      if (progress < 1) {
        requestAnimationFrame(frame);
      } else {
        state.curRot = [...settledRot];
        render3DCanvasDie(state, settledRot, 0);
        state.isRolling = false;
        setTimeout(resolve, 200);
      }
    }

    requestAnimationFrame(frame);
  });
}

// ══════════════════════════════════════════════════════════════════════════════
//  TOKEN MOVE ANIMATION (SMOOTH PARABOLIC HOPS VIA RAF)
// ══════════════════════════════════════════════════════════════════════════════
function hopStep(el, fromPos, toPos, duration = 165) {
  return new Promise(resolve => {
    const startX = fromPos.x;
    const startY = fromPos.y;
    const endX = toPos.x;
    const endY = toPos.y;
    const startTime = performance.now();

    function frame(now) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Smooth quadratic ease-in-out
      const ease = progress < 0.5 
        ? 2 * progress * progress 
        : -1 + (4 - 2 * progress) * progress;

      const curX = startX + (endX - startX) * ease;
      const curY = startY + (endY - startY) * ease;

      // Parabolic jump arc: 18px jump height at midpoint
      const arc = 18 * 4 * progress * (1 - progress);
      const curArcY = curY - arc;

      // Dynamic squash & stretch
      let scaleX = 1;
      let scaleY = 1;
      if (progress > 0 && progress < 0.5) {
        scaleX = 0.92;
        scaleY = 1.14; // airborne stretch
      } else if (progress >= 0.5 && progress < 0.85) {
        scaleX = 1.05;
        scaleY = 0.96;
      } else if (progress >= 0.85) {
        scaleX = 1.14;
        scaleY = 0.88; // landing squash impact
      }

      el.setAttribute('transform', `translate(${curX}, ${curArcY}) scale(${scaleX}, ${scaleY})`);

      if (progress < 1) {
        requestAnimationFrame(frame);
      } else {
        if (window.SoundFX && window.SoundFX.hop) {
          window.SoundFX.hop();
        } else if (window.SoundFX && window.SoundFX.moveToken) {
          window.SoundFX.moveToken();
        }
        el.setAttribute('transform', `translate(${endX}, ${endY}) scale(1, 1)`);
        resolve();
      }
    }

    requestAnimationFrame(frame);
  });
}

function animateCapturedFlyback(el, fromPos, cagePos, duration = 380) {
  return new Promise(resolve => {
    const startTime = performance.now();
    function frame(now) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const ease = progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;

      const curX = fromPos.x + (cagePos.x - fromPos.x) * ease;
      const curY = fromPos.y + (cagePos.y - fromPos.y) * ease;
      const arc = 35 * 4 * progress * (1 - progress);
      const rot = progress * 360;

      el.setAttribute('transform', `translate(${curX}, ${curY - arc}) rotate(${rot}) scale(0.88)`);

      if (progress < 1) {
        requestAnimationFrame(frame);
      } else {
        el.setAttribute('transform', `translate(${cagePos.x}, ${cagePos.y}) scale(1, 1)`);
        resolve();
      }
    }
    requestAnimationFrame(frame);
  });
}

async function animateTokenMove(color, tokenIndex, fromStep, toStep) {
  const el = getTokenEl(color, tokenIndex);
  if (!el) return;

  for (let s = fromStep + 1; s <= toStep; s++) {
    const prevP = stepToPixel(color, s - 1, tokenIndex);
    const nextP = stepToPixel(color, s, tokenIndex);
    await hopStep(el, prevP, nextP, 165);
    await sleep(20);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
//  TURN UI
// ══════════════════════════════════════════════════════════════════════════════
function setMobileTurn(text, colorName, diceRoll) {
  const banner = $('mobile-turn-banner');
  if (!banner) return;
  banner.classList.remove('hidden');
  const c = COLORS[colorName] || { fill: '#888' };
  const dot = $('mtb-dot');
  if (dot) dot.style.background = c.fill;
  const txt = $('mtb-text');
  if (txt) txt.textContent = text;
  const diceEl = $('mtb-dice');
  if (diceEl) {
    if (diceRoll) { diceEl.textContent = '🎲 ' + diceRoll; diceEl.classList.remove('hidden'); }
    else diceEl.classList.add('hidden');
  }
  const rollBtn = $('mtb-roll-btn');
  if (rollBtn) rollBtn.classList.toggle('hidden', !(colorName && myColors.includes(colorName)));
}

$('mtb-roll-btn')?.addEventListener('click', function () {
  socket.emit('rollDice');
});

function updateTurnUI(turnInfo) {
  document.querySelectorAll('.status-card').forEach(sc => sc.classList.remove('active-turn'));
  if (turnInfo && currentGameState && currentGameState.players) {
    const actPlayer = currentGameState.players.find(p => p.color === turnInfo.color);
    if (actPlayer) {
      const card = $(`status-card-${actPlayer.id}`);
      if (card) {
        card.classList.add('active-turn');
        card.style.setProperty('--card-color', COLORS[turnInfo.color]?.fill || '#0284c7');
      }
    }
  }
  if (!turnInfo || !turnInfo.color) return;
  const turnColor = turnInfo.color;
  const turnName = turnInfo.name;

  const badge = document.querySelector('#turn-info .color-badge');
  const text  = document.querySelector('#turn-info .turn-text');
  const c     = COLORS[turnColor] || { fill: '#888', glow: 'rgba(255,255,255,0.3)' };

  badge.style.background = c.fill;
  $('turn-info').style.boxShadow = `0 0 20px ${c.glow}`;

  // Disable all roll buttons & clear dice beacon halos
  document.querySelectorAll('.dice-scene').forEach(sc => sc.classList.remove('can-roll'));
  document.querySelectorAll('.roll-action button').forEach(btn => {
    btn.disabled = true;
    btn.classList.add('disabled');
  });

  if (myColors.includes(turnColor)) {
    text.innerHTML = `<span class="turn-dice-icon">${CLIENT_ICONS.dice}</span> <span>Your Turn (${turnName}) - Roll!</span>`;
    // Enable this specific player's roll button and light up dice halo
    const player = currentGameState.players.find(p => p.color === turnColor);
    if (player && !player.isBot) {
      const btn = $(`roll-btn-${player.id}`);
      if (btn) {
        btn.disabled = false;
        btn.classList.remove('disabled');
      }
      const scene = $(`scene-${player.id}`);
      if (scene) scene.classList.add('can-roll');
    }
  } else {
    text.textContent = `${turnName}'s Turn`;
  }
  setMobileTurn(
    myColors.includes(turnColor) ? 'Your turn, ' + turnName + ' — tap ROLL!' : turnName + "'s turn",
    turnColor,
    null
  );
  clearHighlights();
}

function highlightTokens(validMoves, activeColor, rolledVal) {
  clearHighlights();
  if (!validMoves || !validMoves.length) return;

  const turnText = document.querySelector('#turn-info .turn-text');

  // Check if all movable pawns are at the exact same box/step
  const distinctFromSteps = new Set(validMoves.map(m => currentGameState?.tokens?.[activeColor]?.[m.tokenIndex]));
  const allSamePosition = distinctFromSteps.size === 1;

  if (validMoves.length === 1 || allSamePosition) {
    // Highlight specifically the pawn that will auto-move
    const autoTokenEl = getTokenEl(activeColor, validMoves[0].tokenIndex);
    if (autoTokenEl) autoTokenEl.classList.add('selectable');

    const fromStep = currentGameState?.tokens?.[activeColor]?.[validMoves[0].tokenIndex] ?? 0;
    const actionDesc = (fromStep === 0) ? "Deploying Pawn" : `Auto-moving Pawn ${validMoves[0].tokenIndex + 1}`;
    if (turnText) {
      turnText.innerHTML = `<span class="turn-dice-icon">${CLIENT_ICONS.dice}</span> <span>Rolled a ${rolledVal}! ${actionDesc}…</span>`;
    }
    return;
  }

  // Multiple valid moves from DIFFERENT boxes: activate tactical beacon on all choices and show choice buttons
  validMoves.forEach(m => {
    const el = getTokenEl(activeColor, m.tokenIndex);
    if (el) el.classList.add('selectable');
  });

  // Multiple valid moves: display the tactical choice panel
  if (turnText) {
    turnText.innerHTML = `<span class="turn-dice-icon">${CLIENT_ICONS.dice}</span> <span>Rolled a ${rolledVal}! Pick a pawn to move:</span>`;
  }
  $('token-choices').classList.remove('hidden');

  const headingEl = document.querySelector('#token-choices .section-heading');
  if (headingEl) {
    headingEl.textContent = `Rolled a ${rolledVal}! Pick a Pawn to Move:`;
  }

  const container = $('dynamic-token-buttons');
  container.innerHTML = '';
  const c = COLORS[activeColor] || { fill: '#2563eb', dark: '#1e40af' };

  validMoves.forEach(m => {
    const el = getTokenEl(activeColor, m.tokenIndex);
    const currentStep = (currentGameState?.tokens?.[activeColor]?.[m.tokenIndex]) ?? 0;
    const isDeploy = (currentStep === 0);

    const btn = document.createElement('button');
    btn.className = 'btn token-btn';
    btn.type = 'button';
    btn.style.setProperty('--btn-accent', c.fill);
    btn.setAttribute('title', `Move Pawn ${m.tokenIndex + 1}`);

    btn.innerHTML = `
      <div class="token-btn-main">
        <span class="token-btn-badge" style="background:${c.fill}; color:#ffffff;">${m.tokenIndex + 1}</span>
        <span class="token-btn-title">Pawn ${m.tokenIndex + 1}</span>
      </div>
      <span class="token-btn-sub">${isDeploy ? "Deploy" : `Step ${currentStep} &rarr; ${m.newStep}`}</span>
    `;

    btn.addEventListener('mouseenter', () => {
      if (el) el.classList.add('hover-targeted');
    });
    btn.addEventListener('mouseleave', () => {
      if (el) el.classList.remove('hover-targeted');
    });

    btn.onclick = (e) => {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      socket.emit('selectToken', { tokenIndex: m.tokenIndex });
      clearHighlights();
    };
    container.appendChild(btn);
  });
}

function clearHighlights() {
  document.querySelectorAll('.token.selectable').forEach(el => el.classList.remove('selectable'));
  document.querySelectorAll('.token.hover-targeted').forEach(el => el.classList.remove('hover-targeted'));
  $('token-choices').classList.add('hidden');
}

// ══════════════════════════════════════════════════════════════════════════════
//  SOCKET EVENT HANDLERS
// ══════════════════════════════════════════════════════════════════════════════

socket.on('diceResult', ({ roll, playerColor, playerId, validMoves, autoEndTurn }) => {
  diceAnimationPromise = (async () => {
    await animatePlayerDice(playerId, roll);
    const turnText = document.querySelector('#turn-info .turn-text');
    if (myColors.includes(playerColor)) {
      if (!autoEndTurn && validMoves && validMoves.length > 0) {
        highlightTokens(validMoves, playerColor, roll);
      } else if (!validMoves || validMoves.length === 0) {
        if (turnText) turnText.innerHTML = `<span class="turn-dice-icon">${CLIENT_ICONS.dice}</span> <span>Rolled a ${roll} — No moves available</span>`;
      }
    } else {
      const playerObj = currentGameState?.players?.find(p => p.id === playerId);
      const pName = playerObj ? playerObj.name : playerColor;
      if (turnText) turnText.innerHTML = `<span class="turn-dice-icon">${CLIENT_ICONS.dice}</span> <span>${pName} rolled a ${roll}</span>`;
      setMobileTurn(pName + ' rolled a ' + roll, playerColor, roll);
    }
    if (myColors.includes(playerColor)) {
      setMobileTurn('You rolled a ' + roll + (autoEndTurn ? ' — no moves' : ''), playerColor, roll);
    }
  })();
});

socket.on('tokenMoved', async ({ color, tokenIndex, fromStep, toStep, isCapture, capturedInfo, reachedHome, allTokens }) => {
  // Wait for any active 3D dice roll to settle before moving tokens, matching Monopoly
  await diceAnimationPromise;

  await animateTokenMove(color, tokenIndex, fromStep, toStep);

  if (isCapture && capturedInfo) {
    const cel = getTokenEl(capturedInfo.color, capturedInfo.tokenIndex);
    if (cel) {
      const enemyFrom = stepToPixel(color, toStep, tokenIndex);
      const enemyCage = stepToPixel(capturedInfo.color, 0, capturedInfo.tokenIndex);
      await animateCapturedFlyback(cel, enemyFrom, enemyCage, 380);
    }
    toast(`${color} captured ${capturedInfo.color}'s pawn!`, 'success');
  }

  if (reachedHome) {
    if (window.triggerConfetti) window.triggerConfetti(2200);
    toast(`${color} got a pawn HOME!`, 'success');
  }

  if (allTokens) {
    currentGameState.tokens = allTokens;
    updateTokenPositions(allTokens);
    updateStatusCards(currentGameState.players, allTokens, currentGameState.rankings || []);
  }
});

socket.on('bonusRoll', ({ color }) => {
  setMobileTurn(myColors.includes(color) ? 'Bonus roll — tap ROLL!' : color + ' gets a bonus roll', color, null);
  if (myColors.includes(color)) {
    const player = currentGameState.players.find(p => p.color === color);
    if (player && !player.isBot) {
      const btn = $(`roll-btn-${player.id}`);
      if (btn) {
        btn.disabled = false;
        btn.classList.remove('disabled');
      }
      const scene = $(`scene-${player.id}`);
      if (scene) scene.classList.add('can-roll');
    }
  }
});

socket.on('turnChanged', (turnInfo) => {
  if (currentGameState) currentGameState.turn = turnInfo;
  updateTurnUI(turnInfo);
});

socket.on('penaltyTripleSix', ({ color, penaltyToken, allTokens }) => {
  Swal.fire({
    title: 'Triple 6 Penalty!',
    text: `${color} rolled three 6s in a row! Token sent back to cage.`,
    icon: 'warning',
    background: '#ffffff',
    color: '#0f172a',
    backdrop: 'rgba(15, 23, 42, 0.45)',
    customClass: {
      popup: 'ludo-modern-modal',
      confirmButton: 'ludo-modal-btn-primary'
    },
    buttonsStyling: false
  });
  if (allTokens) {
    currentGameState.tokens = allTokens;
    updateTokenPositions(allTokens);
  }
});

socket.on('playerFinished', ({ color, name, rank, playerId }) => {
  const medals = ['#1', '#2', '#3', '#4', '#5', '#6'];
  if (!currentGameState.rankings) currentGameState.rankings = [];
  // Prevent duplicate additions if re-emitted
  if (!currentGameState.rankings.find(r => r.playerId === playerId)) {
    currentGameState.rankings.push({ playerId, color, name, rank });
  }
  updateStatusCards(currentGameState.players, currentGameState.tokens, currentGameState.rankings);

  Swal.fire({
    title: `Rank #${rank}: ${name} finished!`, 
    text: `${color} takes ${rank}${rank===1?'st':rank===2?'nd':rank===3?'rd':'th'} place!`,
    icon: 'success',
    toast: true,
    position: 'top',
    timer: 5000,
    timerProgressBar: true,
    showConfirmButton: false,
    background: '#ffffff',
    color: '#0f172a'
  });
});

socket.on('gameOver', ({ rankings }) => {
  if (window.triggerConfetti) window.triggerConfetti(4500);
  Swal.close();
  if (currentGameState) currentGameState.rankings = rankings;
  updateStatusCards(currentGameState.players, currentGameState.tokens, rankings);

  const medals = ['#1', '#2', '#3', '#4', '#5', '#6', '#7', '#8'];
  const winner = (rankings && rankings.length > 0) ? rankings[0] : null;
  const winnerColorInfo = winner ? (COLORS[winner.color] || { fill: '#0284c7', label: winner.color }) : null;

  let html = '';
  
  if (winner) {
    html += `
      <div class="winner-hero-card">
        <div class="winner-crown">${CLIENT_ICONS.crownLg}</div>
        <div class="winner-tag">VICTORY ROYALE · CHAMPION</div>
        <div class="winner-champion-name">${escapeHtml(winner.name)}</div>
        <div style="display: flex; justify-content: center; gap: 8px; align-items: center; margin-top: 4px;">
          <div class="winner-suit-pill">
            <span class="winner-color-dot" style="background: ${winnerColorInfo.fill}; box-shadow: 0 0 8px ${winnerColorInfo.fill};"></span>
            <span style="color: #0f172a; font-weight: 800;">${winnerColorInfo.label || winner.color} Squad</span>
          </div>
          <span style="font-size: 0.8rem; font-weight: 700; color: #b45309; background: #fef3c7; padding: 4px 10px; border-radius: 999px; border: 1px solid #fde68a;">Rank #1 Champion</span>
        </div>
      </div>
    `;
  }

  html += `<div class="podium-rankings-list">`;
  rankings.forEach((r, i) => {
    const medal = medals[i] || `${i + 1}th`;
    const colorInfo = COLORS[r.color] || { fill: '#64748b', label: r.color };
    const rankClass = i === 0 ? 'rank-1' : i === 1 ? 'rank-2' : i === 2 ? 'rank-3' : 'rank-other';
    const rankTitle = i === 0 ? 'Grand Champion' : i === 1 ? 'Runner Up' : i === 2 ? '3rd Place' : `${i + 1}th Place`;

    html += `
      <div class="podium-rank-card ${rankClass}">
        <div class="podium-left">
          <div class="podium-medal">${medal}</div>
          <div style="display: flex; flex-direction: column; text-align: left;">
            <span class="podium-player-name">${escapeHtml(r.name)}</span>
            <span class="podium-rank-badge">${rankTitle}</span>
          </div>
        </div>
        <div class="winner-suit-pill">
          <span class="winner-color-dot" style="background: ${colorInfo.fill};"></span>
          <span style="color: #334155; font-size: 0.8rem; font-weight: 700;">${colorInfo.label || r.color}</span>
        </div>
      </div>
    `;
  });
  html += `</div>`;

  if ($('force-restart-btn')) $('force-restart-btn').classList.remove('hidden');
  if ($('restart-btn')) $('restart-btn').disabled = false;

  Swal.fire({
    title: 'Match Concluded!',
    html: html,
    confirmButtonText: 'Start New Game',
    showDenyButton: true,
    denyButtonText: 'Return to Lobby',
    showCancelButton: true,
    cancelButtonText: 'View Board',
    background: '#ffffff',
    color: '#0f172a',
    backdrop: 'rgba(15, 23, 42, 0.55)',
    customClass: {
      popup: 'ludo-modern-modal ludo-winner-modal',
      confirmButton: 'ludo-modal-btn-primary',
      denyButton: 'ludo-modal-btn-secondary',
      cancelButton: 'ludo-modal-btn-ghost'
    },
    buttonsStyling: false,
    width: 520
  }).then((result) => {
    if (result.isConfirmed) {
      socket.emit('restartGame');
    } else if (result.isDenied) {
      socket.emit('quitToLobby');
    }
  });
});

socket.on('gamePaused', ({ color, name }) => {
  $('pause-overlay').classList.remove('hidden');
  $('pause-reason').textContent = `${name} (${color}) disconnected. Waiting for them to reconnect…`;
});

socket.on('gameResumed', () => {
  $('pause-overlay').classList.add('hidden');
  toast('Player reconnected! Game resumed.', 'success');
});

$('restart-btn').addEventListener('click', () => {
  if (currentGameState && currentGameState.rankings && currentGameState.rankings.length > 0) {
    Swal.fire({
      title: 'Game Finished',
      text: 'Would you like to start a fresh match or return to lobby?',
      icon: 'question',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Start New Game',
      denyButtonText: 'Return to Lobby',
      cancelButtonText: 'Cancel',
      background: '#ffffff',
      color: '#0f172a',
      backdrop: 'rgba(15, 23, 42, 0.45)',
      customClass: {
        popup: 'ludo-modern-modal',
        confirmButton: 'ludo-modal-btn-primary',
        denyButton: 'ludo-modal-btn-secondary',
        cancelButton: 'ludo-modal-btn-ghost'
      },
      buttonsStyling: false
    }).then(res => {
      if (res.isConfirmed) socket.emit('restartGame');
      else if (res.isDenied) socket.emit('quitToLobby');
    });
    return;
  }
  socket.emit('proposeRestart');
  $('restart-btn').disabled = true;
  toast('Restart proposed! Waiting for others...', 'info');
});

if ($('force-restart-btn')) {
  $('force-restart-btn').addEventListener('click', () => {
    Swal.fire({
      title: 'Restart Game?',
      text: "Start a fresh match immediately, or return to lobby?",
      icon: 'warning',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Restart Match',
      denyButtonText: 'Return to Lobby',
      cancelButtonText: 'Cancel',
      background: '#ffffff',
      color: '#0f172a',
      backdrop: 'rgba(15, 23, 42, 0.45)',
      customClass: {
        popup: 'ludo-modern-modal',
        confirmButton: 'ludo-modal-btn-primary',
        denyButton: 'ludo-modal-btn-secondary',
        cancelButton: 'ludo-modal-btn-ghost'
      },
      buttonsStyling: false
    }).then((res) => {
      if (res.isConfirmed) {
        socket.emit('forceRestart');
      } else if (res.isDenied) {
        socket.emit('quitToLobby');
      }
    });
  });
}

if ($('force-end-btn')) {
  $('force-end-btn').addEventListener('click', () => {
    Swal.fire({
      title: 'Fast End Game?',
      text: "This will instantly end the game and rank the remaining players based on how close they are to home.",
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, end it!',
      cancelButtonText: 'Cancel',
      background: '#ffffff',
      color: '#0f172a',
      backdrop: 'rgba(15, 23, 42, 0.45)',
      customClass: {
        popup: 'ludo-modern-modal',
        confirmButton: 'ludo-modal-btn-danger',
        cancelButton: 'ludo-modal-btn-ghost'
      },
      buttonsStyling: false
    }).then((result) => {
      if (result.isConfirmed) {
        socket.emit('forceEndGame');
        $('force-end-btn').disabled = true;
      }
    });
  });
}

$('fullscreen-btn').addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(err => {
      toast('Error attempting to enable fullscreen', 'error');
    });
    $('fullscreen-btn').innerHTML = '<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg> <span>Exit Fullscreen</span>';
  } else {
    document.exitFullscreen();
    $('fullscreen-btn').innerHTML = '<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg> <span>Fullscreen</span>';
  }
});

socket.on('showRestartPrompt', ({ proposerName }) => {
  Swal.fire({
    title: 'Restart Game?',
    text: `${proposerName} has proposed restarting the game.`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: 'Accept',
    cancelButtonText: 'Decline',
    background: '#ffffff',
    color: '#0f172a',
    backdrop: 'rgba(15, 23, 42, 0.45)',
    customClass: {
      popup: 'ludo-modern-modal',
      confirmButton: 'ludo-modal-btn-primary',
      cancelButton: 'ludo-modal-btn-ghost'
    },
    buttonsStyling: false,
    allowOutsideClick: false
  }).then((result) => {
    if (result.isConfirmed) {
      socket.emit('acceptRestart');
      $('restart-btn').disabled = true;
      toast('Restart accepted. Waiting for others...', 'info');
    } else {
      socket.emit('declineRestart');
    }
  });
});

socket.on('restartDeclined', () => {
  $('restart-btn').disabled = false;
  $('restart-status').textContent = '';
  toast('Restart proposal was declined.', 'warning');
  Swal.close();
});

socket.on('restartVoteUpdate', ({ votes, total }) => {
  $('restart-status').textContent = `Restart votes: ${votes} / ${total}`;
});

socket.on('gameRestarted', () => {
  currentGameState = null;
  if (typeof Swal !== 'undefined' && Swal.isVisible()) Swal.close();
  $('restart-btn').disabled = false;
  $('restart-status').textContent = '';
  $('pause-overlay').classList.add('hidden'); // Hide overlay in case it was paused
  toast('Returned to lobby', 'success');
  showScreen('lobby');
});

socket.on('errorMsg', msg => toast(msg, 'error'));

// ══════════════════════════════════════════════════════════════════════════════
//  MATCH ROOMS (up to 5 concurrent) · LATENCY HUD · VOICE CHAT (WebRTC mesh)
// ══════════════════════════════════════════════════════════════════════════════
function setMyRoom(roomId) {
  if (!roomId) return;
  myRoomId = roomId;
  const label = 'Room: ' + roomId;
  const a = $('my-room-label'); if (a) a.textContent = label;
  const b = $('game-room-label'); if (b) b.textContent = label;
  const sel = $('room-select');
  if (sel && sel.value !== roomId) sel.value = roomId;
}

function renderRoomList(list) {
  const sel = $('room-select');
  if (!sel || !Array.isArray(list)) return;
  const current = myRoomId;
  sel.innerHTML = '';
  list.forEach(function (r) {
    const opt = document.createElement('option');
    opt.value = r.roomId;
    opt.textContent = r.roomId + ' — ' + r.players + '/' + r.maxPlayers + ' · ' + r.status;
    sel.appendChild(opt);
  });
  if (current) sel.value = current;
}

socket.on('roomsList', renderRoomList);
socket.on('roomJoined', function (data) {
  if (!data) return;
  const switched = myRoomId && data.roomId !== myRoomId;
  setMyRoom(data.roomId);
  renderRoomList(data.rooms || []);
  if (switched) closeAllVoicePeers();
  if (voiceState.joined) {
    socket.emit('voiceJoin', { muted: voiceState.muted });
    connectVoicePeers();
  }
});
socket.on('roomLeft', function () { myRoomId = null; });

function requireIdentity() {
  if (!myName) { toast('Log in or continue as guest first', 'warning'); return false; }
  return true;
}

$('refresh-rooms-btn')?.addEventListener('click', function () {
  socket.emit('listRooms', renderRoomList);
});
$('room-select')?.addEventListener('change', function (e) {
  if (!requireIdentity()) return;
  const roomId = e.target.value;
  if (!roomId || roomId === myRoomId) return;
  closeAllVoicePeers();
  socket.emit('joinRoom', { roomId: roomId, persistentId: persistentId, name: myName, dbId: myDbId });
  toast('Joining ' + roomId + '…', 'info');
});
$('new-match-btn')?.addEventListener('click', function () {
  if (!requireIdentity()) return;
  closeAllVoicePeers();
  socket.emit('createRoom', { persistentId: persistentId, name: myName, dbId: myDbId });
  toast('Creating a new match room…', 'info');
});

// ── Latency ──
function pingClass(ms) { return ms < 80 ? 'ping-good' : ms < 150 ? 'ping-mid' : 'ping-bad'; }
function renderPing(ms) {
  ['ping-hud', 'game-ping-hud'].forEach(function (id) {
    const el = $(id);
    if (!el) return;
    if (!Number.isFinite(ms)) {
      el.textContent = '📶 --ms';
      el.classList.remove('ping-good', 'ping-mid', 'ping-bad');
      return;
    }
    el.textContent = '📶 ' + Math.round(ms) + 'ms';
    el.classList.remove('ping-good', 'ping-mid', 'ping-bad');
    el.classList.add(pingClass(ms));
  });
}
const pingSamples = [];
let pingInFlight = false;
async function measurePing() {
  if (!socket.connected || pingInFlight) return;
  pingInFlight = true;
  const t0 = performance.now();
  try {
    await socket.timeout(4000).emitWithAck('pingCheck');
    const ms = Math.round(performance.now() - t0);
    pingSamples.push(ms);
    if (pingSamples.length > 5) pingSamples.shift();
    const sorted = pingSamples.slice().sort(function (a, b) { return a - b; });
    const median = sorted[Math.floor(sorted.length / 2)];
    renderPing(median);
    socket.emit('pingReport', { ms: median, playerId: persistentId });
  } catch (e) {
    // Keep showing the last good median instead of spiking to a fake 999ms.
    if (!pingSamples.length) renderPing(NaN);
  } finally {
    pingInFlight = false;
  }
}
setInterval(measurePing, 2000);
setTimeout(measurePing, 800);

socket.on('pingUpdate', function (data) {
  if (!data) return;
  document.querySelectorAll('[data-player-ping]').forEach(function (el) {
    if (el.dataset.playerPing === data.playerId) {
      el.textContent = '📶 ' + data.ms + 'ms';
      el.style.color = data.ms < 80 ? '#10b981' : data.ms < 150 ? '#f59e0b' : '#ef4444';
    }
  });
});

// ── Voice chat (WebRTC mesh; STUN + TURN from /api/ice-config) ──
let voiceIceServers = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443'], username: 'openrelayproject', credential: 'openrelayproject' }
];
fetch('/api/ice-config').then(function (r) { return r.ok ? r.json() : null; }).then(function (cfg) {
  if (cfg && Array.isArray(cfg.iceServers) && cfg.iceServers.length) voiceIceServers = cfg.iceServers;
}).catch(function () {});

const voiceState = {
  stream: null,
  joined: false,
  micLive: false,
  hearing: true,
  muted: true,
  gateUntil: 0,
  peers: new Map(),
  speaking: false,
  analyser: null,
  speakTimer: null,
  audioCtx: null
};
let lastLobbyPlayers = [];

socket.on('lobbyUpdate', function (data) {
  lastLobbyPlayers = Array.isArray(data) ? data : (data.players || []);
  if (voiceState.joined) connectVoicePeers();
});

function voiceButtons() { return document.querySelectorAll('.voice-toggle-btn'); }
let voicePttActive = false;
function renderVoiceButtons() {
  const anyPeerConnected = Array.from(voiceState.peers.values()).some(function (e) {
    return e.pc.connectionState === 'connected' || e.pc.connectionState === 'completed';
  });
  voiceButtons().forEach(function (b) {
    b.classList.toggle('voice-on', voiceState.joined);
    b.classList.toggle('voice-muted', voiceState.joined && voiceState.muted);
    b.classList.toggle('voice-speaking', voiceState.joined && !voiceState.muted && voiceState.speaking);
    if (!voiceState.joined) {
      b.textContent = '🎤 Voice Off';
      b.title = 'Join voice chat with mic (starts muted — you will still hear everyone)';
    } else if (!voiceState.stream) {
      b.textContent = '🎤 Mic Off · Listen';
      b.title = 'Listening only. Click to turn your mic on · Alt+Click to leave voice';
    } else if (voiceState.muted) {
      b.textContent = '🎤 Mic Muted' + (anyPeerConnected ? ' 📞' : '');
      b.title = 'Click for live mic · Hold button/SPACE to talk · Alt+Click leaves voice. You can always hear others while joined.';
    } else {
      b.textContent = '🎤 Mic Live' + (anyPeerConnected ? ' 📞' : '');
      b.title = 'Click to mute mic (hearing stays on) · Alt+Click leaves voice · Headphones recommended';
    }
  });
  renderHearButtons();
}
function hearButtons() { return document.querySelectorAll('.hear-toggle-btn'); }
function renderHearButtons() {
  hearButtons().forEach(function (b) {
    b.classList.toggle('hidden', !voiceState.joined);
    b.textContent = voiceState.hearing ? '🔊 Hear On' : '🔇 Hear Off';
    b.title = voiceState.hearing ? 'You can hear everyone. Click to mute hearing (mic unaffected).'
      : 'Hearing muted. Click to hear everyone again.';
  });
}
function effectiveMuted() { return !voiceState.micLive && !voicePttActive; }
function refreshTrackGate() {
  if (!voiceState.stream) return;
  // Continuous transmission while unmuted. A hard noise gate chops normal
  // speech into fragments (heard as a few seconds every so often), so we
  // rely on the browser's noiseSuppression DSP instead and keep the track
  // steadily enabled whenever the mic is unmuted (live click or PTT hold).
  const open = !voiceState.muted;
  voiceState.stream.getTracks().forEach(function (t) { t.enabled = open; });
}
function applyVoiceMuteState() {
  voiceState.muted = effectiveMuted();
  if (!voiceState.muted) {
    voiceState.gateUntil = Math.max(voiceState.gateUntil || 0, Date.now() + 1200);
  }
  refreshTrackGate();
  if (voiceState.joined) socket.emit('voiceMute', { muted: voiceState.muted });
  if (voiceState.muted) {
    voiceState.speaking = false;
    socket.emit('voiceSpeaking', { speaking: false });
  }
  renderVoiceButtons();
}
function setVoicePtt(on) {
  voicePttActive = on;
  applyVoiceMuteState();
}

function closeVoicePeer(remoteId) {
  const entry = voiceState.peers.get(remoteId);
  if (!entry) return;
  try { entry.pc.close(); } catch (e) {}
  if (entry.audio) entry.audio.remove();
  voiceState.peers.delete(remoteId);
}
function closeAllVoicePeers() {
  Array.from(voiceState.peers.keys()).forEach(closeVoicePeer);
}

function createVoicePeer(remoteId, initiator) {
  if (!voiceState.joined || voiceState.peers.has(remoteId)) return null;
  if (!window.RTCPeerConnection) return null;
  const pc = new RTCPeerConnection({ iceServers: voiceIceServers });
  if (voiceState.stream) {
    voiceState.stream.getTracks().forEach(function (t) { pc.addTrack(t, voiceState.stream); });
  } else {
    // Listen-only: receive audio without publishing a mic track.
    try { pc.addTransceiver('audio', { direction: 'recvonly' }); } catch (e) {}
  }
  pc.onicecandidate = function (e) {
    if (e.candidate) socket.emit('voiceIce', { targetSocketId: remoteId, candidate: e.candidate });
  };
  pc.ontrack = function (e) {
    // One <audio> per peer, reused — creating a new element per track event
    // plays the same voice repeatedly with delay (echo/comb effect).
    const remoteStream = e.streams && e.streams[0];
    if (!remoteStream) return;
    let entry = voiceState.peers.get(remoteId);
    if (entry && entry.audio) {
      if (entry.audio.srcObject !== remoteStream) entry.audio.srcObject = remoteStream;
      entry.audio.muted = !voiceState.hearing;
      const p0 = entry.audio.play();
      if (p0 && p0.catch) p0.catch(function () {});
      return;
    }
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.dataset.voicePeer = remoteId;
    audio.muted = !voiceState.hearing;
    audio.volume = 1;
    audio.srcObject = remoteStream;
    document.body.appendChild(audio);
    const pr = audio.play();
    if (pr && pr.catch) pr.catch(function () {});
    if (entry) entry.audio = audio;
  };
  pc.onconnectionstatechange = function () {
    if (pc.connectionState === 'connected' || pc.connectionState === 'completed') renderVoiceButtons();
    if (pc.connectionState === 'closed') closeVoicePeer(remoteId);
  };
  pc.oniceconnectionstatechange = function () {
    if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') renderVoiceButtons();
    if (pc.iceConnectionState === 'failed') {
      const ent = voiceState.peers.get(remoteId);
      if (ent && !ent._iceRestarted) {
        ent._iceRestarted = true;
        try {
          pc.restartIce();
          pc.createOffer()
            .then(function (offer) { return pc.setLocalDescription(offer); })
            .then(function () { socket.emit('voiceOffer', { targetSocketId: remoteId, offer: pc.localDescription }); })
            .catch(function () {});
        } catch (e) { closeVoicePeer(remoteId); }
      } else {
        closeVoicePeer(remoteId);
      }
    }
  };
  const entry = { pc: pc, audio: null };
  voiceState.peers.set(remoteId, entry);
  if (initiator) {
    pc.createOffer()
      .then(function (offer) { return pc.setLocalDescription(offer); })
      .then(function () { socket.emit('voiceOffer', { targetSocketId: remoteId, offer: pc.localDescription }); })
      .catch(function () {});
  }
  return entry;
}

function connectVoicePeers() {
  if (!voiceState.joined || !socket.id) return;
  lastLobbyPlayers.forEach(function (p) {
    if (!p.socketId || p.socketId === socket.id || !p.voiceAvailable) return;
    // Glare avoidance: only the lexicographically smaller socket id initiates.
    if (socket.id < p.socketId && !voiceState.peers.has(p.socketId)) createVoicePeer(p.socketId, true);
  });
}

socket.on('voiceSignal', async function (data) {
  if (!voiceState.joined || !data || !data.fromSocketId) return;
  const remoteId = data.fromSocketId;
  let entry = voiceState.peers.get(remoteId);
  try {
    if (data.type === 'offer' && data.offer) {
      if (!entry) entry = createVoicePeer(remoteId, false);
      if (!entry) return;
      await entry.pc.setRemoteDescription(data.offer);
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      socket.emit('voiceAnswer', { targetSocketId: remoteId, answer: entry.pc.localDescription });
    } else if (data.type === 'answer' && data.answer && entry) {
      await entry.pc.setRemoteDescription(data.answer);
    } else if (data.type === 'ice' && data.candidate && entry) {
      await entry.pc.addIceCandidate(data.candidate);
    }
  } catch (e) { /* signaling race; peer will renegotiate on next voiceState */ }
});

socket.on('voiceState', function (data) {
  if (!data) return;
  document.querySelectorAll('[data-voice-for="' + data.socketId + '"]').forEach(function (el) {
    el.textContent = data.available ? ('🎤' + (data.muted ? ' muted' : '')) : '';
  });
  if (!data.available) { closeVoicePeer(data.socketId); return; }
  if (voiceState.joined && data.socketId !== socket.id && socket.id && socket.id < data.socketId) {
    createVoicePeer(data.socketId, true);
  }
});

socket.on('voiceSpeaking', function (data) {
  if (!data) return;
  document.querySelectorAll('[data-voice-for="' + data.socketId + '"]').forEach(function (el) {
    el.classList.toggle('voice-ring', !!data.speaking);
  });
});

function startSpeakingDetection() {
  if (voiceState.speakTimer) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    voiceState.audioCtx = new Ctx();
    const src = voiceState.audioCtx.createMediaStreamSource(voiceState.stream);
    const analyser = voiceState.audioCtx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    voiceState.analyser = analyser;
    const buf = new Uint8Array(analyser.fftSize);
    voiceState.speakTimer = setInterval(function () {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
      const rms = Math.sqrt(sum / buf.length);
      if (rms > 0.025) voiceState.gateUntil = Date.now() + 400;
      refreshTrackGate();
      const speaking = rms > 0.03 && !voiceState.muted;
      if (speaking !== voiceState.speaking) {
        voiceState.speaking = speaking;
        socket.emit('voiceSpeaking', { speaking: speaking });
        renderVoiceButtons();
      }
    }, 200);
  } catch (e) { /* speaking glow is optional */ }
}

function stopVoiceChat() {
  if (voiceState.stream) {
    voiceState.stream.getTracks().forEach(function (t) { t.stop(); });
    voiceState.stream = null;
  }
  closeAllVoicePeers();
  if (voiceState.speakTimer) { clearInterval(voiceState.speakTimer); voiceState.speakTimer = null; }
  if (voiceState.audioCtx) { try { voiceState.audioCtx.close(); } catch (e) {} voiceState.audioCtx = null; }
  voiceState.analyser = null;
  voiceState.speaking = false;
  voiceState.joined = false;
  voiceState.micLive = false;
  voiceState.hearing = true;
  voiceState.muted = true;
  voiceState.gateUntil = 0;
  voicePttActive = false;
  socket.emit('voiceLeave');
  renderVoiceButtons();
}

async function getMicStream() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('Voice chat is not supported in this browser', 'error');
    return null;
  }
  try {
    // Explicit DSP chain stops speaker->mic feedback echo and room noise.
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });
  } catch (e) {
    toast('Microphone permission denied — allow mic access, or use 🔊 Listen only', 'error');
    return null;
  }
}

function joinVoiceListenOnly() {
  voiceState.joined = true;
  voiceState.micLive = false;
  voiceState.muted = true;
  socket.emit('voiceJoin', { muted: true });
  connectVoicePeers();
  renderVoiceButtons();
  toast('Listening only — you can hear everyone. Click 🎤 to enable your mic.', 'success');
}

async function toggleVoiceCycle() {
  if (!voiceState.joined) {
    const stream = await getMicStream();
    if (!stream) return;
    voiceState.stream = stream;
    voiceState.joined = true;
    // Join with mic muted (push-to-talk available). Hearing is always on.
    voiceState.micLive = false;
    voiceState.muted = true;
    stream.getTracks().forEach(function (t) { t.enabled = false; });
    socket.emit('voiceJoin', { muted: true });
    startSpeakingDetection();
    connectVoicePeers();
    renderVoiceButtons();
    toast('Voice joined — you can HEAR everyone. Click 🎤 for live mic, or hold 🎤/SPACE to talk.', 'success');
    return;
  }
  if (!voiceState.stream) {
    // Listen-only -> enable mic (this click makes the mic live).
    const stream = await getMicStream();
    if (!stream) return;
    voiceState.stream = stream;
    voiceState.micLive = true;
    // Publish the mic track on existing peer connections and renegotiate.
    voiceState.peers.forEach(function (entry, remoteId) {
      stream.getTracks().forEach(function (t) {
        try { entry.pc.addTrack(t, stream); } catch (e) {}
      });
      entry.pc.createOffer()
        .then(function (offer) { return entry.pc.setLocalDescription(offer); })
        .then(function () { socket.emit('voiceOffer', { targetSocketId: remoteId, offer: entry.pc.localDescription }); })
        .catch(function () {});
    });
    startSpeakingDetection();
    applyVoiceMuteState();
    toast('Mic live — squad can hear you', 'success');
    return;
  }
  // Joined with mic: click toggles persistent mic on/off. Hearing unaffected.
  voiceState.micLive = !voiceState.micLive;
  applyVoiceMuteState();
  toast(voiceState.micLive ? 'Mic live — squad can hear you' : 'Mic muted — you can still HEAR everyone', 'info');
}

let voicePttPressTimer = null;
voiceButtons().forEach(function (b) {
  b.addEventListener('click', function (e) {
    if (e.altKey && voiceState.joined) { stopVoiceChat(); toast('Voice chat off', 'info'); return; }
    toggleVoiceCycle();
  });
  b.addEventListener('pointerdown', function (e) {
    // Short press = click (toggle mic). Hold >220ms = push-to-talk.
    if (voiceState.stream && !e.altKey) {
      if (voicePttPressTimer) clearTimeout(voicePttPressTimer);
      voicePttPressTimer = setTimeout(function () { setVoicePtt(true); }, 220);
    }
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
    b.addEventListener(ev, function () {
      if (voicePttPressTimer) { clearTimeout(voicePttPressTimer); voicePttPressTimer = null; }
      if (voicePttActive) setVoicePtt(false);
    });
  });
});

hearButtons().forEach(function (b) {
  b.addEventListener('click', function () {
    if (!voiceState.joined) { joinVoiceListenOnly(); return; }
    voiceState.hearing = !voiceState.hearing;
    voiceState.peers.forEach(function (entry) {
      if (entry.audio) {
        entry.audio.muted = !voiceState.hearing;
        if (voiceState.hearing) {
          const pr = entry.audio.play();
          if (pr && pr.catch) pr.catch(function () {});
        }
      }
    });
    renderVoiceButtons();
    toast(voiceState.hearing ? 'Hearing on — you can hear everyone' : 'Hearing muted (your mic state is unchanged)', 'info');
  });
});

function isTypingTarget(t) {
  if (!t) return false;
  const tag = (t.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
}
window.addEventListener('keydown', function (e) {
  if (e.code !== 'Space' || e.repeat || isTypingTarget(e.target)) return;
  if (voiceState.stream && !voicePttActive) {
    voicePttActive = true;
    setVoicePtt(true);
    e.preventDefault();
  }
});
window.addEventListener('keyup', function (e) {
  if (e.code !== 'Space') return;
  if (voicePttActive) { voicePttActive = false; setVoicePtt(false); }
});
window.addEventListener('pagehide', function () {
  if (voiceState.joined) socket.emit('voiceLeave');
});
socket.on('connect', function () {
  socket.emit('listRooms', renderRoomList);
  if (voiceState.joined) {
    closeAllVoicePeers();
    socket.emit('voiceJoin', { muted: voiceState.muted });
    connectVoicePeers();
  }
  measurePing();
});
renderVoiceButtons();
