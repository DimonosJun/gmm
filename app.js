// Шаг 2. Компании, участники, доп. персоны, семьи.
// Данные хранятся в Google-таблице через Apps Script (одна ячейка A1 — вся база в JSON).

const bridge = window.vkBridge;
const API_URL = 'https://script.google.com/macros/s/AKfycbz9lnfF7rwCa2ApbIEyQXciery80wFQi28blFIJ8W1OevB0FBA-8JzBJC2_127aQ5toNw/exec';
const SECRET = 'posidelki-2026-secret';

const $ = (id) => document.getElementById(id);
const setStatus = (t) => { $('status').textContent = t; };

let me = { id: 0, first_name: 'Гость', last_name: '' };
let state = {};            // вся база как она есть в таблице
let currentCompanyId = null;
let editingMemberId = null;
let editingFamilyId = null;

// ---------- связь с базой ----------

async function apiGet() {
  const res = await fetch(API_URL + '?key=' + SECRET + '&_=' + Date.now());
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

// POST отправляем как text/plain — иначе браузер требует CORS-разрешение и запрос падает
async function apiSend(command) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ key: SECRET, command })
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const r = await res.json();
  if (r.error) throw new Error(r.error);
  return r;
}

const db = {
  set: (path, value) => apiSend({ op: 'set', path, value }),
  del: (path) => apiSend({ op: 'delete', path })
};

// после каждой записи перечитываем базу и перерисовываем
async function saveAndReload() {
  state = await apiGet();
  renderAll();
}

// ---------- утилиты ----------

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function genId(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function getCompany() { return (state.companies || {})[currentCompanyId]; }

function membersOf(company) { return Object.values(company.members || {}); }

function familyMembers(company, famId) {
  return membersOf(company).filter(m => m.familyId === famId);
}

function show(screen) {
  $('screen-companies').style.display = screen === 'companies' ? 'block' : 'none';
  $('screen-company').style.display = screen === 'company' ? 'block' : 'none';
  $('btn-back').style.display = screen === 'company' ? 'block' : 'none';
  $('h-title').textContent = screen === 'company' ? 'Компания' : 'Посиделки';
}

// ---------- старт ----------

;(async () => {
  try {
    await bridge.send('VKWebAppInit');
  } catch (e) {
    console.warn('VK Bridge init failed:', e);
  }

  try {
    const r = await bridge.send('VKWebAppGetUserInfo');
    if (r && r.id) me = r;
  } catch (e) {
    console.warn('VKWebAppGetUserInfo failed:', e);
  }

  $('my-avatar').textContent = (me.first_name || 'Г').charAt(0).toUpperCase();
  $('my-avatar').style.background = avatarColor(me.id || 'gost');
  $('my-name').textContent = (me.first_name + ' ' + (me.last_name || '')).trim() || 'Гость';
  $('my-id').textContent = 'VK id: ' + (me.id || '—');

  try {
    setStatus('Загружаю базу…');
    state = await apiGet();
    renderAll();
    setStatus('Готово.');
  } catch (e) {
    console.error(e);
    setStatus('Ошибка связи с базой: ' + e.message);
  }

  // кнопки списка компаний
  $('btn-new-company').addEventListener('click', () => {
    $('company-create').style.display = 'block';
    $('btn-new-company').style.display = 'none';
    $('new-company-name').focus();
  });
  $('btn-company-cancel').addEventListener('click', () => {
    $('company-create').style.display = 'none';
    $('btn-new-company').style.display = 'inline-block';
  });
  $('btn-company-save').addEventListener('click', createCompany);

  $('btn-back').addEventListener('click', () => {
    currentCompanyId = null;
    show('companies');
    renderAll();
  });

  // кнопки участников
  $('btn-add-member').addEventListener('click', () => openMemberForm(null));
  $('btn-member-cancel').addEventListener('click', () => { $('member-form').style.display = 'none'; });
  $('btn-member-save').addEventListener('click', saveMember);

  // кнопки семей
  $('btn-add-family').addEventListener('click', () => openFamilyForm(null));
  $('btn-family-cancel').addEventListener('click', () => { $('family-form').style.display = 'none'; });
  $('btn-family-save').addEventListener('click', saveFamily);
})();

// ---------- компании ----------

async function createCompany() {
  const name = $('new-company-name').value.trim();
  if (!name) { setStatus('Введите название компании.'); return; }
  const vis = document.querySelector('input[name="vis"]:checked').value;
  const id = genId('c');
  try {
    await db.set('companies/' + id, {
      id, name, visibility: vis,
      creatorVkId: me.id, creatorName: (me.first_name + ' ' + (me.last_name || '')).trim(),
      createdAt: Date.now(), members: {}, families: {}, events: {}
    });
    $('company-create').style.display = 'none';
    $('btn-new-company').style.display = 'inline-block';
    $('new-company-name').value = '';
    await saveAndReload();
    openCompany(id);
  } catch (e) { setStatus('Ошибка: ' + e.message); }
}

function canSee(c) {
  return c.visibility === 'open' || c.creatorVkId === me.id;
}

function renderCompanies() {
  const list = $('companies-list');
  const comps = Object.values(state.companies || {}).filter(canSee);
  if (!comps.length) {
    list.innerHTML = '<div class="muted">Пока пусто — создай первую компанию.</div>';
    return;
  }
  list.innerHTML = comps.map(c => {
    const n = Object.keys(c.members || {}).length;
    return '<div class="item" data-company="' + c.id + '">' +
      '<div><div class="item-title">' + esc(c.name) + '</div>' +
      '<div class="muted">' + n + ' уч. · ' + (c.visibility === 'open' ? 'открытая' : 'закрытая') +
      ' · создал: ' + esc(c.creatorName || '?') + '</div></div>' +
      '<span class="chev">›</span></div>';
  }).join('');
  list.querySelectorAll('.item').forEach(el =>
    el.addEventListener('click', () => openCompany(el.dataset.company)));
}

async function openCompany(id) {
  currentCompanyId = id;
  const c = getCompany();
  if (!c) { setStatus('Компания не найдена.'); return; }
  show('company');

  // авто-вступление: если меня ещё нет среди участников — добавляюсь
  const already = membersOf(c).some(m => m.vkId === me.id);
  if (me.id && !already) {
    try {
      await db.set('companies/' + id + '/members/' + genId('m'), {
        name: (me.first_name + ' ' + (me.last_name || '')).trim(),
        vkId: me.id, weight10: 10, familyId: null
      });
      state = await apiGet();
    } catch (e) { setStatus('Ошибка: ' + e.message); }
  }
  renderCompany();
}

function renderCompany() {
  const c = getCompany();
  if (!c) return;
  $('company-name').textContent = c.name;
  $('company-meta').textContent = (c.visibility === 'open' ? 'открытая' : 'закрытая') +
    ' · создал: ' + (c.creatorName || '?');

  renderMembers(c);
  renderFamilies(c);
  renderAllSelects(c);
}

// ---------- участники ----------

function renderMembers(c) {
  const list = $('members-list');
  const famName = (famId) => {
    const f = (c.families || {})[famId];
    return f ? f.name : null;
  };
  const rows = membersOf(c).map(m => {
    const fam = m.familyId ? famName(m.familyId) : null;
    const tags =
      (m.vkId ? '<span class="badge">VK</span>' : '<span class="badge">доп. персона</span>') +
      (fam ? '<span class="badge">' + esc(fam) + '</span>' : '');
    return '<div class="item">' +
      '<div><div class="item-title">' + esc(m.name) + ' <span class="muted">вес ' + (m.weight10 / 10) + '</span>' + tags + '</div></div>' +
      '<div><button class="mini-btn" data-edit-member="' + m.id + '">править</button>' +
      '<button class="mini-btn" data-del-member="' + m.id + '">удалить</button></div>' +
      '</div>';
  }).join('');
  list.innerHTML = rows || '<div class="muted">Участников пока нет.</div>';

  list.querySelectorAll('[data-edit-member]').forEach(b =>
    b.addEventListener('click', () => openMemberForm(b.dataset.editMember)));
  list.querySelectorAll('[data-del-member]').forEach(b =>
    b.addEventListener('click', () => deleteMember(b.dataset.delMember)));
}

function openMemberForm(memberId) {
  editingMemberId = memberId;
  const c = getCompany();
  const m = memberId ? (c.members || {})[memberId] : null;
  $('mf-name').value = m ? m.name : '';
  $('mf-weight').value = m ? (m.weight10 / 10) : 1;
  $('mf-vkid').value = m && m.vkId ? m.vkId : '';
  $('mf-family').value = m && m.familyId ? m.familyId : '';
  $('member-form').style.display = 'block';
}

async function saveMember() {
  const c = getCompany();
  const name = $('mf-name').value.trim();
  if (!name) { setStatus('Введите имя участника.'); return; }
  const weight10 = Math.round(parseFloat($('mf-weight').value || '1') * 10);
  const vkRaw = $('mf-vkid').value.trim();
  const familyId = $('mf-family').value || null;
  const obj = {
    name,
    weight10: isFinite(weight10) && weight10 > 0 ? weight10 : 10,
    vkId: vkRaw ? parseInt(vkRaw, 10) : null,
    familyId
  };
  try {
    const id = editingMemberId || genId('m');
    await db.set('companies/' + currentCompanyId + '/members/' + id, obj);
    $('member-form').style.display = 'none';
    await saveAndReload();
  } catch (e) { setStatus('Ошибка: ' + e.message); }
}

async function deleteMember(memberId) {
  const c = getCompany();
  const m = (c.members || {})[memberId];
  if (!m) return;
  if (!confirm('Удалить участника «' + m.name + '»?')) return;
  try {
    await db.del('companies/' + currentCompanyId + '/members/' + memberId);
    // если он был плательщиком семьи — снимаем с этой роли
    for (const f of Object.values(c.families || {})) {
      if (f.payerId === memberId) {
        await db.set('companies/' + currentCompanyId + '/families/' + f.id + '/payerId', null);
      }
    }
    await saveAndReload();
  } catch (e) { setStatus('Ошибка: ' + e.message); }
}

// ---------- семьи ----------

function renderFamilies(c) {
  const list = $('families-list');
  const fams = Object.values(c.families || {});
  if (!fams.length) {
    list.innerHTML = '<div class="muted">Семей пока нет. Сначала добавьте участников, потом семьи.</div>';
    return;
  }
  list.innerHTML = fams.map(f => {
    const mem = familyMembers(c, f.id);
    const payer = mem.find(m => m.id === f.payerId);
    return '<div class="item">' +
      '<div><div class="item-title">' + esc(f.name) + '</div>' +
      '<div class="muted">' + (mem.length ? mem.map(m => esc(m.name)).join(', ') : 'пусто') +
      ' · платит: ' + (payer ? esc(payer.name) : 'не выбран') + '</div></div>' +
      '<div><button class="mini-btn" data-edit-family="' + f.id + '">править</button>' +
      '<button class="mini-btn" data-del-family="' + f.id + '">удалить</button></div>' +
      '</div>';
  }).join('');

  list.querySelectorAll('[data-edit-family]').forEach(b =>
    b.addEventListener('click', () => openFamilyForm(b.dataset.editFamily)));
  list.querySelectorAll('[data-del-family]').forEach(b =>
    b.addEventListener('click', () => deleteFamily(b.dataset.delFamily)));
}

function openFamilyForm(familyId) {
  editingFamilyId = familyId;
  const c = getCompany();
  const f = familyId ? (c.families || {})[familyId] : null;
  $('ff-name').value = f ? f.name : '';
  renderFamilyCheckboxes(c, f ? f.id : null);
  fillFamilyPayerOptions(c, f ? f.payerId : null);
  $('family-form').style.display = 'block';
}

function renderFamilyCheckboxes(c, famId) {
  const box = $('ff-members');
  box.innerHTML = membersOf(c).map(m => {
    const checked = famId && m.familyId === famId ? 'checked' : '';
    return '<label class="muted"><input type="checkbox" class="ff-check" data-mid="' + m.id + '" ' + checked + '> ' +
      esc(m.name) + (m.vkId ? ' (VK)' : '') + '</label>';
  }).join('');
  box.querySelectorAll('.ff-check').forEach(cb =>
    cb.addEventListener('change', () => fillFamilyPayerOptions(c, null)));
}

function fillFamilyPayerOptions(c, selectedId) {
  const sel = $('ff-payer');
  const checked = Array.from(document.querySelectorAll('.ff-check:checked'))
    .map(cb => cb.dataset.mid);
  const mem = membersOf(c).filter(m => checked.includes(m.id));
  sel.innerHTML = '<option value="">— не выбран —</option>' +
    mem.map(m => '<option value="' + m.id + '"' + (m.id === selectedId ? ' selected' : '') + '>' +
      esc(m.name) + '</option>').join('');
}

async function saveFamily() {
  const c = getCompany();
  const name = $('ff-name').value.trim();
  if (!name) { setStatus('Введите название семьи.'); return; }
  const payerId = $('ff-payer').value || null;
  const checkedIds = Array.from(document.querySelectorAll('.ff-check:checked'))
    .map(cb => cb.dataset.mid);
  if (payerId && !checkedIds.includes(payerId)) {
    setStatus('Плательщик должен быть членом семьи — поставьте рядом с ним галочку.');
    return;
  }
  try {
    const id = editingFamilyId || genId('f');
    await db.set('companies/' + currentCompanyId + '/families/' + id, { id, name, payerId });
    // обновляем принадлежность к семье у всех участников
    for (const m of membersOf(c)) {
      const inThis = checkedIds.includes(m.id);
      const wasInThis = m.familyId === id;
      if (inThis && !wasInThis) {
        await db.set('companies/' + currentCompanyId + '/members/' + m.id + '/familyId', id);
      } else if (!inThis && wasInThis) {
        await db.set('companies/' + currentCompanyId + '/members/' + m.id + '/familyId', null);
      }
    }
    $('family-form').style.display = 'none';
    await saveAndReload();
  } catch (e) { setStatus('Ошибка: ' + e.message); }
}

async function deleteFamily(familyId) {
  const c = getCompany();
  const f = (c.families || {})[familyId];
  if (!f) return;
  if (!confirm('Удалить семью «' + f.name + '»? Участники останутся, но станут «без семьи».')) return;
  try {
    await db.del('companies/' + currentCompanyId + '/families/' + familyId);
    for (const m of familyMembers(c, familyId)) {
      await db.set('companies/' + currentCompanyId + '/members/' + m.id + '/familyId', null);
    }
    await saveAndReload();
  } catch (e) { setStatus('Ошибка: ' + e.message); }
}

// ---------- селекты на форме участника ----------

function renderAllSelects(c) {
  const famSel = $('mf-family');
  const cur = famSel.value;
  famSel.innerHTML = '<option value="">— без семьи —</option>' +
    Object.values(c.families || {}).map(f =>
      '<option value="' + f.id + '">' + esc(f.name) + '</option>').join('');
  famSel.value = cur;
}

// ---------- общая перерисовка ----------

function renderAll() {
  renderCompanies();
  if (currentCompanyId) renderCompany();
}

// ---------- утилита: цвет аватарки ----------

function avatarColor(seed) {
  const colors = ['#E04A4A','#E08A2B','#D9B433','#4BB36D','#3B9BD8','#8A6FD0','#D86FD0','#7A7A7A'];
  let h = 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return colors[Math.abs(h) % colors.length];
}
