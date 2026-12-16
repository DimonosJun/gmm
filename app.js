const API_URL = 'https://script.google.com/macros/s/AKfycbzlUmNNurgnP3LPIG2P-XSW7fsL88CeYxow4U9GkKyXX-sJTl6MaV7usPyjWvGVDi2GYg/exec'; // https://script.google.com/macros/s/.../exec
const KEY = 'gimmemymoney_food';

const bridge = window.vkBridge;
const $ = (id) => document.getElementById(id);

const state = {
  companies: [],
  companyId: null, companyName: '',
  participants: [], events: [],
  eventId: null, eventName: '',
  event: null,
  user: null
};

function setMsg(t) { $('msg').textContent = t || ''; }

async function api(action, params = {}) {
  const q = new URLSearchParams(Object.assign({ key: KEY, action }, params));
  const res = await fetch(API_URL + '?' + q.toString(), { cache: 'no-store' });
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function withTimeout(p, ms) {
  return Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
}

function show(name) {
  $('back-btn').style.display = name === 'companies' ? 'none' : 'inline-block';
  ['companies', 'company', 'event'].forEach(s =>
    $('screen-' + s).style.display = (s === name) ? 'block' : 'none');
}

// ---------- Компании ----------
async function loadCompanies() {
  setMsg('');
  try {
    const d = await api('getCompanies');
    state.companies = d.companies || [];
  } catch (e) { setMsg('Ошибка: ' + e.message); }
  $('company-list').innerHTML = state.companies.length
    ? state.companies.map(c =>
        `<div class="row clickable" data-id="${c.id}" data-name="${esc(c.name)}"><b>${esc(c.name)}</b></div>`).join('')
    : '<div class="empty">Пока нет компаний — создайте первую!</div>';
  show('companies');
}

async function createCompany() {
  const name = $('new-company').value.trim();
  if (!name) return;
  try {
    await api('createCompany', { name, owner: state.user ? String(state.user.id) : '' });
    $('new-company').value = '';
    loadCompanies();
  } catch (e) { setMsg('Ошибка: ' + e.message); }
}

// ---------- Компания ----------
async function openCompany(id, name) {
  state.companyId = id; state.companyName = name;
  setMsg('');
  try {
    const [p, ev] = await Promise.all([
      api('getParticipants', { companyId: id }),
      api('getEvents', { companyId: id })
    ]);
    state.participants = p.participants || [];
    state.events = ev.events || [];
  } catch (e) { setMsg('Ошибка: ' + e.message); }
  $('company-title').textContent = name;
  renderParticipants();
  renderEvents();
  show('company');
}

function renderParticipants() {
  $('participant-list').innerHTML = state.participants.length
    ? state.participants.map(p =>
        `<div class="row">${esc(p.name)}${p.family ? `<span class="badge">${esc(p.family)}</span>` : ''}</div>`).join('')
    : '<div class="empty">Добавьте участников ниже</div>';
}

async function addParticipant() {
  const name = $('new-name').value.trim();
  const family = $('new-family').value.trim();
  if (!name) return;
  try {
    await api('addParticipant', { companyId: state.companyId, name: name, family: family });
    $('new-name').value = ''; $('new-family').value = '';
    const d = await api('getParticipants', { companyId: state.companyId });
    state.participants = d.participants || [];
    renderParticipants();
  } catch (e) { setMsg('Ошибка: ' + e.message); }
}

function renderEvents() {
  $('event-list').innerHTML = state.events.length
    ? state.events.map(ev =>
        `<div class="row clickable" data-id="${ev.id}" data-name="${esc(ev.name)}"><b>${esc(ev.name)}</b></div>`).join('')
    : '<div class="empty">Встреч ещё нет</div>';
}

async function createEvent() {
  const name = $('new-event').value.trim() || 'Встреча';
  try {
    const d = await api('createEvent', { companyId: state.companyId, name: name });
    $('new-event').value = '';
    openEvent(d.id, name);
  } catch (e) { setMsg('Ошибка: ' + e.message); }
}

// ---------- Встреча ----------
async function openEvent(id, name) {
  state.eventId = id; state.eventName = name;
  setMsg('');
  try {
    state.event = await api('getEvent', { companyId: state.companyId, eventId: id });
  } catch (e) { setMsg('Ошибка: ' + e.message); return; }
  $('event-title').textContent = name;
  renderEvent();
  show('event');
}

function markFor(pid) {
  return (state.event.marks || []).find(m => m.participantId === pid) || { attended: '', ate: '' };
}

function renderEvent() {
  const ev = state.event;
  $('mark-list').innerHTML = ev.participants.length
    ? ev.participants.map(p => {
        const m = markFor(p.id);
        return `<div class="row" style="display:flex;justify-content:space-between;align-items:center">
          <span>${esc(p.name)}${p.family ? `<span class="badge">${esc(p.family)}</span>` : ''}</span>
          <span>
            <button class="tog ${m.attended === 'да' ? 'on' : ''}" data-mark="attended" data-pid="${p.id}">был</button>
            <button class="tog ${m.ate === 'да' ? 'on' : ''}" data-mark="ate" data-pid="${p.id}">ел</button>
          </span>
        </div>`;
      }).join('')
    : '<div class="empty">Сначала добавьте участников в компании</div>';

  $('purchase-list').innerHTML = ev.purchases.length
    ? ev.purchases.map(pu => {
        const buyer = (ev.participants.find(x => x.id === pu.buyerId) || {}).name || '?';
        return `<div class="row">${esc(buyer)} заплатил(а) <b>${pu.amount} ₽</b>${pu.note ? ' — ' + esc(pu.note) : ''}</div>`;
      }).join('')
    : '<div class="empty">Покупок пока нет</div>';

  $('buyer').innerHTML = ev.participants.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  $('calc-result').innerHTML = '';
}

async function setMark(pid, field) {
  const m = markFor(pid);
  const val = m[field] === 'да' ? 'нет' : 'да';
  try {
    await api('setMark', { eventId: state.eventId, participantId: pid, field: field, value: val });
    m[field] = val;
    renderEvent();
  } catch (e) { setMsg('Ошибка: ' + e.message); }
}

async function addPurchase() {
  const buyerId = $('buyer').value;
  const amount = Number(($('amount').value || '').replace(',', '.'));
  const note = $('note').value.trim();
  if (!buyerId || !amount || amount <= 0) { setMsg('Выберите, кто купил, и укажите сумму'); return; }
  try {
    await api('addPurchase', { eventId: state.eventId, companyId: state.companyId, buyerId: buyerId, amount: amount, note: note });
    $('amount').value = ''; $('note').value = '';
    state.event = await api('getEvent', { companyId: state.companyId, eventId: state.eventId });
    renderEvent();
  } catch (e) { setMsg('Ошибка: ' + e.message); }
}

// ---------- Подсчёт ----------
function calc() {
  const ev = state.event;
  const total = (ev.purchases || []).reduce((s, p) => s + Number(p.amount || 0), 0);
  const ate = ev.participants.filter(p => markFor(p.id).ate === 'да');
  const share = ate.length ? Math.ceil(total / ate.length / 50) * 50 : 0;
  const paid = {};
  (ev.purchases || []).forEach(p => { paid[p.buyerId] = (paid[p.buyerId] || 0) + Number(p.amount || 0); });

  const rows = ev.participants.map(p => {
    const sh = markFor(p.id).ate === 'да' ? share : 0;
    return { name: p.name, family: p.family, paid: paid[p.id] || 0, share: sh,
             net: Math.round(((paid[p.id] || 0) - sh) * 100) / 100 };
  }).sort((a, b) => b.net - a.net);

  let html = `<div><b>Потрачено:</b> ${total} ₽ · <b>Едят:</b> ${ate.length} чел. · <b>С каждого:</b> ${share} ₽</div>`;
  html += rows.map(r => {
    const cls = r.net > 0 ? 'net-pos' : (r.net < 0 ? 'net-neg' : '');
    const word = r.net > 0 ? 'получить' : (r.net < 0 ? 'доплатить' : '—');
    return `<div class="row">${esc(r.name)}${r.family ? `<span class="badge">${esc(r.family)}</span>` : ''} — заплатил(а) ${r.paid} ₽ → <b class="${cls}">${r.net > 0 ? '+' : ''}${r.net} ₽ ${word}</b></div>`;
  }).join('');
  if (!ate.length) html += '<div class="muted">Отметьте, кто ел — иначе делить не на кого :)</div>';
  $('calc-result').innerHTML = html;
}

// ---------- Обработчики ----------
$('company-list').addEventListener('click', e => {
  const el = e.target.closest('[data-id]');
  if (el) openCompany(el.dataset.id, el.dataset.name);
});
$('event-list').addEventListener('click', e => {
  const el = e.target.closest('[data-id]');
  if (el) openEvent(el.dataset.id, el.dataset.name);
});
$('mark-list').addEventListener('click', e => {
  const el = e.target.closest('[data-mark]');
  if (el) setMark(el.dataset.pid, el.dataset.mark);
});
$('create-company').addEventListener('click', createCompany);
$('add-participant').addEventListener('click', addParticipant);
$('create-event').addEventListener('click', createEvent);
$('add-purchase').addEventListener('click', addPurchase);
$('calc-btn').addEventListener('click', calc);
$('back-btn').addEventListener('click', () => {
  if ($('screen-event').style.display === 'block') openCompany(state.companyId, state.companyName);
  else loadCompanies();
});

// ---------- Старт ----------
(async () => {
  if (bridge) {
    try { await bridge.send('VKWebAppInit'); } catch (e) { /* вне ВК это норма */ }
    try { state.user = await withTimeout(bridge.send('VKWebAppGetUserInfo'), 3000); } catch (e) { /* не критично */ }
  }
  loadCompanies();
})();
