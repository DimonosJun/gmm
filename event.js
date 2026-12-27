'use strict';

/* ===== Должок! — страница встречи ===== */
console.log('dolzhok: event — cache-first активен (v40), сохранения в фоне');
const params = new URLSearchParams(location.search);
const companyId = params.get('companyId');
const eventId = params.get('id');
const state = { ev: null, editA: null, editD: null, editName: false, payerPick: null, merge: null, puEdit: null };

function pickEventAvatar() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.onchange = function () {
    const f = inp.files && inp.files[0];
    if (!f) return;
    uploadAvatar('event', eventId, f, companyId, function () {
      render();
    });
  };
  inp.click();
}

let ready = false;
function unblock() {
  if (ready) return;
  ready = true;
  try {
    const b = $('boot');
    if (b) b.style.display = 'none';
    const m = $('main');
    if (m) m.style.display = 'block';
  } catch (e) {}
}

function cName(pid) {
  if (!state.ev) return '?';
  const p = state.ev.company.participants.find(x => x.id === pid);
  return p ? p.name : '?';
}
// фото участника из данных компании, которые уже пришли вместе с событием
function pPhoto(pid) {
  if (!state.ev) return '';
  const p = state.ev.company.participants.find(x => x.id === pid);
  return (p && p.photo) ? p.photo : '';
}

function aName(epId) {
  if (!state.ev) return '?';
  const a = state.ev.attendees.find(x => x.epId === epId);
  return a ? a.name : '?';
}

function famName(fid) {
  if (!state.ev || !fid) return '';
  const c = state.ev.company;
  const f = c.families.find(x => String(x.id) === String(fid));
  if (f) return f.name;
  const k = state.ev.known.find(x => String(x.familyId) === String(fid) && x.familyName);
  if (k) return k.familyName;
  const a = state.ev.attendees.find(x => String(x.familyId) === String(fid) && x.familyName);
  return a ? a.familyName : '';
}

// сохранённые локальные правки участника (из прошлого присутствия во встрече)
function rememberedInfo(pid) {
  const k = state.ev.known.find(x => x.participantId === pid && !x.active);
  return k || null;
}

// эффективные атрибуты доступного участника: сохранённые, иначе из компании
function localInfo(pid) {
  const k = rememberedInfo(pid);
  if (k) return { familyId: k.familyId, familyName: k.familyName, weight: k.weight, remembered: true };
  const p = state.ev.company.participants.find(x => x.id === pid);
  const fam = state.ev.company.families.find(f => f.members.indexOf(pid) !== -1);
  return {
    familyId: fam ? fam.id : '',
    familyName: fam ? fam.name : '',
    weight: p ? p.weight : 1,
    remembered: false
  };
}

function computeAvailable() {
  const c = state.ev.company;
  const present = state.ev.attendees.map(a => a.participantId);
  const avail = c.participants.filter(p => present.indexOf(p.id) === -1).map(p => p.id);
  const eff = {};
  avail.forEach(pid => { eff[pid] = localInfo(pid); });
  const groups = [];
  // реальные семьи компании — по алфавиту
  c.families.slice().sort((a, b) => a.name.localeCompare(b.name, 'ru')).forEach(f => {
    const members = avail.filter(pid => String(eff[pid].familyId) === String(f.id));
    if (members.length) groups.push({ id: f.id, name: f.name, ghost: false, members: members });
  });
  // «призрачные» семьи из прошлых составов встречи
  const ghostIds = [];
  avail.forEach(pid => {
    const fid = eff[pid].familyId;
    if (fid && ghostIds.indexOf(fid) === -1 &&
        !c.families.some(f => String(f.id) === String(fid))) ghostIds.push(fid);
  });
  ghostIds.sort((a, b) => famName(a).localeCompare(famName(b), 'ru')).forEach(fid => {
    const members = avail.filter(pid => String(eff[pid].familyId) === String(fid));
    if (members.length) groups.push({ id: fid, name: famName(fid) || 'Семья', ghost: true, members: members });
  });
  const loose = avail.filter(pid => !eff[pid].familyId);
  return { avail: avail, eff: eff, groups: groups, loose: loose };
}

// группы «Участвовали»: по семьям снимка + «Отдельно» в конце
function attendeeGroups() {
  const byFid = {};
  const famOrder = [];
  state.ev.attendees.forEach(a => {
    const fid = a.familyId ? String(a.familyId) : '';
    if (!byFid[fid]) {
      byFid[fid] = { id: fid, name: '', members: [] };
      famOrder.push(fid);
    }
    byFid[fid].members.push(a);
  });
  const famGroups = [];
  let loose = null;
  famOrder.forEach(fid => {
    const g = byFid[fid];
    if (fid) {
      g.name = famName(fid) || g.members[0].familyName || 'Семья';
      famGroups.push(g);
    } else {
      g.name = 'Отдельно';
      loose = g;
    }
  });
  famGroups.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const out = famGroups.slice();
  if (loose) out.push(loose);
  return out;
}

function render() {
  if (!state.ev) return;
  if (!state.ev.company || !state.ev.attendees) return;
  const editable = !state.ev.frozen;

  $('ename').textContent = state.ev.name || 'Мероприятие';
    const ename = $('ename');
  if (ename && !$('e-avatar')) {
    const sp = document.createElement('span');
    sp.id = 'e-avatar';
    sp.title = 'Загрузить аватарку';
    ename.parentNode.insertBefore(sp, ename);
  }
  const eav = $('e-avatar');
  if (eav) {
    eav.setAttribute('data-act', 'e-av');
    eav.innerHTML = avatarHtml(avFor('event', eventId), state.ev.name || 'Мероприятие', 'lg');
  }

  $('back-link').href = './company.html?id=' + encodeURIComponent(companyId);
  $('name-editor').innerHTML = (editable && state.editName)
    ? '<div class="subcard">' +
        '<div class="frow"><label>Название</label>' +
          '<input id="en-name" value="' + esc(state.ev.name) + '"></div>' +
        '<div class="inline">' +
          '<button data-act="en-save">Сохранить</button>' +
          '<button data-act="en-cancel" class="ghost">Отмена</button>' +
        '</div></div>'
    : '';

  // --- Участвовали: два уровня ---
  const at = state.ev.attendees;
  $('a-count').textContent = '(' + at.length + ')';
  let aHtml = '';
  if (at.length) {
    attendeeGroups().forEach(g => {
      const isReal = state.ev.company.families.some(f => String(f.id) === String(g.id));
      // «＋» у семьи: добавить ещё не пришедших её членов из компании
      let addRest = '';
      if (editable && g.id && isReal) {
        const present = at.map(a => a.participantId);
        const f = state.ev.company.families.find(x => String(x.id) === String(g.id));
        const remaining = f.members.filter(pid => present.indexOf(pid) === -1);
        if (remaining.length) {
          addRest = '<button class="icon-btn" data-act="add-rest" data-fid="' + esc(g.id) +
            '" title="Добавить остальных из этой семьи">＋</button>';
        }
      }
      aHtml += '<div class="fam-head">' +
          '<span class="row-title">👨‍👩‍👧 ' + esc(g.name) + '</span>' + addRest +
          (editable ? '<button class="icon-btn" data-act="a-del-family" data-fid="' + esc(g.id) +
            '" title="Убрать всю семью из встречи">✕</button>' : '') +
        '</div>';
      aHtml += g.members.map(a => {
        let html = '<div class="row indent">' +
          '<span class="row-title av-wrap">' +
            avatarHtml(avFor('participant', a.participantId) || pPhoto(a.participantId), a.name, 'md') +
            '<span>' + esc(a.name) +
              (a.isPayer ? ' <span class="badge">👑</span>' : '') +
              (Number(a.weight) !== 1 ? ' <span class="muted">вес ' + a.weight + '</span>' : '') +
            '</span>' +
          '</span>' +
          (editable && a.familyId && !a.isPayer
            ? '<button class="icon-btn" data-act="a-payer" data-ep="' + esc(a.epId) + '" title="Сделать плательщиком семьи">👑</button>'
            : '') +
          (editable ? '<button class="icon-btn" data-act="a-edit" data-ep="' + esc(a.epId) + '" title="Редактировать">✎</button>' : '') +
          (editable ? '<button class="icon-btn" data-act="a-del" data-ep="' + esc(a.epId) + '" title="Убрать из встречи">✕</button>' : '') +
        '</div>';
        if (editable && state.editA === a.epId) html += aEditor(a);
        return html;
      }).join('');
    });
  } else {
    aHtml = '<div class="empty">Пока никто не участвует — добавьте из «Доступных».</div>';
  }
  $('attendees').innerHTML = aHtml;

  // панель передачи короны при удалении плательщика
  const pk = state.payerPick;
  $('pick-area').innerHTML = pk
    ? '<div class="subcard warn">' +
        '<div class="muted">«' + esc(aName(pk.removedEpId)) + '» был плательщиком. Кого назначить вместо него?</div>' +
        '<div class="chips">' +
          state.ev.attendees
            .filter(a => String(a.familyId) === String(pk.familyId) && a.epId !== pk.removedEpId)
            .map(a => '<button class="chip chip-btn" data-act="pick-payer" data-ep="' + esc(a.epId) + '">👑 ' + esc(a.name) + '</button>').join('') +
          '<button class="chip chip-btn ghost-chip" data-act="pick-cancel">Отмена</button>' +
        '</div></div>'
    : '';

  // --- Доступные ---
  const av = computeAvailable();
  $('d-count').textContent = '(' + av.avail.length + ')';
  let html = '';
  html += av.groups.map(g =>
    '<div class="fam-head">' +
      '<span class="row-title">👨‍👩‍👧 ' + esc(g.name) + (g.ghost ? ' <span class="muted">(состав встречи)</span>' : '') + '</span>' +
      (editable ? '<button class="icon-btn" data-act="add-family" data-fid="' + esc(g.id) + '" title="Добавить всю семью">＋</button>' : '') +
    '</div>' +
    g.members.map(pid =>
      '<div class="row indent">' +
                '<span class="row-title av-wrap">' + avatarHtml(avFor('participant', pid) || pPhoto(pid), cName(pid), 'md') +
          '<span>' + esc(cName(pid)) +
            (Number(av.eff[pid].weight) !== 1 ? ' <span class="muted">вес ' + av.eff[pid].weight + '</span>' : '') +
          '</span>' +
        '</span>' +
          (Number(av.eff[pid].weight) !== 1 ? ' <span class="muted">вес ' + av.eff[pid].weight + '</span>' : '') +
        '</span>' +
        (editable ? '<button class="icon-btn" data-act="d-edit" data-id="' + esc(pid) + '" title="Редактировать">✎</button>' : '') +
        (editable ? '<button class="icon-btn" data-act="add-one" data-id="' + esc(pid) + '" title="Добавить отдельно">＋</button>' : '') +
      '</div>' +
      (editable && state.editD === pid ? dEditor(pid, av.eff[pid]) : '')
    ).join('')
  ).join('');
  if (av.loose.length) {
    html += '<div class="fam-head"><span class="row-title">Без семьи</span></div>' +
      av.loose.map(pid =>
        '<div class="row indent">' +
                  '<span class="row-title av-wrap">' + avatarHtml(avFor('participant', pid) || pPhoto(pid), cName(pid), 'md') +
          '<span>' + esc(cName(pid)) +
            (Number(av.eff[pid].weight) !== 1 ? ' <span class="muted">вес ' + av.eff[pid].weight + '</span>' : '') +
          '</span>' +
        '</span>' +
            (Number(av.eff[pid].weight) !== 1 ? ' <span class="muted">вес ' + av.eff[pid].weight + '</span>' : '') +
          '</span>' +
          (editable ? '<button class="icon-btn" data-act="d-edit" data-id="' + esc(pid) + '" title="Редактировать">✎</button>' : '') +
          (editable ? '<button class="icon-btn" data-act="add-one" data-id="' + esc(pid) + '" title="Добавить отдельно">＋</button>' : '') +
        '</div>' +
        (editable && state.editD === pid ? dEditor(pid, av.eff[pid]) : '')
      ).join('');
  }
  $('available').innerHTML = html || '<div class="empty">Все уже во встрече. Нажмите «Обновить», чтобы подтянуть новых из компании.</div>';

  // панель «Иван уже добавлен отдельно»
  const m = state.merge;
  $('merge-area').innerHTML = m
    ? '<div class="subcard warn">' +
        '<div class="muted">Некоторые из «' + esc(m.fname) + '» уже во встрече отдельно. Что с ними сделать?</div>' +
        m.overlaps.map(a =>
          '<div class="row">' +
            '<span class="row-title">' + esc(a.name) + '</span>' +
            '<button class="chip chip-btn" data-act="m-in" data-ep="' + esc(a.epId) + '">В семью</button>' +
            '<button class="chip chip-btn ghost-chip" data-act="m-out" data-ep="' + esc(a.epId) + '">Отдельно</button>' +
          '</div>'
        ).join('') + '</div>'
    : '';

  // --- Покупки ---
  const pus = state.ev.purchases || [];
  $('pu-count').textContent = '(' + pus.length + ')';
  $('purchases').innerHTML = pus.length
    ? pus.map(p => {
        const notEaten = (p.notAte || []).filter(pid =>
          state.ev.attendees.some(a => a.participantId === pid)).length;
        return '<div class="row">' +
                    '<span class="row-title">' + esc(p.note || 'Без названия') +
            ' <span class="muted av-wrap"><span class="av-tip" title="Купил: ' + esc(p.buyerName || '?') + '">' +
            avatarHtml(avFor('participant', p.buyerId) || pPhoto(p.buyerId), p.buyerName || '?', 'sm') +
            '</span></span>' +
            (notEaten ? ' <span class="chip-sm">не ели: ' + notEaten + '</span>' : '') +
          '</span>' +
          '<span class="pu-amount">' + p.amount.toLocaleString('ru-RU') + ' ₽</span>' +
          (editable ? '<button class="icon-btn" data-act="pu-edit" data-id="' + esc(p.id) + '" title="Редактировать">✎</button>' : '') +
          (editable ? '<button class="icon-btn" data-act="pu-del" data-id="' + esc(p.id) + '" title="Удалить покупку">🗑</button>' : '') +
        '</div>';
      }).join('')
    : '<div class="empty">Покупок пока нет.</div>';
  $('pu-editor-area').innerHTML = (editable && state.puEdit)
    ? puEditor(state.puEdit === 'new' ? null : pus.find(p => p.id === state.puEdit))
    : '';

  // --- Расчёт ---
  renderCalc();

  // --- Фиксация ---
  updateFreezeUI();
}

async function call(action, params) {
  try {
    const d = await api(action, params);
    if (d && d.company) {
      state.ev = d;
      Cache.store.set('event:' + eventId, d);
    } else if (d && d.purchases && state.ev) {
      state.ev.purchases = d.purchases;
      Cache.store.set('event:' + eventId, state.ev);
    }
    setMsg('');
    return d;
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
    await reload(true); // откат оптимистичных правок к честному состоянию
    return null;
  } finally {
    render();
  }
}

async function reload(force) {
  /* ↻ в шапке ставит метку принудительного обновления — тогда ходим в сеть, минуя кэш */
  if (!force && window.isForceRefresh && isForceRefresh()) force = true;
  const key = 'event:' + eventId;
  let entry = null;
  try { entry = (window.cacheGet) ? cacheGet(key) : null; } catch (e) {}
  const cached = entry ? entry.v : ((window.Cache && Cache.store) ? Cache.store.peek(key) : null);
  // старый формат кэша (без company/attendees) не применяем
  if (cached && cached.company && cached.attendees) {
    state.ev = cached;
    render();
    unblock(); /* встреча видна до ответа сети */
    setLoading(false);
  }
  if (!force && cached && cached.company && cached.attendees && entry &&
      (window.cacheIsFresh ? cacheIsFresh(entry) : (entry.t && (Date.now() - entry.t < 300000)))) return;
  setLoading(true);
  try {
    const d = await api('getEvent', { eventId: eventId, companyId: companyId });
    state.ev = d;
    Cache.store.set(key, d);
    setMsg('');
  } catch (e) {
    if (cached && cached.company && cached.attendees) setMsg('Нет связи — показаны сохранённые данные');
    else setMsg('Ошибка: ' + e.message, true);
  } finally {
    setLoading(false);
    unblock();
    render();
  }
}

// мгновенно вставить людей во встречу; сервер подтвердит или откатим
function optimisticAdd(items) {
  items.forEach(it => {
    state.ev.attendees.push({
      epId: 'tmp' + Math.random().toString(36).slice(2),
      participantId: it.participantId,
      name: it.name,
      familyId: it.familyId || '',
      familyName: it.familyName || '',
      weight: Number(it.weight) || 1,
      isPayer: false,
      active: true
    });
  });
  render();
}

document.body.addEventListener('click', async function (e) {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.getAttribute('data-act');
  const id = el.getAttribute('data-id');
  const ep = el.getAttribute('data-ep');
  if (act === 'e-av') { pickEventAvatar(); return; }


  // при фиксации правки недоступны
  const frozen = state.ev && state.ev.frozen;
  if (frozen && ['add-family', 'add-rest', 'add-one', 'd-edit', 'dv-save', 'dv-cancel', 'm-in', 'm-out',
    'pick-payer', 'pick-cancel', 'a-del', 'a-del-family', 'a-edit', 'ev-save', 'ev-cancel', 'a-payer',
    'pu-add', 'pu-edit', 'pu-del', 'pu-save', 'en-save'].indexOf(act) !== -1) return;
  if (act === 't-paid') {
    if (!state.ev.paid) state.ev.paid = {};
    const k = el.getAttribute('data-from') + '>' + el.getAttribute('data-to');
    state.ev.paid[k] = e.target.checked;
    renderCalc();
    // вызываем без оптимистичного render — уже отрисовали выше
    api('setTransferPaid', {
      eventId: eventId, companyId: companyId,
      from: el.getAttribute('data-from'), to: el.getAttribute('data-to'),
      paid: e.target.checked ? 'да' : '', sig: state.ev.paidSig
    }).then(function (d) {
      if (d && d.company) { state.ev = d; Cache.store.set('event:' + eventId, d); }
      setMsg('');
    }).catch(function (err) {
      setMsg('Ошибка: ' + err.message, true);
    });
    return;
  }

  if (act === 'add-family') {
    const av = computeAvailable();
    const g = av.groups.find(x => String(x.id) === el.getAttribute('data-fid'));
    if (!g) return;
    const c = state.ev.company;
    const overlaps = state.ev.attendees.filter(a => {
      const f = c.families.find(x => x.members.indexOf(a.participantId) !== -1);
      return f && String(f.id) === String(g.id) && String(a.familyId) !== String(g.id);
    });
    const items = g.members.map(pid => ({
      participantId: pid,
      name: cName(pid),
      familyId: g.id,
      familyName: famName(g.id),
      weight: av.eff[pid].weight
    }));
    if (overlaps.length) {
      state.merge = { fid: g.id, fname: famName(g.id), items: items, overlaps: overlaps.map(a => ({ epId: a.epId, name: a.name })) };
      render();
      return;
    }
    optimisticAdd(items);
    call('addEventMembers', { eventId: eventId, companyId: companyId, items: JSON.stringify(items) });
    return;
  }
  if (act === 'add-rest') {
    const fid = el.getAttribute('data-fid');
    const f = state.ev.company.families.find(x => String(x.id) === String(fid));
    if (!f) return;
    const present = state.ev.attendees.map(a => a.participantId);
    const items = f.members.filter(pid => present.indexOf(pid) === -1).map(pid => {
      const eff = localInfo(pid);
      return {
        participantId: pid,
        name: cName(pid),
        familyId: fid,
        familyName: famName(fid) || f.name,
        weight: eff.weight
      };
    });
    if (!items.length) return;
    optimisticAdd(items);
    call('addEventMembers', { eventId: eventId, companyId: companyId, items: JSON.stringify(items) });
    return;
  }
  if (act === 'add-one') {
    const rem = rememberedInfo(id);
    const eff = localInfo(id);
    const item = {
      participantId: id,
      name: cName(id),
      familyId: rem ? rem.familyId : '',
      familyName: rem ? rem.familyName : '',
      weight: eff.weight
    };
    optimisticAdd([item]);
    call('addEventMembers', { eventId: eventId, companyId: companyId, items: JSON.stringify([item]) });
    return;
  }
  if (act === 'd-edit') {
    state.editA = null;
    state.editD = (state.editD === id) ? null : id;
    render();
    return;
  }
  if (act === 'dv-save') {
    const familyId = $('dv-family').value;
    const weight = $('dv-weight').value;
    // мгновенно: правка на экране, сервер подтвердит в фоне
    state.ev.known = (state.ev.known || []).filter(k => k.participantId !== id);
    if (familyId) state.ev.known.push({
      participantId: id, familyId: familyId, familyName: famName(familyId),
      weight: Number(weight) || 1, active: false
    });
    state.editD = null;
    render();
    call('rememberKnown', {
      eventId: eventId, companyId: companyId, participantId: id,
      name: cName(id), familyId: familyId, familyName: famName(familyId), weight: weight
    });
    return;
  }
  if (act === 'dv-cancel') { state.editD = null; render(); return; }

  if (act === 'm-in') {
    const m = state.merge;
    if (!m) return;
    const a = state.ev.attendees.find(x => x.epId === ep);
    if (a) { a.familyId = m.fid; a.familyName = m.fname; }
    m.overlaps = m.overlaps.filter(x => x.epId !== ep);
    if (!m.overlaps.length) state.merge = null;
    render();
    call('updateEventParticipant', {
      eventId: eventId, companyId: companyId, epId: ep,
      familyId: m.fid, familyName: m.fname
    });
    if (!m.overlaps.length && m.items && m.items.length) {
      const present = state.ev.attendees.map(x => x.participantId);
      const rest = m.items.filter(it => present.indexOf(it.participantId) === -1);
      if (rest.length) {
        optimisticAdd(rest);
        call('addEventMembers', { eventId: eventId, companyId: companyId, items: JSON.stringify(rest) });
      }
    }
    return;
  }
  if (act === 'm-out') {
    const m = state.merge;
    if (!m) return;
    m.overlaps = m.overlaps.filter(x => x.epId !== ep);
    if (!m.overlaps.length) state.merge = null;
    render();
    if (!m.overlaps.length && m.items && m.items.length) {
      const present = state.ev.attendees.map(x => x.participantId);
      const rest = m.items.filter(it => present.indexOf(it.participantId) === -1);
      if (rest.length) {
        optimisticAdd(rest);
        call('addEventMembers', { eventId: eventId, companyId: companyId, items: JSON.stringify(rest) });
      }
    }
    return;
  }

  if (act === 'pick-payer') {
    const pk = state.payerPick;
    if (!pk) return;
    state.payerPick = null;
    // мгновенно: убираем ушедшего, корону — выбранному
    state.ev.attendees = state.ev.attendees.filter(x => x.epId !== pk.removedEpId);
    state.ev.attendees.forEach(x => {
      if (String(x.familyId) === String(pk.familyId)) x.isPayer = (x.epId === ep);
    });
    render();
    call('deleteEventParticipant', { eventId: eventId, companyId: companyId, epId: pk.removedEpId, payerEpId: ep });
    return;
  }
  if (act === 'pick-cancel') { state.payerPick = null; render(); return; }

  if (act === 'a-del') {
    const a = state.ev.attendees.find(x => x.epId === ep);
    const hasPurchases = a && (state.ev.purchases || []).some(pu => pu.buyerId === a.participantId);
    const msg = hasPurchases
      ? 'Убрать из встречи? Его покупки останутся в списке.'
      : 'Убрать из встречи?';
    if (!confirm(msg)) return;
    if (a && a.familyId && a.isPayer) {
      const rest = state.ev.attendees.filter(x => String(x.familyId) === String(a.familyId) && x.epId !== ep);
      if (rest.length > 1) {
        state.payerPick = { removedEpId: ep, familyId: a.familyId };
        render();
        return;
      }
    }
    state.ev.attendees = state.ev.attendees.filter(x => x.epId !== ep);
    render();
    call('deleteEventParticipant', { eventId: eventId, companyId: companyId, epId: ep });
    return;
  }

  if (act === 'a-del-family') {
    if (!confirm('Убрать всю семью из встречи?')) return;
    const fid = el.getAttribute('data-fid');
    state.ev.attendees = state.ev.attendees.filter(a => String(a.familyId) !== String(fid));
    render();
    call('deleteEventFamily', { eventId: eventId, companyId: companyId, familyId: fid });
    return;
  }

  if (act === 'a-edit') {
    state.editD = null;
    state.payerPick = null;
    state.editA = (state.editA === ep) ? null : ep;
    render();
    return;
  }
  if (act === 'ev-save') {
    const name = $('ev-name').value.trim();
    if (!name) { setMsg('Имя не может быть пустым', true); return; }
    const familyId = $('ev-family').value;
    const weight = $('ev-weight').value;
    const a = state.ev.attendees.find(x => x.epId === ep);
    if (a) { a.name = name; a.weight = Number(weight) || 1; a.familyId = familyId; a.familyName = famName(familyId); }
    state.editA = null;
    render();
    call('updateEventParticipant', {
      eventId: eventId, companyId: companyId, epId: ep,
      name: name, weight: weight,
      familyId: familyId, familyName: famName(familyId)
    });
    return;
  }
  if (act === 'ev-cancel') { state.editA = null; render(); return; }
  if (act === 'a-payer') {
    const a = state.ev.attendees.find(x => x.epId === ep);
    if (a && a.familyId) {
      state.ev.attendees.forEach(x => {
        if (String(x.familyId) === String(a.familyId)) x.isPayer = (x.epId === ep);
      });
    }
    render();
    call('setEventPayer', { eventId: eventId, companyId: companyId, epId: ep });
    return;
  }
  if (act === 'en-save') {
    const name = $('en-name').value.trim();
    if (!name) { setMsg('Название не может быть пустым', true); return; }
    state.editName = false;
    state.ev.name = name;
    render();
    call('updateEvent', { eventId: eventId, companyId: companyId, name: name }).then(function () {
      Cache.store.remove('company:' + companyId);
    });
    return;
  }
  if (act === 'en-cancel') { state.editName = false; render(); return; }

  // --- Покупки ---
  if (act === 'pu-add') {
    state.editA = null; state.editD = null;
    state.puEdit = state.puEdit === 'new' ? null : 'new';
    render();
    return;
  }
  if (act === 'pu-edit') {
    state.editA = null; state.editD = null;
    state.puEdit = (state.puEdit === id) ? null : id;
    render();
    return;
  }
  if (act === 'pu-cancel') { state.puEdit = null; render(); return; }
  if (act === 'pu-del') {
    if (!confirm('Удалить покупку?')) return;
    state.puEdit = null;
    state.ev.purchases = (state.ev.purchases || []).filter(p => p.id !== id);
    render();
    call('deletePurchase', { eventId: eventId, companyId: companyId, purchaseId: id });
    return;
  }
  if (act === 'pu-save') {
    const amount = parseInt($('pu-amount').value, 10);
    if (!amount || amount < 1) { setMsg('Сумма — целое число больше нуля', true); return; }
    const buyerId = $('pu-buyer').value;
    const buyerName = buyerNameOf(buyerId);
    if (!buyerName) { setMsg('Выберите, кто купил', true); return; }
    const notAte = [];
    document.querySelectorAll('.pu-notate:checked').forEach(cb => notAte.push(cb.getAttribute('data-pid')));
    const puParams = {
      eventId: eventId, companyId: companyId,
      buyerId: buyerId, buyerName: buyerName,
      amount: amount, note: $('pu-note').value.trim(),
      notAte: JSON.stringify(notAte)
    };
    const pid = el.getAttribute('data-id');
    // мгновенно: покупка на экране, сервер подтвердит в фоне
    if (pid === 'new') {
      (state.ev.purchases = state.ev.purchases || []).push({
        id: 'tmp' + Math.random().toString(36).slice(2),
        buyerId: buyerId, buyerName: buyerName,
        amount: amount, note: puParams.note, notAte: notAte
      });
      call('addPurchase', puParams);
    } else {
      puParams.purchaseId = pid;
      const cur = (state.ev.purchases || []).find(p => p.id === pid);
      if (cur) { cur.buyerId = buyerId; cur.buyerName = buyerName; cur.amount = amount; cur.note = puParams.note; cur.notAte = notAte; }
      call('updatePurchase', puParams);
    }
    state.puEdit = null;
    render();
    return;
  }
});

$('rename-event').addEventListener('click', function () {
  state.editA = null; state.editD = null;
  state.payerPick = null; state.merge = null;
  state.editName = !state.editName;
  render();
  if (state.editName) $('en-name').focus();
});

$('delete-event').addEventListener('click', async function () {
  if (!confirm('Удалить мероприятие? Состав, отметки и покупки будут удалены безвозвратно.')) return;
  setLoading(true);
  try {
    await api('deleteEvent', { eventId: eventId, companyId: companyId });
    Cache.store.remove('event:' + eventId);
    Cache.store.remove('company:' + companyId);
    location.href = './company.html?id=' + encodeURIComponent(companyId);
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
    setLoading(false);
  }
});

/* Подтянуть свежую структуру из компании в открытую встречу:
   getEvent несёт снимок компании, сохранённый вместе с событием, поэтому
   новые участники и составы семей он не отражает. Дополняем его свежим
   getCompany (или его кэшем, если сеть недоступна). */
async function syncCompanyStructure() {
  if (!state.ev || !state.ev.company) return;
  let fresh = null, netErr = null;
  try {
    fresh = await api('getCompany', { companyId: companyId });
  } catch (e) {
    netErr = e;
    try {
      const entry = (window.cacheGet) ? cacheGet('company:' + companyId) : null;
      if (entry && entry.v && entry.v.participants) fresh = entry.v;
    } catch (e2) {}
  }
  if (!fresh || !fresh.participants) {
    setMsg('Не удалось подтянуть состав: ' + ((netErr && netErr.message) || 'нет данных'), true);
    render();
    return;
  }
  state.ev.company.participants = fresh.participants || [];
  state.ev.company.families = fresh.families || [];
  try { Cache.store.set('event:' + eventId, state.ev); } catch (e3) {}
  console.log('dolzhok: структура подтянута — участников ' + fresh.participants.length +
    ', семей ' + (fresh.families || []).length);
  setMsg('');
  render();
}

$('refresh-avail').addEventListener('click', async function () {
  if (!state.ev) return;
  await reload(true);            /* свежая встреча: покупки, отметки, расчёт */
  await syncCompanyStructure();  /* свежая структура из компании */
});

$('freeze-btn').addEventListener('click', async function () {
  if (!state.ev) return;
  if (state.ev.frozen) {
    state.ev.frozen = false;
    render();
    call('setEventFreeze', { eventId: eventId, companyId: companyId, frozen: false });
  } else {
    if (!confirm('Зафиксировать состав и покупки? Правки будут недоступны, пока не отожмёте снежинку.')) return;
    state.editA = null; state.editD = null; state.editName = false;
    state.payerPick = null; state.merge = null; state.puEdit = null;
    state.ev.frozen = true;
    render();
    call('setEventFreeze', { eventId: eventId, companyId: companyId, frozen: true });
    Cache.store.remove('company:' + companyId);
  }
});

(async function () {
  await initPage();
  if (!companyId || !eventId) { setMsg('Не указан id мероприятия', true); return; }
  loadAvatars('').then(function () { render(); });
  await reload(false);
  setTimeout(unblock, 20000);
})();
window.avatarsChanged = function () { render(); };
