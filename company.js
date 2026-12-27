'use strict';
/* Dolzhok — страница компании, cache-first v37: панели закрываются сразу, сохранения в фоне */

/* ===== Должок! — страница компании ===== */
const companyId = new URLSearchParams(location.search).get('id');
const state = { company: null, editP: null, editF: null, editName: false, payerPick: null };

function pName(id) {
  const p = (state.company && state.company.participants || []).find(x => x.id === id);
  return p ? p.name : '?';
}
// фото участника из данных компании (колонка photo листа Participants):
// доступно сразу, не дожидаясь ответа getAvatars
function pPhoto(id) {
  const p = (state.company && state.company.participants || []).find(x => x.id === id);
  return (p && p.photo) ? p.photo : '';
}

// выбор файла и загрузка аватарки (компания или участник)
function applyCompany(d) {
  if (d && d.participants) {
    state.company = d;
    cacheSet('company:' + companyId, d);
    renderCompany();
  }
}

/* прогрев: две последние встречи компании — в кэш, чтобы их открытие было мгновенным */
function warmEvents() {
  try {
    if (!(window.Cache && Cache.store) || !state.company) return;
    const list = state.company.events || state.company.eventList || [];
    if (!list.length) return;
    const ts = function (e) {
      const v = (e && (e.created || e.datetime || e.when || e.createdAt || e.date)) || '';
      const m = String(v).match(/^(\d{2})\.(\d{2})\.(\d{4})/);
      if (m) { const t = new Date(m[3] + '-' + m[2] + '-' + m[1]).getTime(); if (!isNaN(t)) return t; }
      const t2 = Date.parse(v);
      return isNaN(t2) ? 0 : t2;
    };
    const two = list.slice().sort(function (a, b) { return ts(b) - ts(a); }).slice(0, 2);
    console.log('dolzhok: прогрев встреч ' + two.map(function (e) { return e.id; }).join(', '));
    two.forEach(function (e) {
      if (!e || !e.id) return;
      const k = 'event:' + e.id;
      const cur = (window.cacheGet) ? cacheGet(k) : null;
      if (cur && window.cacheIsFresh && cacheIsFresh(cur)) return;
      api('getEvent', { eventId: e.id, companyId: companyId }).then(function (d) {
        if (d) Cache.store.set(k, d);
      }).catch(function () {});
    });
  } catch (err) {}
}

async function reload(force) {
  /* ↻ в шапке ставит метку принудительного обновления — тогда ходим в сеть, минуя кэш */
  if (!force && window.isForceRefresh && isForceRefresh()) force = true;
  const key = 'company:' + companyId;
  let entry = null;
  try { entry = (window.cacheGet) ? cacheGet(key) : null; } catch (e) {}
  if (entry && entry.v) {
    state.company = entry.v;
    renderCompany();
    console.log('dolzhok: компания — открыта из кэша (' + key + ')');
  } else {
    console.log('dolzhok: компания — кэша нет (' + key + '), грузим из таблицы');
  }
  if (!entry) setLoading(true);
  try {
    const d = await api('getCompany', { companyId: companyId });
    state.company = d;
    cacheSet(key, d);
    console.log('dolzhok: компания — данные сохранены в кэш');
    setMsg('');
    renderCompany();
  } catch (e) {
    if (entry) setMsg('Нет связи — показаны сохранённые данные');
    else setMsg('Ошибка: ' + e.message, true);
  } finally {
    setLoading(false);
    renderCompany();
  }
  warmEvents();
}

async function mutate(action, params, optimistic) {
  if (optimistic) optimistic();
  // правка сразу в кэше и на экране; сервер подтвердит в фоне
  try { cacheSet('company:' + companyId, state.company); } catch (err) {}
  renderCompany();
  try {
    const d = await api(action, params);
    applyCompany(d);
    setMsg('');
  } catch (e) {
    setMsg('Не сохранилось: ' + e.message, true);
    await reload(true);
  }
}

document.body.addEventListener('click', async function (e) {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.getAttribute('data-act');
  const id = el.getAttribute('data-id');
  const fid = el.getAttribute('data-fid');

  if (act === 'c-av') {
    state.editName = false;
    renderCompany();
    pickAndUpload('company', companyId);
    return;
  } else if (act === 'p-av') {
    state.editP = null;
    renderCompany();
    pickAndUpload('participant', id);
    return;
  }

  if (act === 'vk-add') {
    if (window.vkAddParticipant) window.vkAddParticipant(companyId, function () {
      reload(true);
      loadAvatars('').then(function () { renderCompany(); });
    });
    return;
  } else if (act === 'pick-payer') {
    const pk = state.payerPick;
    if (!pk) return;
    state.payerPick = null;
    if (pk.mode === 'rm') {
      await mutate('removeFamilyMember',
        { companyId: companyId, familyId: pk.familyId, participantId: pk.removedId, payerId: id },
        () => {
          const f = state.company.families.find(x => x.id === pk.familyId);
          if (f) { f.members = f.members.filter(m => m !== pk.removedId); f.payerId = id; }
        });
    } else if (pk.mode === 'del') {
      await mutate('deleteParticipant',
        { companyId: companyId, participantId: pk.removedId, payerId: id },
        () => {
          state.company.participants = state.company.participants.filter(p => p.id !== pk.removedId);
          state.company.families.forEach(f => {
            f.members = f.members.filter(m => m !== pk.removedId);
            if (f.payerId === pk.removedId) f.payerId = id;
          });
        });
    } else if (pk.mode === 'move') {
      await mutate('updateParticipant',
        { companyId: companyId, participantId: pk.removedId, name: pk.name, weight: pk.weight, familyId: pk.target, payerId: id },
        () => {
          const p = state.company.participants.find(x => x.id === pk.removedId);
          if (p) { p.name = pk.name; p.weight = Number(pk.weight) || 1; }
          state.company.families.forEach(f => {
            const had = f.members.indexOf(pk.removedId) !== -1;
            if (had && f.id !== pk.target) {
              f.members = f.members.filter(m => m !== pk.removedId);
              if (f.payerId === pk.removedId) f.payerId = id;
            }
            if (!had && f.id === pk.target) {
              f.members.push(pk.removedId);
              if (!f.payerId) f.payerId = pk.removedId;
            }
          });
        });
    }
    return;
  } else if (act === 'pick-cancel') {
    state.payerPick = null;
    renderCompany();
    return;
  }

  if (act === 'p-del') {
    if (!confirm('Удалить участника?')) return;
    const fam = state.company.families.find(f => f.payerId === id);
    if (fam && fam.members.filter(m => m !== id).length > 1) {
      state.payerPick = { familyId: fam.id, removedId: id, mode: 'del' };
      renderCompany();
      return;
    }
    await mutate('deleteParticipant', { companyId: companyId, participantId: id }, () => {
      state.company.participants = state.company.participants.filter(p => p.id !== id);
      state.company.families.forEach(f => {
        f.members = f.members.filter(m => m !== id);
        if (f.payerId === id) f.payerId = f.members[0] || '';
      });
    });
  } else if (act === 'p-edit') {
    state.editF = null;
    state.payerPick = null;
    state.editP = (state.editP === id) ? null : id;
    renderCompany();
  } else if (act === 'ep-save') {
    const name = $('ep-name').value.trim();
    if (!name) { setMsg('Имя не может быть пустым', true); return; }
    const weight = $('ep-weight').value;
    const target = $('ep-family').value;
    const oldFam = state.company.families.find(f => f.members.indexOf(id) !== -1);
    if (oldFam && oldFam.id !== target && oldFam.payerId === id &&
        oldFam.members.filter(m => m !== id).length > 1) {
      state.payerPick = { familyId: oldFam.id, removedId: id, mode: 'move', name: name, weight: weight, target: target };
      renderCompany();
      return;
    }
    state.editP = null;
    await mutate('updateParticipant', {
      companyId: companyId, participantId: id, name: name, weight: weight, familyId: target
    }, () => {
      const p = state.company.participants.find(x => x.id === id);
      if (p) { p.name = name; p.weight = Number(weight) || 1; }
      state.company.families.forEach(f => {
        const had = f.members.indexOf(id) !== -1;
        if (had && f.id !== target) {
          f.members = f.members.filter(m => m !== id);
          if (f.payerId === id) f.payerId = f.members[0] || '';
        }
        if (!had && f.id === target) {
          f.members.push(id);
          if (!f.payerId) f.payerId = id;
        }
      });
    });
  } else if (act === 'ep-cancel') {
    state.editP = null;
    renderCompany();
  } else if (act === 'f-edit') {
    state.editP = null;
    state.payerPick = null;
    state.editF = (state.editF === fid) ? null : fid;
    renderCompany();
  } else if (act === 'fe-save') {
    const name = $('fe-name').value.trim();
    if (!name) { setMsg('Введите название семьи', true); return; }
    const payer = $('fe-payer').value;
    state.editF = null;
    await mutate('renameFamily', { companyId: companyId, familyId: fid, name: name, payerId: payer }, () => {
      const f = state.company.families.find(x => x.id === fid);
      if (f) { f.name = name; f.payerId = payer; }
    });
  } else if (act === 'fe-cancel') {
    state.editF = null;
    renderCompany();
  } else if (act === 'f-del') {
    if (!confirm('Распустить семью?')) return;
    await mutate('dissolveFamily', { companyId: companyId, familyId: fid }, () => {
      state.company.families = state.company.families.filter(f => f.id !== fid);
    });
  } else if (act === 'rm-member') {
    const f = state.company.families.find(x => x.id === fid);
    if (f && f.payerId === id && f.members.filter(m => m !== id).length > 1) {
      state.payerPick = { familyId: fid, removedId: id, mode: 'rm' };
      renderCompany();
      return;
    }
    await mutate('removeFamilyMember', { companyId: companyId, familyId: fid, participantId: id }, () => {
      const ff = state.company.families.find(x => x.id === fid);
      if (ff) {
        ff.members = ff.members.filter(m => m !== id);
        if (ff.payerId === id) ff.payerId = ff.members[0] || '';
      }
    });
  } else if (act === 'cn-save') {
    const name = $('cn-name').value.trim();
    if (!name) { setMsg('Название не может быть пустым', true); return; }
    state.editName = false;
    await mutate('updateCompany', { companyId: companyId, name: name }, () => {
      state.company.name = name;
    });
  } else if (act === 'cn-cancel') {
    state.editName = false;
    renderCompany();
  }
});

$('rename-company').addEventListener('click', function () {
  state.editP = null;
  state.editF = null;
  state.payerPick = null;
  state.editName = !state.editName;
  renderCompany();
  if (state.editName) $('cn-name').focus();
});

$('delete-company').addEventListener('click', async function () {
  if (!confirm('Удалить компанию целиком? Участники, семьи и все мероприятия будут удалены безвозвратно.')) return;
  setLoading(true);
  try {
    await api('deleteCompany', { companyId: companyId });
    cacheDel('company:' + companyId);
    cacheDel('companies');
    location.href = './companies.html';
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
    setLoading(false);
  }
});

$('add-participant').addEventListener('click', async function () {
  const name = $('new-participant').value.trim();
  if (!name) return;
  $('new-participant').value = '';
  await mutate('addParticipant', { companyId: companyId, name: name }, () => {
    state.company.participants.push({ id: 'tmp' + Date.now(), name: name, weight: 1 });
  });
});

$('add-family').addEventListener('click', async function () {
  const name = $('new-family').value.trim();
  if (!name) return;
  $('new-family').value = '';
  await mutate('addFamily', { companyId: companyId, name: name }, () => {
    state.company.families.push({ id: 'tmp' + Date.now(), name: name, payerId: '', members: [] });
  });
});

$('create-event').addEventListener('click', async function () {
  const name = $('new-event').value.trim();
  if (!name) return;
  setLoading(true);
  try {
    const d = await api('createEvent', { companyId: companyId, name: name });
    if (d && d.id) {
      try { (window.cacheDel || function () {})('company:' + companyId); } catch (e) {}
      location.href = './event.html?companyId=' + encodeURIComponent(companyId) + '&id=' + encodeURIComponent(d.id);
      return;
    }
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
    setLoading(false);
  }
});

(async function () {
  await initPage();
  if (!companyId) { setMsg('Не указан id компании', true); return; }
  // внутри ВК: кнопка «Добавить из ВК» над строкой гостя
  if (window.VK_USER_ID && $('new-participant')) {
    const btnG = $('add-participant');
    if (btnG) btnG.textContent = 'Добавить гостя';
    const inp = $('new-participant');
    const vkBtn = document.createElement('button');
    vkBtn.setAttribute('data-act', 'vk-add');
    vkBtn.textContent = 'Добавить из ВК';
    const holder = inp.closest('.inline') || inp.closest('.frow') || inp;
    if (holder === inp) inp.parentNode.insertBefore(vkBtn, inp);
    else holder.parentNode.insertBefore(vkBtn, holder);
  }
  loadAvatars('').then(function () { renderCompany(); });
  await reload(false);
})();
window.avatarsChanged = function () { renderCompany(); };
