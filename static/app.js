// ======================================
// TezExpress - asosiy SPA
// ======================================

const state = {
  user: null,
  token: localStorage.getItem('bts_token') || '',
  route: 'dashboard',
  dict: null,
  offices: [],
  orders: [],
  users: [],
  couriers: [],
  stats: null,
};

// ------ API ------
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  const r = await fetch('/api' + path, { ...opts, headers });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
  return data;
}

// Ekranning burchagida qisqa xabar ko'rsatadi (kind: 'success' yoki 'error'), bir necha soniyadan keyin yo'qoladi.
function toast(msg, kind = '') {
  let box = document.getElementById('toast-box');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast-box';
    box.className = 'toast-box';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

// Brauzerdan qat'i nazar bir xil: 1 200 000 (minglik bo'shliq, kasr bo'lsa vergul)
function fmt(n) {
  const v = Number(n || 0);
  const [i, f] = Math.abs(v).toFixed(Number.isInteger(v) ? 0 : 2).split('.');
  return (v < 0 ? '−' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (f && +f ? ',' + f.replace(/0$/, '') : '');
}
// HTML ga qo'yiladigan matnni xavfsiz qiladi (< > & " ' belgilarini almashtiradi) — XSS dan himoya.
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ------ Telefon maydonlari: +998 o'zi qo'yiladi, "+998 90 123 45 67" ko'rinishida ajratiladi ------
function fmtPhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (!d) return '';
  if (!d.startsWith('998')) d = '998' + d;
  const r = d.slice(3, 12);
  return ['+998', r.slice(0, 2), r.slice(2, 5), r.slice(5, 7), r.slice(7, 9)].filter(Boolean).join(' ');
}
document.addEventListener('focusin', e => {
  const i = e.target;
  if (i.matches && i.matches('input[data-phone]') && !i.value) i.value = '+998 ';
});
document.addEventListener('input', e => {
  const i = e.target;
  if (!(i.matches && i.matches('input[data-phone]'))) return;
  const v = fmtPhone(i.value);
  i.value = v === '+998' ? '+998 ' : v;
});
document.addEventListener('focusout', e => {
  const i = e.target;
  if (i.matches && i.matches('input[data-phone]') && i.value.replace(/\D/g, '') === '998') i.value = '';
});

// ------ Yorug' / qorong'i rejim (tanlov shu brauzerda eslab qolinadi) ------
function isDark() { return document.documentElement.dataset.theme === 'dark'; }
// Mavzu tugmasidagi belgi: qora rejimda quyosh, yorug' rejimda oy.
function themeIcon() {
  return isDark()
    ? '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
    : '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>';
}
// Yorug' / qora rejimni almashtiradi va tanlovni brauzerda eslab qoladi.
function toggleTheme() {
  const t = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('bts_theme', t); } catch (e) { /* saqlab bo'lmasa ham ishlayveradi */ }
  const b = document.getElementById('theme-btn');
  if (b) { b.innerHTML = themeIcon(); b.title = isDark() ? "Yorug' rejim" : "Qorong'i rejim"; }
}
window.toggleTheme = toggleTheme;
try { if (localStorage.getItem('bts_theme') === 'dark') document.documentElement.dataset.theme = 'dark'; } catch (e) { /* jim */ }

// ------ Ro'yxatlarda qidiruv: kartadagi jadval qatorlarini (yoki .ls-row) joyida filtrlaydi ------
const lsFold = s => String(s).toLowerCase().replace(/[‘’ʻʼ`´]/g, "'");

// Ro'yxat ustidagi qidiruv maydoni (yozilganda lsFilter ishlaydi).
function searchInput(placeholder) {
  return `<input class="ls-input" type="search" placeholder="${esc(placeholder)}" oninput="lsFilter(this)">`;
}

// Holat bo'yicha filtr tugmalari ('Hammasi' + har bir holat).
function statusChips(statuses) {
  return `<div class="ls-bar">${['', ...statuses].map(s =>
    `<button type="button" class="ls-chip${s ? '' : ' on'}" data-st="${esc(s)}" onclick="lsChip(this)">${s ? esc(s) : 'Barchasi'}</button>`
  ).join('')}</div>`;
}

// Kartochka ichidagi ro'yxatni qidiruv so'zi va tanlangan holat bo'yicha filtrlaydi (sahifani qayta yuklamasdan).
function lsFilter(el) {
  const card = el.closest('.card');
  const inp = card.querySelector('.ls-input');
  const q = lsFold(inp ? inp.value.trim() : '');
  const digits = /^[\d\s+()-]+$/.test(q) ? q.replace(/\D/g, '') : '';
  const chip = card.querySelector('.ls-chip.on');
  const st = lsFold(chip ? chip.dataset.st : '');
  const rows = [...card.querySelectorAll('tbody tr, .ls-row')].filter(r => !r.querySelector('.empty'));
  let shown = 0;
  rows.forEach(r => {
    const cells = r.cells ? [...r.cells] : [r];
    const okQ = !q || cells.some(c => {
      const t = lsFold(c.textContent);
      return t.includes(q) || (digits && t.replace(/\D/g, '').includes(digits));
    });
    const okS = !st || [...r.querySelectorAll('.badge')].some(b => lsFold(b.textContent.trim()) === st);
    r.style.display = okQ && okS ? '' : 'none';
    if (okQ && okS) shown++;
  });
  let none = card.querySelector('.ls-none');
  if (!none) {
    none = document.createElement('div');
    none.className = 'empty ls-none';
    none.textContent = 'Natija topilmadi';
    card.appendChild(none);
  }
  none.style.display = rows.length && !shown ? '' : 'none';
}

// Holat tugmasi bosilganda uni faol qiladi va ro'yxatni qayta filtrlaydi.
function lsChip(btn) {
  btn.parentNode.querySelectorAll('.ls-chip').forEach(b => b.classList.toggle('on', b === btn));
  lsFilter(btn);
}
window.lsFilter = lsFilter;
window.lsChip = lsChip;

// ------ Login fon: sxema (circuit) chiziqlari + markazda posilka belgisi ------
function circuitBg() {
  const W = 1600, H = 900, cx = 800, cy = 450;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const P = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`;
  const step = Math.PI / 4;
  let traces = '', pads = '', pulses = '';
  const N = 64;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + (rnd() - 0.5) * 0.04;
    const r0 = 235 + rnd() * 25;
    let x = cx + Math.cos(a) * r0, y = cy + Math.sin(a) * r0;
    const pts = [[x, y]];
    const L1 = 40 + rnd() * 140;
    x += Math.cos(a) * L1; y += Math.sin(a) * L1; pts.push([x, y]);
    const base = Math.round(a / step) * step;
    const bend = base + (rnd() < 0.5 ? step : -step);
    const L2 = 20 + rnd() * 70;
    x += Math.cos(bend) * L2; y += Math.sin(bend) * L2; pts.push([x, y]);
    const L3 = 60 + rnd() * 420;
    x += Math.cos(base) * L3; y += Math.sin(base) * L3; pts.push([x, y]);
    const d = 'M' + pts.map(p => P(p[0], p[1])).join(' L');
    traces += `<path d="${d}"/>`;
    const big = rnd() < 0.35;
    pads += `<circle class="pad${big ? ' hot' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${big ? 7 : 4.5}"/>`;
    if (big) pads += `<circle class="glow" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="16"/>`;
    // o'rtadagi nuqtalar
    if (rnd() < 0.3) pads += `<circle class="pad" cx="${pts[2][0].toFixed(1)}" cy="${pts[2][1].toFixed(1)}" r="3.5"/>`;
    if (i % 3 === 0) pulses += `<path class="pulse" d="${d}" style="animation-delay:${(rnd() * 6).toFixed(2)}s;animation-duration:${(4 + rnd() * 4).toFixed(2)}s"/>`;
  }
  // markazdagi belgi: chap yarmi po'lat, o'ng yarmi mis rang posilka (quti)
  const box = `
    <g class="cb-emblem" transform="translate(${cx} ${cy})">
      <circle r="225" class="ring"/>
      <circle r="300" class="ring dash"/>
      <circle r="190" class="halo"/>
      <g class="cube">
        <path class="side-l" d="M0 -20 L-130 -85 L-130 75 L0 140 Z"/>
        <path class="side-r" d="M0 -20 L130 -85 L130 75 L0 140 Z"/>
        <path class="top" d="M0 -20 L-130 -85 L0 -150 L130 -85 Z"/>
        <path class="tape" d="M-65 -117.5 L65 -52.5 L65 -10 M65 -52.5 L65 107"/>
        <g class="chip-l">
          <path d="M-112 -40 L-60 -14 L-60 30 L-30 45 M-112 0 L-80 16 L-80 70 M-112 40 L-95 48 L-95 85 M-40 4 L-40 60 L-20 70 L-20 110"/>
          <circle cx="-30" cy="45" r="5"/><circle cx="-80" cy="70" r="5"/><circle cx="-20" cy="110" r="5"/><circle cx="-95" cy="85" r="5"/>
        </g>
        <g class="chip-r">
          <path d="M20 0 L20 40 L50 55 L50 100 M40 -8 L90 17 L90 55 M110 -40 L110 0 L80 -15 M20 70 L35 78 L35 120 M105 30 L105 75"/>
          <circle cx="50" cy="100" r="5"/><circle cx="90" cy="55" r="5"/><circle cx="80" cy="-15" r="5"/><circle cx="35" cy="120" r="5"/><circle cx="105" cy="75" r="5"/>
        </g>
      </g>
    </g>`;
  return `<svg class="circuit-bg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><radialGradient id="cbg" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#14306b"/><stop offset="1" stop-color="#040a18"/></radialGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#cbg)"/>
    <g class="traces">${traces}</g>
    <g class="pulses">${pulses}</g>
    <g class="pads">${pads}</g>
    ${box}
  </svg>`;
}

// ------ Login sahifa ------
function renderLogin(err = '') {
  const stars = Array(18).fill(0).map(() => {
    const x = Math.random() * 100, y = Math.random() * 100, d = Math.random() * 3;
    return `<div class="star" style="left:${x}%;top:${y}%;animation-delay:${d}s"></div>`;
  }).join('');

  document.getElementById('app').innerHTML = `
    <div class="login">
      <div class="aurora">
        <div class="blob b1"></div>
        <div class="blob b2"></div>
        <div class="blob b3"></div>
      </div>
      <div class="grid-pattern"></div>
      ${circuitBg()}
      <div class="stars">${stars}</div>

      <div class="login-left">
        <div class="brand-logo"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 6l9 7 9-7"/></svg></div>
        <h1 class="brand-title">Har bir jo'natma —<br><span>bir hikoya</span></h1>
        <p class="brand-sub">TezExpress — O'zbekiston bo'ylab eng ishonchli pochta xizmati. 14 viloyat, 50+ filial, 24/7 kuzatuv.</p>
        <div class="brand-stats">
          <div class="brand-stat"><div class="v">1.2M+</div><div class="l">Jo'natmalar</div></div>
          <div class="brand-stat"><div class="v">98.7%</div><div class="l">Yetkazish</div></div>
          <div class="brand-stat"><div class="v">150+</div><div class="l">Kuryerlar</div></div>
        </div>
        <div class="ticker">TOSHKENT → QO'QON · 42KM · SAMARQAND → BUXORO · 268KM · TOSHKENT → ANDIJON · 345KM</div>
      </div>

      <div class="login-right">
        <div class="login-card">
          <div class="welcome-badge">WELCOME BACK</div>
          <h2>Tizimga kirish</h2>
          <p class="sub">Login va parolingizni kiriting</p>
          ${err ? `<div class="err-msg">${esc(err)}</div>` : ''}
          <form id="login-form">
            <div class="field">
              <label>Login</label>
              <div class="input-wrap"><input id="login-u" placeholder="Login" autocomplete="username"></div>
            </div>
            <div class="field">
              <label>Parol</label>
              <div class="input-wrap">
                <input id="login-p" type="password" placeholder="Parol" autocomplete="current-password">
                <button type="button" class="eye-btn" onclick="togglePw()"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></button>
              </div>
            </div>
            <button type="submit" class="btn-login">Kirish →</button>
          </form>
          <div class="demo-row" style="grid-template-columns:repeat(3,1fr)">
            <button class="demo-btn" onclick="adminLoginFill()"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M4 18h16l1-9-5 3-4-6-4 6-5-3 1 9z"/></svg> Admin</button>
            <button class="demo-btn" onclick="toggleRoleList('operator', this)"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2.5" y="7.5" width="19" height="12" rx="2"/><path d="M8 7.5V5.5a2 2 0 012-2h4a2 2 0 012 2v2"/><path d="M2.5 12.5h19"/></svg> Operator</button>
            <button class="demo-btn" onclick="toggleRoleList('courier', this)"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg> Kuryer</button>
          </div>
          <div class="demo-row" style="margin-top:8px;grid-template-columns:repeat(3,1fr)">
            <button class="demo-btn" onclick="toggleRoleList('manager', this)"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/><path d="M10 22v-4h4v4"/></svg> Menejer</button>
            <button class="demo-btn" onclick="toggleRoleList('cashier', this)"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/></svg> Kassir</button>
            <button class="demo-btn" onclick="toggleRoleList('taminot', this)"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg> Ta'minot</button>
          </div>
          <div class="demo-row" style="margin-top:8px;grid-template-columns:1fr">
            <button class="demo-btn" style="grid-column:1/-1" onclick="toggleRoleList('sorter', this)"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 21V8l9-5 9 5v13"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/></svg> Saralash markazi</button>
          </div>
          <div id="role-list-panel"></div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('login-form').onsubmit = async (e) => {
    e.preventDefault();
    const username = document.getElementById('login-u').value.trim();
    const password = document.getElementById('login-p').value;
    try {
      const r = await api('/login', { method: 'POST', body: JSON.stringify({ username, password }) });
      state.token = r.token;
      state.user = r.user;
      localStorage.setItem('bts_token', r.token);
      await boot();
    } catch (err) {
      renderLogin(err.message);
    }
  };

  loadDemoLogins();
}

// ------ Rol bo'yicha ro'yxatdan o'tganlar ro'yxati (login sahifasida) ------
let _demoLogins = null;
let _openRole = null;
const ROLE_LIST_LABEL = {
  sorter: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 21V8l9-5 9 5v13"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/></svg> Saralash xodimlari',
  operator: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2.5" y="7.5" width="19" height="12" rx="2"/><path d="M8 7.5V5.5a2 2 0 012-2h4a2 2 0 012 2v2"/><path d="M2.5 12.5h19"/></svg> Operatorlar', courier: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg> Kuryerlar', manager: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/><path d="M10 22v-4h4v4"/></svg> Menejerlar',
  cashier: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/></svg> Kassirlar', taminot: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg> Ta\'minotchilar',
};

// Login sahifasi uchun ro'yxatdan o'tgan xodimlar ro'yxatini (parolsiz) yuklaydi.
async function loadDemoLogins() {
  try {
    _demoLogins = await fetch('/api/demo-logins').then(r => r.ok ? r.json() : {});
  } catch (e) {
    _demoLogins = {};
  }
}

// Rol tugmasi bosilganda shu roldagi xodimlar ro'yxatini ochadi/yopadi.
function toggleRoleList(role, btnEl) {
  document.querySelectorAll('.demo-btn').forEach(b => b.classList.remove('active'));
  const panel = document.getElementById('role-list-panel');
  if (_openRole === role) {
    // Qayta bosilsa — yopiladi
    _openRole = null;
    panel.innerHTML = '';
    return;
  }
  _openRole = role;
  if (btnEl) btnEl.classList.add('active');

  const list = (_demoLogins && _demoLogins[role]) || [];
  if (_demoLogins && _demoLogins.disabled) {
    panel.innerHTML = `<div class="role-list"><div class="role-list-empty">Tezkor kirish o'chirilgan. Login va parol bilan kiring</div></div>`;
    return;
  }
  if (!list.length) {
    panel.innerHTML = `<div class="role-list"><div class="role-list-empty">${ROLE_LIST_LABEL[role] || esc(role)} hali ro'yxatdan o'tmagan</div></div>`;
    return;
  }
  const rows = list.map(u => {
    let meta = '';
    if (u.branches && u.branches.length) meta = `${u.branches.length} ta filial`;
    else if (u.branch) meta = `Filial ${esc(u.branch)}`;
    const initials = String(u.name || u.username).trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    return `
      <div class="role-list-item" data-u="${esc(u.username)}" onclick="quickLogin(this.dataset.u)">
        <div class="rli-av">${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : esc(initials)}</div>
        <div class="rli-body">
          <div class="rli-name">${esc(u.name)}</div>
          <div class="rli-sub"><span class="mono">@${esc(u.username)}</span>${meta ? `<span class="rli-chip">${meta}</span>` : ''}</div>
        </div>
        <div class="rli-go">Kirish <span>→</span></div>
      </div>
    `;
  }).join('');
  panel.innerHTML = `
    <div class="role-list">
      <div class="role-list-head">${ROLE_LIST_LABEL[role] || esc(role)} (${list.length})</div>
      ${rows}
    </div>
  `;
}
window.toggleRoleList = toggleRoleList;

// Parolni ko'rsatish / yashirish (ko'z tugmasi).
function togglePw() {
  const i = document.getElementById('login-p');
  i.type = i.type === 'password' ? 'text' : 'password';
}

// Ro'yxatdagi xodim bosilganda parolsiz tezkor kirish.
async function quickLogin(username) {
  try {
    const r = await api('/quick-login', { method: 'POST', body: JSON.stringify({ username }) });
    state.token = r.token;
    state.user = r.user;
    localStorage.setItem('bts_token', r.token);
    await boot();
  } catch (err) {
    toast(err.message, 'error');
  }
}
window.quickLogin = quickLogin;
// Admin tugmasi: login maydoniga 'admin' yozib, parolga fokus beradi (admin tezkor kirish ro'yxatida yo'q — faqat parol bilan).
function adminLoginFill() {
  document.getElementById('login-u').value = 'admin';
  const p = document.getElementById('login-p');
  p.value = '';
  p.focus();
  toast('Admin faqat parol bilan kiradi', 'success');
}
window.adminLoginFill = adminLoginFill;

// ------ Logout ------
// ------ Bildirishnomalar: har 30 soniyada rolga tegishli yangi voqealar (/api/feed) ------
const NOTIF_EVERY = 30000;
// Shu rolda bildirishnomalar (Lenta) bormi.
function hasNotif(u) { return !!(u && MENUS[u.role] && MENUS[u.role].some(m => m.k === 'feed')); }
// Oxirgi ko'rilgan bildirishnoma vaqti saqlanadigan kalit (har bir foydalanuvchiga alohida).
function notifSeenKey() { return 'bts_notif_seen_' + (state.user ? state.user.id : ''); }
// Oxirgi marta ko'rilgan bildirishnoma vaqti.
function notifSeen() { try { return localStorage.getItem(notifSeenKey()) || ''; } catch (e) { return ''; } }

// Bildirishnomalarni tekshirishni boshlaydi (har 30 soniyada — NOTIF_EVERY).
function startNotifications() {
  clearInterval(state.notifTimer);
  state.notif = { items: [], top: null };
  if (!hasNotif(state.user)) return;
  pollNotifications();
  state.notifTimer = setInterval(pollNotifications, NOTIF_EVERY);
}

// Serverdan yangi voqealarni olib, qo'ng'iroqcha belgisidagi sonni yangilaydi; ruxsat bo'lsa brauzer bildirishnomasi chiqaradi.
async function pollNotifications() {
  if (!state.user || !document.getElementById('notif-badge')) return;
  let items;
  try { items = await api('/feed'); } catch (e) { return; }
  const n = state.notif;
  const fresh = n.top === null ? [] : items.filter(e => e.time > n.top);
  n.items = items.slice(0, 30);
  n.top = items.length ? items[0].time : (n.top || '');
  if (!notifSeen() && n.top) {
    try { localStorage.setItem(notifSeenKey(), n.top); } catch (e) { /* jim */ }
  }
  renderNotifBadge();
  if (!document.getElementById('notif-panel').hidden) renderNotifPanel();
  fresh.slice(0, 3).forEach(e => {
    toast(e.text, 'success');
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      try { new Notification('TezExpress', { body: e.text, tag: e.code + e.time }); } catch (err) { /* jim */ }
    }
  });
}

// Qo'ng'iroqchadagi o'qilmagan bildirishnomalar soni.
function renderNotifBadge() {
  const b = document.getElementById('notif-badge');
  if (!b) return;
  const seen = notifSeen();
  const k = state.notif.items.filter(e => e.time > seen).length;
  b.hidden = !k;
  b.textContent = k > 9 ? '9+' : k;
}

// Bildirishnomalar ro'yxati paneli (yangilari ajratib ko'rsatiladi).
function renderNotifPanel() {
  const p = document.getElementById('notif-panel');
  const seen = p.dataset.seen || '';
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  p.innerHTML = `
    <div class="notif-head"><b>Bildirishnomalar</b><a onclick="state.route='feed'; renderShell()">Hammasi (Lenta)</a></div>
    ${perm === 'default' ? `<div class="notif-perm" onclick="askNotifPermission()">Kompyuter/telefon bildirishnomasini yoqish</div>` : ''}
    <div class="notif-list">${state.notif.items.length ? state.notif.items.map(e => {
      const [c, icon] = (typeof FEED_KIND !== 'undefined' && FEED_KIND[e.kind]) || ['gray', '<circle cx="12" cy="12" r="9"/>'];
      return `<div class="notif-item${e.time > seen ? ' new' : ''}" data-code="${esc(e.code)}" onclick="openFeedItem(this.dataset.code)">
        <div class="au-ic au-${c}">${SVG(icon)}</div>
        <div><div>${esc(e.text)}</div><div class="pc-sub">${uzDate(e.time, true)}${e.code ? ' · ' + esc(e.code) : ''}</div></div>
      </div>`;
    }).join('') : '<div class="empty" style="padding:24px">Bildirishnoma yo\'q</div>'}</div>`;
}

// Bildirishnomalar panelini ochadi/yopadi; ochilganda hammasi 'ko'rildi' bo'ladi.
function toggleNotif(ev) {
  ev.stopPropagation();
  const p = document.getElementById('notif-panel');
  p.hidden = !p.hidden;
  if (p.hidden) return;
  p.dataset.seen = notifSeen();
  renderNotifPanel();
  if (state.notif.top) {
    try { localStorage.setItem(notifSeenKey(), state.notif.top); } catch (e) { /* jim */ }
  }
  renderNotifBadge();
}

// Bildirishnoma yoki Lenta yozuvi bosilganda — o'sha jo'natma / so'rov / smena ochiladi
async function openFeedItem(code) {
  const p = document.getElementById('notif-panel');
  if (p) p.hidden = true;
  code = String(code || '');
  try {
    if (/^TEZ-\d+$/.test(code)) {
      const d = await api('/orders?per=5&q=' + encodeURIComponent(code));
      const o = d.items.find(x => x.code === code);
      if (!o) return toast("Bu jo'natma topilmadi yoki uni ko'rish huquqingiz yo'q", 'error');
      state.orders = [o, ...(state.orders || []).filter(x => x.id !== o.id)];
      return viewOrder(o.id);
    }
    if (/^Q-\d+$/.test(code)) return viewSupply(parseInt(code.slice(2), 10));
    if (/^S-\d+$/.test(code)) {
      const r = state.user.role;
      state.route = r === 'operator' ? 'shift' : ['cashier', 'admin'].includes(r) ? 'handover' : 'feed';
      return renderShell();
    }
  } catch (e) { toast(e.message, 'error'); }
}
window.openFeedItem = openFeedItem;

// Brauzerdan bildirishnoma ko'rsatishga ruxsat so'raydi.
async function askNotifPermission() {
  const r = await Notification.requestPermission();
  toast(r === 'granted' ? 'Bildirishnomalar yoqildi' : 'Ruxsat berilmadi', r === 'granted' ? 'success' : 'error');
  renderNotifPanel();
}

document.addEventListener('click', e => {
  const p = document.getElementById('notif-panel');
  if (p && !p.hidden && !e.target.closest('.notif-wrap')) p.hidden = true;
});
window.toggleNotif = toggleNotif;
window.askNotifPermission = askNotifPermission;

// Tizimdan chiqish: token o'chiriladi, taymerlar to'xtatiladi, login sahifasi ochiladi.
async function logout() {
  clearInterval(state.notifTimer);
  state.notifUser = null;
  try { await api('/logout', { method: 'POST' }); } catch {}
  state.token = '';
  state.user = null;
  localStorage.removeItem('bts_token');
  renderLogin();
}

// ------ Profil rasmi ------
// Rasm bo'lsa — rasm, bo'lmasa ismning bosh harfi.
function avatarInner(u) {
  return u && u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : esc(((u && u.name) || 'U')[0].toUpperCase());
}

let _avatarNew = null;
// Profil rasmini o'zgartirish oynasi: rasm tanlanadi, kvadrat qilib qirqiladi va 160x160 ga kichraytiriladi.
function openAvatarModal() {
  _avatarNew = null;
  const u = state.user;
  showModal(`<h3>Profil rasmi</h3>
    <div class="av-wrap">
      <div class="av-big" id="av-prev">${avatarInner(u)}</div>
      <div class="av-side">
        <div style="font-size:13px;color:var(--ink2);margin-bottom:10px"><b>${esc(u.name)}</b><br><span style="color:var(--ink3)">${esc(u.role_label || '')}</span></div>
        <label class="btn btn-outline btn-sm av-pick">${SVG('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>')} Rasm tanlash
          <input type="file" accept="image/*" onchange="avatarPicked(event)" hidden></label>
        <div style="font-size:11px;color:var(--ink3);margin-top:8px">JPG yoki PNG. Rasm kvadrat qilib qirqiladi.</div>
      </div>
    </div>
    <div class="modal-actions">
      ${u.avatar ? `<button class="btn btn-outline" style="color:var(--red);margin-right:auto" onclick="saveAvatar(true)">O'chirish</button>` : ''}
      <button class="btn btn-outline" onclick="closeModal()">Bekor</button>
      <button class="btn btn-primary" id="av-save" onclick="saveAvatar(false)" disabled>Saqlash</button>
    </div>`);
}

// Tanlangan rasmni markazidan kvadrat qilib qirqib, 160x160 JPEG ga aylantiradi.
function avatarPicked(e) {
  const f = e.target.files[0];
  if (!f) return;
  if (!/^image\//.test(f.type)) return toast('Rasm fayl tanlang', 'error');
  if (f.size > 10 * 1024 * 1024) return toast('Rasm 10 MB dan katta', 'error');
  const img = new Image();
  img.onload = () => {
    const side = Math.min(img.width, img.height);
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 160, 160);
    _avatarNew = c.toDataURL('image/jpeg', 0.85);
    URL.revokeObjectURL(img.src);
    document.getElementById('av-prev').innerHTML = `<img src="${_avatarNew}" alt="">`;
    document.getElementById('av-save').disabled = false;
  };
  img.onerror = () => toast("Rasmni o'qib bo'lmadi", 'error');
  img.src = URL.createObjectURL(f);
}

async function saveAvatar(remove) {
  try {
    const me = remove
      ? await api('/me/avatar', { method: 'DELETE' })
      : await api('/me/avatar', { method: 'PUT', body: JSON.stringify({ image: _avatarNew }) });
    state.user.avatar = me.avatar || '';
    closeModal();
    toast(remove ? "Profil rasmi o'chirildi" : 'Profil rasmi saqlandi', 'success');
    renderShell();
  } catch (e) { toast(e.message, 'error'); }
}
Object.assign(window, { openAvatarModal, avatarPicked, saveAvatar });

// ------ "Mening profilim" oynasi: shaxsiy ma'lumot, ish statistikasi, oxirgi harakatlar ------
async function openProfile() {
  let p;
  try { p = await api('/me/profile'); } catch (e) { return toast(e.message, 'error'); }
  state.user.avatar = p.avatar || '';
  const row = (k, v) => v ? `<div class="pf-k">${k}</div><div class="pf-v">${v}</div>` : '';
  const stats = (p.stats || []).map(s => `<div class="pf-stat"><b>${typeof s.value === 'number' ? fmt(s.value) : esc(s.value)}</b><span>${esc(s.label)}${s.unit ? ' · ' + esc(s.unit) : ''}</span></div>`).join('');
  const recent = (p.recent || []).map(a => `<div class="pf-act"><span class="pf-time">${esc(uzDate(a.time, true))}</span><span><b>${esc(a.action)}</b>${a.detail ? ' — ' + esc(a.detail) : ''}</span></div>`).join('');
  showModal(`
    <div class="pf-head">
      <div class="av-big pf-av" onclick="closeModal(); openAvatarModal()" title="Rasmni o'zgartirish">${avatarInner(p)}<span class="sb-ava-cam">${SVG('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>')}</span></div>
      <div class="pf-id">
        <h3>${esc(p.name)}</h3>
        <div class="pf-sub"><span class="badge blue">${esc(p.role_label || p.role)}</span><span class="mono">@${esc(p.username)}</span>
          <span class="badge ${p.active ? 'green' : 'gray'}">${p.active ? 'Faol' : "O'chirilgan"}</span></div>
      </div>
    </div>
    <div class="pf-grid">
      ${row('Telefon', p.phone ? esc(fmtPhone(p.phone)) : '<span style="color:var(--ink3)">kiritilmagan</span>')}
      ${row(p.role === 'sorter' ? 'Saralash markazi' : p.role === 'manager' ? 'Filiallar' : 'Filial', esc(p.place || ''))}
      ${row("Ro'yxatdan o'tgan", p.created ? esc(uzDate(p.created)) : '')}
      ${row('Oxirgi kirish', p.last_login ? esc(uzDate(p.last_login, true)) : '')}
      ${row('Shu oy kirishlar', p.logins_month ? p.logins_month + ' marta' : '')}
      ${['operator', 'cashier', 'manager'].includes(p.role) ? row('Smena', p.shift_open ? `<span class="badge green">Ochiq</span> ${esc(p.shift_code)}` : '<span class="badge gray">Yopiq</span>') : ''}
      ${p.debt > 0 ? row('Kassaga qarz', `<b style="color:var(--red)">${fmt(p.debt)} so'm</b>`) : ''}
    </div>
    ${stats ? `<div class="pf-h">Ish natijalari</div><div class="pf-stats">${stats}</div>` : ''}
    ${recent ? `<div class="pf-h">Oxirgi harakatlar</div><div class="pf-acts">${recent}</div>` : ''}
    <div class="modal-actions">
      <button class="btn btn-outline" style="margin-right:auto" onclick="openPasswordModal()">${SVG('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>')} Parolni o'zgartirish</button>
      <button class="btn btn-outline" onclick="closeModal(); openAvatarModal()">Rasmni o'zgartirish</button>
      <button class="btn btn-primary" onclick="closeModal()">Yopish</button>
    </div>`);
  document.querySelector('.modal')?.classList.add('pf-modal');
}

// Parolni o'zgartirish oynasi (Sozlamalar menyusi bo'lmagan rollar uchun ham).
function openPasswordModal() {
  closeModal();
  showModal(`<h3>Parolni o'zgartirish</h3>
    <div class="form-row"><label>Joriy parol</label><input id="old-pw" type="password" autocomplete="current-password"></div>
    <div class="form-row"><label>Yangi parol (kamida 6 belgi)</label><input id="new-pw" type="password" autocomplete="new-password"></div>
    <div class="form-row"><label>Yangi parolni takrorlang</label><input id="new-pw2" type="password" autocomplete="new-password" onkeydown="if(event.key==='Enter')changePassword()"></div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal(); openProfile()">Orqaga</button>
      <button class="btn btn-primary" onclick="changePassword()">Saqlash</button></div>`);
}
Object.assign(window, { openProfile, openPasswordModal });

// ------ Menyular (rollar bo'yicha) ------
const MENUS = {
  admin: [
    { k: 'dashboard', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M4 20V10"/><path d="M12 20V4"/><path d="M20 20v-6"/></svg>', l: 'Dashboard' },
    { k: 'parcels', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5"/></svg>', l: 'Mijoz pochtasi' },
    { k: 'orders', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>', l: "Jo'natmalar" },
    { k: 'customers', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg>', l: 'Mijozlar' },
    { k: 'couriers', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg>', l: 'Kuryerlar' },
    { k: 'users', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.3 3-5.5 6.5-5.5s6.5 2.2 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.3c2.6.4 4.5 2.3 4.5 5.2"/></svg>', l: 'Xodimlar' },
    { k: 'branches', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/><path d="M10 22v-4h4v4"/></svg>', l: 'Filiallar' },
    { k: 'hubs', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 21V8l9-5 9 5v13"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/></svg>', l: 'Saralash markazlari' },
    { k: 'bags-in', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M6 8h12l1 12H5L6 8z"/><path d="M9 8V6a3 3 0 016 0v2"/><path d="M9 13h6"/></svg>', l: 'Kelayotgan qoplar' },
    { k: 'vehicles', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg>', l: 'Mashinalar' },
    { k: 'handover', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>', l: 'Smena kassasi' },
    { k: 'tariff', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/></svg>', l: 'Tariflar' },
    { k: 'reports', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>', l: 'Hisobotlar' },
    { k: 'feed', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3a4 4 0 00-4 4v3.5c0 1-.4 2-1.1 2.7L5 15.5h14l-1.9-2.3A4 4 0 0116 10.5V7a4 4 0 00-4-4z"/><path d="M9.5 18.5a2.5 2.5 0 005 0"/></svg>', l: 'Lenta' },
    { k: 'audit', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 15h7"/></svg>', l: 'Audit' },
    { k: 'settings', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 2h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1c.6.5 1.3.9 2 1.2L10 22h4l.5-2.6c.7-.3 1.4-.7 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/></svg>', l: 'Sozlamalar' },
  ],
  operator: [
    { k: 'dashboard', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M4 20V10"/><path d="M12 20V4"/><path d="M20 20v-6"/></svg>', l: 'Dashboard' },
    { k: 'parcels', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5"/></svg>', l: 'Mijoz pochtasi' },
    { k: 'bags-in', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M6 8h12l1 12H5L6 8z"/><path d="M9 8V6a3 3 0 016 0v2"/><path d="M9 13h6"/></svg>', l: 'Kelayotgan qoplar' },
    { k: 'new-order', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 5v14M5 12h14"/></svg>', l: 'Yangi qabul' },
    { k: 'orders', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>', l: "Jo'natmalar" },
    { k: 'customers', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg>', l: 'Mijozlar' },
    { k: 'couriers', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg>', l: 'Kuryerlar' },
    { k: 'supply', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>', l: 'Qadoqlash (TMS)' },
    { k: 'shift', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>', l: 'Smena' },
    { k: 'feed', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3a4 4 0 00-4 4v3.5c0 1-.4 2-1.1 2.7L5 15.5h14l-1.9-2.3A4 4 0 0116 10.5V7a4 4 0 00-4-4z"/><path d="M9.5 18.5a2.5 2.5 0 005 0"/></svg>', l: 'Lenta' },
  ],
  courier: [
    { k: 'dashboard', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M4 20V10"/><path d="M12 20V4"/><path d="M20 20v-6"/></svg>', l: 'Dashboard' },
    { k: 'orders', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>', l: "Mening jo'natmalarim" },
    { k: 'parcels', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5"/></svg>', l: 'Mijoz pochtasi' },
    { k: 'map', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6z"/><path d="M9 4v14M15 6v14"/></svg>', l: 'Xarita' },
    { k: 'feed', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3a4 4 0 00-4 4v3.5c0 1-.4 2-1.1 2.7L5 15.5h14l-1.9-2.3A4 4 0 0116 10.5V7a4 4 0 00-4-4z"/><path d="M9.5 18.5a2.5 2.5 0 005 0"/></svg>', l: 'Lenta' },
  ],
  manager: [
    { k: 'dashboard', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M4 20V10"/><path d="M12 20V4"/><path d="M20 20v-6"/></svg>', l: 'Dashboard' },
    { k: 'parcels', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5"/></svg>', l: 'Mijoz pochtasi' },
    { k: 'bags-in', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M6 8h12l1 12H5L6 8z"/><path d="M9 8V6a3 3 0 016 0v2"/><path d="M9 13h6"/></svg>', l: 'Kelayotgan qoplar' },
    { k: 'orders', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>', l: "Jo'natmalar" },
    { k: 'hubs', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 21V8l9-5 9 5v13"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/></svg>', l: 'Saralash markazlari' },
    { k: 'customers', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg>', l: 'Mijozlar' },
    { k: 'supply-view', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>', l: "Qadoqlash (faqat ko'rish)" },
    { k: 'reports', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>', l: 'Hisobotlar' },
    { k: 'feed', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3a4 4 0 00-4 4v3.5c0 1-.4 2-1.1 2.7L5 15.5h14l-1.9-2.3A4 4 0 0116 10.5V7a4 4 0 00-4-4z"/><path d="M9.5 18.5a2.5 2.5 0 005 0"/></svg>', l: 'Lenta' },
  ],

  sorter: [
    { k: 'sort', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 21V8l9-5 9 5v13"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/></svg>', l: 'Saralash paneli' },
    { k: 'feed', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3a4 4 0 00-4 4v3.5c0 1-.4 2-1.1 2.7L5 15.5h14l-1.9-2.3A4 4 0 0116 10.5V7a4 4 0 00-4-4z"/><path d="M9.5 18.5a2.5 2.5 0 005 0"/></svg>', l: 'Lenta' },
    { k: 'settings', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 2h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1c.6.5 1.3.9 2 1.2L10 22h4l.5-2.6c.7-.3 1.4-.7 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/></svg>', l: 'Sozlamalar' },
  ],
  taminot: [
    { k: 'supply-inbox', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>', l: "Kelgan so'rovlar" },
    { k: 'supply-catalog', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 15h7"/></svg>', l: 'Katalog' },
    { k: 'supply-history', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 15h7"/></svg>', l: 'Tarix' },
    { k: 'feed', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3a4 4 0 00-4 4v3.5c0 1-.4 2-1.1 2.7L5 15.5h14l-1.9-2.3A4 4 0 0116 10.5V7a4 4 0 00-4-4z"/><path d="M9.5 18.5a2.5 2.5 0 005 0"/></svg>', l: 'Lenta' },
    { k: 'settings', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 2h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1c.6.5 1.3.9 2 1.2L10 22h4l.5-2.6c.7-.3 1.4-.7 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/></svg>', l: 'Sozlamalar' },
  ],
  cashier: [
    { k: 'dashboard', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M4 20V10"/><path d="M12 20V4"/><path d="M20 20v-6"/></svg>', l: 'Dashboard' },
    { k: 'cod', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/></svg>', l: 'Kassa / COD' },
    { k: 'handover', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>', l: 'Smena kassasi' },
    { k: 'orders', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>', l: "Jo'natmalar" },
    { k: 'reports', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>', l: 'Hisobotlar' },
    { k: 'feed', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3a4 4 0 00-4 4v3.5c0 1-.4 2-1.1 2.7L5 15.5h14l-1.9-2.3A4 4 0 0116 10.5V7a4 4 0 00-4-4z"/><path d="M9.5 18.5a2.5 2.5 0 005 0"/></svg>', l: 'Lenta' },
  ],
  customer: [
    { k: 'dashboard', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>', l: 'Bosh sahifa' },
    { k: 'track', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5"/></svg>', l: 'Kuzatuv' },
    { k: 'my-orders', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>', l: "Mening jo'natmalarim" },
    { k: 'send', i: '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 5v14M5 12h14"/></svg>', l: "Jo'natish" },
  ],
};

// ------ Asosiy shell ------
function renderShell() {
  const u = state.user;
  const menu = MENUS[u.role] || MENUS.admin;
  const activeKey = menu.find(m => m.k === state.route) ? state.route : menu[0].k;
  state.route = activeKey;

  document.getElementById('app').innerHTML = `
    <div class="app role-${u.role}">
      <aside class="sidebar">
        <div class="sb-head">
          <div class="sb-logo"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 6l9 7 9-7"/></svg></div>
          <div><h3>TezExpress</h3><span>${esc(u.role_label)}</span></div>
        </div>
        <nav class="sb-nav">
          <div class="sb-section">Menyu</div>
          ${menu.map(m => `
            <div class="sb-item ${m.k === activeKey ? 'active' : ''}" data-route="${m.k}">
              <span class="ic">${m.i}</span>${m.l}
            </div>
          `).join('')}
        </nav>
        <div class="sb-foot">
          <div class="sb-user">
            <div class="sb-ava" onclick="openProfile()" title="Mening profilim">${avatarInner(u)}<span class="sb-ava-cam">${SVG('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>')}</span></div>
            <div class="info" onclick="openProfile()" title="Mening profilim">
              <div class="n">${esc(u.name)}</div>
              <div class="r">${esc(u.role_label)}</div>
            </div>
            <button onclick="logout()" title="Chiqish"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h3a2 2 0 012 2v14a2 2 0 01-2 2h-3"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/></svg></button>
          </div>
        </div>
      </aside>
      <div class="sidebar-backdrop" onclick="toggleSidebar(false)"></div>
      <div class="main">
        <header class="topbar">
          <div class="burger" onclick="toggleSidebar()">☰</div>
          <h2 id="page-title">${menu.find(m => m.k === activeKey).i} ${menu.find(m => m.k === activeKey).l}</h2>
          ${hasNotif(u) ? `<div class="notif-wrap">
            <div class="theme-btn" id="notif-btn" onclick="toggleNotif(event)" title="Bildirishnomalar">${SVG('<path d="M12 3a4 4 0 00-4 4v3.5c0 1-.4 2-1.1 2.7L5 15.5h14l-1.9-2.3A4 4 0 0116 10.5V7a4 4 0 00-4-4z"/><path d="M9.5 18.5a2.5 2.5 0 005 0"/>')}<span class="notif-badge" id="notif-badge" hidden></span></div>
            <div class="notif-panel" id="notif-panel" hidden></div>
          </div>` : ''}
          <div class="theme-btn" id="theme-btn" onclick="toggleTheme()" title="${isDark() ? 'Yorug\' rejim' : 'Qorong\'i rejim'}">${themeIcon()}</div>
        </header>
        <main class="content" id="page-content">
          <div class="loading">Yuklanmoqda...</div>
        </main>
      </div>
      ${u.role === 'courier' ? `
        <nav class="bottom-nav">
          ${menu.map(m => `
            <div class="bn-item ${m.k === activeKey ? 'active' : ''}" data-route="${m.k}">
              <span class="ic">${m.i}</span>${m.l}
            </div>
          `).join('')}
        </nav>
      ` : ''}
    </div>
  `;

  document.querySelectorAll('.sb-item, .bn-item').forEach(el => {
    el.onclick = () => {
      state.route = el.dataset.route;
      renderShell();
      renderPage();
    };
  });

  if (state.notifUser !== u.id) {
    state.notifUser = u.id;
    startNotifications();
  } else renderNotifBadge();

  renderPage();
}

// Telefonda yon menyuni ochadi/yopadi.
function toggleSidebar(force) {
  const sb = document.querySelector('.sidebar');
  const bg = document.querySelector('.sidebar-backdrop');
  if (!sb || !bg) return;
  const open = force !== undefined ? force : !sb.classList.contains('open');
  sb.classList.toggle('open', open);
  bg.classList.toggle('show', open);
}
window.toggleSidebar = toggleSidebar;

// ------ Sahifalar ------
async function renderPage() {
  const el = document.getElementById('page-content');
  if (!el) return;
  try {
    const fn = PAGES[state.route] || PAGES.dashboard;
    const html = await fn(state.user);
    el.innerHTML = html;
    if (PAGE_HOOKS[state.route]) PAGE_HOOKS[state.route]();
    labelTables(el);
  } catch (e) {
    el.innerHTML = `<div class="card"><div class="card-body empty">Xato: ${esc(e.message)}</div></div>`;
  }
}

const PAGES = {};
const PAGE_HOOKS = {};

// Telefonda jadval qatori kartochka bo'lib ko'rinishi uchun har bir katakka ustun nomini yozadi
function labelTables(root) {
  root.querySelectorAll('table').forEach(t => {
    const heads = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim());
    if (!heads.length) return;
    t.classList.add('rtable');
    t.querySelectorAll('tbody tr').forEach(tr => {
      [...tr.cells].forEach((td, i) => { if (!td.hasAttribute('data-label')) td.setAttribute('data-label', heads[i] || ''); });
    });
  });
}

// --- Dashboard ---
const UZ_MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const UZ_MON_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
const UZ_DAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const UZ_DAYS_SHORT = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
const SVG = p => `<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px">${p}</svg>`;
const DI = {
  box: SVG('<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>'),
  inbox: SVG('<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>'),
  truck: SVG('<rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>'),
  ok: SVG('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/>'),
  x: SVG('<path d="M6 6l12 12M18 6L6 18"/>'),
  money: SVG('<rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/>'),
  cal: SVG('<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M3.5 10h17"/><path d="M8 3v4M16 3v4"/>'),
  chart: SVG('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'),
  pie: SVG('<path d="M4 20V10"/><path d="M12 20V4"/><path d="M20 20v-6"/>'),
  map: SVG('<path d="M12 21s7-6.5 7-11.5a7 7 0 10-14 0C5 14.5 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.3"/>'),
  list: SVG('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 15h7"/>'),
  clock: SVG('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
  plus: SVG('<path d="M12 5v14M5 12h14"/>'),
  phone: SVG('<path d="M4 5c0-.6.4-1 1-1h3l2 5-2 1.5a11 11 0 005 5L14.5 14l5 2v3c0 .6-.4 1-1 1C9.8 20 4 14.2 4 6V5z"/>'),
};

// '2026-12-03 10:50' sanani o'zbekcha ko'rinishga keltiradi: '3-dekabr 2026' (+ vaqt).
function uzDate(s, withTime) {
  const [d, tm] = String(s || '').split(' ');
  const [y, m, dd] = d.split('-').map(Number);
  if (!y || !m) return esc(s || '');
  return (dd ? `${dd}-${UZ_MONTHS[m - 1].toLowerCase()} ` : `${UZ_MONTHS[m - 1]} `) + y + (withTime && tm ? `, ${tm}` : '');
}
// Bugungi kun nomi: 'Payshanba, 3-dekabr'.
function todayLabel() {
  const n = new Date();
  return `${UZ_DAYS[n.getDay()]}, ${n.getDate()}-${UZ_MONTHS[n.getMonth()].toLowerCase()} ${n.getFullYear()}`;
}
// Oldingi davrga nisbatan o'zgarish belgisi (+12% yashil / -5% qizil). inverse=true bo'lsa kamayish yaxshi hisoblanadi.
function deltaBadge(cur, prev, inverse) {
  if (!prev) return cur ? '<span class="dl up">yangi</span>' : '<span class="dl">—</span>';
  const p = Math.round((cur - prev) / prev * 100);
  if (!p) return '<span class="dl">0%</span>';
  const good = inverse ? p < 0 : p > 0;
  return `<span class="dl ${good ? 'up' : 'down'}">${p > 0 ? '↑' : '↓'} ${Math.abs(p)}%</span>`;
}
// Dashboard so'rovi uchun davr parametrlari (period=7 yoki from/to).
function dashQuery() {
  const d = state.dash || { period: '7' };
  return d.period === 'custom' ? `from=${d.from}&to=${d.to}` : `period=${d.period}`;
}
// Operatorning kassaga qarzi bo'lsa ogohlantirish (qarz to'lanmaguncha yangi buyurtma yozib bo'lmaydi).
function debtBanner(debt) {
  if (!(debt > 0)) return '';
  return `<div class="debt-banner">${DI.x}<div><b>Sizda kassaga ${fmt(debt)} so'm qarz bor.</b><br>
    Pulni kassirga topshirmaguningizcha yangi jo'natma qabul qila olmaysiz. Kassir qabul qilgach, blok avtomatik ochiladi.</div></div>`;
}
// Dashboard davrini tanlaydi (bugun, 7 kun, 30 kun ...).
function setDashPeriod(p) { state.dash = { period: p }; renderPage(); }
// Dashboard uchun qo'lda kiritilgan sanalar oralig'ini qo'llaydi.
function applyDashRange() {
  const f = document.getElementById('dash-from').value, t = document.getElementById('dash-to').value;
  if (!f || !t) return toast('Ikkala sanani tanlang', 'error');
  state.dash = { period: 'custom', from: f, to: t };
  renderPage();
}
// Serverdan CSV faylni (token bilan) yuklab oladi.
function downloadCSV(path) {
  fetch('/api' + path, { headers: { 'Authorization': 'Bearer ' + state.token } })
    .then(r => {
      if (!r.ok) throw new Error('Yuklab bo\'lmadi (HTTP ' + r.status + ')');
      const m = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '');
      return r.blob().then(b => [b, m ? m[1] : 'hisobot.csv']);
    })
    .then(([blob, name]) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
      toast('Yuklab olindi: ' + name, 'success');
    })
    .catch(e => toast(e.message, 'error'));
}
// Dashboard hisobotini yuklab olish: kunlik, haftalik yoki oylik.
function dashDownload(kind) {
  const r = state.dashRange;
  const qs = `from=${r.from}&to=${r.to}`;
  downloadCSV(kind === 'orders' ? '/orders/export?' + qs : `/report?group=${kind}&${qs}`);
}
window.setDashPeriod = setDashPeriod;
window.applyDashRange = applyDashRange;
window.dashDownload = dashDownload;

// Dashboard sahifasi: tanlangan davr ko'rsatkichlari, oldingi davr bilan solishtirish, grafik va oxirgi buyurtmalar.
PAGES.dashboard = async (u) => {
  const isAdmin = u.role === 'admin' || u.role === 'manager';
  const [d, extra] = await Promise.all([
    api('/dashboard?' + dashQuery()),
    api(isAdmin ? '/stats' : '/mystats').catch(() => ({})),
  ]);
  state.stats = extra;
  state.dashRange = { from: d.from, to: d.to };
  const c = d.current, p = d.previous, st = c.status, pst = p.status;
  const canExport = ['admin', 'manager', 'operator', 'cashier'].includes(u.role);

  const periods = [['today', 'Bugun'], ['7', '7 kun'], ['30', '30 kun'], ['month', 'Bu oy'], ['year', 'Bu yil']];
  const head = `
    <div class="dash-head">
      <div>
        <div class="dash-today">${DI.cal} ${todayLabel()}</div>
        <div class="dash-range">Ko'rsatilmoqda: <b>${uzDate(d.from)}</b> — <b>${uzDate(d.to)}</b> (${d.days} kun) · oldingi ${d.days} kun bilan solishtirilgan</div>
      </div>
      <div class="dash-periods">
        ${periods.map(([k, l]) => `<button type="button" class="ls-chip${d.period === k ? ' on' : ''}" onclick="setDashPeriod('${k}')">${l}</button>`).join('')}
        <span class="dash-custom">
          <input type="date" id="dash-from" value="${d.period === 'custom' ? d.from : ''}">
          <span>—</span>
          <input type="date" id="dash-to" value="${d.period === 'custom' ? d.to : ''}">
          <button class="btn btn-sm btn-primary" onclick="applyDashRange()">Ko'rsatish</button>
        </span>
      </div>
      ${canExport ? `
      <div class="dash-dl">
        <span>${DI.inbox} Yuklab olish (Excel, shu davr):</span>
        <button class="btn btn-sm btn-outline" onclick="dashDownload('day')">Kunlik hisobot</button>
        <button class="btn btn-sm btn-outline" onclick="dashDownload('week')">Haftalik hisobot</button>
        <button class="btn btn-sm btn-outline" onclick="dashDownload('month')">Oylik hisobot</button>
        <button class="btn btn-sm btn-outline" onclick="dashDownload('orders')">Jo'natmalar ro'yxati</button>
      </div>` : ''}
    </div>`;

  const cards = [
    { l: "Jami jo'natmalar", v: c.total, pv: p.total, cls: '', i: DI.box },
    { l: 'Qabul qilindi', v: st['Qabul qilindi'] || 0, pv: pst['Qabul qilindi'] || 0, cls: '', i: DI.inbox },
    { l: "Yo'lda", v: st["Yo'lda"] || 0, pv: pst["Yo'lda"] || 0, cls: 'y', i: DI.truck },
    { l: 'Yetkazildi', v: st['Yetkazildi'] || 0, pv: pst['Yetkazildi'] || 0, cls: 'g', i: DI.ok },
    { l: 'Bekor qilindi', v: st['Bekor qilindi'] || 0, pv: pst['Bekor qilindi'] || 0, cls: 'r', i: DI.x, inv: true },
    { l: "Tushum (so'm)", v: c.revenue, pv: p.revenue, cls: 'p', i: DI.money, money: true },
  ];
  const cardsHtml = `<div class="stats-row dash-stats">${cards.map(k => `
    <div class="stat ${k.cls}">
      <div class="stat-top"><div class="stat-ic">${k.i}</div>${deltaBadge(k.v, k.pv, k.inv)}</div>
      <div class="val">${k.money ? fmt(k.v) : k.v}</div>
      <div class="lbl">${k.l}</div>
    </div>`).join('')}</div>`;

  const mx = Math.max(1, ...d.series.map(x => x.count));
  const bars = d.series.map(x => {
    let lbl, sub, title;
    if (d.series_unit === 'day') {
      const dt = new Date(x.key + 'T00:00');
      lbl = `${dt.getDate()}-${UZ_MON_SHORT[dt.getMonth()]}`; sub = UZ_DAYS_SHORT[dt.getDay()];
      title = `${UZ_DAYS[dt.getDay()]}, ${uzDate(x.key)}`;
    } else {
      const [y, m] = x.key.split('-').map(Number);
      lbl = UZ_MON_SHORT[m - 1]; sub = y; title = `${UZ_MONTHS[m - 1]} ${y}`;
    }
    return `<div class="bar-col" title="${title}: ${x.count} ta jo'natma, tushum ${fmt(x.revenue)} so'm">
      <div class="bar-val">${x.count || ''}</div>
      <div class="bar-fill" style="height:${Math.max(4, x.count / mx * 150)}px"></div>
      <div class="bar-lbl">${lbl}<br><span>${sub}</span></div>
    </div>`;
  }).join('');
  const chartTitle = d.series_unit === 'day' ? "Kunlar bo'yicha jo'natmalar" : "Oylar bo'yicha jo'natmalar";

  const distCls = { 'Qabul qilindi': 'b', "Yo'lda": 'y', 'Yetkazildi': 'g', 'Bekor qilindi': 'r' };
  const dist = ORDER_STATUSES.map(s => {
    const n = st[s] || 0, pc = c.total ? Math.round(n / c.total * 100) : 0;
    return `<div class="dist-row">
      <div class="dist-top">${badgeFor(s)}<b>${n} ta · ${pc}%</b></div>
      <div class="dist-bar"><div class="dist-fill ${distCls[s]}" style="width:${pc}%"></div></div>
    </div>`;
  }).join('');
  const rmx = Math.max(1, ...d.regions.map(r => r.count));
  const regions = d.regions.map(r => `
    <div class="dist-row">
      <div class="dist-top"><span>${esc(r.region)}</span><b>${r.count} ta</b></div>
      <div class="dist-bar"><div class="dist-fill b" style="width:${Math.round(r.count / rmx * 100)}%"></div></div>
    </div>`).join('');

  const monthRows = d.months.map(m => `
    <tr>
      <td><b>${esc(m.label)}</b></td>
      <td>${m.total}</td>
      <td><span class="badge green">${m.status['Yetkazildi'] || 0}</span></td>
      <td><span class="badge yellow">${m.status["Yo'lda"] || 0}</span></td>
      <td><span class="badge red">${m.status['Bekor qilindi'] || 0}</span></td>
      <td>${fmt(m.revenue)} so'm</td>
    </tr>`).join('');

  const recentRows = d.recent.map(o => `
    <tr>
      <td class="mono">${esc(o.code)}</td>
      <td>${esc(o.receiver_name)}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(o.receiver_region || o.address)}</td>
      <td style="font-size:12px;white-space:nowrap">${uzDate(o.created, true)}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(o.created_by || '—')}</td>
      <td>${fmt(o.price)} so'm</td>
      <td>${badgeFor(o.status)}</td>
    </tr>`).join('');

  let roleBlock = '';
  if (u.role === 'operator') {
    const me = await api('/me').catch(() => u);
    Object.assign(state.user, { debt: me.debt, shift: me.shift });
    const sh = me.shift || {};
    roleBlock = debtBanner(me.debt) + `
      <div class="card">
        <div class="card-head"><h3>${DI.clock} Smena holati</h3></div>
        <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
          <div>${sh.open
            ? `<span class="badge green">Ochiq</span> &nbsp; Smena: <b>${esc(sh.code)}</b> · Boshlangan: <b>${uzDate(sh.start, true)}</b>${sh.stale ? ' <span class="badge red">kechagi smena yopilmagan</span>' : ''}`
            : `<span class="badge gray">Yopiq</span> &nbsp; Smena ochilmagan`}</div>
          <div style="display:flex;gap:8px">
            ${!sh.open ? `<button class="btn btn-primary btn-sm" onclick="state.route='shift'; renderShell()">${DI.clock} Smena ochish</button>` : ''}
            <button class="btn btn-outline btn-sm" onclick="state.route='new-order'; renderShell()">${DI.plus} Yangi qabul</button>
          </div>
        </div>
      </div>`;
  } else if (u.role === 'courier') {
    const list = extra.today_list || [];
    roleBlock = `
      <div class="card">
        <div class="card-head"><h3>${DI.truck} Yetkazilishi kerak bo'lgan jo'natmalar (${list.length})</h3></div>
        <div class="card-body p0"><table>
          <thead><tr><th>Kod</th><th>Qabul qiluvchi</th><th>Manzil</th><th>Holat</th><th></th></tr></thead>
          <tbody>${list.length ? list.map(o => `
            <tr>
              <td class="mono">${esc(o.code)}</td>
              <td>${esc(o.receiver_name)}${o.cod ? ` <span class="badge yellow">COD ${fmt(o.cod)}</span>` : ''}</td>
              <td style="font-size:12px;color:var(--ink3)">${esc(o.address)}</td>
              <td>${badgeFor(o.status)}</td>
              <td>${o.receiver_phone ? `<a href="tel:${esc(o.receiver_phone)}" class="btn btn-sm btn-green">${DI.phone}</a>` : ''}</td>
            </tr>`).join('') : '<tr><td colspan="5" class="empty">Faol jo\'natma yo\'q</td></tr>'}</tbody>
        </table></div>
      </div>`;
  } else if (u.role === 'cashier') {
    const k = await api('/cashier?period=today').catch(() => null);
    roleBlock = k ? `
      <div class="card">
        <div class="card-head"><h3>${DI.money} Kassa — bugun</h3><button class="btn btn-primary btn-sm" onclick="state.route='cod'; renderShell()">Kassa / COD sahifasi</button></div>
        <div class="card-body"><div class="stats-row dash-stats" style="margin:0">
          <div class="stat g"><div class="stat-top"><div class="stat-ic">${DI.money}</div></div><div class="val">${fmt(k.by_payment['Naqd'] || 0)}</div><div class="lbl">Bugun naqd (so'm)</div></div>
          <div class="stat"><div class="stat-top"><div class="stat-ic">${DI.money}</div></div><div class="val">${fmt(k.by_payment['Karta'] || 0)}</div><div class="lbl">Bugun karta (so'm)</div></div>
          <div class="stat r"><div class="stat-top"><div class="stat-ic">${DI.inbox}</div><span class="dl down">${k.cod.collected.count} ta</span></div><div class="val">${fmt(k.cod.collected.sum)}</div><div class="lbl">COD: to'lanishi kerak</div></div>
          <div class="stat y"><div class="stat-top"><div class="stat-ic">${DI.truck}</div><span class="dl">${k.cod.waiting.count} ta</span></div><div class="val">${fmt(k.cod.waiting.sum)}</div><div class="lbl">COD: yig'ilishi kutilmoqda</div></div>
        </div></div>
      </div>` : '';
  } else if (isAdmin) {
    const ho = await api('/handovers').catch(() => ({ debts: [] }));
    const owe = ho.debts.filter(x => x.status === 'Ochiq');
    roleBlock += owe.length ? `
      <div class="card">
        <div class="card-head"><h3>${DI.x} Qarzdor operatorlar (${owe.length})</h3><span class="badge red">jo'natma qabul qilish bloklangan</span></div>
        <div class="card-body p0"><table>
          <thead><tr><th>Operator</th><th>Filial</th><th>Smena</th><th>Sana</th><th>Qarz qoldig'i</th></tr></thead>
          <tbody>${owe.map(x => `<tr><td><b>${esc(x.user)}</b></td><td>${esc(x.branch)} ${esc(x.branch_name)}</td><td class="mono">${esc(x.shift_code)}</td><td style="font-size:12px">${uzDate(x.created, true)}</td><td><b style="color:var(--red)">${fmt(x.remaining)} so'm</b></td></tr>`).join('')}</tbody>
        </table></div>
      </div>` : '';
    const cr = (extra.couriers || []).map(k => `
      <tr><td>${esc(k.name)}</td><td><span class="badge green">${k.delivered || 0} yetkazildi</span></td><td><span class="badge blue">${k.open || 0} ochiq</span></td></tr>`).join('');
    roleBlock += `
      <div class="card">
        <div class="card-head"><h3>${DI.truck} Kuryerlar</h3>${searchInput('Kuryer ismi')}</div>
        <div class="card-body p0"><table>
          <thead><tr><th>Ism</th><th>Yetkazilgan</th><th>Ochiq</th></tr></thead>
          <tbody>${cr || '<tr><td colspan="3" class="empty">Kuryer yo\'q</td></tr>'}</tbody>
        </table></div>
      </div>`;
  }

  return `
    ${head}
    ${cardsHtml}
    ${u.role === 'operator' || u.role === 'cashier' ? roleBlock : ''}
    <div class="card">
      <div class="card-head"><h3>${DI.chart} ${chartTitle}</h3><span style="font-size:12px;color:var(--ink3)">Ustunga sichqonchani olib borsangiz, sana va tushum ko'rinadi</span></div>
      <div class="card-body"><div class="chart-bars dash-chart">${d.series.some(x => x.count) ? bars : '<div class="empty" style="width:100%">Bu davrda jo\'natma yo\'q</div>'}</div></div>
    </div>
    <div class="dash-grid2">
      <div class="card">
        <div class="card-head"><h3>${DI.pie} Holatlar taqsimoti</h3><span style="font-size:12px;color:var(--ink3)">${c.total} ta</span></div>
        <div class="card-body">${c.total ? dist : '<div class="empty">Ma\'lumot yo\'q</div>'}</div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${DI.map} Viloyatlar bo'yicha</h3></div>
        <div class="card-body">${regions || '<div class="empty">Ma\'lumot yo\'q</div>'}</div>
      </div>
    </div>
    ${u.role === 'operator' || u.role === 'cashier' ? '' : roleBlock}
    <div class="card">
      <div class="card-head"><h3>${DI.cal} Oylar bo'yicha</h3><span style="font-size:12px;color:var(--ink3)">oxirgi 12 oy</span></div>
      <div class="card-body p0"><table>
        <thead><tr><th>Oy</th><th>Jo'natmalar</th><th>Yetkazildi</th><th>Yo'lda</th><th>Bekor</th><th>Tushum</th></tr></thead>
        <tbody>${monthRows}</tbody>
      </table></div>
    </div>
    <div class="card">
      <div class="card-head"><h3>${DI.list} Shu davrdagi so'nggi jo'natmalar</h3>${searchInput('Kod, ism, viloyat yoki sana')}</div>
      <div class="card-body p0"><table>
        <thead><tr><th>Kod</th><th>Qabul qiluvchi</th><th>Viloyat</th><th>Qabul qilingan</th><th>Kim qabul qildi</th><th>Narx</th><th>Holat</th></tr></thead>
        <tbody>${recentRows || '<tr><td colspan="7" class="empty">Bu davrda jo\'natma yo\'q</td></tr>'}</tbody>
      </table></div>
    </div>
  `;
};

// --- Buyurtmalar ---
const ORDER_STATUSES = ['Qabul qilindi', "Yo'lda", 'Yetkazildi', 'Bekor qilindi'];
const ORDERS_PER_PAGE = 50;

// Jo'natmalar sahifasi: qidiruv, holat bo'yicha filtr va sahifalash (server tomonda).
PAGES.orders = async (u) => {
  const filter = state.orderFilter || { q: '', status: '', page: 1 };
  const qs = new URLSearchParams({ per: String(ORDERS_PER_PAGE), page: String(filter.page || 1) });
  if (filter.q) qs.set('q', filter.q);
  if (filter.status) qs.set('status', filter.status);
  const data = await api('/orders?' + qs.toString());
  state.orders = data.items;
  const canChange = ['admin', 'operator', 'manager', 'courier'].includes(u.role);
  const canExport = ['admin', 'manager', 'operator', 'cashier'].includes(u.role);
  const counts = data.counts || {};
  const all = Object.values(counts).reduce((a, b) => a + b, 0);
  const chips = ['', ...ORDER_STATUSES].map(s =>
    `<button type="button" class="ls-chip${(filter.status || '') === s ? ' on' : ''}" data-st="${esc(s)}" onclick="applyOrderFilter(this.dataset.st)">${s ? esc(s) : 'Barchasi'}<b>${s ? (counts[s] || 0) : all}</b></button>`
  ).join('');
  const first = data.total ? (data.page - 1) * ORDERS_PER_PAGE + 1 : 0;
  const last = Math.min(data.page * ORDERS_PER_PAGE, data.total);
  const rows = data.items.map(o => `
    <tr>
      <td class="mono">${esc(o.code)}<div style="font-size:10px;color:var(--ink3)">${esc(o.barcode)}</div></td>
      <td>${esc(o.receiver_name)}</td>
      <td class="mono" style="font-size:11px">${esc(o.receiver_phone)}</td>
      <td style="color:var(--ink3);font-size:12px">${esc(o.address)}</td>
      <td>${fmt(o.price)} so'm</td>
      <td>${badgeFor(o.status)}</td>
      <td>${esc(o.courier_name || '—')}</td>
      ${canChange ? `<td><button class="btn btn-sm btn-outline" onclick="viewOrder(${o.id})">Ko'rish</button></td>` : ''}
    </tr>
  `).join('');
  return `
    <div class="card">
      <div class="card-head">
        <h3 style="min-width:200px"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg> Jo'natmalar (${data.total})</h3>
        <input id="of-q" class="ls-input" type="search" value="${esc(filter.q)}" placeholder="Ism, telefon yoki pochta ID" onkeydown="if(event.key==='Enter')applyOrderFilter()">
        <button class="btn btn-sm btn-primary" onclick="applyOrderFilter()"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5"/></svg> Qidirish</button>
        ${filter.q || filter.status ? `<button class="btn btn-sm btn-outline" onclick="clearOrderFilter()"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M6 6l12 12M18 6L6 18"/></svg> Tozalash</button>` : ''}
        ${canExport ? `<button class="btn btn-sm btn-primary" onclick="exportOrdersCSV()"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg> CSV</button>` : ''}
        ${u.role === 'operator' ? `<button class="btn btn-primary btn-sm" onclick="state.route='new-order'; renderShell()">+ Yangi</button>` : ''}
      </div>
      <div class="ls-bar">${chips}</div>
      <div class="card-body p0">
        <table>
          <thead><tr><th>Kod</th><th>Qabul qiluvchi</th><th>Telefon</th><th>Manzil</th><th>Narx</th><th>Holat</th><th>Kuryer</th>${canChange ? '<th></th>' : ''}</tr></thead>
          <tbody>${rows || `<tr><td colspan="${canChange ? 8 : 7}" class="empty">Natija topilmadi</td></tr>`}</tbody>
        </table>
      </div>
      ${data.pages > 1 ? `
        <div class="ls-pager">
          <span>${first}–${last} / ${data.total}</span>
          <button class="btn btn-sm btn-outline" ${data.page <= 1 ? 'disabled' : ''} onclick="orderPage(${data.page - 1})">‹ Oldingi</button>
          <button class="btn btn-sm btn-outline" ${data.page >= data.pages ? 'disabled' : ''} onclick="orderPage(${data.page + 1})">Keyingi ›</button>
        </div>` : ''}
    </div>
  `;
};

// Jo'natmalar filtrini qo'llaydi (qidiruv so'zi + holat) va 1-sahifaga qaytadi.
function applyOrderFilter(status) {
  const prev = state.orderFilter || {};
  state.orderFilter = {
    q: document.getElementById('of-q').value.trim(),
    status: status === undefined ? (prev.status || '') : status,
    page: 1,
  };
  renderPage();
}
// Jo'natmalar ro'yxatining boshqa sahifasiga o'tadi.
function orderPage(p) {
  state.orderFilter = { ...(state.orderFilter || { q: '', status: '' }), page: p };
  renderPage();
}
// Jo'natmalar filtrini tozalaydi.
function clearOrderFilter() {
  state.orderFilter = { q: '', status: '', page: 1 };
  renderPage();
}
// Joriy filtr bo'yicha jo'natmalarni CSV (Excel) ga yuklab oladi.
function exportOrdersCSV() {
  const f = state.orderFilter || {};
  const qs = new URLSearchParams();
  if (f.q) qs.set('q', f.q);
  if (f.status) qs.set('status', f.status);
  downloadCSV('/orders/export' + (qs.toString() ? '?' + qs.toString() : ''));
}
window.applyOrderFilter = applyOrderFilter;
window.orderPage = orderPage;
window.clearOrderFilter = clearOrderFilter;
window.exportOrdersCSV = exportOrdersCSV;

// Holat uchun rangli belgi (Qabul qilindi — ko'k, Yetkazildi — yashil ...).
function badgeFor(status) {
  const map = {
    'Qabul qilindi': 'blue',
    "Yo'lda": 'yellow',
    'Yetkazildi': 'green',
    'Bekor qilindi': 'red',
  };
  return `<span class="badge ${map[status] || 'gray'}">${esc(status)}</span>`;
}

// ------ Harakat tarixi (timeline): jo'natma qayerdan qayerga, qachon o'tgani ------
const TRACK_ICON = '<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3.5 3.5 0 000-7H9a3.5 3.5 0 010-7h7"/></svg>';
const TRACK_STYLE = {
  'Qabul qilindi':       { c: 'blue',   p: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>' },
  "Jo'natildi":          { c: 'yellow', p: '<rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>' },
  'Saralash markazida':  { c: 'purple', p: '<path d="M3 21V8l9-5 9 5v13"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/>' },
  "Markazdan jo'natildi":{ c: 'indigo', p: '<path d="M3 21V8l9-5 9 5v13"/><path d="M14 14h7"/><path d="M18 11l3 3-3 3"/>' },
  'Filialga yetib keldi':{ c: 'cyan',   p: '<rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/><path d="M10 22v-4h4v4"/>' },
  'Kuryerga berildi':    { c: 'orange', p: '<circle cx="12" cy="7" r="4"/><path d="M5 21c0-4 3-7 7-7s7 3 7 7"/>' },
  'Yetkazildi':          { c: 'green',  p: '<path d="M5 12.5l4.5 4.5L19 7"/>' },
  'Bekor qilindi':       { c: 'red',    p: '<path d="M6 6l12 12M18 6L6 18"/>' },
  "Og'irlik farqi":      { c: 'yellow', p: '<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 7a3 3 0 006 0L5 7zM19 7l-3 7a3 3 0 006 0l-3-7z"/>' },
  'Muammo qayd etildi':  { c: 'red',    p: '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>' },
  'Izoh':                { c: 'gray',   p: '<path d="M4 5h16v11H8l-4 4z"/>' },
};
// Harakat tarixi ro'yxati (eng yangisi tepada). opts.compact — faqat oxirgi 3 tasi + "hammasi" tugmasi.
function trackTimeline(track, opts = {}) {
  const list = (track || []).slice().reverse();
  if (!list.length) return '<div class="tl-empty">Harakat tarixi hali yo\'q</div>';
  const shown = opts.compact && list.length > 3 ? list.slice(0, 3) : list;
  const item = (t, i) => {
    const st = TRACK_STYLE[t.event] || TRACK_STYLE['Izoh'];
    return `<li class="tl-item tl-${st.c}${i === 0 ? ' now' : ''}">
      <span class="tl-dot"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${st.p}</svg></span>
      <div class="tl-body">
        <div class="tl-top"><b>${esc(t.event)}</b><span class="tl-time">${esc(uzDate(t.time, true))}</span></div>
        ${t.place ? `<div class="tl-place">${esc(t.place)}</div>` : ''}
        ${t.note || t.by ? `<div class="tl-meta">${t.note ? esc(t.note) : ''}${t.note && t.by ? ' · ' : ''}${t.by ? esc(t.by) : ''}</div>` : ''}
      </div></li>`;
  };
  const more = shown.length < list.length
    ? `<button type="button" class="tl-more" onclick="this.previousElementSibling.innerHTML=this.dataset.all;this.remove()" data-all="${esc(list.map(item).join(''))}">Hammasini ko'rsatish (${list.length})</button>` : '';
  return `<ol class="tl">${shown.map(item).join('')}</ol>${more}`;
}

// Buyurtma oynasidagi muammolar: og'irlik farqi va qayd etilgan muammolar (admin/menejer/operator "Hal qilindi" qiladi).
function issuesBlock(o) {
  const wi = o.weight_issue;
  const list = o.issues || [];
  if (!wi && !list.length) return '';
  const canResolve = ['admin', 'manager', 'operator'].includes(state.user.role);
  const row = (badge, cls, text, meta, open, n, img) => `<div class="is-item${open ? '' : ' done'}">
      <span class="badge ${open ? cls : 'gray'}">${esc(badge)}</span><div class="is-txt">${text}<div class="so-l2">${meta}</div></div>
      ${img ? `<button class="bg-chip" onclick="soShowImage(${o.id}, ${n})">Rasm</button>` : ''}
      ${open && canResolve ? `<button class="btn btn-outline btn-sm" onclick="resolveIssue(${o.id}, ${n})">Hal qilindi</button>` : ''}</div>`;
  return `<div class="tl-sec"><div class="tl-h">${SVG('<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>')} Muammolar</div>
    ${wi ? row("Og'irlik farqi", 'yellow', `E'lon: <b>${wi.declared} kg</b>, tarozida: <b>${wi.actual} kg</b> · qo'shimcha to'lov <b>${fmt(wi.extra)} so'm</b>`,
      `${esc(wi.by)}${wi.place ? ', ' + esc(wi.place) : ''} · ${esc(uzDate(wi.time, true))}${wi.status !== 'Ochiq' ? ' · hal qildi: ' + esc(wi.resolved_by || '') : ''}`, wi.status === 'Ochiq', 0, false) : ''}
    ${list.map(x => row(x.type, 'red', esc(x.note || '—'),
      `${esc(x.by)}${x.place ? ', ' + esc(x.place) : ''} · ${esc(uzDate(x.time, true))}${x.status !== 'Ochiq' ? ' · hal qildi: ' + esc(x.resolved_by || '') + (x.resolve_note ? ' (' + esc(x.resolve_note) + ')' : '') : ''}`,
      x.status === 'Ochiq', x.n, x.has_image)).join('')}
  </div>`;
}

// Muammoni "hal qilindi" deb belgilaydi (n = 0 — og'irlik farqi).
async function resolveIssue(id, n) {
  const note = prompt("Qanday hal qilindi? (masalan: mijoz qo'shimcha to'ladi)", '') ;
  if (note === null) return;
  try {
    const o = await api('/orders/' + id + '/issue/resolve', { method: 'POST', body: JSON.stringify({ n, note }) });
    const i = state.orders.findIndex(x => x.id === id);
    if (i >= 0) state.orders[i] = { ...state.orders[i], ...o };
    toast('Hal qilindi deb belgilandi', 'success');
    closeModal();
    viewOrder(id);
  } catch (e) { toast(e.message, 'error'); }
}
window.resolveIssue = resolveIssue;

// Buyurtma oynasidagi "Bosqich qo'shish" formasi (saralash, filialga keldi, kuryerga berildi, izoh).
function trackAddForm(o) {
  const brs = (state.dict?.branches || []).filter(b => b.active !== false);
  const recvCode = (String(o.receiver_branch || '').match(/^\s*(\d+)/) || [])[1]
    || (brs.find(b => b.region === o.receiver_region) || {}).code || '';
  const hubs = state.dict?.hubs || [];
  const hubCode = (hubs.find(h => (h.regions || []).includes(o.receiver_region)) || hubs[0] || {}).code || '';
  return `<details class="tl-add"><summary>${DI.plus || '+'} Bosqich qo'shish</summary>
    <div class="tl-add-grid">
      <div class="mini-row"><label>Bosqich</label>
        <select id="tr-ev" onchange="trackFormToggle()">
          <option>Filialga yetib keldi</option><option>Saralash markazida</option><option>Markazdan jo'natildi</option><option>Kuryerga berildi</option><option>Izoh</option>
        </select></div>
      <div class="mini-row" id="tr-br-row"><label>Joy (filial)</label>
        <select id="tr-br"><option value="">— tanlanmagan —</option>${brs.map(b => `<option value="${esc(b.code)}"${b.code === recvCode ? ' selected' : ''}>${esc(b.code)} - ${esc(b.name)}</option>`).join('')}</select></div>
      <div class="mini-row" id="tr-hub-row" style="display:none"><label>Saralash markazi</label>
        <select id="tr-hub">${hubs.map(h => `<option value="${esc(h.code)}"${h.code === hubCode ? ' selected' : ''}>${esc(h.code)} - ${esc(h.name)}</option>`).join('')}</select></div>
    </div>
    <div class="mini-row"><label>Izoh</label><input id="tr-note" placeholder="Masalan: olib ketish uchun SMS yuborildi"></div>
    <button type="button" class="btn btn-primary btn-sm" id="tr-save" onclick="addTrackStep(${o.id})">Qo'shish</button>
  </details>`;
}

// Bosqich turiga qarab joy maydonini almashtiradi: filial, saralash markazi yoki joysiz.
function trackFormToggle() {
  const ev = document.getElementById('tr-ev').value;
  document.getElementById('tr-br-row').style.display = ev === 'Filialga yetib keldi' || ev === "Markazdan jo'natildi" ? '' : 'none';
  document.getElementById('tr-hub-row').style.display = ev === 'Saralash markazida' ? '' : 'none';
}
window.trackFormToggle = trackFormToggle;

// Yangi bosqichni saqlaydi va buyurtma oynasini yangilaydi.
async function addTrackStep(id) {
  const btn = document.getElementById('tr-save');
  if (btn.disabled) return;
  btn.disabled = true;
  const ev = document.getElementById('tr-ev').value;
  const body = { event: ev, note: document.getElementById('tr-note').value.trim() };
  if (ev === 'Filialga yetib keldi' || ev === "Markazdan jo'natildi") body.branch = document.getElementById('tr-br').value;
  if (ev === 'Saralash markazida') body.hub = document.getElementById('tr-hub').value;
  try {
    const o = await api('/orders/' + id + '/track', { method: 'POST', body: JSON.stringify(body) });
    const i = state.orders.findIndex(x => x.id === id);
    if (i >= 0) state.orders[i] = { ...state.orders[i], ...o };
    toast('Bosqich qo\'shildi', 'success');
    closeModal();
    viewOrder(id);
  } catch (e) { btn.disabled = false; toast(e.message, 'error'); }
}
window.addTrackStep = addTrackStep;

// Buyurtma tafsilotlari oynasi; ruxsat bo'lsa holatni o'zgartirish ham shu yerda.
async function viewOrder(id) {
  const o = state.orders.find(x => x.id === id);
  if (!o) return;
  const u = state.user;
  const canStatus = ['admin', 'operator', 'manager'].includes(u.role) || (u.role === 'courier' && o.courier_id === u.id);
  const canTrack = canStatus && !['Yetkazildi', 'Bekor qilindi'].includes(o.status);
  if (canTrack && !state.dict) state.dict = await api('/dict').catch(() => null);
  showModal(`
    <h3>${esc(o.code)}</h3>
    <div style="font-size:13px;color:var(--ink3);margin-bottom:12px">Shtrix-kod: <span class="mono">${esc(o.barcode)}</span></div>
    <div style="display:grid;grid-template-columns:120px 1fr;gap:8px 16px;font-size:13px;margin-bottom:14px">
      <div style="color:var(--ink3)">Yuboruvchi:</div><div>${esc(o.sender_name)} <span class="mono">(${esc(o.sender_phone)})</span></div>
      <div style="color:var(--ink3)">Qabul qiluvchi:</div><div>${esc(o.receiver_name)} <span class="mono">(${esc(o.receiver_phone)})</span></div>
      <div style="color:var(--ink3)">Manzil:</div><div>${esc(o.address)}</div>
      <div style="color:var(--ink3)">Mahsulot:</div><div>${esc(o.product)}</div>
      <div style="color:var(--ink3)">Og'irlik:</div><div>${o.weight} kg</div>
      <div style="color:var(--ink3)">Narx:</div><div><b>${fmt(o.price)} so'm</b></div>
      ${o.category ? `<div style="color:var(--ink3)">Yuk turi:</div><div>${esc(o.category)}</div>` : ''}
      <div style="color:var(--ink3)">Kuryer:</div><div>${esc(o.courier_name || '—')}</div>
      <div style="color:var(--ink3)">Mashina:</div><div>${esc(o.vehicle || '—')}</div>
      <div style="color:var(--ink3)">Holat:</div><div>${badgeFor(o.status)}</div>
    </div>
    ${issuesBlock(o)}
    <div class="tl-sec">
      <div class="tl-h">${TRACK_ICON} Harakat tarixi</div>
      ${trackTimeline(o.track)}
      ${canTrack ? trackAddForm(o) : ''}
    </div>
    ${canStatus && !['Yetkazildi','Bekor qilindi'].includes(o.status) ? `
      <div class="form-row">
        <label>Holatni o'zgartirish</label>
        <select id="new-status">
          <option value="">— tanlang —</option>
          ${(u.role === 'courier' ? ["Yo'lda","Yetkazildi","Bekor qilindi"] : ["Qabul qilindi","Yo'lda","Yetkazildi","Bekor qilindi"])
            .map(s => `<option value="${s}">${s}</option>`).join('')}
        </select>
      </div>
      <div class="form-row"><label>Izoh / sabab</label><input id="status-reason" placeholder="Bekor qilsa, sabab majburiy"></div>
    ` : ''}
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Yopish</button>
      ${o.delivery_proof || o.proof_key ? `<button class="btn btn-outline" onclick="viewPOD(${id})"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2.5" y="7" width="19" height="13" rx="2"/><path d="M8 7l1.5-3h5L16 7"/><circle cx="12" cy="13.5" r="3.5"/></svg> Isbot</button>` : ''}
      <button class="btn btn-green" onclick="openWaybill(state.orders.find(x=>x.id===${id}))"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="9" width="14" height="7" rx="1"/><path d="M7 9V4h10v5"/><path d="M7 16v4h10v-4"/></svg> Yorliq</button>
      ${canStatus && !['Yetkazildi','Bekor qilindi'].includes(o.status) ? `<button class="btn btn-primary" onclick="updateStatus(${id})">Saqlash</button>` : ''}
    </div>
  `);
}

// Buyurtma holatini o'zgartiradi; kuryer 'Yetkazildi' tanlasa avval isbot (rasm + imzo) oynasi ochiladi.
async function updateStatus(id) {
  const status = document.getElementById('new-status').value;
  const reason = document.getElementById('status-reason').value.trim();
  if (!status) return toast('Holatni tanlang', 'error');

  // Agar kuryer "Yetkazildi" qilsa — POD modalini ko'rsatamiz
  if (status === 'Yetkazildi' && state.user.role === 'courier') {
    closeModal();
    openPODModal(id, reason);
    return;
  }

  try {
    await api('/orders/' + id + '/status', { method: 'POST', body: JSON.stringify({ status, reason }) });
    closeModal();
    toast('Holat yangilandi', 'success');
    renderPage();
  } catch (e) {
    toast(e.message, 'error');
  }
}

// ----- POD (Yetkazish isboti) modal -----
function openPODModal(orderId, reason) {
  const o = state.orders.find(x => x.id === orderId) || {};
  window._podReason = reason || '';
  _podImage = null;
  showModal(`
    <h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2.5" y="7" width="19" height="13" rx="2"/><path d="M8 7l1.5-3h5L16 7"/><circle cx="12" cy="13.5" r="3.5"/></svg> Yetkazish isboti — ${esc(o.code || '')}</h3>
    <p style="color:var(--ink3);font-size:13px;margin-bottom:14px">
      Rasm va imzo orqali yetkazish isbotini saqlang.
    </p>

    <div class="form-row">
      <label><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2.5" y="7" width="19" height="13" rx="2"/><path d="M8 7l1.5-3h5L16 7"/><circle cx="12" cy="13.5" r="3.5"/></svg> Rasm (yoki hujjat)</label>
      <input type="file" id="pod-img" accept="image/*" capture="environment" onchange="onPODImage(event)">
      <img id="pod-preview" style="max-width:100%;max-height:180px;margin-top:8px;border-radius:10px;display:none">
    </div>

    <div class="form-row">
      <label><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M4 20l4-1 11-11-3-3L5 16l-1 4z"/></svg> Qabul qiluvchi imzosi</label>
      <div style="border:2px dashed var(--border);border-radius:10px;background:#fafafa">
        <canvas id="pod-sig" width="440" height="140" style="display:block;width:100%;height:140px;touch-action:none"></canvas>
      </div>
      <button type="button" class="btn btn-sm btn-outline" onclick="clearSig()" style="margin-top:6px"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg> Tozalash</button>
    </div>

    <div class="form-row">
      <label>Qabul qiluvchi ismi</label>
      <input id="pod-name" value="${esc(o.receiver_name || '')}" placeholder="Ism Familiya">
    </div>

    <div class="form-row">
      <label>Izoh (ixtiyoriy)</label>
      <input id="pod-note" placeholder="Masalan: eshik oldida qoldirildi">
    </div>

    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Bekor</button>
      <button class="btn btn-green" id="pod-submit" onclick="submitPOD(${orderId}, window._podReason)"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/></svg> Yetkazdim</button>
    </div>
  `);
  initSigCanvas();
}

let _podImage = null;
let _sigCtx = null;
let _sigDrawing = false;

// Yetkazish isboti uchun tanlangan rasmni o'qiydi (3 MB gacha) va ko'rsatadi.
function onPODImage(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 3 * 1024 * 1024) {
    toast('Rasm 3 MB dan katta', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    _podImage = reader.result;
    const img = document.getElementById('pod-preview');
    img.src = _podImage;
    img.style.display = 'block';
  };
  reader.readAsDataURL(file);
}

// Imzo chizish maydonini tayyorlaydi (sichqoncha va barmoq bilan).
function initSigCanvas() {
  const c = document.getElementById('pod-sig');
  if (!c) return;
  const ctx = c.getContext('2d');
  _sigCtx = ctx;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Sichqoncha/barmoq nuqtasini canvas koordinatasiga aylantiradi.
  function pos(e) {
    const r = c.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return { x: (t.clientX - r.left) * (c.width / r.width), y: (t.clientY - r.top) * (c.height / r.height) };
  }
  // Chizishni boshlash.
  function start(e) { e.preventDefault(); _sigDrawing = true; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); }
  // Chiziq chizish.
  function move(e) { if (!_sigDrawing) return; e.preventDefault(); const p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); }
  // Chizishni tugatish.
  function end(e) { _sigDrawing = false; }

  c.addEventListener('mousedown', start);
  c.addEventListener('mousemove', move);
  c.addEventListener('mouseup', end);
  c.addEventListener('mouseleave', end);
  c.addEventListener('touchstart', start, { passive: false });
  c.addEventListener('touchmove', move, { passive: false });
  c.addEventListener('touchend', end);
}

// Imzoni tozalaydi.
function clearSig() {
  const c = document.getElementById('pod-sig');
  if (c && _sigCtx) _sigCtx.clearRect(0, 0, c.width, c.height);
}

// Imzo maydoni bo'shmi (birorta chizilgan piksel yo'qmi).
function isSigEmpty() {
  const c = document.getElementById('pod-sig');
  if (!c) return true;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return false;
  return true;
}

// Isbotni (rasm, imzo, oluvchi ismi) saqlaydi va buyurtmani 'Yetkazildi' qiladi.
async function submitPOD(orderId, reason) {
  if (!_podImage) return toast('Rasm yuklang', 'error');
  const sig = isSigEmpty() ? '' : document.getElementById('pod-sig').toDataURL('image/png');
  const name = document.getElementById('pod-name').value.trim();
  const note = document.getElementById('pod-note').value.trim();
  const btn = document.getElementById('pod-submit');
  if (btn) { if (btn.disabled) return; btn.disabled = true; }

  try {
    await api('/orders/' + orderId + '/proof', {
      method: 'POST',
      body: JSON.stringify({ image: _podImage, signature: sig, receiver_name: name, note }),
    });
    await api('/orders/' + orderId + '/status', {
      method: 'POST',
      body: JSON.stringify({ status: 'Yetkazildi', reason: reason || 'POD bilan' }),
    });
    closeModal();
    _podImage = null;
    toast('✅ Yetkazildi (POD saqlandi)', 'success');
    renderPage();
  } catch (e) {
    if (btn) btn.disabled = false;
    toast(e.message, 'error');
  }
}

// POD ko'rish (admin/mijoz uchun)
async function viewPOD(orderId) {
  try {
    const p = await api('/orders/' + orderId + '/proof');
    showModal(`
      <h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2.5" y="7" width="19" height="13" rx="2"/><path d="M8 7l1.5-3h5L16 7"/><circle cx="12" cy="13.5" r="3.5"/></svg> Yetkazish isboti</h3>
      <div style="margin-bottom:12px"><b>Qabul qiluvchi:</b> ${esc(p.receiver_name)}</div>
      <div style="margin-bottom:12px;font-size:12px;color:var(--ink3)">${esc(p.time)} — ${esc(p.by)}</div>
      ${p.image ? `<div style="margin-bottom:14px"><img src="${p.image}" style="max-width:100%;border-radius:10px"></div>` : ''}
      ${p.signature ? `<div style="margin-bottom:14px"><b>Imzo:</b><br><img src="${p.signature}" style="max-width:100%;border:1px solid var(--border);border-radius:10px;background:#fff"></div>` : ''}
      ${p.note ? `<div style="padding:10px;background:var(--bg3);border-radius:8px;font-size:13px">${esc(p.note)}</div>` : ''}
      <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">Yopish</button></div>
    `);
  } catch (e) { toast(e.message, 'error'); }
}

// --- Yangi buyurtma ---
PAGES['new-order'] = async (u) => {
  if (!state.dict) state.dict = await api('/dict');
  const regions = Object.keys(state.dict.regions);
  const couriers = await api('/couriers').catch(() => []);
  const tariff = await api('/tariff').catch(() => ({}));
  const vehicles = u.role === 'customer' ? [] : (await api('/vehicles').catch(() => [])).filter(v => v.active);
  const office = u.office; // operator smena ochgan filial — backend beradi
  state.priceDirty = false;
  if (u.role === 'operator') {
    const me = await api('/me').catch(() => u);
    state.user.debt = me.debt;
    if (me.debt > 0) return debtBanner(me.debt);
  }

  const officeChip = office ? `
    <div class="office-chip">
      <span class="ic"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/><path d="M10 22v-4h4v4"/></svg></span>
      <div>
        <div class="n">${esc(office.code)} - ${esc(office.name)}</div>
        <div class="a">${esc(office.address || [office.region, office.district].filter(Boolean).join(', '))}</div>
      </div>
    </div>
    <input type="hidden" id="f-sb" value="${esc(office.code)} - ${esc(office.name)}">
  ` : `
    <div class="err-msg"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3l10 18H2L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/></svg> Smena ochilmagan — avval "Smena" bo'limida ofis tanlab smenani oching.</div>
    <input type="hidden" id="f-sb" value="">
  `;

  const contents = (state.dict.contents || []).concat(['Boshqa']);
  const pkgTypes = (state.dict.packaging || []).map(g => g.type);

  const IC = p => `<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px">${p}</svg>`;
  const sec = (n, icon, title, hint) => `<div class="no-sec-h"><span class="no-num">${n}</span><span class="no-ic">${IC(icon)}</span><div class="no-t">${title}</div>${hint ? `<span class="no-hint" title="${hint}">${hint}</span>` : ''}</div>`;

  return `
    <div class="order-wrap no-v2">
      <div class="order-pane left">
        <section class="no-sec">
          ${sec(1, '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/>', 'Yuboruvchi', "Telefon bo'yicha eski mijoz avtomatik topiladi")}
          ${officeChip}
          <div class="order-grid2">
            <div class="mini-row"><label>Telefon raqami</label><input id="f-sp" type="tel" data-phone placeholder="+998 90 123 45 67" oninput="phoneLookupSoon('s')" onblur="phoneLookupSoon('s', 0)"></div>
            <div class="mini-row"><label>Yuboruvchi ismi</label><input id="f-sn" placeholder="Ism Familiya"></div>
          </div>
          <div class="lk-hint" id="lk-s" hidden></div>
        </section>

        <section class="no-sec">
          ${sec(2, '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>', "Yuk ma'lumotlari", "Yuk turi va o'lchamlar narxga ta'sir qiladi")}
          <div class="order-grid2">
            <div class="mini-row">
              <label>Yuk turi</label>
              <select id="f-cat" onchange="updateQuote()">
                ${(tariff.categories || []).map(c => `<option value="${esc(c.name)}">${esc(c.name)}${c.pct ? ` (+${c.pct}%)` : ''}</option>`).join('')}
              </select>
            </div>
            <div class="mini-row">
              <label>Ichkarida (mahsulot)</label>
              <select id="f-content" onchange="toggleContentCustom()">
                ${contents.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="mini-row" id="f-content-custom-row" style="display:none">
            <label>Qaysi mahsulot?</label>
            <input id="f-content-custom" placeholder="Masalan: kitob">
          </div>

          <div class="order-grid4 no-g-wt">
            <div class="mini-row"><label>Og'irligi</label><div class="no-unit"><input id="f-wt" type="number" step="0.1" value="1" min="0.1" oninput="debounceQuote()"><span>kg</span></div></div>
            <div class="mini-row"><label>Soni</label><div class="no-unit"><input id="f-qty" type="number" value="1" min="1"><span>dona</span></div></div>
            <div class="mini-row">
              <label>Qadoq turi</label>
              <select id="f-pkg-type" onchange="updatePkgSizes()">
                <option value="">Qadoqsiz</option>
                ${pkgTypes.map(t => `<option>${esc(t)}</option>`).join('')}
              </select>
            </div>
            <div class="mini-row">
              <label>Qadoq o'lchami</label>
              <select id="f-pkg-size" disabled onchange="updateQuote()">
                <option value="">—</option>
              </select>
            </div>
          </div>

          <div class="no-dims">
            <div class="mini-row"><label>Eni</label><div class="no-unit"><input id="f-width" type="number" step="0.1" value="" placeholder="0" min="0" oninput="debounceQuote()"><span>sm</span></div></div>
            <span class="no-x">×</span>
            <div class="mini-row"><label>Bo'yi</label><div class="no-unit"><input id="f-height" type="number" step="0.1" value="" placeholder="0" min="0" oninput="debounceQuote()"><span>sm</span></div></div>
            <span class="no-x">×</span>
            <div class="mini-row"><label>Uzunligi</label><div class="no-unit"><input id="f-length" type="number" step="0.1" value="" placeholder="0" min="0" oninput="debounceQuote()"><span>sm</span></div></div>
            <span class="no-x">=</span>
            <div class="mini-row"><label>Hajmi</label><div class="no-unit no-vol"><input id="f-vol" value="0" readonly tabindex="-1"><span>sm³</span></div></div>
          </div>
        </section>

        <section class="no-sec">
          ${sec(3, '<rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>', 'Yetkazish', 'Kuryer, mashina va qo\'shimcha xizmatlar')}
          <div class="order-grid2">
            <div class="mini-row">
              <label>Kuryer</label>
              <select id="f-cour"><option value="">Avtomatik tanlansin</option>${couriers.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
            </div>
            ${vehicles.length ? `
            <div class="mini-row">
              <label>Mashina</label>
              <select id="f-veh"><option value="">Tanlanmagan</option>${vehicles.map(v => `<option value="${v.id}">${esc(v.name)} · ${esc(v.plate)}${v.region ? ' · ' + esc(v.region) : ''}${v.driver ? ' (' + esc(v.driver) + ')' : ''}</option>`).join('')}</select>
            </div>` : '<div></div>'}
          </div>
          <div class="order-grid2">
            <div class="mini-row"><label>Qo'shimcha xizmat</label><div class="no-unit"><input id="f-extra" type="number" value="0" min="0" oninput="debounceQuote()"><span>so'm</span></div></div>
            <div class="mini-row"><label>Izoh</label><input id="f-note" placeholder="Ixtiyoriy"></div>
          </div>
        </section>
      </div>

      <div class="order-pane">
        <section class="no-sec">
          ${sec(4, '<path d="M12 21s7-6.5 7-11.5a7 7 0 10-14 0C5 14.5 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.3"/>', 'Qabul qiluvchi', 'Viloyat tanlansa narx masofaga qarab hisoblanadi')}
          <div class="order-grid2">
            <div class="mini-row"><label>Telefon raqami</label><input id="f-rp" type="tel" data-phone placeholder="+998 90 123 45 67" oninput="phoneLookupSoon('r')" onblur="phoneLookupSoon('r', 0)"></div>
            <div class="mini-row"><label>Qo'shimcha telefon</label><input id="f-rp2" type="tel" data-phone placeholder="Ixtiyoriy"></div>
          </div>
          <div class="lk-hint" id="lk-r" hidden></div>
          <div class="mini-row"><label>Qabul qiluvchi ismi</label><input id="f-rn" placeholder="Ism Familiya"></div>
          <div class="order-grid2">
            <div class="mini-row">
              <label>Viloyat</label>
              <select id="f-rr" onchange="updateDistrictList(); updateQuote()"><option value="">— tanlang —</option>${regions.map(r => `<option>${esc(r)}</option>`).join('')}</select>
            </div>
            <div class="mini-row">
              <label>Tuman / shahar</label>
              <div class="pk-field">
                <input id="f-rd" placeholder="Tanlang yoki yozing" autocomplete="off" onfocus="openDistrictPick()" onclick="openDistrictPick()" oninput="openDistrictPick()">
                <span class="pk-caret">${IC('<path d="M6 9l6 6 6-6"/>')}</span>
              </div>
            </div>
          </div>
          <div class="mini-row">
            <label>Qabul qilish filiali</label>
            <button type="button" class="pk-btn" id="f-rbr-btn" onclick="openBranchPick()">
              <span class="pk-btn-ic">${IC('<rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/><path d="M10 22v-4h4v4"/>')}</span>
              <span class="pk-btn-t" id="f-rbr-label">Filialni tanlang</span>
              <span class="pk-caret">${IC('<path d="M6 9l6 6 6-6"/>')}</span>
            </button>
            <input type="hidden" id="f-rbr" value="">
          </div>
          <div class="mini-row"><label>Manzil</label><input id="f-addr" placeholder="Ko'cha, uy, mo'ljal..."></div>
          <div class="no-door" role="button" tabindex="0" onclick="toggleDoor()" onkeydown="if(event.key===' '||event.key==='Enter'){event.preventDefault();toggleDoor()}">
            <div class="toggle-sw" id="f-door-sw"></div>
            <span class="no-door-ic">${IC('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>')}</span>
            <span><b>Eshikkacha yetkazib berish</b><small>Kuryer manzilga olib boradi</small></span>
          </div>
          <input type="hidden" id="f-door" value="0">
        </section>

        <div class="receipt-box" id="receipt-box">
          <div class="rb-head">
            <div>
              <div class="org">${esc(state.dict.org?.name || 'TezExpress')}</div>
              <div class="meta">${esc(state.dict.org?.address || '')}${state.dict.org?.inn ? ' · INN ' + esc(state.dict.org.inn) : ''}</div>
            </div>
            <div class="rb-date">${new Date().toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
          </div>
          <div id="q-info" class="rb-info"></div>
          <table>
            <tr><td>Yetkazish tarifi</td><td id="q-tariff">0 so'm</td></tr>
            <tr><td>Qadoq (paket/karobka)</td><td id="q-pkg">0 so'm</td></tr>
            <tr><td>Eshikkacha yetkazish</td><td id="q-door">0 so'm</td></tr>
            <tr><td>Qo'shimcha xizmat</td><td id="q-extra">0 so'm</td></tr>
            <tr><td>QQS</td><td id="q-vat">0 so'm</td></tr>
            <tr class="rb-sug"><td>Taklif narx</td><td id="q-suggest">0 so'm</td></tr>
          </table>
          <div class="rb-pay">
            <div class="mini-row"><label>COD (naloplatejniy)</label><input id="f-cod" type="number" value="0" min="0"></div>
            <div class="mini-row"><label>To'lov turi</label>
              <select id="f-pay"><option>Naqd</option><option>Karta</option><option>Balans</option><option>To'lanmagan</option></select>
            </div>
          </div>
          <div class="rb-total">
            <span>Yakuniy summa</span>
            <div class="rb-total-r">
              <button type="button" class="rb-reset" onclick="resetToSuggested()" title="Taklif narxga qaytarish">${IC('<path d="M4 12a8 8 0 0113.7-5.7L20 8"/><path d="M20 4v4h-4"/><path d="M20 12a8 8 0 01-13.7 5.7L4 16"/><path d="M4 20v-4h4"/>')}</button>
              <input id="f-price" class="price-edit" type="number" value="0" oninput="state.priceDirty=true">
              <span class="rb-cur">so'm</span>
            </div>
          </div>
          <div class="cashier">Kassir: ${esc(u.name)}</div>
        </div>

        <div class="no-actions">
          <button class="btn btn-primary no-save" onclick="createOrder()">${IC('<path d="M5 3h12l4 4v14H5z"/><path d="M8 3v6h8V3"/><path d="M7 14h10v6H7z"/>')} Saqlash va chek chiqarish</button>
          <button class="btn btn-outline" onclick="duplicateSender()" title="Shu yuboruvchidan yana bir jo'natma">${IC('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 15h7"/>')} Nusxalash</button>
        </div>
      </div>
    </div>
  `;
};

// Yangi qabul sahifasi ochilganda narxni birinchi marta hisoblaydi.
function initNewOrderPage() {
  updateQuote();
}
PAGE_HOOKS['new-order'] = initNewOrderPage;

// 'Ichkarida' da 'Boshqa' tanlansa, mahsulot nomini yozish maydonini ko'rsatadi.
function toggleContentCustom() {
  const v = document.getElementById('f-content').value;
  document.getElementById('f-content-custom-row').style.display = v === 'Boshqa' ? '' : 'none';
}

// Eshikkacha yetkazish tugmasini yoqadi/o'chiradi (narxni qayta hisoblamaydi).
function setDoor(on) {
  document.getElementById('f-door-sw').classList.toggle('on', on);
  const h = document.getElementById('f-door');
  h.value = on ? '1' : '0';
  h.dataset.auto = '';
}
// Eshikkacha yetkazishni almashtiradi va narxni qayta hisoblaydi.
function toggleDoor() {
  setDoor(document.getElementById('f-door').value !== '1');
  updateQuote();
}

// Viloyat tanlanganda: boshqa viloyat filialini olib tashlaydi; ofis bitta bo'lsa o'zi tanlanadi, bir nechta bo'lsa ro'yxat ochiladi.
function updateDistrictList() {
  // Viloyat o'zgarsa — tanlangan filial boshqa viloyatniki bo'lsa, tozalaymiz
  const region = document.getElementById('f-rr').value;
  const code = document.getElementById('f-rbr')?.value;
  const b = code && (state.dict.branches || []).find(x => x.code === code);
  if (b && b.region !== region) setReceiverBranch(null);
  if (!region || document.getElementById('f-rbr').value) return;
  // Viloyatda bitta ofis bo'lsa — o'zi tanlanadi; bir nechta bo'lsa — ro'yxat ochiladi
  const inRegion = (state.dict.branches || []).filter(x => x.active !== false && x.region === region);
  if (inRegion.length === 1) setReceiverBranch(inRegion[0]);
  else if (inRegion.length > 1) setTimeout(openBranchPick, 0);
}

// ----- Ochiladigan ro'yxat (popover): tumanlar va filiallar uchun -----
let _pick = null;
// Ochiq turgan ro'yxat oynasini (popover) yopadi.
function closePick() {
  if (!_pick) return;
  _pick.el.remove();
  document.removeEventListener('mousedown', _pick.outside, true);
  document.removeEventListener('keydown', _pick.key, true);
  window.removeEventListener('resize', _pick.place);
  document.querySelector('.content')?.removeEventListener('scroll', _pick.place);
  _pick = null;
}
// Maydon ostida chiroyli ro'yxat oynasini ochadi: sarlavha, soni, klaviatura bilan tanlash, tashqariga bosilsa yopiladi.
function openPick(anchor, { id, title, items, empty, onPick }) {
  if (_pick && _pick.id === id) { _pick.render(items); return; }
  closePick();
  const el = document.createElement('div');
  el.className = 'pk-pop';
  el.innerHTML = `<div class="pk-head"><span class="pk-title">${title}</span><span class="pk-count"></span>
    <button type="button" class="pk-x" aria-label="Yopish">&times;</button></div><div class="pk-list" role="listbox"></div>`;
  document.body.appendChild(el);
  const list = el.querySelector('.pk-list');
  let cur = [], active = -1;
  const render = its => {
    cur = its; active = -1;
    el.querySelector('.pk-count').textContent = its.length;
    list.innerHTML = its.length ? its.map((it, i) => `
      <div class="pk-item${it.selected ? ' sel' : ''}" role="option" data-i="${i}">
        <div class="pk-it">${esc(it.title)}</div>${it.sub ? `<div class="pk-is">${esc(it.sub)}</div>` : ''}
      </div>`).join('') : `<div class="pk-empty">${esc(empty || "Ro'yxat bo'sh")}</div>`;
  };
  const hi = i => {
    const nodes = list.querySelectorAll('.pk-item');
    if (!nodes.length) return;
    active = (i + nodes.length) % nodes.length;
    nodes.forEach((n, k) => n.classList.toggle('act', k === active));
    nodes[active].scrollIntoView({ block: 'nearest' });
  };
  const place = () => {
    const r = anchor.getBoundingClientRect();
    const w = Math.min(Math.max(r.width, 300), window.innerWidth - 16);
    const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
    const below = window.innerHeight - r.bottom - 12;
    el.style.width = w + 'px';
    el.style.left = left + 'px';
    if (below < 220 && r.top > below) { el.style.top = ''; el.style.bottom = (window.innerHeight - r.top + 6) + 'px'; el.style.maxHeight = Math.min(380, r.top - 16) + 'px'; }
    else { el.style.bottom = ''; el.style.top = (r.bottom + 6) + 'px'; el.style.maxHeight = Math.min(380, below) + 'px'; }
  };
  const pick = i => { const it = cur[i]; if (!it) return; closePick(); onPick(it); };
  list.addEventListener('mousedown', e => {
    const n = e.target.closest('.pk-item'); if (!n) return;
    e.preventDefault(); pick(+n.dataset.i);
  });
  el.querySelector('.pk-x').onclick = closePick;
  const outside = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) closePick(); };
  const key = e => {
    if (e.key === 'Escape') { closePick(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); hi(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); hi(active - 1); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(active); }
  };
  document.addEventListener('mousedown', outside, true);
  document.addEventListener('keydown', key, true);
  window.addEventListener('resize', place);
  document.querySelector('.content')?.addEventListener('scroll', place);
  _pick = { id, el, render, outside, key, place };
  render(items); place();
}

// Tanlangan viloyatning tumanlari ro'yxati (yozilgan so'z bo'yicha filtrlanadi).
function openDistrictPick() {
  const inp = document.getElementById('f-rd');
  const region = document.getElementById('f-rr').value;
  const all = (state.dict.regions && state.dict.regions[region]) || [];
  const q = lsFold(inp.value.trim());
  const items = all.filter(d => !q || lsFold(d).includes(q)).map(d => ({ value: d, title: d, selected: d === inp.value }));
  openPick(inp.parentElement, {
    id: 'district', title: (region ? 'Tumanlar' : 'Tuman / shahar') + " ro'yxati", items,
    empty: region ? 'Mos tuman topilmadi — yozib qoldirishingiz mumkin' : 'Avval viloyatni tanlang',
    onPick: it => { inp.value = it.value; },
  });
}

// Qabul qilish filialini o'rnatadi yoki tozalaydi (b = null).
function setReceiverBranch(b) {
  document.getElementById('f-rbr').value = b ? b.code : '';
  const lbl = document.getElementById('f-rbr-label');
  lbl.textContent = b ? `${b.code} - ${b.name}` : 'Filialni tanlang';
  const btn = document.getElementById('f-rbr-btn');
  btn.classList.toggle('has', !!b);
  btn.dataset.auto = ''; btn.classList.remove('lk-auto');
}

// Filiallar ro'yxati: viloyat bo'yicha, tanlangan tumandagilari birinchi; tanlansa viloyat va tuman ham to'ladi.
function openBranchPick() {
  const region = document.getElementById('f-rr').value;
  const district = document.getElementById('f-rd').value;
  const code = document.getElementById('f-rbr').value;
  let list = (state.dict.branches || []).filter(b => b.active !== false && (!region || b.region === region));
  // Tanlangan tumandagilar birinchi chiqsin
  list = list.slice().sort((a, b) => (b.district === district) - (a.district === district) || a.code.localeCompare(b.code));
  const items = list.map(b => ({
    value: b.code, b, selected: b.code === code,
    title: `${b.code} - ${b.name}`,
    sub: [b.street ? `${b.district || b.region}, ${b.street}` : b.address, b.phone].filter(Boolean).join(' · '),
  }));
  openPick(document.getElementById('f-rbr-btn'), {
    id: 'branch', title: "Filiallar ro'yxati", items,
    empty: 'Bu viloyatda filial yo\'q',
    onPick: it => {
      const b = it.b;
      setReceiverBranch(b);
      const rr = document.getElementById('f-rr');
      if (rr.value !== b.region) { rr.value = b.region; updateQuote(); }
      if (!document.getElementById('f-rd').value && b.district) document.getElementById('f-rd').value = b.district;
    },
  });
}
window.openDistrictPick = openDistrictPick;
window.openBranchPick = openBranchPick;

// Qadoqlash: turi tanlanganda o'lcham menyusi o'sha turga mos to'ldiriladi (Paket -> S/M/L/XL, Qutisi -> 0.3/0.5/1...)
function updatePkgSizes() {
  const type = document.getElementById('f-pkg-type').value;
  const sizeSel = document.getElementById('f-pkg-size');
  const group = (state.dict.packaging || []).find(g => g.type === type);
  if (!group) {
    sizeSel.innerHTML = '<option value="">—</option>';
    sizeSel.disabled = true;
    updateQuote();
    return;
  }
  sizeSel.disabled = false;
  sizeSel.innerHTML = '<option value="">Tanlang</option>' +
    group.sizes.map(s => `<option value="${esc(s.size)}">${esc(s.size)} (${fmt(s.price)} so'm)</option>`).join('');
  updateQuote();
}

// Tanlangan qadoq: 'Paket - M' ko'rinishida (tanlanmagan bo'lsa bo'sh).
function packageValue() {
  const t = document.getElementById('f-pkg-type')?.value;
  const s = document.getElementById('f-pkg-size')?.value;
  return t && s ? `${t} - ${s}` : '';
}
window.updatePkgSizes = updatePkgSizes;

let _quoteTimer = null;
let _quoteSeq = 0;
// Narxni qayta hisoblashni 250 ms kechiktiradi (har bir harfda so'rov yubormaslik uchun).
function debounceQuote() {
  clearTimeout(_quoteTimer);
  _quoteTimer = setTimeout(updateQuote, 250);
}

// Serverdan narxni hisoblatib, chekdagi qatorlarni yangilaydi; eski kechikkan javob yangisini bosib ketmaydi.
async function updateQuote() {
  const weight = parseFloat(document.getElementById('f-wt')?.value) || 0;
  const length = parseFloat(document.getElementById('f-length')?.value) || 0;
  const width = parseFloat(document.getElementById('f-width')?.value) || 0;
  const height = parseFloat(document.getElementById('f-height')?.value) || 0;
  const door = document.getElementById('f-door')?.value === '1';
  const extra = parseFloat(document.getElementById('f-extra')?.value) || 0;
  const region = document.getElementById('f-rr')?.value || '';
  const category = document.getElementById('f-cat')?.value || '';
  if (!document.getElementById('receipt-box')) return;
  const seq = ++_quoteSeq;

  try {
    const q = await api('/quote', { method: 'POST', body: JSON.stringify({
      weight, length, width, height, door_delivery: door, extra_service: extra,
      receiver_region: region, category, package: packageValue() }) });
    if (seq !== _quoteSeq) return;  // kechikkan eski javob yangisini bosib ketmasin
    document.getElementById('q-info').textContent =
      `${region || 'Viloyat tanlanmagan'}: ${fmt(q.region_price)} so'm` + (q.category_pct ? ` · ${category} +${q.category_pct}%` : '');
    document.getElementById('q-tariff').textContent = fmt(q.tariff) + " so'm";
    document.getElementById('q-pkg').textContent = fmt(q.packaging) + " so'm";
    document.getElementById('q-door').textContent = fmt(q.door_fee) + " so'm";
    document.getElementById('q-extra').textContent = fmt(q.extra_service) + " so'm";
    document.getElementById('q-vat').textContent = fmt(q.vat_amount) + " so'm";
    document.getElementById('q-suggest').textContent = fmt(q.price) + " so'm";
    document.getElementById('f-vol').value = fmt(q.volume_cm3);
    if (!state.priceDirty) document.getElementById('f-price').value = q.price;
    state.lastQuote = q;
  } catch (e) { /* jim o'tkazamiz — forma to'ldirilmagan bo'lishi mumkin */ }
}

// Qo'lda o'zgartirilgan narxni taklif narxga qaytaradi.
function resetToSuggested() {
  state.priceDirty = false;
  if (state.lastQuote) document.getElementById('f-price').value = state.lastQuote.price;
  toast('Narx taklif bo\'yicha tiklandi', 'success');
}

// ----- Telefon bo'yicha eslab qolish: ism (yuboruvchi/oluvchi) va oluvchining oxirgi manzili -----
// Faqat bo'sh yoki avval avtomatik to'ldirilgan maydonlar yoziladi — operator qo'lda yozganini bosib ketmaydi.
const _lkTimers = {}, _lkLast = {};
// Telefon bo'yicha qidiruvni biroz kechiktirib ishga tushiradi (kind: 's' yuboruvchi, 'r' oluvchi).
function phoneLookupSoon(kind, delay = 250) {
  clearTimeout(_lkTimers[kind]);
  _lkTimers[kind] = setTimeout(() => phoneLookup(kind), delay);
}
// Maydonni avtomatik to'ldiradi — faqat bo'sh yoki avval avtomatik to'lgan bo'lsa; qo'lda yozilganga tegmaydi.
function autoSet(id, value) {
  const el = document.getElementById(id);
  if (!el || value == null || value === '') return false;
  if (el.value && el.dataset.auto !== '1') return false;   // qo'lda yozilgan — tegmaymiz
  el.value = value;
  el.dataset.auto = '1';
  el.classList.add('lk-auto');
  if (!el._lkBound) {
    el._lkBound = true;
    el.addEventListener('input', () => { el.dataset.auto = ''; el.classList.remove('lk-auto'); });
    el.addEventListener('change', () => { el.dataset.auto = ''; el.classList.remove('lk-auto'); });
  }
  return true;
}
// Avtomatik to'ldirilgan maydonlarni tozalaydi (qo'lda yozilganlari qoladi).
function clearAuto(ids) {
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el && el.dataset.auto === '1') { el.value = ''; el.dataset.auto = ''; el.classList.remove('lk-auto'); }
  });
}
const LK_S_FIELDS = ['f-sn'];
const LK_R_FIELDS = ['f-rn', 'f-rp2', 'f-rr', 'f-rd', 'f-addr'];

// Telefon bo'yicha mijozni topadi: ismini, oluvchi uchun esa oxirgi manzil va filialini to'ldiradi.
async function phoneLookup(kind) {
  const inp = document.getElementById(kind === 's' ? 'f-sp' : 'f-rp');
  const hint = document.getElementById('lk-' + kind);
  if (!inp || !hint) return;
  const digits = inp.value.replace(/\D/g, '');
  const full = digits.length === 12 ? digits : '';
  if (full === _lkLast[kind]) return;
  // Raqam o'zgardi — avvalgi raqamdan avtomatik to'lgan narsalarni olib tashlaymiz
  if (_lkLast[kind]) {
    clearAuto(kind === 's' ? LK_S_FIELDS : LK_R_FIELDS);
    if (kind === 'r' && document.getElementById('f-rbr-btn')?.dataset.auto === '1') setReceiverBranch(null);
    if (kind === 'r' && document.getElementById('f-door')?.dataset.auto === '1') { setDoor(false); }
    if (kind === 'r') updateQuote();
  }
  _lkLast[kind] = full;
  hint.hidden = true;
  if (!full) return;
  let r;
  try { r = await api('/contacts/lookup?phone=' + full); } catch (e) { return; }
  if (_lkLast[kind] !== full) return;   // bu orada raqam o'zgargan
  if (!r.found) {
    hint.innerHTML = `${DI.plus || ''} <span>Yangi mijoz — ma'lumotlari saqlangandan keyin eslab qolinadi</span>`;
    hint.className = 'lk-hint new'; hint.hidden = false;
    return;
  }
  if (kind === 's') {
    autoSet('f-sn', r.name);
    hint.innerHTML = `<b>${esc(r.name)}</b><span>Doimiy mijoz · ${r.sent} ta yuborgan, ${r.received} ta olgan</span>`;
    hint.className = 'lk-hint'; hint.hidden = false;
    return;
  }
  autoSet('f-rn', r.name);
  const L = r.last;
  let where = '';
  if (L) {
    if (L.receiver_phone2) autoSet('f-rp2', fmtPhone(L.receiver_phone2));
    const rr = document.getElementById('f-rr');
    const regionChanged = L.receiver_region && (!rr.value || rr.dataset.auto === '1') && rr.value !== L.receiver_region;
    autoSet('f-rr', L.receiver_region);
    autoSet('f-rd', L.receiver_district);
    if (L.address && !/^Filial:/i.test(L.address)) autoSet('f-addr', L.address);
    const code = (String(L.receiver_branch || '').match(/^\s*(\d+)/) || [])[1];
    const b = code && (state.dict.branches || []).find(x => x.code === code);
    const btn = document.getElementById('f-rbr-btn');
    if (b && (!document.getElementById('f-rbr').value || btn.dataset.auto === '1')) {
      setReceiverBranch(b); btn.dataset.auto = '1'; btn.classList.add('lk-auto');
    }
    const door = document.getElementById('f-door');
    if (L.door_delivery && door.value !== '1') { setDoor(true); door.dataset.auto = '1'; }
    if (regionChanged || L.door_delivery) updateQuote();
    where = [L.receiver_region, L.receiver_district, b ? `${b.code} - ${b.name}` : '', L.door_delivery ? 'eshikkacha' : '']
      .filter(Boolean).join(' · ');
  }
  hint.innerHTML = `<b>${esc(r.name || 'Mijoz')}</b><span>${L ? `Oxirgi marta: ${esc(where)} (${esc(uzDate ? uzDate(L.created) : L.created.slice(0, 10))})` : `${r.sent} ta yuborgan`}</span>
    ${L ? `<button type="button" class="lk-clear" onclick="clearReceiverAuto()">Boshqa manzil</button>` : ''}`;
  hint.className = 'lk-hint'; hint.hidden = false;
}

// 'Boshqa manzil' tugmasi: oluvchining avtomatik to'lgan manzil va filialini tozalaydi.
function clearReceiverAuto() {
  clearAuto(['f-rp2', 'f-rr', 'f-rd', 'f-addr']);
  const btn = document.getElementById('f-rbr-btn');
  if (btn?.dataset.auto === '1') { setReceiverBranch(null); }
  const door = document.getElementById('f-door');
  if (door?.dataset.auto === '1') setDoor(false);
  updateQuote();
  document.getElementById('f-rr').focus();
}

// Eski nomlar (boshqa joylardan chaqirilsa ishlasin)
function lookupSender() { phoneLookupSoon('s', 0); }
// Eski nom — oluvchi qidiruvi.
function lookupReceiver() { phoneLookupSoon('r', 0); }
window.phoneLookupSoon = phoneLookupSoon;
window.clearReceiverAuto = clearReceiverAuto;

// 'Nusxalash': yuboruvchini qoldirib, oluvchi va narxni tozalaydi — bitta mijoz bir necha jo'natma yuborganda.
function duplicateSender() {
  // Yuboruvchi ma'lumotlarini saqlab, qabul qiluvchi va narxni tozalaydi (tez-tez bitta mijoz bir nechta parcha yuboradi)
  ['f-rn', 'f-rp', 'f-rp2', 'f-addr', 'f-rd', 'f-cod'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('f-rr').value = '';
  setReceiverBranch(null);
  _lkLast.r = '';
  const lkr = document.getElementById('lk-r'); if (lkr) lkr.hidden = true;
  LK_R_FIELDS.forEach(id => { const el = document.getElementById(id); if (el) { el.dataset.auto = ''; el.classList.remove('lk-auto'); } });
  state.priceDirty = false;
  updateQuote();
  document.getElementById('f-rn').focus();
  toast('✅ Yuboruvchi saqlandi — keyingi parcha uchun qabul qiluvchini kiriting', 'success');
}

// Formadagi ma'lumotlardan buyurtma yaratadi va yo'l varaqasini (yorliq) ochadi.
async function createOrder() {
  const content = document.getElementById('f-content').value;
  const contentCustom = document.getElementById('f-content-custom').value.trim();
  const product = (content === 'Boshqa' && contentCustom) ? contentCustom : content;

  const body = {
    category: document.getElementById('f-cat').value,
    sender_name: document.getElementById('f-sn').value,
    sender_phone: document.getElementById('f-sp').value,
    sender_branch: document.getElementById('f-sb').value,
    receiver_name: document.getElementById('f-rn').value,
    receiver_phone: document.getElementById('f-rp').value,
    receiver_phone2: document.getElementById('f-rp2').value,
    receiver_region: document.getElementById('f-rr').value,
    receiver_district: document.getElementById('f-rd').value,
    receiver_branch: document.getElementById('f-rbr').value ? document.getElementById('f-rbr-label').textContent : '',
    address: document.getElementById('f-addr').value,
    product: product,
    package: packageValue(),
    weight: parseFloat(document.getElementById('f-wt').value),
    quantity: parseInt(document.getElementById('f-qty').value) || 1,
    length: parseFloat(document.getElementById('f-length').value) || 0,
    width: parseFloat(document.getElementById('f-width').value) || 0,
    height: parseFloat(document.getElementById('f-height').value) || 0,
    door_delivery: document.getElementById('f-door').value === '1',
    extra_service: parseFloat(document.getElementById('f-extra').value) || 0,
    price: parseFloat(document.getElementById('f-price').value),
    cod: parseInt(document.getElementById('f-cod').value) || 0,
    payment_type: document.getElementById('f-pay').value,
    courier_id: document.getElementById('f-cour').value || null,
    vehicle_id: document.getElementById('f-veh')?.value || null,
    note: document.getElementById('f-note').value,
  };
  try {
    const o = await api('/orders', { method: 'POST', body: JSON.stringify(body) });
    toast(`Buyurtma ${o.code} saqlandi — yorliq ochilmoqda`, 'success');
    openWaybill(o);
    state.route = 'orders';
    renderShell();
  } catch (e) { toast(e.message, 'error'); }
}

window.initNewOrderPage = initNewOrderPage;
window.toggleContentCustom = toggleContentCustom;
window.toggleDoor = toggleDoor;
window.updateDistrictList = updateDistrictList;
window.debounceQuote = debounceQuote;
window.updateQuote = updateQuote;
window.resetToSuggested = resetToSuggested;
window.lookupSender = lookupSender;
window.lookupReceiver = lookupReceiver;
window.duplicateSender = duplicateSender;
window.createOrder = createOrder;

// --- Modal helpers ---
function showModal(html) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.id = 'modal-bg';
  bg.innerHTML = `<div class="modal">${html}</div>`;
  bg.onclick = (e) => { if (e.target === bg) closeModal(); };
  document.body.appendChild(bg);
  labelTables(bg);
}
// Ochiq oynani (modal) yopadi.
function closeModal() {
  const m = document.getElementById('modal-bg');
  if (m) m.remove();
}

// ------ Boot ------
async function boot() {
  try {
    const me = await api('/me');
    state.user = me;
    renderShell();
  } catch {
    state.token = '';
    localStorage.removeItem('bts_token');
    renderLogin();
  }
}

// Sahifa ochilganda: token bo'lsa tizimga, aks holda login yoki bosh sahifaga.
function route() {
  if (state.token) return boot();
  if (location.hash === '#login') return renderLogin();
  if (typeof renderLanding === 'function') renderLanding();
  else renderLogin();
}

window.addEventListener('hashchange', route);
window.addEventListener('DOMContentLoaded', route);
