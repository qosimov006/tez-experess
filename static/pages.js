// ======================================
// TezExpress - qo'shimcha sahifalar
// (PAGES ga qo'shiladi)
// ======================================

// --- Mijozlar ---
PAGES.customers = async () => {
  const list = await api('/customers');
  const rows = list.map(c => `
    <tr>
      <td>${esc(c.name)}</td>
      <td class="mono">${esc(c.phone)}</td>
      <td>${c.orders || 0}</td>
      <td>${fmt(c.balance || 0)} so'm</td>
      <td style="color:var(--ink3);font-size:12px">${esc(c.last || c.created || '')}</td>
    </tr>
  `).join('');
  return `<div class="card">
    <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg> Mijozlar (${list.length})</h3>${searchInput('Ism yoki telefon')}</div>
    <div class="card-body p0">
      <table>
        <thead><tr><th>Ism</th><th>Telefon</th><th>Jo'natmalar</th><th>Balans</th><th>Oxirgi</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5" class="empty">Mijoz yo\'q</td></tr>'}</tbody>
      </table>
    </div>
  </div>`;
};

// --- Kuryerlar ---
PAGES.couriers = async () => {
  const list = await api('/couriers');
  const rows = list.map(c => `
    <tr>
      <td>${esc(c.name)}</td>
      <td class="mono">${esc(c.phone || '—')}</td>
      <td><span class="badge blue">${c.open || 0}</span></td>
      <td><span class="badge ${c.active ? 'green' : 'gray'}">${c.active ? 'Faol' : 'O\'chirilgan'}</span></td>
    </tr>
  `).join('');
  return `<div class="card">
    <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg> Kuryerlar (${list.length})</h3>${searchInput('Ism yoki telefon')}</div>
    <div class="card-body p0">
      <table>
        <thead><tr><th>Ism</th><th>Telefon</th><th>Ochiq buyurtmalar</th><th>Holat</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4" class="empty">Kuryer yo\'q</td></tr>'}</tbody>
      </table>
    </div>
  </div>`;
};

// --- Xodimlar (admin) ---
PAGES.users = async () => {
  const list = await api('/users');
  state.users = list;
  const roleBadge = { admin: 'red', manager: 'purple', operator: 'blue', cashier: 'yellow', courier: 'green', customer: 'gray', taminot: 'blue', sorter: 'purple' };
  const rows = list.map(u => {
    let branchInfo = '—';
    if (u.role === 'manager') {
      const n = (u.branches || []).length;
      branchInfo = n ? `<span class="badge purple">${n} ta filial</span>` : '<span style="color:var(--ink3)">yo\'q</span>';
    } else if (u.role === 'sorter') {
      branchInfo = u.hub ? `<span class="badge purple">${esc(u.hub)} markazi</span>` : `<span style="color:var(--ink3)">yo'q</span>`;
    } else if (u.branch) {
      branchInfo = `<span class="mono">${esc(u.branch)}</span>`;
    }
    return `
      <tr>
        <td>#${u.id}</td>
        <td>${esc(u.name)}</td>
        <td class="mono">${esc(u.username)}</td>
        <td class="mono" style="font-size:11px">${esc(u.phone || '—')}</td>
        <td><span class="badge ${roleBadge[u.role] || 'gray'}">${esc(u.role_label || u.role)}</span></td>
        <td>${branchInfo}</td>
        <td><span class="badge ${u.active ? 'green' : 'gray'}">${u.active ? 'Faol' : 'O\'chirilgan'}</span></td>
        <td><button class="btn btn-sm btn-outline" onclick="editUser(${u.id})">Tahrir</button></td>
      </tr>
    `;
  }).join('');
  return `<div class="card">
    <div class="card-head">
      <h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.3 3-5.5 6.5-5.5s6.5 2.2 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.3c2.6.4 4.5 2.3 4.5 5.2"/></svg> Xodimlar (${list.length})</h3>
      ${searchInput('Ism, login, telefon yoki rol')}
      <button class="btn btn-primary btn-sm" onclick="editUser(0)">+ Yangi xodim</button>
    </div>
    <div class="card-body p0">
      <table>
        <thead><tr><th>ID</th><th>Ism</th><th>Login</th><th>Telefon</th><th>Rol</th><th>Filial(lar)</th><th>Holat</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </div>`;
};

// Foydalanuvchi qo'shish / tahrirlash oynasi (rol, filial(lar), parol).
async function editUser(id) {
  const u = id ? state.users.find(x => x.id === id) : null;
  if (!state.dict) state.dict = await api('/dict');
  const branches = state.dict.branches.filter(b => b.active !== false);
  const myBranches = u?.branches || (u?.branch ? [u.branch] : []);

  // Viloyat/shahar bo'yicha guruhlash
  const grouped = {};
  branches.forEach(b => {
    const key = b.region || 'Noma\'lum';
    (grouped[key] = grouped[key] || []).push(b);
  });
  const branchHtml = Object.keys(grouped).sort().map(region => `
    <div style="margin-bottom:10px">
      <div style="font-size:11px;font-weight:700;color:var(--ink3);text-transform:uppercase;letter-spacing:1px;margin-bottom:4px">${esc(region)}</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        ${grouped[region].map(b => `
          <label style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border:1px solid var(--border);border-radius:16px;cursor:pointer;font-size:12px;${myBranches.includes(b.code) ? 'background:rgba(37,99,235,0.1);border-color:var(--brand);color:var(--brand)' : 'background:var(--bg2)'}">
            <input type="checkbox" class="u-branch" value="${b.code}" ${myBranches.includes(b.code) ? 'checked' : ''} style="width:auto;margin:0" onchange="this.parentNode.style.background=this.checked?'rgba(37,99,235,0.1)':'var(--bg2)';this.parentNode.style.color=this.checked?'var(--brand)':'';this.parentNode.style.borderColor=this.checked?'var(--brand)':'var(--border)'">
            ${esc(b.code)}-${esc(b.name)}
          </label>
        `).join('')}
      </div>
    </div>
  `).join('');

  showModal(`
    <h3>${u ? 'Xodimni tahrirlash' : 'Yangi xodim'}</h3>
    <div class="form-row"><label>Ism</label><input id="u-name" value="${esc(u?.name || '')}"></div>
    ${!u ? `<div class="form-row"><label>Login</label><input id="u-user"></div>` : ''}
    <div class="form-row"><label>Telefon</label><input id="u-phone" type="tel" data-phone value="${esc(fmtPhone(u?.phone))}" placeholder="+998 90 123 45 67"></div>
    <div class="form-row"><label>Rol</label><select id="u-role" onchange="toggleBranches()">
      ${[['admin','Administrator'],['manager','Menejer'],['operator','Operator'],['cashier','Kassir'],['courier','Kuryer'],['sorter','Saralash xodimi'],['taminot',"Ta'minotchi"],['customer','Mijoz']]
        .map(([r, l]) => `<option value="${r}" ${u?.role===r?'selected':''}>${l}</option>`).join('')}
    </select></div>

    <div class="form-row" id="hub-row" style="${u?.role==='sorter'?'':'display:none'}">
      <label>Saralash markazi</label>
      <select id="u-hub">${(state.dict.hubs || []).map(h => `<option value="${esc(h.code)}" ${u?.hub===h.code?'selected':''}>${esc(h.code)} - ${esc(h.name)}</option>`).join('')}</select>
    </div>

    <div class="form-row" id="single-branch-row" style="${!u || u.role==='manager' || NO_BRANCH_ROLES.includes(u.role) ? 'display:none' : ''}">
      <label>Filial (kod)</label>
      <select id="u-branch">
        <option value="">— tanlang —</option>
        ${branches.map(b => `<option value="${b.code}" ${u?.branch===b.code?'selected':''}>${b.code} - ${esc(b.name)}</option>`).join('')}
      </select>
    </div>

    <div class="form-row" id="multi-branch-row" style="${u?.role==='manager'?'':'display:none'}">
      <label>Menejer biriktirilgan filiallar (bir nechta tanlash mumkin)</label>
      <div style="max-height:260px;overflow-y:auto;border:1px solid var(--border);border-radius:10px;padding:10px;background:var(--bg3)">
        ${branchHtml}
      </div>
      <div style="font-size:11px;color:var(--ink3);margin-top:4px"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 00-3.5 10.9c.6.4 1 1.1 1 1.9h5c0-.8.4-1.5 1-1.9A6 6 0 0012 3z"/></svg> Misol: Toshkentda 6 ofis bo'lsa, admin 1 menejerga 2-3 tasini biriktirishi mumkin</div>
    </div>

    <div class="form-row"><label>Parol ${u ? '(bo\'sh bo\'lsa o\'zgartirilmaydi)' : ''}</label><input id="u-pw" type="password" autocomplete="new-password" placeholder="${u ? 'o\'zgartirmaslik uchun bo\'sh qoldiring' : 'yangi parol'}"></div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Bekor</button>
      <button class="btn btn-primary" onclick="saveUser(${id})">Saqlash</button>
    </div>
  `);
}

const NO_BRANCH_ROLES = ['admin', 'cashier', 'taminot', 'customer', 'sorter'];

// Rolga qarab filial maydonini ko'rsatadi: menejerga bir nechta filial, operatorga bitta, admin/kassirga yo'q.
function toggleBranches() {
  const r = document.getElementById('u-role').value;
  document.getElementById('single-branch-row').style.display = r === 'manager' || NO_BRANCH_ROLES.includes(r) ? 'none' : '';
  document.getElementById('multi-branch-row').style.display = r === 'manager' ? '' : 'none';
  document.getElementById('hub-row').style.display = r === 'sorter' ? '' : 'none';
}
window.toggleBranches = toggleBranches;

// Foydalanuvchini saqlaydi (yangi bo'lsa yaratadi).
async function saveUser(id) {
  const role = document.getElementById('u-role').value;
  const body = {
    name: document.getElementById('u-name').value,
    phone: document.getElementById('u-phone').value,
    role: role,
    password: document.getElementById('u-pw').value,
  };
  if (role === 'manager') {
    // Bir nechta filial
    body.branches = Array.from(document.querySelectorAll('.u-branch:checked')).map(c => c.value);
    body.branch = '';
  } else {
    body.branch = NO_BRANCH_ROLES.includes(role) ? '' : document.getElementById('u-branch').value;
    body.branches = [];
  }
  if (role === 'sorter') body.hub = document.getElementById('u-hub').value;
  if (!id) body.username = document.getElementById('u-user').value;
  try {
    if (id) await api('/users/' + id, { method: 'PUT', body: JSON.stringify(body) });
    else await api('/users', { method: 'POST', body: JSON.stringify(body) });
    closeModal();
    const bInfo = role === 'manager' && body.branches.length ? ` (${body.branches.length} filial)` : '';
    toast('✅ Saqlandi' + bInfo, 'success');
    renderPage();
  } catch (e) { toast(e.message, 'error'); }
}

// --- Filiallar ---
PAGES.branches = async () => {
  if (!state.dict) state.dict = await api('/dict');
  const branches = state.dict.branches;
  const cards = branches.map(b => {
    const first = (b.schedule || [])[0];
    return `
    <div class="ls-row br-card" onclick="showBranch('${esc(b.code)}')">
      <div class="br-top">
        <span class="mono">${esc(b.code)}</span>
        <span class="badge ${b.active !== false ? 'green' : 'gray'}">${b.active !== false ? 'Faol' : 'Nofaol'}</span>
      </div>
      <div class="br-name">${esc(b.name)}</div>
      <div class="br-line">${esc(b.region || '')}, ${esc(b.district || '')}</div>
      ${first ? `<div class="br-line br-time">${esc(first.days)} · ${esc(first.hours)}</div>` : ''}
      <span style="display:none">${esc(b.street || '')} ${esc(b.phone || '')}</span>
    </div>`;
  }).join('');
  return `<div class="card">
    <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/><path d="M10 22v-4h4v4"/></svg> Filiallar (${branches.length})</h3>${searchInput('Kod, nom, viloyat yoki tuman')}</div>
    <div class="card-body"><div class="br-grid">${cards}</div></div>
  </div>`;
};

// --- Mashinalar (admin) ---
PAGES.vehicles = async () => {
  const list = await api('/vehicles');
  state.vehicles = list;
  const rows = list.map(v => `
    <tr>
      <td><b>${esc(v.name)}</b></td>
      <td class="mono">${esc(v.plate)}</td>
      <td>${esc(v.driver || '—')}</td>
      <td class="mono" style="font-size:11px">${esc(v.phone || '—')}</td>
      <td>${fmt(v.capacity_kg)} kg</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(v.region || '—')}</td>
      <td><span class="badge blue">${v.open || 0}</span></td>
      <td><span class="badge ${v.active ? 'green' : 'gray'}">${v.active ? 'Faol' : 'O\'chirilgan'}</span></td>
      <td><button class="btn btn-sm btn-outline" onclick="editVehicle(${v.id})">Tahrir</button></td>
    </tr>`).join('');
  return `<div class="card">
    <div class="card-head">
      <h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg> Mashinalar (${list.length})</h3>
      ${searchInput('Model, raqam, haydovchi yoki hudud')}
      <button class="btn btn-primary btn-sm" onclick="editVehicle(0)">+ Yangi mashina</button>
    </div>
    <div class="card-body p0">
      <table>
        <thead><tr><th>Model</th><th>Davlat raqami</th><th>Haydovchi</th><th>Telefon</th><th>Sig'imi</th><th>Hudud</th><th>Ochiq yuklar</th><th>Holat</th><th></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="9" class="empty">Mashina yo\'q</td></tr>'}</tbody>
      </table>
    </div>
  </div>`;
};

// Mashina qo'shish / tahrirlash oynasi.
async function editVehicle(id) {
  const v = id ? state.vehicles.find(x => x.id === id) : null;
  if (!state.dict) state.dict = await api('/dict');
  const regions = Object.keys(state.dict.regions || {});
  showModal(`
    <h3>${v ? 'Mashinani tahrirlash' : 'Yangi mashina'}</h3>
    <div class="form-row"><label>Model</label><input id="v-name" value="${esc(v?.name || '')}" placeholder="Masalan: Isuzu NQR"></div>
    <div class="form-row"><label>Davlat raqami</label><input id="v-plate" value="${esc(v?.plate || '')}" placeholder="01 A 123 BC"></div>
    <div class="form-row"><label>Haydovchi</label><input id="v-driver" value="${esc(v?.driver || '')}"></div>
    <div class="form-row"><label>Haydovchi telefoni</label><input id="v-phone" type="tel" data-phone value="${esc(fmtPhone(v?.phone))}" placeholder="+998 90 123 45 67"></div>
    <div class="form-row"><label>Sig'imi (kg)</label><input id="v-cap" type="number" min="0" value="${v?.capacity_kg ?? 1000}"></div>
    <div class="form-row"><label>Hudud</label><select id="v-region"><option value="">—</option>${regions.map(r => `<option ${v?.region === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
    ${v ? `<div class="form-row"><label><input type="checkbox" id="v-active" ${v.active ? 'checked' : ''} style="width:auto"> Faol (operator tanlay oladi)</label></div>` : ''}
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Bekor</button>
      <button class="btn btn-primary" onclick="saveVehicle(${id})">Saqlash</button>
    </div>
  `);
}

// Mashinani saqlaydi.
async function saveVehicle(id) {
  const body = {
    name: document.getElementById('v-name').value,
    plate: document.getElementById('v-plate').value,
    driver: document.getElementById('v-driver').value,
    phone: document.getElementById('v-phone').value,
    capacity_kg: parseFloat(document.getElementById('v-cap').value) || 0,
    region: document.getElementById('v-region').value,
  };
  const act = document.getElementById('v-active');
  if (act) body.active = act.checked;
  try {
    await api('/vehicles' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) });
    closeModal();
    toast('Mashina saqlandi', 'success');
    renderPage();
  } catch (e) { toast(e.message, 'error'); }
}
window.editVehicle = editVehicle;
window.saveVehicle = saveVehicle;

// Filial kartochkasi bosilganda batafsil ma'lumot: manzil, ish vaqti, telefon.
function showBranch(code) {
  const b = state.dict.branches.find(x => x.code === code);
  if (!b) return;
  const addr = [b.address, b.street].filter(Boolean).join(', ');
  const sched = (b.schedule || []).map(s => `
    <div class="br-row"><span>${esc(s.days)}</span><b class="${s.hours === 'Dam olish' ? 'br-off' : ''}">${esc(s.hours)}</b></div>`).join('');
  showModal(`
    <h3>${esc(b.name)} <span class="mono">${esc(b.code)}</span></h3>
    <div style="margin:4px 0 16px"><span class="badge ${b.active !== false ? 'green' : 'gray'}">${b.active !== false ? 'Faol' : 'Nofaol'}</span></div>
    <div class="br-sec">Manzil</div>
    <div style="font-size:14px;margin-bottom:6px">${esc(addr)}</div>
    <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}" target="_blank" rel="noopener" style="font-size:12px;color:var(--brand)">Xaritada ko'rish →</a>
    <div class="br-sec">Ish vaqti</div>
    ${sched || '<div style="color:var(--ink3)">Ma\'lumot yo\'q</div>'}
    ${b.lunch ? `<div class="br-row"><span>Tushlik</span><b>${esc(b.lunch)}</b></div>` : ''}
    ${b.phone ? `<div class="br-sec">Telefon</div><a href="tel:${esc(b.phone.replace(/\s/g, ''))}" style="font-size:14px">${esc(b.phone)}</a>` : ''}
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">Yopish</button></div>
  `);
}
window.showBranch = showBranch;

// --- Tariflar ---
PAGES.tariff = async () => {
  const t = await api('/tariff');
  const f = [
    ['base', "Viloyat tanlanmaganda narx (so'm)"],
    ['per_kg', "Har qo'shimcha 1 kg (so'm)"],
    ['free_kg', "Narxga kiradigan og'irlik (kg)"],
    ['round_to', "Yaxlitlash (so'm)"],
    ['door_fee', "Eshikkacha yetkazish (so'm)"],
    ['vat', 'QQS (%)'],
    ['vol_divisor', "Hajm bo'luvchi"],
    ['courier_fee', "Kuryer haqi (so'm)"],
  ];
  const rows = f.map(([k, lbl]) => `
    <div class="form-row">
      <label>${lbl}</label>
      <input id="t-${k}" type="number" step="any" value="${t[k]}">
    </div>
  `).join('');
  const regs = Object.entries(t.region_prices || {}).sort((a, b) => a[1].km - b[1].km).map(([r, v]) => `
    <tr data-region="${esc(r)}">
      <td><b>${esc(r)}</b></td>
      <td style="width:170px"><input class="t-km" type="number" min="0" value="${v.km}"></td>
      <td style="width:190px"><input class="t-price" type="number" min="0" step="500" value="${v.price}"></td>
    </tr>`).join('');
  const city = (t.region_prices || {})['Toshkent shahri'];
  return `
  <div class="card">
    <div class="card-head">
      <h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6z"/><path d="M9 4v14M15 6v14"/></svg> Viloyatlar bo'yicha narx</h3>
      <div class="t-auto">
        <label>Toshkent narxi</label><input id="t-city" type="number" min="0" value="${city ? city.price : 30000}">
        <label>1 km uchun</label><input id="t-per_km" type="number" min="0" value="${t.per_km}">
        <button class="btn btn-sm btn-outline" onclick="tariffByKm()">km bo'yicha hisoblash</button>
      </div>
    </div>
    <div class="card-body p0">
      <table><thead><tr><th>Viloyat</th><th>Masofa (km, Toshkentdan)</th><th>Narx (so'm)</th></tr></thead><tbody>${regs}</tbody></table>
    </div>
  </div>
  <div class="card">
    <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/></svg> Umumiy sozlamalar</h3></div>
    <div class="card-body">
      <div class="row">${rows}</div>
      <div class="t-formula">Narx = (viloyat narxi + ortiqcha kg &times; 1 kg narxi) &times; (1 + yuk turi ustamasi) + qadoq (paket/karobka) + eshikkacha + QQS<br>
        Yuk turini operator tanlaydi: ${(t.categories || []).map(c => `${esc(c.name)} +${c.pct}%`).join(' · ')}</div>
      <button class="btn btn-primary" onclick="saveTariff()"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M5 3h12l4 4v14H5z"/><path d="M8 3v6h8V3"/><path d="M7 14h10v6H7z"/></svg> Saqlash</button>
    </div>
  </div>`;
};

// Viloyat narxlarini masofaga qarab qayta hisoblaydi: shahar narxi + km × 1 km narxi.
function tariffByKm() {
  const city = parseFloat(document.getElementById('t-city').value) || 0;
  const perKm = parseFloat(document.getElementById('t-per_km').value) || 0;
  document.querySelectorAll('tr[data-region]').forEach(tr => {
    const km = parseFloat(tr.querySelector('.t-km').value) || 0;
    tr.querySelector('.t-price').value = Math.ceil((city + km * perKm) / 1000) * 1000;
  });
  toast("Narxlar km bo'yicha hisoblandi. Saqlashni unutmang", 'success');
}

// Tarif sozlamalari va viloyat narxlarini saqlaydi.
async function saveTariff() {
  const body = {};
  ['base','per_kg','free_kg','round_to','door_fee','vat','vol_divisor','courier_fee','per_km'].forEach(k => {
    body[k] = parseFloat(document.getElementById('t-' + k).value) || 0;
  });
  body.region_prices = {};
  document.querySelectorAll('tr[data-region]').forEach(tr => {
    body.region_prices[tr.dataset.region] = {
      km: parseFloat(tr.querySelector('.t-km').value) || 0,
      price: parseFloat(tr.querySelector('.t-price').value) || 0,
    };
  });
  try {
    await api('/tariff', { method: 'PUT', body: JSON.stringify(body) });
    toast('Tarif saqlandi', 'success');
  } catch (e) { toast(e.message, 'error'); }
}
window.tariffByKm = tariffByKm;

// --- Hisobotlar ---
PAGES.reports = async (u) => {
  const per = state.repPeriod || 'month';
  const [d, t] = await Promise.all([api('/dashboard?period=' + per), api('/tariff').catch(() => ({}))]);
  state.dashRange = { from: d.from, to: d.to };
  const c = d.current, p = d.previous, st = c.status;
  const fee = t.courier_fee || 0;
  const exp = (st['Yetkazildi'] || 0) * fee, pexp = (p.status['Yetkazildi'] || 0) * fee;
  const pending = c.amount - c.revenue;
  const profit = c.revenue - exp, pprofit = p.revenue - pexp;
  const delivered = st['Yetkazildi'] || 0;
  const avg = delivered ? Math.round(c.revenue / delivered) : 0;
  const rate = c.total ? Math.round(delivered / c.total * 100) : 0;
  const periods = [['today', 'Bugun'], ['7', '7 kun'], ['30', '30 kun'], ['month', 'Bu oy'], ['year', 'Bu yil']];
  const canExport = ['admin', 'manager', 'operator', 'cashier'].includes(u.role);

  const card = (cls, ic, val, lbl, delta = '') => `
    <div class="stat ${cls}"><div class="stat-top"><div class="stat-ic">${ic}</div>${delta}</div><div class="val">${val}</div><div class="lbl">${lbl}</div></div>`;

  const statusRows = ORDER_STATUSES.map(s => {
    const n = st[s] || 0;
    return `<tr><td>${badgeFor(s)}</td><td>${n}</td><td>${c.total ? Math.round(n / c.total * 100) : 0}%</td><td>${deltaBadge(n, p.status[s] || 0, s === 'Bekor qilindi')}</td></tr>`;
  }).join('');
  const regionRows = d.regions.map(r => `<tr><td>${esc(r.region)}</td><td>${r.count}</td><td>${c.total ? Math.round(r.count / c.total * 100) : 0}%</td></tr>`).join('');
  const monthRows = d.months.map(m => {
    const e = (m.status['Yetkazildi'] || 0) * fee;
    return `<tr><td><b>${esc(m.label)}</b></td><td>${m.total}</td><td>${m.status['Yetkazildi'] || 0}</td><td>${fmt(m.revenue)}</td><td>${fmt(e)}</td><td><b>${fmt(m.revenue - e)}</b></td></tr>`;
  }).join('');

  return `
    <div class="dash-head">
      <div>
        <div class="dash-today">${DI.pie} Hisobot</div>
        <div class="dash-range"><b>${uzDate(d.from)}</b> — <b>${uzDate(d.to)}</b> (${d.days} kun) · oldingi ${d.days} kun bilan solishtirilgan</div>
      </div>
      <div class="dash-periods">${periods.map(([k, l]) => `<button type="button" class="ls-chip${per === k ? ' on' : ''}" onclick="state.repPeriod='${k}'; renderPage()">${l}</button>`).join('')}</div>
      ${canExport ? `<div class="dash-dl"><span>${DI.inbox} Yuklab olish (Excel, shu davr):</span>
        <button class="btn btn-sm btn-outline" onclick="dashDownload('day')">Kunlik hisobot</button>
        <button class="btn btn-sm btn-outline" onclick="dashDownload('week')">Haftalik hisobot</button>
        <button class="btn btn-sm btn-outline" onclick="dashDownload('month')">Oylik hisobot</button>
        <button class="btn btn-sm btn-outline" onclick="dashDownload('orders')">Jo'natmalar ro'yxati</button></div>` : ''}
    </div>

    <div class="stats-row dash-stats">
      ${card('g', DI.money, fmt(c.revenue), "Tushum, yetkazilgan (so'm)", deltaBadge(c.revenue, p.revenue))}
      ${card('y', DI.clock, fmt(pending), "Kutilayotgan tushum (so'm)")}
      ${card('r', DI.truck, fmt(exp), `Xarajat: kuryer haqi (${fmt(fee)} × ${delivered})`, deltaBadge(exp, pexp, true))}
      ${card('p', DI.chart, fmt(profit), "Foyda (so'm)", deltaBadge(profit, pprofit))}
    </div>
    <div class="stats-row dash-stats">
      ${card('', DI.box, c.total, "Jo'natmalar", deltaBadge(c.total, p.total))}
      ${card('g', DI.ok, rate + '%', 'Yetkazilish ulushi')}
      ${card('', DI.money, fmt(avg), "O'rtacha narx (so'm)")}
    </div>

    <div class="dash-grid2">
      <div class="card">
        <div class="card-head"><h3>${DI.pie} Holatlar</h3></div>
        <div class="card-body p0"><table>
          <thead><tr><th>Holat</th><th>Soni</th><th>Ulushi</th><th>O'zgarish</th></tr></thead>
          <tbody>${statusRows}</tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${DI.map} Viloyatlar bo'yicha</h3></div>
        <div class="card-body p0"><table>
          <thead><tr><th>Viloyat</th><th>Jo'natmalar</th><th>Ulushi</th></tr></thead>
          <tbody>${regionRows || '<tr><td colspan="3" class="empty">Ma\'lumot yo\'q</td></tr>'}</tbody>
        </table></div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${DI.cal} Oylar bo'yicha foyda</h3><span style="font-size:12px;color:var(--ink3)">so'm</span></div>
      <div class="card-body p0"><table>
        <thead><tr><th>Oy</th><th>Jo'natmalar</th><th>Yetkazildi</th><th>Tushum</th><th>Xarajat</th><th>Foyda</th></tr></thead>
        <tbody>${monthRows}</tbody>
      </table></div>
    </div>`;
};

// --- Smena ---
PAGES.shift = async (u) => {
  if (!state.dict) state.dict = await api('/dict');
  const branches = state.dict.branches.filter(b => b.active !== false);
  const r = await api('/shift/report');
  Object.assign(state.user, { shift: r.shift, debt: r.debt });
  const open = r.shift && r.shift.open;
  const minutes = (a, b) => Math.max(0, Math.round((new Date(String(b).replace(' ', 'T')) - new Date(String(a).replace(' ', 'T'))) / 60000));
  const dur = m => m >= 60 ? `${Math.floor(m / 60)} soat${m % 60 ? ' ' + (m % 60) + ' daqiqa' : ''}` : `${m} daqiqa`;
  const o = r.office;
  const bname = code => (state.dict.branches.find(b => b.code === code) || {}).name || '';
  const closedAt = s => !s.end ? '—' : s.end.slice(0, 10) === s.start.slice(0, 10)
    ? `${esc(s.end.slice(11, 16))}` : uzDate(s.end, true);

  const hand = s => s.handover === 'pending' ? '<span class="badge yellow">Kassir qabul qilishi kutilmoqda</span>'
    : s.handover === 'accepted' ? (s.shortage ? `<span class="badge red">Kam: −${fmt(s.shortage)}</span>` : '<span class="badge green">To\'liq qabul qilindi</span>')
    : s.handover === 'none' ? '<span class="badge gray">Naqd yo\'q</span>'
    : '<span class="badge gray" title="Kassa topshirish tizimidan oldin yopilgan">Belgilanmagan</span>';
  const histRows = r.history.map(s => `
    <tr>
      <td class="mono">${esc(s.code)}</td>
      <td style="font-size:12px">${s.branch ? `${esc(s.branch)} ${esc(bname(s.branch))}` : '—'}</td>
      <td style="font-size:12px;white-space:nowrap">${uzDate(s.start, true)}</td>
      <td style="font-size:12px;white-space:nowrap">${closedAt(s)}</td>
      <td>${s.end ? dur(minutes(s.start, s.end)) : '—'}</td>
      <td>${s.orders ?? '—'}</td>
      <td>${s.sum != null ? fmt(s.sum) : '—'}</td>
      <td>${s.cash_expected != null ? fmt(s.cash_expected) : '—'}${s.cash != null && s.cash !== s.cash_expected ? `<div style="font-size:11px;color:var(--ink3)">o'zi aytgan: ${fmt(s.cash)}</div>` : ''}</td>
      <td>${hand(s)}${s.received_by ? `<div style="font-size:11px;color:var(--ink3)">${esc(s.received_by)}${s.received_at ? ', ' + esc(s.received_at.slice(11, 16)) : ''}</div>` : ''}</td>
    </tr>`).join('');
  const done = r.history.filter(s => s.end);
  const totMin = done.reduce((a, s) => a + minutes(s.start, s.end), 0);
  const totOrders = r.history.reduce((a, s) => a + (s.orders || 0), 0);
  const totSum = r.history.reduce((a, s) => a + (s.sum || 0), 0);
  const shortN = r.history.filter(s => s.shortage).length;
  const history = `
    <div class="card">
      <div class="card-head"><h3>${DI.list} Oldingi smenalarim</h3><span style="font-size:12px;color:var(--ink3)">oxirgi ${r.history.length} ta</span></div>
      ${r.history.length ? `<div class="sh-sum">
        <div><span>Smenalar</span><b>${r.history.length} ta</b></div>
        <div><span>Jami ishlangan</span><b>${dur(totMin)}</b></div>
        <div><span>O'rtacha smena</span><b>${done.length ? dur(Math.round(totMin / done.length)) : '—'}</b></div>
        <div><span>Jo'natmalar</span><b>${totOrders} ta</b></div>
        <div><span>Summa</span><b>${fmt(totSum)} so'm</b></div>
        <div><span>Kassa kam kelgan</span><b style="color:${shortN ? 'var(--red)' : 'var(--green)'}">${shortN} marta</b></div>
      </div>` : ''}
      <div class="card-body p0"><table>
        <thead><tr><th>Smena</th><th>Ofis</th><th>Ochildi</th><th>Yopildi</th><th>Davomiyligi</th><th>Jo'natmalar</th><th>Summa</th><th>Naqd (topshiriladi)</th><th>Kassa</th></tr></thead>
        <tbody>${histRows || '<tr><td colspan="9" class="empty">Hali yopilgan smena yo\'q</td></tr>'}</tbody>
      </table></div>
    </div>`;

  if (!open) {
    return `
      ${debtBanner(r.debt)}
      <div class="card">
        <div class="card-head"><h3>${DI.clock} Smena</h3><span class="badge gray">Yopiq</span></div>
        <div class="card-body">
          <div class="form-row">
            <label>Qaysi filialda ishlaysiz?</label>
            <select id="sh-branch">
              <option value="">— tanlang —</option>
              ${branches.map(b => `<option value="${b.code}">${b.code} - ${esc(b.name)} (${esc(b.region || '')})</option>`).join('')}
            </select>
          </div>
          <button class="btn btn-primary" onclick="openShift()">${DI.clock} Smena ochish</button>
        </div>
      </div>
      ${history}`;
  }

  const pays = Object.entries(r.by_payment).sort((a, b) => b[1] - a[1]);
  const rows = r.items.map(x => `
    <tr>
      <td style="font-size:12px">${esc(x.created.slice(11, 16))}</td>
      <td class="mono">${esc(x.code)}</td>
      <td>${esc(x.receiver_name)}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(x.receiver_region)}</td>
      <td><span class="badge ${x.payment_type === 'Naqd' ? 'green' : 'blue'}">${esc(x.payment_type)}</span>${x.cod ? ` <span class="badge yellow">COD</span>` : ''}</td>
      <td>${fmt(x.price)}</td>
      <td>${badgeFor(x.status)}</td>
    </tr>`).join('');

  return `
    ${debtBanner(r.debt)}
    <div class="card sh-card">
      <div class="card-head">
        <h3>${DI.clock} Smena ${esc(r.shift.code)}</h3>
        <span class="badge green">Ochiq</span>
      </div>
      <div class="card-body">
        ${r.shift.stale ? `<div class="note-warn">Bu smena kechagi kundan beri ochiq. Uni yopib, yangi smena oching.</div>` : ''}
        <div class="sh-info">
          <div><span>Ofis</span><b>${o ? `${esc(o.code)} - ${esc(o.name)}` : '—'}</b>${o ? `<div class="pc-sub">${esc(o.address || [o.region, o.district].filter(Boolean).join(', '))}</div>` : ''}</div>
          <div><span>Boshlangan</span><b>${uzDate(r.shift.start, true)}</b></div>
          <div><span>Ochiq turibdi</span><b>${dur(minutes(r.shift.start, r.now))}</b></div>
        </div>
        <div class="sh-actions">
          <button class="btn btn-primary" onclick="state.route='new-order'; renderShell()">${DI.plus} Yangi qabul</button>
          <button class="btn btn-red" onclick="closeShift()">${SVG('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>')} Smenani yopish</button>
        </div>
      </div>
    </div>

    <div class="stats-row dash-stats">
      <div class="stat"><div class="stat-top"><div class="stat-ic">${DI.box}</div></div><div class="val">${r.orders}</div><div class="lbl">Shu smenada qabul qilindi</div></div>
      <div class="stat p"><div class="stat-top"><div class="stat-ic">${DI.chart}</div></div><div class="val">${fmt(r.sum)}</div><div class="lbl">Jami summa (so'm)</div></div>
      ${pays.map(([k, v]) => `<div class="stat ${k === 'Naqd' ? 'g' : ''}"><div class="stat-top"><div class="stat-ic">${DI.money}</div></div><div class="val">${fmt(v)}</div><div class="lbl">${esc(k)} (so'm)</div></div>`).join('')}
      <div class="stat y"><div class="stat-top"><div class="stat-ic">${DI.inbox}</div></div><div class="val">${fmt(r.cash_expected)}</div><div class="lbl">Kassaga topshiriladigan naqd</div></div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${DI.list} Shu smenadagi jo'natmalar (${r.items.length})</h3>${searchInput('Kod, ism yoki viloyat')}</div>
      <div class="card-body p0"><table>
        <thead><tr><th>Vaqt</th><th>Kod</th><th>Qabul qiluvchi</th><th>Viloyat</th><th>To'lov</th><th>Narx</th><th>Holat</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="7" class="empty">Bu smenada hali jo\'natma qabul qilinmagan</td></tr>'}</tbody>
      </table></div>
    </div>
    ${history}`;
};

// Tanlangan filialda smenani ochadi.
async function openShift() {
  const branch = document.getElementById('sh-branch').value;
  if (!branch) return toast('Filialni tanlang', 'error');
  try {
    const u = await api('/shift', { method: 'POST', body: JSON.stringify({ branch }) });
    state.user = u;
    toast('Smena ochildi', 'success');
    renderPage();
  } catch (e) { toast(e.message, 'error'); }
}

// Smenani yopishdan oldin hisobotni (kassadagi kutilgan summa) ko'rsatadi.
async function closeShift() {
  // Avval hisobotni olamiz
  let r;
  try {
    r = await api('/shift/report');
  } catch (e) { return toast(e.message, 'error'); }

  const payRows = Object.entries(r.by_payment || {}).map(([k, v]) => `
    <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:13px">
      <span>${esc(k || 'Naqd')}:</span><b>${fmt(v)} so'm</b>
    </div>
  `).join('') || '<div style="color:var(--ink3);font-size:13px">Hisob yo\'q</div>';

  showModal(`
    <h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg> Smenani yopish</h3>
    <div style="background:var(--bg3);padding:14px;border-radius:10px;margin-bottom:16px">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:13px">
        <div><b>Smena:</b> ${esc(r.shift.code)}</div>
        <div><b>Boshlangan:</b> ${esc(r.since)}</div>
        <div><b>Jo'natmalar:</b> ${r.orders} ta</div>
        <div><b>Jami summa:</b> ${fmt(r.sum)} so'm</div>
      </div>
    </div>

    <div style="margin-bottom:14px">
      <div style="font-size:11px;text-transform:uppercase;color:var(--ink3);margin-bottom:6px;letter-spacing:1px">To'lov turlari bo'yicha</div>
      ${payRows}
    </div>

    <div class="form-row">
      <label><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/></svg> Kutilayotgan naqd summa</label>
      <input value="${fmt(r.cash_expected)}" readonly style="background:var(--bg3)">
    </div>

    <div class="form-row">
      <label><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/></svg> Haqiqiy kassadagi naqd (siz hisoblagan)</label>
      <input id="sh-cash" type="number" value="${r.cash_expected}">
      <div style="font-size:11px;color:var(--ink3);margin-top:4px">Farq avtomatik hisoblanadi (kamomad yoki ortiqcha)</div>
    </div>

    <div class="form-row">
      <label>Izoh (ixtiyoriy)</label>
      <input id="sh-note" placeholder="Masalan: farq sababi...">
    </div>

    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Bekor</button>
      <button class="btn btn-red" onclick="doCloseShift(${r.cash_expected})"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg> Smenani yopish</button>
    </div>
  `);
}

// Smenani yopadi: kassadagi haqiqiy summa kiritiladi va kassirga topshiriladi.
async function doCloseShift(expected) {
  const cash = parseFloat(document.getElementById('sh-cash').value) || 0;
  const note = document.getElementById('sh-note').value.trim();
  const diff = cash - expected;

  if (Math.abs(diff) > 0 && !note) {
    if (!confirm(`Farq: ${diff > 0 ? '+' : ''}${diff.toLocaleString('uz-UZ')} so'm. Izohsiz yopiladimi?`)) return;
  }

  try {
    const sh = await api('/shift/close', { method: 'POST', body: JSON.stringify({ cash, note }) });
    const u = await api('/me');
    state.user = u;
    closeModal();

    // Yopilgan smena hisobotini ko'rsatamiz
    const diffColor = sh.diff === 0 ? 'var(--green)' : (sh.diff > 0 ? 'var(--yellow)' : 'var(--red)');
    const diffTxt = sh.diff === 0 ? 'Teng' : (sh.diff > 0 ? `+${fmt(sh.diff)} ortiqcha` : `${fmt(sh.diff)} kamomad`);
    showModal(`
      <h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/></svg> Smena yopildi</h3>
      <div style="background:var(--bg3);padding:16px;border-radius:10px;margin-bottom:16px">
        <div style="font-size:12px;color:var(--ink3);margin-bottom:4px">${esc(sh.code)}</div>
        <div style="font-size:20px;font-weight:700;color:${diffColor}">${diffTxt}</div>
      </div>
      <div style="font-size:13px;line-height:2">
        <div><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg> Jo'natmalar: <b>${sh.orders} ta</b></div>
        <div><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/></svg> Jami summa: <b>${fmt(sh.sum)} so'm</b></div>
        <div><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/></svg> Kutilayotgan naqd: <b>${fmt(sh.cash_expected)} so'm</b></div>
        <div><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="7" width="20" height="11" rx="2"/><circle cx="12" cy="12.5" r="3"/></svg> Haqiqiy kassa: <b>${fmt(sh.cash)} so'm</b></div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" onclick="closeModal(); renderShell()">Yopish</button>
      </div>
    `);
  } catch (e) { toast(e.message, 'error'); }
}
window.doCloseShift = doCloseShift;

// --- Audit ---
const AUDIT_GROUP_STYLE = {
  'Kirish': { c: 'gray', i: '<path d="M15 3h3a2 2 0 012 2v14a2 2 0 01-2 2h-3"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/>' },
  "Jo'natmalar": { c: 'blue', i: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>' },
  'Smena': { c: 'green', i: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>' },
  'Qadoqlash': { c: 'yellow', i: '<rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>' },
  'Xodimlar': { c: 'purple', i: '<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.3 3-5.5 6.5-5.5s6.5 2.2 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/>' },
  'Sozlamalar': { c: 'red', i: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>' },
  'Boshqa': { c: 'gray', i: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M8.5 11h7M8.5 15h7"/>' },
};
const auditIc = g => `<svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${(AUDIT_GROUP_STYLE[g] || AUDIT_GROUP_STYLE.Boshqa).i}</svg>`;

// Audit sahifasi: kim qachon nima qilgani, guruh, sana va qidiruv bo'yicha filtr.
PAGES.audit = async () => {
  state.auditItems = await api('/audit');
  state.auditFilter = state.auditFilter || { group: '', hideLogin: true, role: '', from: '', to: '' };
  const f = state.auditFilter;
  const roles = [...new Map(state.auditItems.map(a => [a.role, a.role_label])).entries()];
  return `
    <div class="card">
      <div class="card-head">
        <h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 15h7"/></svg> Audit — kim, qachon, nima qildi</h3>
        <input id="au-q" class="ls-input" type="search" placeholder="Ism, harakat yoki tafsilot" oninput="renderAuditList()">
        <button class="btn btn-sm btn-outline" onclick="downloadAudit()">Excel'ga yuklab olish</button>
      </div>
      <div class="ls-bar" id="au-groups"></div>
      <div class="au-filters">
        <label class="au-check"><input type="checkbox" id="au-hide" ${f.hideLogin ? 'checked' : ''} onchange="state.auditFilter.hideLogin=this.checked; renderAuditList()"> Kirishlarni (login) yashirish</label>
        <select id="au-role" onchange="state.auditFilter.role=this.value; renderAuditList()">
          <option value="">Barcha rollar</option>
          ${roles.map(([r, l]) => `<option value="${esc(r)}" ${f.role === r ? 'selected' : ''}>${esc(l)}</option>`).join('')}
        </select>
        <span class="au-dates">
          <input type="date" id="au-from" value="${f.from}" onchange="state.auditFilter.from=this.value; renderAuditList()">
          <span>—</span>
          <input type="date" id="au-to" value="${f.to}" onchange="state.auditFilter.to=this.value; renderAuditList()">
        </span>
        <span id="au-count" class="au-count"></span>
      </div>
      <div id="au-list"></div>
    </div>`;
};
PAGE_HOOKS.audit = () => renderAuditList();

// Audit yozuvlarini joriy filtr bo'yicha saralaydi (ignoreGroup — guruh sonlarini hisoblash uchun).
function auditFiltered(ignoreGroup) {
  const f = state.auditFilter;
  const q = lsFold((document.getElementById('au-q')?.value || '').trim());
  return state.auditItems.filter(a =>
    (ignoreGroup || !f.group || a.group === f.group) &&
    (ignoreGroup || !f.hideLogin || a.group !== 'Kirish' || f.group === 'Kirish') &&
    (!f.role || a.role === f.role) &&
    (!f.from || a.time.slice(0, 10) >= f.from) &&
    (!f.to || a.time.slice(0, 10) <= f.to) &&
    (!q || lsFold(`${a.name} ${a.user} ${a.role_label} ${a.action} ${a.detail}`).includes(q)));
}

// Filtrlangan audit ro'yxatini kunlar bo'yicha guruhlab chizadi.
function renderAuditList() {
  const f = state.auditFilter;
  const base = auditFiltered(true);
  const counts = {};
  base.forEach(a => counts[a.group] = (counts[a.group] || 0) + 1);
  const groups = Object.keys(AUDIT_GROUP_STYLE).filter(g => counts[g] || f.group === g);
  document.getElementById('au-groups').innerHTML = ['', ...groups].map(g =>
    `<button type="button" class="ls-chip${f.group === g ? ' on' : ''}" data-g="${esc(g)}" onclick="state.auditFilter.group=this.dataset.g; renderAuditList()">${g ? esc(g) : 'Barchasi'}<b>${g ? counts[g] || 0 : base.filter(x => !f.hideLogin || x.group !== 'Kirish').length}</b></button>`).join('');

  const list = auditFiltered(false);
  const hidden = f.hideLogin && f.group !== 'Kirish' ? state.auditItems.filter(a => a.group === 'Kirish').length : 0;
  document.getElementById('au-count').textContent = `${list.length} ta yozuv` + (hidden ? ` · ${hidden} ta kirish yashirilgan` : '');

  let day = '', html = '';
  list.forEach(a => {
    const d = a.time.slice(0, 10);
    if (d !== day) {
      day = d;
      const dt = new Date(d + 'T00:00');
      html += `<div class="au-day">${uzDate(d)}, ${UZ_DAYS[dt.getDay()]}</div>`;
    }
    const st = AUDIT_GROUP_STYLE[a.group] || AUDIT_GROUP_STYLE.Boshqa;
    html += `
      <div class="au-row">
        <div class="au-time">${esc(a.time.slice(11, 16))}</div>
        <div class="au-ic au-${st.c}">${auditIc(a.group)}</div>
        <div class="au-main">
          <div><b>${esc(a.name)}</b> <span class="au-user">@${esc(a.user)}</span> <span class="badge gray">${esc(a.role_label)}</span></div>
          <div class="au-act">${esc(a.action.charAt(0).toUpperCase() + a.action.slice(1))}${a.detail ? ` — <span>${esc(a.detail)}</span>` : ''}</div>
        </div>
        <div class="au-ip">${esc(a.ip || '')}</div>
      </div>`;
  });
  document.getElementById('au-list').innerHTML = html || '<div class="empty">Bu filtr bo\'yicha yozuv yo\'q</div>';
}

// Filtrlangan audit yozuvlarini CSV ga yuklab oladi.
function downloadAudit() {
  const cell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = [['Sana', 'Vaqt', 'Ism', 'Login', 'Rol', 'Guruh', 'Harakat', 'Tafsilot', 'IP']]
    .concat(auditFiltered(false).map(a => [a.time.slice(0, 10), a.time.slice(11, 16), a.name, a.user, a.role_label, a.group, a.action, a.detail, a.ip]));
  const blob = new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `audit-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Audit yuklab olindi', 'success');
}
window.renderAuditList = renderAuditList;
window.downloadAudit = downloadAudit;

// --- Lenta ---
const FEED_KIND = {
  'order-new': ['blue', '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>'],
  'order-way': ['yellow', '<rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>'],
  'order': ['gray', '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/>'],
  'delivered': ['green', '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/>'],
  'cancel': ['red', '<path d="M6 6l12 12M18 6L6 18"/>'],
  'supply-new': ['blue', '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>'],
  'supply-ok': ['purple', '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/>'],
  'supply-way': ['yellow', '<rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>'],
  'supply-delivered': ['green', '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>'],
  'supply-cancel': ['red', '<path d="M6 6l12 12M18 6L6 18"/>'],
  'debt-open': ['red', '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>'],
  'debt-paid': ['green', '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/>'],
  'shift-shortage': ['red', '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>'],
};
const FEED_GROUPS = ["Jo'natmalar", 'Qadoqlash', 'Smena'];

// Lenta sahifasi: tizimdagi so'nggi voqealar (buyurtma, smena, kassa, qarz); bosilsa tegishli joy ochiladi.
PAGES.feed = async () => {
  state.feedItems = await api('/feed');
  state.feedFilter = state.feedFilter || { group: '', from: '', to: '' };
  const f = state.feedFilter;
  return `
    <div class="card">
      <div class="card-head">
        <h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3a4 4 0 00-4 4v3.5c0 1-.4 2-1.1 2.7L5 15.5h14l-1.9-2.3A4 4 0 0116 10.5V7a4 4 0 00-4-4z"/><path d="M9.5 18.5a2.5 2.5 0 005 0"/></svg> Voqealar lentasi</h3>
        <input id="fd-q" class="ls-input" type="search" placeholder="Kod, ism, viloyat yoki matn" oninput="renderFeedList()">
      </div>
      <div class="ls-bar" id="fd-groups"></div>
      <div class="au-filters">
        <span class="au-dates">
          <input type="date" id="fd-from" value="${f.from}" onchange="state.feedFilter.from=this.value; renderFeedList()">
          <span>—</span>
          <input type="date" id="fd-to" value="${f.to}" onchange="state.feedFilter.to=this.value; renderFeedList()">
        </span>
        <span id="fd-count" class="au-count"></span>
      </div>
      <div id="fd-list"></div>
    </div>`;
};
PAGE_HOOKS.feed = () => renderFeedList();

// Lenta ro'yxatini filtr bo'yicha kunlarga ajratib chizadi.
function renderFeedList() {
  const f = state.feedFilter;
  const q = lsFold((document.getElementById('fd-q')?.value || '').trim());
  const base = state.feedItems.filter(e =>
    (!f.from || e.time.slice(0, 10) >= f.from) && (!f.to || e.time.slice(0, 10) <= f.to) &&
    (!q || lsFold(`${e.text} ${e.code} ${e.by || ''} ${e.who || ''}`).includes(q)));
  const counts = {};
  base.forEach(e => counts[e.group] = (counts[e.group] || 0) + 1);
  document.getElementById('fd-groups').innerHTML = ['', ...FEED_GROUPS.filter(g => counts[g] || f.group === g)].map(g =>
    `<button type="button" class="ls-chip${f.group === g ? ' on' : ''}" data-g="${esc(g)}" onclick="state.feedFilter.group=this.dataset.g; renderFeedList()">${g ? esc(g) : 'Barchasi'}<b>${g ? counts[g] || 0 : base.length}</b></button>`).join('');

  const list = base.filter(e => !f.group || e.group === f.group);
  document.getElementById('fd-count').textContent = `${list.length} ta voqea`;
  let day = '', html = '';
  list.forEach(e => {
    const d = e.time.slice(0, 10);
    if (d !== day) {
      day = d;
      html += `<div class="au-day">${uzDate(d)}, ${UZ_DAYS[new Date(d + 'T00:00').getDay()]}</div>`;
    }
    const [c, icon] = FEED_KIND[e.kind] || FEED_KIND.order;
    html += `
      <div class="au-row ls-row fd-link" data-code="${esc(e.code)}" onclick="openFeedItem(this.dataset.code)">
        <div class="au-time">${esc(e.time.slice(11, 16))}</div>
        <div class="au-ic au-${c}"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icon}</svg></div>
        <div class="au-main">
          <div>${esc(e.text)}</div>
          <div class="au-act"><span class="mono">${esc(e.code)}</span>${e.who ? ` · ${esc(e.who)}` : ''}${e.by ? ` · <span>${esc(e.by)}</span>` : ''}</div>
        </div>
      </div>`;
  });
  document.getElementById('fd-list').innerHTML = html || '<div class="empty">Bu filtr bo\'yicha voqea yo\'q</div>';
}
window.renderFeedList = renderFeedList;

// --- Sozlamalar ---
PAGES.settings = async (u) => {
  const quick = u.role === 'admin' ? (await api('/tariff').catch(() => ({}))).quick_login !== false : null;
  return `
    ${u.role === 'admin' ? `<div class="card">
      <div class="card-head"><h3>${DI.inbox} Login sahifasida tezkor kirish</h3><span class="badge ${quick ? 'yellow' : 'green'}">${quick ? 'Yoqilgan' : "O'chirilgan"}</span></div>
      <div class="card-body" style="font-size:13px;color:var(--ink2);line-height:1.6">
        <p style="margin-bottom:12px">Yoqilgan bo'lsa, login sahifasidagi rol tugmalari (Operator, Kuryer, Kassir...) bosilganda xodimlar ro'yxati chiqadi va
        <b>parolsiz, bir bosishda</b> kirish mumkin. Demo ko'rsatish uchun qulay, lekin saytga kirgan <b>istalgan odam</b> xodim bo'lib kira oladi.
        Haqiqiy ishga tushirishdan oldin <b>o'chiring</b>. Admin hisobi har doim faqat parol bilan kiradi.</p>
        <button class="btn ${quick ? 'btn-red' : 'btn-primary'}" onclick="setQuickLogin(${!quick})">${quick ? "Tezkor kirishni o'chirish" : 'Tezkor kirishni yoqish'}</button>
      </div>
    </div>` : ''}
    <div class="card">
      <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 2h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1c.6.5 1.3.9 2 1.2L10 22h4l.5-2.6c.7-.3 1.4-.7 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/></svg> Profil</h3></div>
      <div class="card-body">
        <div class="row">
          <div><b>Ism:</b> ${esc(u.name)}</div>
          <div><b>Login:</b> <span class="mono">${esc(u.username)}</span></div>
          <div><b>Rol:</b> ${esc(u.role_label)}</div>
          ${u.phone ? `<div><b>Telefon:</b> <span class="mono">${esc(u.phone)}</span></div>` : ''}
          ${u.office ? `<div><b>Filial:</b> ${esc(u.office.code)} - ${esc(u.office.name)}</div>` : ''}
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg> Parolni o'zgartirish</h3></div>
      <div class="card-body">
        <div class="form-row"><label>Joriy parol</label><input id="old-pw" type="password" autocomplete="current-password"></div>
        <div class="form-row"><label>Yangi parol (kamida 6 belgi)</label><input id="new-pw" type="password" autocomplete="new-password"></div>
        <div class="form-row"><label>Yangi parol (yana bir marta)</label><input id="new-pw2" type="password" autocomplete="new-password"></div>
        <button class="btn btn-primary" onclick="changePassword()"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M5 3h12l4 4v14H5z"/><path d="M8 3v6h8V3"/><path d="M7 14h10v6H7z"/></svg> O'zgartirish</button>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Tizim haqida</h3></div>
      <div class="card-body" style="font-size:13px;color:var(--ink3);line-height:1.8">
        <div><b>TezExpress</b> — O'zbekiston pochta boshqaruv tizimi</div>
        <div>Versiya: 3.0-cloud</div>
        <div>Backend: Python 3.11 standart kutubxona</div>
        <div>Frontend: Vanilla JavaScript SPA</div>
      </div>
    </div>
  `;
};

// Admin: login sahifasidagi parolsiz tezkor kirishni yoqadi/o'chiradi.
async function setQuickLogin(enabled) {
  try {
    await api('/settings/quick-login', { method: 'PUT', body: JSON.stringify({ enabled }) });
    toast(enabled ? 'Tezkor kirish yoqildi' : "Tezkor kirish o'chirildi", 'success');
    renderPage();
  } catch (e) { toast(e.message, 'error'); }
}
window.setQuickLogin = setQuickLogin;

// O'z parolini almashtirish.
async function changePassword() {
  const oldPw = document.getElementById('old-pw').value;
  const newPw = document.getElementById('new-pw').value;
  const newPw2 = document.getElementById('new-pw2').value;
  if (!oldPw || !newPw) return toast("Barcha maydonlarni to'ldiring", 'error');
  if (newPw.length < 6) return toast('Yangi parol kamida 6 belgi bo\'lsin', 'error');
  if (newPw !== newPw2) return toast("Yangi parollar mos kelmaydi", 'error');
  try {
    await api('/password', { method: 'POST', body: JSON.stringify({ old: oldPw, new: newPw }) });
    toast('✅ Parol yangilandi', 'success');
    ['old-pw', 'new-pw', 'new-pw2'].forEach(id => document.getElementById(id).value = '');
  } catch (e) { toast(e.message, 'error'); }
}
window.changePassword = changePassword;

// --- Xarita (kuryer) ---
PAGES.map = async () => {
  const list = state.orders.length ? state.orders : (await api('/orders?per=50')).items;
  const active = list.filter(o => !['Yetkazildi','Bekor qilindi'].includes(o.status));
  return `
    <div class="card">
      <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6z"/><path d="M9 4v14M15 6v14"/></svg> Yetkazilmagan buyurtmalar (${active.length})</h3></div>
      <div class="card-body" style="height:400px;background:var(--bg3);display:flex;align-items:center;justify-content:center;color:var(--ink3);font-size:14px;position:relative">
        <svg width="100%" height="100%" viewBox="0 0 800 400" style="position:absolute;inset:0">
          <rect width="100%" height="100%" fill="#eef4ff"/>
          <path d="M 50 200 Q 200 100, 350 180 T 650 200" stroke="#2563eb" stroke-width="3" fill="none" stroke-dasharray="8"/>
          ${active.slice(0, 10).map((o, i) => `
            <g transform="translate(${80 + i * 70}, ${180 + Math.sin(i) * 50})">
              <circle r="14" fill="#ef4444"/>
              <text y="5" text-anchor="middle" fill="#fff" font-size="12" font-weight="700">${i + 1}</text>
            </g>
          `).join('')}
        </svg>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 21s7-6.5 7-11.5a7 7 0 10-14 0C5 14.5 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.3"/></svg> Tartib</h3></div>
      <div class="card-body p0">
        <table>
          <thead><tr><th>#</th><th>Kod</th><th>Qabul qiluvchi</th><th>Manzil</th><th></th></tr></thead>
          <tbody>${active.map((o, i) => `
            <tr>
              <td><b>${i + 1}</b></td>
              <td class="mono">${esc(o.code)}</td>
              <td>${esc(o.receiver_name)}</td>
              <td style="font-size:12px">${esc(o.address)}</td>
              <td><a href="tel:${esc(o.receiver_phone)}" class="btn btn-sm btn-green"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M4 5c0-.6.4-1 1-1h3l2 5-2 1.5a11 11 0 005 5L14.5 14l5 2v3c0 .6-.4 1-1 1C9.8 20 4 14.2 4 6V5z"/></svg></a></td>
            </tr>
          `).join('')}</tbody>
        </table>
      </div>
    </div>
  `;
};

// --- Kassa / COD (kassir) ---
const COD_STATE = {
  collected: ["To'lanishi kerak", 'red'],
  waiting: ["Yig'ilishi kutilmoqda", 'yellow'],
  paid: ["To'langan", 'green'],
};

// Kassa sahifasi: to'lov turlari, COD holatlari, kunlik kassa va yuboruvchilarga to'lanadigan COD lar.
PAGES.cod = async () => {
  const per = state.cashPeriod || '30';
  const d = await api('/cashier?period=' + per);
  const pays = Object.entries(d.by_payment).sort((a, b) => b[1] - a[1]);
  const periods = [['today', 'Bugun'], ['7', '7 kun'], ['30', '30 kun'], ['month', 'Bu oy'], ['year', 'Bu yil']];

  const rows = d.items.map(o => {
    const [lbl, cls] = COD_STATE[o.state];
    return `
    <tr>
      <td class="mono">${esc(o.code)}</td>
      <td>${esc(o.sender_name)}<div style="font-size:11px;color:var(--ink3)">${esc(o.sender_phone)}</div></td>
      <td><b>${fmt(o.cod)} so'm</b></td>
      <td style="font-size:12px">${o.cod_collected_at ? `${uzDate(o.cod_collected_at, true)}<div style="color:var(--ink3)">${esc(o.courier)}</div>` : `<span style="color:var(--ink3)">${esc(o.status)}</span>`}</td>
      <td><span class="badge ${cls}">${lbl}</span></td>
      <td style="font-size:12px">${o.state === 'collected'
        ? `<button class="btn btn-sm btn-green" onclick="payoutCOD(${o.id}, '${esc(o.code)}', ${o.cod_collected})">To'landi</button>`
        : o.state === 'paid' ? `${uzDate(o.cod_paid_out_at, true)}<div style="color:var(--ink3)">${esc(o.cod_paid_out_by)}</div>` : '—'}</td>
    </tr>`;
  }).join('');

  const tot = d.days.reduce((a, x) => ({ count: a.count + x.count, naqd: a.naqd + x.naqd, karta: a.karta + x.karta, cod_in: a.cod_in + x.cod_in, cod_out: a.cod_out + x.cod_out }), { count: 0, naqd: 0, karta: 0, cod_in: 0, cod_out: 0 });
  const dayRows = [...d.days].reverse().map(x => `
    <tr>
      <td>${uzDate(x.date)}</td><td>${x.count}</td><td>${fmt(x.naqd)}</td><td>${fmt(x.karta)}</td>
      <td style="color:var(--green)">${x.cod_in ? '+' + fmt(x.cod_in) : '—'}</td>
      <td style="color:var(--red)">${x.cod_out ? '−' + fmt(x.cod_out) : '—'}</td>
    </tr>`).join('');

  return `
    <div class="dash-head">
      <div>
        <div class="dash-today">${DI.money} Kassa</div>
        <div class="dash-range">${uzDate(d.from)} — ${uzDate(d.to)}</div>
      </div>
      <div class="dash-periods">${periods.map(([k, l]) => `<button type="button" class="ls-chip${per === k ? ' on' : ''}" onclick="state.cashPeriod='${k}'; renderPage()">${l}</button>`).join('')}</div>
    </div>

    <div class="stats-row dash-stats">
      ${pays.map(([k, v]) => `<div class="stat ${k === 'Naqd' ? 'g' : k === 'Karta' ? '' : 'p'}"><div class="stat-top"><div class="stat-ic">${DI.money}</div></div><div class="val">${fmt(v)}</div><div class="lbl">${esc(k)} (so'm)</div></div>`).join('')}
      <div class="stat p"><div class="stat-top"><div class="stat-ic">${DI.chart}</div></div><div class="val">${fmt(d.total)}</div><div class="lbl">Jami tushum (so'm)</div></div>
    </div>

    <div class="stats-row dash-stats">
      <div class="stat r"><div class="stat-top"><div class="stat-ic">${DI.inbox}</div><span class="dl down">${d.cod.collected.count} ta</span></div><div class="val">${fmt(d.cod.collected.sum)}</div><div class="lbl">COD: kassada, yuboruvchiga to'lanishi kerak</div></div>
      <div class="stat y"><div class="stat-top"><div class="stat-ic">${DI.truck}</div><span class="dl">${d.cod.waiting.count} ta</span></div><div class="val">${fmt(d.cod.waiting.sum)}</div><div class="lbl">COD: kuryer yig'ishi kutilmoqda</div></div>
      <div class="stat g"><div class="stat-top"><div class="stat-ic">${DI.ok}</div><span class="dl up">${d.cod.paid.count} ta</span></div><div class="val">${fmt(d.cod.paid.sum)}</div><div class="lbl">COD: yuboruvchilarga to'langan</div></div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${DI.money} COD (naloplatejniy) jo'natmalar</h3>${searchInput('Kod, yuboruvchi, telefon yoki kuryer')}</div>
      ${statusChips(Object.values(COD_STATE).map(x => x[0]))}
      <div class="card-body p0"><table>
        <thead><tr><th>Kod</th><th>Yuboruvchi (pul oladi)</th><th>COD summa</th><th>Yig'ildi</th><th>Holat</th><th>To'lov</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6" class="empty">COD jo\'natma yo\'q</td></tr>'}</tbody>
      </table></div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${DI.cal} Kunlik kassa</h3><span style="font-size:12px;color:var(--ink3)">so'm</span></div>
      <div class="card-body p0"><table>
        <thead><tr><th>Sana</th><th>Jo'natmalar</th><th>Naqd</th><th>Karta</th><th>COD keldi</th><th>COD to'landi</th></tr></thead>
        <tbody>${dayRows}
          <tr style="font-weight:700"><td>JAMI</td><td>${tot.count}</td><td>${fmt(tot.naqd)}</td><td>${fmt(tot.karta)}</td><td style="color:var(--green)">+${fmt(tot.cod_in)}</td><td style="color:var(--red)">−${fmt(tot.cod_out)}</td></tr>
        </tbody>
      </table></div>
    </div>
  `;
};
PAGE_HOOKS.cod = () => {
  const chip = document.querySelector(`.ls-chip[data-st="${COD_STATE.collected[0]}"]`);
  if (chip) lsChip(chip);
};

// COD summasi yuboruvchiga to'landi deb belgilaydi.
async function payoutCOD(id, code, sum) {
  if (!confirm(`${code}: ${fmt(sum)} so'm yuboruvchiga to'landimi?`)) return;
  try {
    await api('/orders/' + id + '/payout', { method: 'POST', body: '{}' });
    toast(`${code}: COD to'landi deb belgilandi`, 'success');
    renderPage();
  } catch (e) { toast(e.message, 'error'); }
}
window.payoutCOD = payoutCOD;

// --- Smena kassasi: operator topshirgan naqdni qabul qilish va qarzlar ---
PAGES.handover = async () => {
  const d = await api('/handovers');
  const open = d.debts.filter(x => x.status === 'Ochiq');
  const openSum = open.reduce((s, x) => s + x.remaining, 0);
  const pendSum = d.pending.reduce((s, x) => s + (x.cash_expected || 0), 0);

  const pend = d.pending.map(s => `
    <tr>
      <td class="mono">${esc(s.code)}</td>
      <td><b>${esc(s.user)}</b><div style="font-size:11px;color:var(--ink3)">${esc(s.branch)} ${esc(s.branch_name)}</div></td>
      <td style="font-size:12px">${uzDate(s.end, true)}</td>
      <td>${s.orders || 0} ta</td>
      <td><b>${fmt(s.cash_expected)}</b></td>
      <td>${fmt(s.cash)}${s.cash < s.cash_expected ? ` <span class="badge red">−${fmt(s.cash_expected - s.cash)}</span>` : ''}</td>
      <td><div class="ho-act">
        <input type="number" min="0" id="ho-${s.id}" value="${s.cash_expected}">
        <button class="btn btn-sm btn-primary" onclick="acceptHandover(${s.id}, '${esc(s.user)}', ${s.cash_expected})">Qabul qilish</button>
      </div></td>
    </tr>`).join('');

  const debts = d.debts.map(x => `
    <tr>
      <td><b>${esc(x.user)}</b><div style="font-size:11px;color:var(--ink3)">${esc(x.branch)} ${esc(x.branch_name)}</div></td>
      <td class="mono">${esc(x.shift_code)}</td>
      <td style="font-size:12px">${uzDate(x.created, true)}</td>
      <td>${fmt(x.amount)}</td>
      <td>${fmt(x.paid || 0)}</td>
      <td><b style="color:${x.remaining ? 'var(--red)' : 'var(--green)'}">${fmt(x.remaining)}</b></td>
      <td><span class="badge ${x.status === 'Ochiq' ? 'red' : 'green'}">${x.status === 'Ochiq' ? 'Bloklangan' : 'Yopilgan'}</span></td>
      <td>${x.status === 'Ochiq' ? `<div class="ho-act">
        <input type="number" min="1" max="${x.remaining}" id="db-${x.id}" value="${x.remaining}">
        <button class="btn btn-sm btn-green" onclick="payDebt(${x.id}, '${esc(x.user)}')">Qarzni qabul qilish</button>
      </div>` : `<span style="font-size:12px;color:var(--ink3)">${uzDate(x.closed_at, true)}</span>`}</td>
    </tr>`).join('');

  const hist = d.history.map(s => `
    <tr>
      <td class="mono">${esc(s.code)}</td>
      <td>${esc(s.user)}</td>
      <td style="font-size:12px">${uzDate(s.received_at, true)}</td>
      <td>${fmt(s.cash_expected)}</td>
      <td>${fmt(s.received)}</td>
      <td>${s.shortage ? `<span class="badge red">−${fmt(s.shortage)}</span>` : '<span class="badge green">To\'liq</span>'}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(s.received_by)}</td>
    </tr>`).join('');

  return `
    <div class="stats-row dash-stats">
      <div class="stat y"><div class="stat-top"><div class="stat-ic">${DI.inbox}</div><span class="dl">${d.pending.length} ta smena</span></div><div class="val">${fmt(pendSum)}</div><div class="lbl">Qabul qilinishi kerak (so'm)</div></div>
      <div class="stat r"><div class="stat-top"><div class="stat-ic">${DI.x}</div><span class="dl down">${open.length} ta operator</span></div><div class="val">${fmt(openSum)}</div><div class="lbl">Operatorlar qarzi (so'm)</div></div>
      <div class="stat g"><div class="stat-top"><div class="stat-ic">${DI.ok}</div></div><div class="val">${d.history.length}</div><div class="lbl">Qabul qilingan smenalar</div></div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${DI.inbox} Topshirilgan smena kassalari</h3><span style="font-size:12px;color:var(--ink3)">sanab, kelgan summani kiriting</span></div>
      <div class="card-body p0"><table>
        <thead><tr><th>Smena</th><th>Operator</th><th>Yopilgan</th><th>Jo'natmalar</th><th>Kutilgan naqd</th><th>Operator aytgan</th><th>Kelgan summa</th></tr></thead>
        <tbody>${pend || '<tr><td colspan="7" class="empty">Qabul qilinadigan kassa yo\'q</td></tr>'}</tbody>
      </table></div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${DI.x} Operatorlar qarzi</h3>${searchInput('Operator yoki smena')}</div>
      ${statusChips(['Bloklangan', 'Yopilgan'])}
      <div class="card-body p0"><table>
        <thead><tr><th>Operator</th><th>Smena</th><th>Sana</th><th>Kam kelgan</th><th>To'landi</th><th>Qoldiq</th><th>Holat</th><th></th></tr></thead>
        <tbody>${debts || '<tr><td colspan="8" class="empty">Qarz yo\'q</td></tr>'}</tbody>
      </table></div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${DI.list} Qabul qilingan kassalar tarixi</h3>${searchInput('Operator yoki smena')}</div>
      <div class="card-body p0"><table>
        <thead><tr><th>Smena</th><th>Operator</th><th>Qabul qilindi</th><th>Kutilgan</th><th>Kelgan</th><th>Farq</th><th>Kassir</th></tr></thead>
        <tbody>${hist || '<tr><td colspan="7" class="empty">Hali yo\'q</td></tr>'}</tbody>
      </table></div>
    </div>`;
};
PAGE_HOOKS.handover = () => {
  const chip = document.querySelector('.ls-chip[data-st="Bloklangan"]');
  if (chip) lsChip(chip);
};

// Kassir operatordan smena pulini qabul qiladi; kam kelsa operatorga qarz yoziladi.
async function acceptHandover(id, user, expected) {
  const received = parseFloat(document.getElementById('ho-' + id).value);
  if (isNaN(received) || received < 0) return toast('Kelgan summani kiriting', 'error');
  const short = expected - received;
  const msg = short > 0
    ? `${user}: ${fmt(short)} so'm KAM keldi!\n\nOperator qarzini to'lamaguncha jo'natma qabul qila olmaydi, menejeriga xabar boradi.\n\nDavom etilsinmi?`
    : `${user}: ${fmt(received)} so'm qabul qilinsinmi?`;
  if (!confirm(msg)) return;
  try {
    const r = await api('/shifts/' + id + '/accept', { method: 'POST', body: JSON.stringify({ received }) });
    toast(r.shortage ? `${fmt(r.shortage)} so'm kam. ${user} bloklandi` : 'Kassa to\'liq qabul qilindi', r.shortage ? 'error' : 'success');
    renderPage();
  } catch (e) { toast(e.message, 'error'); }
}

// Operator qarzini to'langan deb belgilaydi (to'liq to'lansa yangi buyurtma yozish ochiladi).
async function payDebt(id, user) {
  const amount = parseFloat(document.getElementById('db-' + id).value);
  if (!(amount > 0)) return toast('Summani kiriting', 'error');
  if (!confirm(`${user}dan ${fmt(amount)} so'm qabul qilindimi?`)) return;
  try {
    const r = await api('/debts/' + id + '/pay', { method: 'POST', body: JSON.stringify({ amount }) });
    toast(r.user_blocked ? `Qabul qilindi. Qoldiq: ${fmt(r.remaining)} so'm` : `Qarz yopildi. ${user} yana jo'natma qabul qila oladi`, 'success');
    renderPage();
  } catch (e) { toast(e.message, 'error'); }
}
window.acceptHandover = acceptHandover;
window.payDebt = payDebt;

// --- Mijoz pochtasi: telefon bo'yicha qidirish (admin, menejer, operator) ---
PAGES.parcels = async () => `
  <div class="card">
    <div class="card-head"><h3>${DI.inbox} Mijoz pochtasi</h3><span style="font-size:12px;color:var(--ink3)">mijozning telefon raqami bo'yicha</span></div>
    <div class="card-body">
      <div class="pc-search">
        <input id="pc-phone" type="tel" data-phone placeholder="+998 90 123 45 67" value="${esc(state.parcelPhone || '')}" onkeydown="if(event.key==='Enter')findParcels()" oninput="parcelInputChanged(this)">
        <button class="btn btn-primary" onclick="findParcels()">${SVG('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5"/>')} Qidirish</button>
      </div>
      <div style="font-size:12px;color:var(--ink3);margin-top:8px">Mijozga kelgan pochtalar, ular hozir qayerdaligi va qaysi ofisdan olib ketishi ko'rsatiladi</div>
    </div>
  </div>
  <div id="pc-result"></div>`;
PAGE_HOOKS.parcels = () => {
  const i = document.getElementById('pc-phone');
  if (state.parcelPhone) findParcels(); else i.focus();
};

// Mijoz pochtasi kartochkasi: jo'natma qayerda va qaysi ofisdan olish mumkin (manzil, ish vaqti).
function parcelCard(p) {
  const o = p.office;
  const sched = o && (o.schedule || []).map(s => `<div class="br-row"><span>${esc(s.days)}</span><b class="${s.hours === 'Dam olish' ? 'br-off' : ''}">${esc(s.hours)}</b></div>`).join('');
  const waiting = p.role === 'receiver' && !['Yetkazildi', 'Bekor qilindi'].includes(p.status);
  return `
    <div class="pc-card${waiting ? ' wait' : ''}">
      <div class="pc-top">
        <div><span class="mono">${esc(p.code)}</span> <span style="font-size:11px;color:var(--ink3)">${esc(p.barcode)}</span></div>
        ${badgeFor(p.status)}
      </div>
      <div class="pc-loc">${DI.map}<div><b>Hozir:</b> ${esc(p.location)}<div class="pc-sub">oxirgi o'zgarish: ${uzDate(p.updated, true)}</div></div></div>
      <div class="pc-grid">
        <div><span>Yuboruvchi</span>${esc(p.sender_name)}<div class="pc-sub">${esc(fmtPhone(p.sender_phone))} · ${esc(p.from)}</div></div>
        <div><span>Qabul qiluvchi</span>${esc(p.receiver_name)}<div class="pc-sub">${esc(fmtPhone(p.receiver_phone))} · ${esc(p.to)}</div></div>
        <div><span>Mahsulot</span>${esc(p.product)}${p.weight ? ` · ${p.weight} kg` : ''}</div>
        <div><span>Narx</span>${fmt(p.price)} so'm${p.cod ? ` <span class="badge yellow">COD ${fmt(p.cod)}</span>` : ''}</div>
      </div>
      ${o && p.role === 'receiver' && p.status !== 'Bekor qilindi' ? `
      <div class="pc-office">
        <div class="pc-office-h">${SVG('<rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/><path d="M10 22v-4h4v4"/>')}
          <div><b>${p.status === 'Yetkazildi' ? 'Olib ketilgan ofis' : 'Olib ketish ofisi'}: ${esc(o.code)} - ${esc(o.name)}</b>
          <div class="pc-sub">${esc([o.address, o.street].filter(Boolean).join(', '))}${o.phone ? ' · ' + esc(o.phone) : ''}</div></div>
        </div>
        ${waiting && sched ? `<div class="pc-sched">${sched}${o.lunch ? `<div class="br-row"><span>Tushlik</span><b>${esc(o.lunch)}</b></div>` : ''}</div>` : ''}
      </div>` : ''}
      ${p.track && p.track.length ? `<div class="tl-sec pc-tl"><div class="tl-h">${TRACK_ICON} Harakat tarixi</div>${trackTimeline(p.track, { compact: true })}</div>` : ''}
    </div>`;
}

// Mijoz telefoni bo'yicha uning barcha jo'natmalarini topadi.
async function findParcels() {
  const phone = document.getElementById('pc-phone').value;
  const out = document.getElementById('pc-result');
  if (phone.replace(/\D/g, '').length < 12) return toast("To'liq telefon raqamini kiriting", 'error');
  state.parcelPhone = phone;
  out.innerHTML = '<div class="loading">Qidirilmoqda...</div>';
  try {
    const d = await api('/parcels?phone=' + phone.replace(/\D/g, ''));
    const wait = d.items.filter(p => p.role === 'receiver' && !['Yetkazildi', 'Bekor qilindi'].includes(p.status));
    const sent = d.items.filter(p => p.role === 'sender' && !['Yetkazildi', 'Bekor qilindi'].includes(p.status));
    const done = d.items.filter(p => ['Yetkazildi', 'Bekor qilindi'].includes(p.status));
    const sec = (title, list, empty) => `
      <div class="card">
        <div class="card-head"><h3>${title} (${list.length})</h3></div>
        <div class="card-body">${list.length ? `<div class="pc-list">${list.map(parcelCard).join('')}</div>` : `<div class="empty" style="padding:16px">${empty}</div>`}</div>
      </div>`;
    out.innerHTML = `
      <div class="pc-summary ${wait.length ? 'yes' : ''}">
        ${wait.length ? DI.inbox : DI.ok}
        <div><b>${esc(d.customer?.name || 'Mijoz')}</b> · ${esc(fmtPhone(phone))}<br>
        ${wait.length ? `Unga <b>${wait.length} ta pochta</b> kelgan yoki yo'lda` : 'Unga kutilayotgan pochta yo\'q'}${d.items.length ? ` · jami ${d.items.length} ta jo'natma tarixi` : ' · bazada bu raqam bo\'yicha jo\'natma yo\'q'}</div>
      </div>
      ${sec(DI.inbox + ' Unga kelgan, olib ketilishi kutilmoqda', wait, 'Kutilayotgan pochta yo\'q')}
      ${sent.length ? sec(DI.truck + ' U yuborgan, yo\'ldagi pochtalar', sent, '') : ''}
      ${done.length ? sec(DI.list + ' Tarix: topshirilgan va bekor qilingan', done.slice(0, 20), '') : ''}`;
  } catch (e) {
    out.innerHTML = `<div class="err-msg">${esc(e.message)}</div>`;
  }
}
// Raqam o'zgarsa yoki o'chirilsa — eski mijozning natijasi ekranda qolmasin
function parcelInputChanged(i) {
  if (i.value.replace(/\D/g, '') === (state.parcelPhone || '').replace(/\D/g, '')) return;
  state.parcelPhone = '';
  document.getElementById('pc-result').innerHTML = '';
}
window.findParcels = findParcels;
window.parcelInputChanged = parcelInputChanged;

// --- Mijoz: kuzatuv ---
PAGES.track = async () => `
  <div class="card">
    <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5"/></svg> Jo'natma kuzatuvi</h3></div>
    <div class="card-body">
      <div class="form-row"><label>Buyurtma kodi yoki shtrix-kod</label><input id="track-id" placeholder="TEZ-00001 yoki 123456789012"></div>
      <button class="btn btn-primary" onclick="trackOrder()"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5"/></svg> Kuzatish</button>
      <div id="track-result" style="margin-top:20px"></div>
    </div>
  </div>
`;

// Kod bo'yicha jo'natmani kuzatish.
async function trackOrder() {
  const id = document.getElementById('track-id').value.trim();
  if (!id) return toast('Kod kiriting', 'error');
  try {
    const r = await fetch('/api/track?id=' + encodeURIComponent(id)).then(x => x.json());
    if (r.error) throw new Error(r.error);
    const hist = trackTimeline(r.track || r.history.map(h => ({ event: h.status, time: h.time })));
    document.getElementById('track-result').innerHTML = `
      <div style="padding:16px;background:var(--bg3);border-radius:12px">
        <h3 style="margin-bottom:12px">${esc(r.code)} ${badgeFor(r.status)}</h3>
        <div style="font-size:13px;color:var(--ink3);margin-bottom:12px"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 21s7-6.5 7-11.5a7 7 0 10-14 0C5 14.5 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.3"/></svg> ${esc(r.from)} → ${esc(r.to)}</div>
        <div style="font-size:13px;margin-bottom:12px"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg> ${esc(r.product)} (${r.weight} kg)</div>
        <h4 style="margin:14px 0 8px">Harakat tarixi:</h4>
        ${hist}
      </div>
    `;
  } catch (e) {
    document.getElementById('track-result').innerHTML = `<div class="err-msg">${esc(e.message)}</div>`;
  }
}

// Mijoz uchun 'Mening jo'natmalarim' — jo'natmalar sahifasining o'zi.
PAGES['my-orders'] = PAGES.orders;
// Mijoz uchun 'Jo'natish' — Yangi qabul sahifasining o'zi.
PAGES.send = PAGES['new-order'];
PAGE_HOOKS.send = PAGE_HOOKS['new-order'];

// ============================================
// QADOQLASH (SUPPLY) — operator va ta'minotchi
// ============================================

// Operator: yangi so'rov
PAGES.supply = async (u) => {
  const [cat, requests] = await Promise.all([
    api('/supply/catalog'),
    api('/supply/requests'),
  ]);
  state.supplyCatalog = cat.catalog;

  // Kataloqni rows ga aylantirish
  const rows = [];
  cat.catalog.forEach((group, gi) => {
    group.sizes.forEach((sz, si) => {
      rows.push({
        type: group.type,
        size: sz.size,
        price: sz.price,
        key: `${gi}_${si}`,
      });
    });
  });

  const reqRows = requests.map(r => `
    <tr>
      <td class="mono">${esc(r.code)}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(r.created)}</td>
      <td>${r.items.length} tur / ${r.items.reduce((s, i) => s + i.qty, 0)} dona</td>
      <td>${supplyBadge(r.status)}</td>
      <td><button class="btn btn-sm btn-outline" onclick="viewSupply(${r.id})">Ko'rish</button></td>
    </tr>
  `).join('');

  return `
    <div class="card">
      <div class="card-head">
        <h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg> Qadoqlash (TMS) — yangi so'rov</h3>
        ${searchInput('TMS nomi yoki o\'lchami')}
        <span style="font-size:12px;color:var(--ink3)">${esc(u.office?.name || '?')} filiali uchun</span>
      </div>
      <div class="card-body">
        <p style="color:var(--ink3);font-size:13px;margin-bottom:14px">
          Kerakli qadoqlash materiallari va miqdorini kiriting. Ta'minotchiga yuboriladi.
        </p>

        <div style="max-height:450px;overflow-y:auto;border:1px solid var(--border);border-radius:10px">
          <table id="supply-form-tbl">
            <thead style="position:sticky;top:0;background:var(--bg2);z-index:1">
              <tr>
                <th style="width:40%">TMS nomi</th>
                <th style="width:15%">O'lchami</th>
                <th style="width:20%;text-align:right">Narxi</th>
                <th style="width:25%;text-align:center">Miqdor</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td><b>${esc(r.type)}</b></td>
                  <td>${esc(r.size)}</td>
                  <td style="text-align:right;color:var(--ink3);font-size:12px">${fmt(r.price)} so'm</td>
                  <td style="text-align:center">
                    <div style="display:inline-flex;align-items:center;gap:4px">
                      <button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px" onclick="supplyQty('${r.key}', -1)">−</button>
                      <input id="sq-${r.key}" type="number" min="0" value="0" data-type="${esc(r.type)}" data-size="${esc(r.size)}" style="width:70px;text-align:center;padding:6px">
                      <button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px" onclick="supplyQty('${r.key}', 1)">+</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div class="form-row" style="margin-top:14px">
          <label>Izoh (ixtiyoriy)</label>
          <input id="supply-note" placeholder="Masalan: shoshilinch, faqat Tez paket kerak...">
        </div>

        <div style="display:flex;gap:10px;margin-top:14px">
          <button class="btn btn-outline" onclick="supplyClearAll()"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg> Tozalash</button>
          <button class="btn btn-primary" onclick="submitSupply()"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/></svg> So'rov yuborish</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 15h7"/></svg> Mening so'rovlarim</h3>${searchInput('Kod yoki sana')}</div>
      ${statusChips(SUPPLY_STATUSES)}
      <div class="card-body p0">
        <table>
          <thead><tr><th>Kod</th><th>Sana</th><th>Miqdor</th><th>Holat</th><th></th></tr></thead>
          <tbody>${reqRows || '<tr><td colspan="5" class="empty">So\'rov yo\'q</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;
};

const SUPPLY_STATUSES = ['Yuborildi', 'Qabul qilindi', "Yo'lda", 'Yetkazildi', 'Bekor qilindi'];

// Ta'minot so'rovi holati uchun rangli belgi.
function supplyBadge(status) {
  const m = {
    "Yuborildi": "blue",
    "Qabul qilindi": "yellow",
    "Yo'lda": "purple",
    "Yetkazildi": "green",
    "Bekor qilindi": "red",
  };
  return `<span class="badge ${m[status] || 'gray'}">${esc(status)}</span>`;
}

// Ta'minot katalogida mahsulot sonini +/- qiladi.
function supplyQty(key, delta) {
  const inp = document.getElementById('sq-' + key);
  if (!inp) return;
  const v = Math.max(0, (parseInt(inp.value) || 0) + delta);
  inp.value = v;
}

// Ta'minot savatini tozalaydi.
function supplyClearAll() {
  document.querySelectorAll('[id^="sq-"]').forEach(i => i.value = 0);
  const n = document.getElementById('supply-note');
  if (n) n.value = '';
}

// Tanlangan mahsulotlar bilan ta'minot so'rovini yuboradi.
async function submitSupply() {
  const items = [];
  document.querySelectorAll('[id^="sq-"]').forEach(i => {
    const qty = parseInt(i.value) || 0;
    if (qty > 0) {
      items.push({ type: i.dataset.type, size: i.dataset.size, qty });
    }
  });
  if (!items.length) return toast('Kamida bitta materialga miqdor kiriting', 'error');

  const note = document.getElementById('supply-note').value.trim();
  try {
    const r = await api('/supply/requests', { method: 'POST', body: JSON.stringify({ items, note }) });
    toast(`✅ So'rov ${r.code} yuborildi (${items.length} tur, ${items.reduce((s, i) => s + i.qty, 0)} dona)`, 'success');
    renderPage();
  } catch (e) { toast(e.message, 'error'); }
}

// Ta'minot so'rovi tafsilotlari oynasi (ruxsatga qarab tasdiqlash/rad etish).
async function viewSupply(id) {
  try {
    const r = await api('/supply/requests/' + id);
    const u = state.user;
    const canCancel = ['operator', 'manager'].includes(u.role) && r.by_id === u.id
                     && !['Yo\'lda', 'Yetkazildi', 'Bekor qilindi'].includes(r.status);
    const canApprove = u.role === 'taminot' && r.status === 'Yuborildi';
    const canDeliver = u.role === 'taminot' && r.status === 'Qabul qilindi';

    const itemsHtml = r.items.map((it, i) => `
      <tr>
        <td>${esc(it.type)}</td>
        <td>${esc(it.size)}</td>
        <td style="text-align:center"><b>${it.qty}</b></td>
        <td style="text-align:center">
          ${canApprove
            ? `<input type="number" id="appr-${i}" value="${it.qty}" min="0" max="${it.qty}" style="width:70px;text-align:center">`
            : (it.qty_approved || it.qty_approved === 0 ? it.qty_approved : '—')}
        </td>
        <td style="text-align:center">${it.qty_delivered || '—'}</td>
      </tr>
    `).join('');

    const histHtml = (r.history || []).map(h => `
      <div style="padding:8px 12px;border-left:3px solid var(--brand);background:var(--bg3);margin-bottom:6px;border-radius:0 8px 8px 0">
        <div style="font-size:13px"><b>${esc(h.status)}</b> · ${esc(h.by)}</div>
        <div style="font-size:11px;color:var(--ink3)">${esc(h.time)}${h.note ? ' · ' + esc(h.note) : ''}</div>
      </div>
    `).join('');

    showModal(`
      <h3>${esc(r.code)} ${supplyBadge(r.status)}</h3>
      <div style="font-size:13px;color:var(--ink3);margin-bottom:12px">
        ${esc(r.by_name)} · ${esc(r.created)}${r.note ? ' · ' + esc(r.note) : ''}
      </div>

      <div style="max-height:300px;overflow-y:auto;border:1px solid var(--border);border-radius:10px;margin-bottom:14px">
        <table>
          <thead><tr><th>Material</th><th>O'lchami</th><th style="text-align:center">So'ralgan</th><th style="text-align:center">Tasdiq.</th><th style="text-align:center">Yetkaz.</th></tr></thead>
          <tbody>${itemsHtml}</tbody>
        </table>
      </div>

      ${canApprove ? `
        <div class="form-row">
          <label>Ta'minotchi izohi (ixtiyoriy)</label>
          <input id="supply-reason" placeholder="Masalan: Tez paket XL tugagan">
        </div>
      ` : ''}

      <div style="font-size:11px;text-transform:uppercase;color:var(--ink3);margin:16px 0 8px;letter-spacing:1px">Tarix</div>
      ${histHtml}

      <div class="modal-actions">
        <button class="btn btn-outline" onclick="closeModal()">Yopish</button>
        ${canCancel ? `<button class="btn btn-red" onclick="supplyStatus(${id}, 'Bekor qilindi')"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M6 6l12 12M18 6L6 18"/></svg> Bekor qilish</button>` : ''}
        ${canApprove ? `<button class="btn btn-primary" onclick="supplyApprove(${id}, ${r.items.length})"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/></svg> Qabul qilish</button>` : ''}
        ${canDeliver ? `<button class="btn btn-primary" onclick="supplyStatus(${id}, 'Yo\\'lda')"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg> Yo'lga chiqdi</button>` : ''}
        ${u.role === 'taminot' && r.status === "Yo'lda" ? `<button class="btn btn-green" onclick="supplyStatus(${id}, 'Yetkazildi')"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/></svg> Yetkazildi</button>` : ''}
      </div>
    `);
  } catch (e) { toast(e.message, 'error'); }
}

// Ta'minot so'rovi holatini o'zgartiradi.
async function supplyStatus(id, status) {
  const reason = (document.getElementById('supply-reason') || {}).value || '';
  try {
    await api('/supply/requests/' + id, { method: 'PUT', body: JSON.stringify({ status, note: reason }) });
    closeModal();
    toast('Holat: ' + status, 'success');
    renderPage();
  } catch (e) { toast(e.message, 'error'); }
}

// Ta'minot so'rovini tasdiqlaydi (har bir mahsulot uchun beriladigan soni bilan).
async function supplyApprove(id, nItems) {
  const approved = {};
  for (let i = 0; i < nItems; i++) {
    const inp = document.getElementById('appr-' + i);
    if (inp) approved[i] = parseInt(inp.value) || 0;
  }
  const reason = (document.getElementById('supply-reason') || {}).value || '';
  try {
    await api('/supply/requests/' + id, {
      method: 'PUT',
      body: JSON.stringify({ status: 'Qabul qilindi', approved, note: reason }),
    });
    closeModal();
    toast('✅ So\'rov qabul qilindi', 'success');
    renderPage();
  } catch (e) { toast(e.message, 'error'); }
}

// ============================================
// TA'MINOTCHI SAHIFALARI
// ============================================

// Ta'minotchi uchun kelgan so'rovlar sahifasi.
PAGES['supply-inbox'] = async () => {
  const list = await api('/supply/requests');
  const pending = list.filter(r => !['Yetkazildi', 'Bekor qilindi'].includes(r.status));

  const counts = {};
  list.forEach(r => counts[r.status] = (counts[r.status] || 0) + 1);

  const rows = pending.map(r => `
    <tr>
      <td class="mono">${esc(r.code)}</td>
      <td>${esc(r.by_name)}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(r.branch || '?')}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(r.created)}</td>
      <td><b>${r.items.length}</b> tur / <b>${r.items.reduce((s, i) => s + i.qty, 0)}</b> dona</td>
      <td>${supplyBadge(r.status)}</td>
      <td><button class="btn btn-sm btn-primary" onclick="viewSupply(${r.id})">Ochish →</button></td>
    </tr>
  `).join('');

  return `
    <div class="stats-row">
      <div class="stat"><div class="stat-top"><div class="stat-ic"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg></div></div><div class="val">${counts['Yuborildi'] || 0}</div><div class="lbl">Yangi so'rov</div></div>
      <div class="stat y"><div class="stat-top"><div class="stat-ic"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/></svg></div></div><div class="val">${counts['Qabul qilindi'] || 0}</div><div class="lbl">Qabul qilingan</div></div>
      <div class="stat p"><div class="stat-top"><div class="stat-ic"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg></div></div><div class="val">${counts["Yo'lda"] || 0}</div><div class="lbl">Yo'lda</div></div>
      <div class="stat g"><div class="stat-top"><div class="stat-ic"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg></div></div><div class="val">${counts['Yetkazildi'] || 0}</div><div class="lbl">Yetkazilgan (bugun)</div></div>
    </div>

    <div class="card">
      <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg> Kelgan so'rovlar (${pending.length})</h3>${searchInput('Kod, yuboruvchi yoki filial')}</div>
      ${statusChips(['Yuborildi', 'Qabul qilindi', "Yo'lda"])}
      <div class="card-body p0">
        <table>
          <thead><tr><th>Kod</th><th>Yuboruvchi</th><th>Filial</th><th>Sana</th><th>Miqdor</th><th>Holat</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="7" class="empty">Yangi so\'rov yo\'q</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;
};

// Ta'minot katalogi: mahsulotlarni tanlab so'rov yuborish.
PAGES['supply-catalog'] = async () => {
  const c = await api('/supply/catalog');
  const groups = c.catalog.map(g => `
    <div class="card">
      <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg> ${esc(g.type)}</h3><span style="font-size:12px;color:var(--ink3)">${g.sizes.length} ta o'lcham</span></div>
      <div class="card-body p0">
        <table>
          <thead><tr><th>O'lchami</th><th>Narxi</th></tr></thead>
          <tbody>${g.sizes.map(s => `
            <tr><td><b>${esc(s.size)}</b></td><td>${fmt(s.price)} so'm</td></tr>
          `).join('')}</tbody>
        </table>
      </div>
    </div>
  `).join('');
  return `
    <p style="color:var(--ink3);margin-bottom:14px;font-size:13px">
      Barcha qadoqlash materiallari ro'yxati va standart narxlari.
    </p>
    ${groups}
  `;
};

// Menejer uchun: faqat ko'rish (barcha so'rovlar + izohlar)
PAGES['supply-view'] = async () => {
  const list = await api('/supply/requests');
  const counts = {};
  list.forEach(r => counts[r.status] = (counts[r.status] || 0) + 1);

  const shortage = list.filter(r =>
    r.status === 'Yetkazildi' &&
    r.items.some(i => (i.qty_delivered || 0) < i.qty)
  );

  const shortageHtml = shortage.length ? `
    <div class="card">
      <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3l10 18H2L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/></svg> Qisman yetkazilgan so'rovlar (${shortage.length})</h3>${searchInput('Kod, yuboruvchi yoki material')}</div>
      <div class="card-body p0">
        <table>
          <thead><tr><th>Kod</th><th>Yuboruvchi</th><th>Filial</th><th>Qisqa materiallar</th><th>Ta'minotchi izohi</th><th></th></tr></thead>
          <tbody>${shortage.map(r => {
            const short = r.items.filter(i => (i.qty_delivered || 0) < i.qty)
              .map(i => `${esc(i.type)} ${esc(i.size)}: <b style="color:var(--red)">${i.qty_delivered || 0}</b>/${i.qty}`).join(', ');
            const lastNote = (r.history || []).reverse().find(h => h.note)?.note || '';
            return `
              <tr>
                <td class="mono">${esc(r.code)}</td>
                <td>${esc(r.by_name)}</td>
                <td style="font-size:12px;color:var(--ink3)">${esc(r.branch || '?')}</td>
                <td style="font-size:12px">${short}</td>
                <td style="font-size:12px;color:var(--ink2);font-style:italic">${esc(lastNote)}</td>
                <td><button class="btn btn-sm btn-outline" onclick="viewSupply(${r.id})">Ko'rish</button></td>
              </tr>
            `;
          }).join('')}</tbody>
        </table>
      </div>
    </div>
  ` : '';

  const rows = list.map(r => `
    <tr>
      <td class="mono">${esc(r.code)}</td>
      <td>${esc(r.by_name)}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(r.branch || '?')}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(r.created)}</td>
      <td>${r.items.length} tur / ${r.items.reduce((s, i) => s + i.qty, 0)} dona</td>
      <td>${supplyBadge(r.status)}</td>
      <td><button class="btn btn-sm btn-outline" onclick="viewSupply(${r.id})">Ko'rish</button></td>
    </tr>
  `).join('');

  return `
    <div class="note-warn">
      ℹ <b>Faqat ko'rish rejimi.</b> Menejer qadoqlash so'rovi yarata olmaydi — buni operator qiladi.
    </div>

    <div class="stats-row">
      <div class="stat"><div class="stat-top"><div class="stat-ic"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg></div></div><div class="val">${counts['Yuborildi'] || 0}</div><div class="lbl">Yangi</div></div>
      <div class="stat y"><div class="stat-top"><div class="stat-ic"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/></svg></div></div><div class="val">${counts['Qabul qilindi'] || 0}</div><div class="lbl">Qabul qilingan</div></div>
      <div class="stat p"><div class="stat-top"><div class="stat-ic"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg></div></div><div class="val">${counts["Yo'lda"] || 0}</div><div class="lbl">Yo'lda</div></div>
      <div class="stat g"><div class="stat-top"><div class="stat-ic"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg></div></div><div class="val">${counts['Yetkazildi'] || 0}</div><div class="lbl">Yetkazilgan</div></div>
    </div>

    ${shortageHtml}

    <div class="card">
      <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 15h7"/></svg> Barcha so'rovlar (${list.length})</h3>${searchInput('Kod, yuboruvchi yoki filial')}</div>
      ${statusChips(SUPPLY_STATUSES)}
      <div class="card-body p0">
        <table>
          <thead><tr><th>Kod</th><th>Yuboruvchi</th><th>Filial</th><th>Sana</th><th>Miqdor</th><th>Holat</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="7" class="empty">So\'rov yo\'q</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;
};

// Yakunlangan ta'minot so'rovlari tarixi.
PAGES['supply-history'] = async () => {
  const list = await api('/supply/requests');
  const done = list.filter(r => ['Yetkazildi', 'Bekor qilindi'].includes(r.status));
  const rows = done.map(r => `
    <tr>
      <td class="mono">${esc(r.code)}</td>
      <td>${esc(r.by_name)}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(r.branch || '?')}</td>
      <td style="font-size:12px;color:var(--ink3)">${esc(r.created)}</td>
      <td>${r.items.reduce((s, i) => s + (i.qty_delivered || 0), 0)} dona</td>
      <td>${supplyBadge(r.status)}</td>
      <td><button class="btn btn-sm btn-outline" onclick="viewSupply(${r.id})">Ko'rish</button></td>
    </tr>
  `).join('');
  return `
    <div class="card">
      <div class="card-head"><h3><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 15h7"/></svg> Tarix (${done.length})</h3>${searchInput('Kod, yuboruvchi yoki filial')}</div>
      ${statusChips(['Yetkazildi', 'Bekor qilindi'])}
      <div class="card-body p0">
        <table>
          <thead><tr><th>Kod</th><th>Yuboruvchi</th><th>Filial</th><th>Sana</th><th>Yetkazilgan</th><th>Holat</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="7" class="empty">Tarix bo\'sh</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;
};

window.supplyQty = supplyQty;
window.supplyClearAll = supplyClearAll;
window.submitSupply = submitSupply;
window.viewSupply = viewSupply;
window.supplyStatus = supplyStatus;
window.supplyApprove = supplyApprove;

// ======================================
// PUBLIC LANDING SAHIFA (login kerak emas)
// ======================================
function renderLanding() {
  const stars = Array(25).fill(0).map(() => {
    const x = Math.random() * 100, y = Math.random() * 100, d = Math.random() * 3;
    return `<div class="star" style="left:${x}%;top:${y}%;animation-delay:${d}s"></div>`;
  }).join('');

  document.getElementById('app').innerHTML = `
    <div class="landing">
      <div class="aurora">
        <div class="blob b1"></div>
        <div class="blob b2"></div>
        <div class="blob b3"></div>
      </div>
      <div class="grid-pattern"></div>
      <div class="stars">${stars}</div>

      <!-- Top nav -->
      <nav class="land-nav">
        <div class="land-logo">
          <div class="brand-logo" style="width:40px;height:40px;font-size:20px;margin:0"><svg class="ic" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 6l9 7 9-7"/></svg></div>
          <div>
            <div style="font-weight:800;font-size:18px">TezExpress</div>
            <div style="font-size:11px;color:rgba(255,255,255,0.5)">Pochta tizimi</div>
          </div>
        </div>
        <a href="#login" class="btn-login" style="width:auto;padding:10px 24px;margin:0">Kirish →</a>
      </nav>

      <!-- Hero -->
      <section class="land-hero">
        <h1 class="brand-title" style="text-align:center;margin:0 auto 20px;max-width:800px">Har bir jo'natma —<br><span>bir hikoya</span></h1>
        <p class="brand-sub" style="text-align:center;margin:0 auto 40px;max-width:600px">O'zbekiston bo'ylab eng ishonchli pochta xizmati. 14 viloyat, 50+ filial, 24/7 kuzatuv.</p>
        <div class="brand-stats" style="justify-content:center">
          <div class="brand-stat"><div class="v">1.2M+</div><div class="l">Jo'natmalar</div></div>
          <div class="brand-stat"><div class="v">98.7%</div><div class="l">Yetkazish</div></div>
          <div class="brand-stat"><div class="v">150+</div><div class="l">Kuryerlar</div></div>
        </div>
      </section>
    </div>
  `;
}

window.renderLanding = renderLanding;

// ================= Saralash markazlari =================
// Har bir markaz: manzil, ish vaqti, xizmat qiladigan viloyatlar va hozir shu yerda turgan jo'natmalar.
// Jo'natma bosilsa buyurtma oynasi ochiladi — u yerdan keyingi bosqich ("Filialga yetib keldi") qo'shiladi.
function hoursAgo(t) {
  const [d, tm] = String(t).split(' ');
  const ms = Date.now() - new Date(d + 'T' + (tm || '00:00') + ':00').getTime();
  const h = Math.floor(ms / 3600000);
  return h < 1 ? 'hozirgina' : h < 24 ? `${h} soat` : `${Math.floor(h / 24)} kun`;
}

PAGES.hubs = async () => {
  const hubs = await api('/hubs');
  state.orders = hubs.flatMap(h => h.here);   // viewOrder shu ro'yxatdan topadi
  const tot = hubs.reduce((a, h) => a + h.here_count, 0);
  const today = hubs.reduce((a, h) => a + h.today, 0);
  const week = hubs.reduce((a, h) => a + h.week, 0);
  const card = h => {
    const late = h.here.filter(o => (Date.now() - new Date(o.arrived.replace(' ', 'T') + ':00')) > 24 * 3600000).length;
    const rows = h.here.map(o => `
      <div class="hb-row" onclick="viewOrder(${o.id})">
        <div class="hb-r-main"><span class="mono">${esc(o.code)}</span><span class="hb-to">→ ${esc(o.receiver_region || '')}${o.receiver_district ? ', ' + esc(o.receiver_district) : ''}</span></div>
        <div class="hb-r-sub">${esc(o.receiver_name)} · ${esc(o.product || '')}${o.weight ? ' · ' + o.weight + ' kg' : ''}</div>
        <span class="hb-age${(Date.now() - new Date(o.arrived.replace(' ', 'T') + ':00')) > 24 * 3600000 ? ' late' : ''}">${hoursAgo(o.arrived)}</span>
      </div>`).join('');
    return `
    <div class="card hb-card">
      <div class="hb-head">
        <span class="hb-code">${esc(h.code)}</span>
        <div class="hb-title"><b>${esc(h.name)}</b><div class="hb-addr">${DI.map || ''} ${esc(h.address)}</div></div>
        <span class="badge ${h.hours === '24/7' ? 'green' : 'blue'}">${esc(h.hours)}</span>
      </div>
      <div class="hb-meta">
        <span>${esc(h.phone || '')}</span>
        <div class="hb-regs">${(h.regions || []).map(r => `<span class="hb-reg">${esc(r.replace(' viloyati', ''))}</span>`).join('')}</div>
      </div>
      <div class="hb-stats">
        <div><b>${h.here_count}</b><span>Hozir markazda</span></div>
        <div><b>${h.today}</b><span>Bugun o'tdi</span></div>
        <div><b>${h.week}</b><span>7 kunda</span></div>
        <div class="${late ? 'warn' : ''}"><b>${late}</b><span>1 kundan ortiq</span></div>
      </div>
      <div class="hb-list">${rows || '<div class="hb-empty">Hozir markazda jo\'natma yo\'q</div>'}</div>
    </div>`;
  };
  return `
    <div class="stats-row dash-stats">
      <div class="stat"><div class="stat-top"><div class="stat-ic">${SVG('<path d="M3 21V8l9-5 9 5v13"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/>')}</div></div><div class="val">${hubs.length}</div><div class="lbl">Saralash markazlari</div></div>
      <div class="stat y"><div class="stat-top"><div class="stat-ic">${DI.box || ''}</div></div><div class="val">${tot}</div><div class="lbl">Hozir markazlarda</div></div>
      <div class="stat g"><div class="stat-top"><div class="stat-ic">${DI.ok || ''}</div></div><div class="val">${today}</div><div class="lbl">Bugun saralandi</div></div>
      <div class="stat"><div class="stat-top"><div class="stat-ic">${DI.list || ''}</div></div><div class="val">${week}</div><div class="lbl">Oxirgi 7 kunda</div></div>
    </div>
    <div class="hb-grid" style="margin-top:16px">${hubs.map(card).join('')}</div>`;
};

// ================= Saralash xodimi paneli =================
// Saralash xodimi o'z markazida ishlaydi:
//   1) "Kelayotgan" — filialdan jo'natilgan, markazga hali yetib kelmagan jo'natmalar → "Qabul qilish"
//   2) "Markazda" — saralanayotgan jo'natmalar, viloyat bo'yicha guruhlangan → filialni tanlab "Jo'natish"
//   3) "Bugun jo'natilgan" — bugun markazdan filiallarga chiqib ketganlar
// Shtrix-kod maydoni: kodni skanerlash/yozish bilan qabul qilish yoki jo'natishga tez o'tish.
PAGES.sort = async () => {
  const d = await api('/sorter');
  state.sortData = d;
  state.orders = [...d.incoming, ...d.here, ...d.sent];   // viewOrder shu ro'yxatdan topadi
  const tab = state.sortTab || (d.incoming.length ? 'in' : 'here');
  const h = d.hub;
  const late = d.here.filter(o => Date.now() - new Date(o.arrived.replace(' ', 'T') + ':00') > 24 * 3600000).length;
  const brs = (await api('/dict').catch(() => state.dict || {})).branches || [];
  state.dict = state.dict || { branches: brs };

  const inRows = d.incoming.map(o => `
    <div class="so-row" id="so-${o.id}">
      <div class="so-main" onclick="viewOrder(${o.id})">
        <div class="so-l1"><span class="mono">${esc(o.code)}</span><span class="so-route">${esc((o.sender_branch || '').replace(/^\d+ - /, ''))} → ${esc(o.receiver_region || '')}</span></div>
        <div class="so-l2">${esc(o.product || '')}${o.weight ? ' · ' + o.weight + ' kg' : ''}${o.vehicle ? ' · ' + esc(o.vehicle) : ''} · jo'natilgan ${hoursAgo(o.sent_from)} oldin</div>
      </div>
      <button class="btn btn-primary btn-sm" onclick="sortAccept(${o.id}, this)">${DI.ok || ''} Qabul qilish</button>
    </div>`).join('');

  // Markazdagilar: qabul qiluvchi viloyati bo'yicha guruh
  const groups = {};
  d.here.forEach(o => (groups[o.receiver_region || '—'] = groups[o.receiver_region || '—'] || []).push(o));
  const hereHtml = Object.keys(groups).sort().map(reg => {
    const opts = brs.filter(b => b.active !== false && b.region === reg);
    const rows = groups[reg].map(o => {
      const sug = (o.suggest_branch || '').split(' ')[0];
      const old = Date.now() - new Date(o.arrived.replace(' ', 'T') + ':00') > 24 * 3600000;
      return `
      <div class="so-row" id="so-${o.id}">
        <div class="so-main" onclick="viewOrder(${o.id})">
          <div class="so-l1"><span class="mono">${esc(o.code)}</span><span class="so-route">${esc(o.receiver_district || o.receiver_region || '')}</span>
            <span class="hb-age${old ? ' late' : ''}" style="position:static;transform:none">${hoursAgo(o.arrived)}</span></div>
          <div class="so-l2">${esc(o.receiver_name)} · ${esc(o.product || '')}${o.weight ? ' · ' + o.weight + ' kg' : ''}</div>
        </div>
        <select class="so-sel" id="sd-${o.id}" onclick="event.stopPropagation()">
          ${(opts.length ? opts : brs).map(b => `<option value="${esc(b.code)}"${b.code === sug ? ' selected' : ''}>${esc(b.code)} - ${esc(b.name)}</option>`).join('')}
        </select>
        <button class="btn btn-green btn-sm" onclick="sortDispatch(${o.id}, this)">Jo'natish →</button>
      </div>`;
    }).join('');
    return `<div class="so-group">
      <div class="so-gh"><b>${esc(reg)}</b><span class="badge gray">${groups[reg].length}</span>
        <button class="btn btn-outline btn-sm" onclick="sortDispatchGroup(${JSON.stringify(groups[reg].map(o => o.id))}, this)">Guruhni jo'natish</button></div>
      ${rows}</div>`;
  }).join('');

  const sentRows = d.sent.map(o => `
    <div class="so-row" onclick="viewOrder(${o.id})" style="cursor:pointer">
      <div class="so-main">
        <div class="so-l1"><span class="mono">${esc(o.code)}</span><span class="so-route">→ ${esc(o.sent_to || '')}</span></div>
        <div class="so-l2">${esc(o.receiver_name)} · ${esc(o.receiver_region || '')}</div>
      </div>
      <span class="so-time">${esc((o.sent_at || '').slice(11))}</span>
    </div>`).join('');

  const empty = t => `<div class="hb-empty">${t}</div>`;
  return `
    <div class="card so-hero">
      <div class="hb-head">
        <span class="hb-code">${esc(h.code)}</span>
        <div class="hb-title"><b>${esc(h.name)}</b><div class="hb-addr">${DI.map || ''} ${esc(h.address || '')} · ${esc(h.phone || '')}</div></div>
        <span class="badge ${h.hours === '24/7' ? 'green' : 'blue'}">${esc(h.hours || '')}</span>
      </div>
      <div class="hb-regs" style="margin-top:10px">${(h.regions || []).map(r => `<span class="hb-reg">${esc(r)}</span>`).join('')}</div>
    </div>
    <div class="stats-row dash-stats" style="margin-top:16px">
      <div class="stat y"><div class="stat-top"><div class="stat-ic">${SVG('<rect x="3" y="7" width="13" height="8" rx="1.5"/><path d="M16 9h3l2 4"/><circle cx="7.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>')}</div></div><div class="val">${d.incoming.length}</div><div class="lbl">Kelayotgan</div></div>
      <div class="stat"><div class="stat-top"><div class="stat-ic">${DI.box || ''}</div></div><div class="val">${d.here.length}</div><div class="lbl">Markazda</div></div>
      <div class="stat g"><div class="stat-top"><div class="stat-ic">${DI.ok || ''}</div></div><div class="val">${d.accepted_today}</div><div class="lbl">Bugun qabul qilindi</div></div>
      <div class="stat"><div class="stat-top"><div class="stat-ic">${SVG('<path d="M14 14h7"/><path d="M18 11l3 3-3 3"/><path d="M3 21V8l9-5 9 5"/>')}</div></div><div class="val">${d.sent.length}</div><div class="lbl">Bugun jo'natildi</div></div>
      <div class="stat ${late ? 'r' : ''}"><div class="stat-top"><div class="stat-ic">${SVG('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>')}</div></div><div class="val">${late}</div><div class="lbl">1 kundan ortiq turibdi</div></div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="so-scan">
        ${SVG('<path d="M4 6v12M7 6v12M11 6v12M14 6v12M18 6v12M20 6v12"/>')}
        <input id="so-code" placeholder="Shtrix-kod yoki TEZ-kodni skanerlang / yozing va Enter bosing" onkeydown="if(event.key==='Enter')sortScan()">
        <button class="btn btn-primary" onclick="sortScan()">Topish</button>
      </div>
      <div class="so-tabs">
        <button class="${tab === 'in' ? 'on' : ''}" onclick="state.sortTab='in';renderPage()">Kelayotgan <span>${d.incoming.length}</span></button>
        <button class="${tab === 'here' ? 'on' : ''}" onclick="state.sortTab='here';renderPage()">Markazda <span>${d.here.length}</span></button>
        <button class="${tab === 'sent' ? 'on' : ''}" onclick="state.sortTab='sent';renderPage()">Bugun jo'natilgan <span>${d.sent.length}</span></button>
      </div>
      <div class="so-body">
        ${tab === 'in' && d.stale ? `<div class="so-stale">${SVG('<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>')} Yana <b>${d.stale} ta</b> jo'natma 3 kundan beri yo'lda, markazga yetib kelmagan — admin bilan tekshiring</div>` : ''}
        ${tab === 'in' ? (d.incoming.length ? `<div class="so-bulk"><span>Filiallardan markazga yo'lda: ${d.incoming.length} ta</span>
            <button class="btn btn-outline btn-sm" onclick="sortAcceptAll(this)">Hammasini qabul qilish</button></div>${inRows}` : empty("Hozir markazga kelayotgan jo'natma yo'q"))
        : tab === 'here' ? (hereHtml || empty("Markazda saralanadigan jo'natma yo'q"))
        : (sentRows || empty("Bugun hali jo'natilmagan"))}
      </div>
    </div>`;
};

// Jo'natmani markazga qabul qiladi ("Saralash markazida" bosqichi).
async function sortAccept(id, btn) {
  if (btn) btn.disabled = true;
  try {
    await api('/orders/' + id + '/track', { method: 'POST', body: JSON.stringify({ event: 'Saralash markazida' }) });
    toast('Markazga qabul qilindi', 'success');
    renderPage();
  } catch (e) { if (btn) btn.disabled = false; toast(e.message, 'error'); }
}

// Kelayotganlarning hammasini qabul qiladi.
async function sortAcceptAll(btn) {
  const ids = state.sortData.incoming.map(o => o.id);
  if (!confirm(`${ids.length} ta jo'natmani markazga qabul qilasizmi?`)) return;
  btn.disabled = true;
  let ok = 0;
  for (const id of ids) {
    try { await api('/orders/' + id + '/track', { method: 'POST', body: JSON.stringify({ event: 'Saralash markazida' }) }); ok++; } catch (e) { /* keyingisiga o'tamiz */ }
  }
  toast(`${ok} ta jo'natma qabul qilindi`, 'success');
  state.sortTab = 'here';
  renderPage();
}

// Jo'natmani tanlangan filialga jo'natadi ("Markazdan jo'natildi" bosqichi).
async function sortDispatch(id, btn, silent) {
  const branch = document.getElementById('sd-' + id)?.value;
  if (!branch) return toast('Filialni tanlang', 'error');
  if (btn) btn.disabled = true;
  try {
    await api('/orders/' + id + '/track', { method: 'POST', body: JSON.stringify({ event: "Markazdan jo'natildi", branch }) });
    if (!silent) { toast("Filialga jo'natildi", 'success'); renderPage(); }
    return true;
  } catch (e) { if (btn) btn.disabled = false; toast(e.message, 'error'); return false; }
}

// Bir viloyatga boradigan hamma jo'natmalarni (har biri o'z tanlangan filialiga) jo'natadi.
async function sortDispatchGroup(ids, btn) {
  if (!confirm(`${ids.length} ta jo'natmani filiallarga jo'natasizmi?`)) return;
  btn.disabled = true;
  let ok = 0;
  for (const id of ids) if (await sortDispatch(id, null, true)) ok++;
  toast(`${ok} ta jo'natma jo'natildi`, 'success');
  renderPage();
}

// Shtrix-kod / kod bo'yicha topadi: kelayotgan bo'lsa qabul qiladi, markazda bo'lsa o'sha qatorga olib boradi.
async function sortScan() {
  const raw = document.getElementById('so-code').value.trim().toUpperCase();
  if (!raw) return;
  const d = state.sortData;
  const m = o => o.code === raw || o.barcode === raw.replace(/\s/g, '') || o.code === 'TEZ-' + raw.padStart(5, '0');
  const inc = d.incoming.find(m), here = d.here.find(m), sent = d.sent.find(m);
  document.getElementById('so-code').value = '';
  if (inc) return sortAccept(inc.id);
  if (here) {
    state.sortTab = 'here';
    await renderPage();
    const row = document.getElementById('so-' + here.id);
    if (row) { row.scrollIntoView({ block: 'center' }); row.classList.add('so-hit'); document.getElementById('sd-' + here.id)?.focus(); }
    return toast(`${here.code} markazda — filialni tanlab jo'nating`, 'success');
  }
  if (sent) return toast(`${sent.code} bugun ${sent.sent_to} ga jo'natilgan`, 'success');
  toast("Bu jo'natma markazingiz ro'yxatida yo'q", 'error');
}
window.sortAccept = sortAccept;
window.sortAcceptAll = sortAcceptAll;
window.sortDispatch = sortDispatch;
window.sortDispatchGroup = sortDispatchGroup;
window.sortScan = sortScan;
