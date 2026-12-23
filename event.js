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
    setLoading(true);
    uploadAvatar('event', eventId, f, companyId, function () {
      setLoading(false);
      render();
    });
  };
  inp.click();
}

let ready = false;
function unblock() {
  if (ready) return;
  ready = true;
  $('boot').style.display = 'none';
  $('main').style.display = 'block';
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

function dEditor(pid, eff) {
  const famIds = [];
  state.ev.company.families.forEach(f => famIds.push(f.id));
  state.ev.known.forEach(k => {
    if (k.familyId && famIds.indexOf(k.familyId) === -1) famIds.push(k.familyId);
  });
  return '<div class="subcard">' +
    '<div class="frow"><label>Вес</label>' +
      '<input id="dv-weight" type="number" min="0.5" step="0.5" value="' + (Number(eff.weight) || 1) + '"></div>' +
    '<div class="frow"><label>Семья</label>' +
      '<select id="dv-family">' +
        '<option value="">Без семьи</option>' +
        famIds.map(f => '<option value="' + esc(f) + '"' +
          (String(eff.familyId) === String(f) ? ' selected' : '') + '>' + esc(famName(f)) + '</option>').join('') +
      '</select></div>' +
    '<div class="inline">' +
      '<button data-act="dv-save" data-id="' + esc(pid) + '">Сохранить</button>' +
      '<button data-act="dv-cancel" class="ghost">Отмена</button>' +
    '</div>' +
  '</div>';
}

function aEditor(a) {
  const famIds = [];
  state.ev.attendees.forEach(x => {
    if (x.familyId && famIds.indexOf(x.familyId) === -1) famIds.push(x.familyId);
  });
  state.ev.company.families.forEach(f => {
    if (famIds.indexOf(f.id) === -1) famIds.push(f.id);
  });
  return '<div class="subcard">' +
    '<div class="frow"><label>Имя</label>' +
      '<input id="ev-name" value="' + esc(a.name) + '"></div>' +
    '<div class="frow"><label>Вес</label>' +
      '<input id="ev-weight" type="number" min="0.5" step="0.5" value="' + (Number(a.weight) || 1) + '"></div>' +
    '<div class="frow"><label>Семья</label>' +
      '<select id="ev-family">' +
        '<option value="">Без семьи</option>' +
        famIds.map(f => '<option value="' + esc(f) + '"' +
          (String(a.familyId) === String(f) ? ' selected' : '') + '>' + esc(famName(f)) + '</option>').join('') +
      '</select></div>' +
    '<div class="inline">' +
      '<button data-act="ev-save" data-ep="' + esc(a.epId) + '">Сохранить</button>' +
      '<button data-act="ev-cancel" class="ghost">Отмена</button>' +
    '</div>' +
  '</div>';
}

function buyerNameOf(buyerId) {
  const p = state.ev.company.participants.find(x => x.id === buyerId);
  if (p) return p.name;
  const pu = (state.ev.purchases || []).find(x => x.buyerId === buyerId);
  if (pu) return pu.buyerName;
  const a = state.ev.attendees.find(x => x.participantId === buyerId);
  return a ? a.name : '';
}

function puEditor(p) {
  const c = state.ev.company;
  const currentId = p ? p.buyerId : (state.ev.attendees.length ? state.ev.attendees[0].participantId : '');
  let opts = c.participants.map(x =>
    '<option value="' + esc(x.id) + '"' + (String(currentId) === String(x.id) ? ' selected' : '') + '>' +
    esc(x.name) + '</option>');
  if (p && p.buyerId && !c.participants.some(x => String(x.id) === String(p.buyerId))) {
    opts.unshift('<option value="' + esc(p.buyerId) + '" selected>' +
      esc(p.buyerName || '?') + ' (не участник компании)</option>');
  }
  const notAte = p ? (p.notAte || []) : [];
  return '<div class="subcard">' +
    '<div class="frow"><label>Кто купил</label>' +
      '<select id="pu-buyer">' + opts.join('') + '</select></div>' +
    '<div class="frow"><label>Сумма, ₽</label>' +
      '<input id="pu-amount" type="number" min="1" step="1" value="' + (p ? p.amount : '') + '"></div>' +
    '<div class="frow"><label>Название</label>' +
      '<input id="pu-note" value="' + esc(p ? p.note : '') + '"></div>' +
    '<div class="muted">Не ели (по умолчанию ели все):</div>' +
    (state.ev.attendees.length
      ? state.ev.attendees.map(a =>
          '<label class="check-row"><input type="checkbox" class="pu-notate" data-pid="' + esc(a.participantId) + '"' +
          (notAte.indexOf(a.participantId) !== -1 ? ' checked' : '') + '> ' + esc(a.name) + '</label>').join('')
      : '<div class="empty">Во встрече пока нет участников — отметки некому ставить.</div>') +
    '<div class="inline">' +
      '<button data-act="pu-save" data-id="' + esc(p ? p.id : 'new') + '">Сохранить</button>' +
      '<button data-act="pu-cancel" class="ghost">Отмена</button>' +
    '</div></div>';
}

// ---------- Расчёт ----------
function ceil50(x) { return Math.ceil(x / 50) * 50; }

function unitDisplayName(u) {
  let n = u.name || '?';
  if (u.absentBuyers && u.absentBuyers.length) n += ' (' + u.absentBuyers.join(', ') + ')';
  return n;
}

function computeCalc() {
  const res = { transfers: [], rounding: [], perPerson: [] };
  if (!state.ev || !state.ev.attendees) return res;
  const at = state.ev.attendees;
  const pus = state.ev.purchases || [];
  if (!at.length) return res;

  // единицы расчёта: семья (платит плательщик) и отдельные участники
  const units = {};
  const order = [];
  function unit(key, name) {
    if (!units[key]) {
      units[key] = { key: key, name: name, members: [], paid: 0, food: 0, bal: 0, absentBuyers: [], external: false };
      order.push(key);
    }
    return units[key];
  }
  at.forEach(a => {
    if (a.familyId) {
      unit('F:' + String(a.familyId), '').members.push(a);
    } else {
      unit('I:' + a.epId, a.name).members.push(a);
    }
  });
  order.forEach(k => {
    const u = units[k];
    if (!u.name && u.members.length) {
      const payer = u.members.find(m => m.isPayer) || u.members[0];
      u.name = payer.name;
    }
  });

  // доли по покупкам и зачисление денег
  const shares = {};
  at.forEach(a => { shares[a.participantId] = []; });
  pus.forEach((p, idx) => {
    // зачисление денег покупателю или его семье
    const buyerAt = at.find(a => a.participantId === p.buyerId);
    if (buyerAt) {
      const key = buyerAt.familyId ? 'F:' + String(buyerAt.familyId) : 'I:' + buyerAt.epId;
      if (units[key]) units[key].paid += p.amount;
    } else {
      const fam = state.ev.company.families.find(f => f.members.indexOf(p.buyerId) !== -1);
      const famUnitKey = fam ? 'F:' + String(fam.id) : null;
      if (famUnitKey && units[famUnitKey]) {
        units[famUnitKey].paid += p.amount;
        if (units[famUnitKey].absentBuyers.indexOf(p.buyerName || '?') === -1) {
          units[famUnitKey].absentBuyers.push(p.buyerName || '?');
        }
      } else {
        const u = unit('X:' + String(p.buyerId), p.buyerName || '?');
        u.external = true;
        u.paid += p.amount;
      }
    }
    // делёж еды по весам; не поделился, если не ел никто
    const eaters = at.filter(a => (p.notAte || []).indexOf(a.participantId) === -1);
    if (eaters.length) {
      const totalW = eaters.reduce((s, a) => s + (Number(a.weight) || 1), 0);
      let assigned = 0; let best = null; let bestVal = -1;
      eaters.forEach(a => {
        const w = Number(a.weight) || 1;
        const val = Math.floor(p.amount * w / totalW);
        shares[a.participantId][idx] = val;
        assigned += val;
        if (val > bestVal) { bestVal = val; best = a; }
      });
      if (best) shares[best.participantId][idx] += p.amount - assigned;
    }
  });

  // балансы
  order.forEach(k => {
    const u = units[k];
    u.food = u.members.reduce((s, m) => s + shares[m.participantId].reduce((x, y) => x + (y || 0), 0), 0);
    u.bal = u.paid - u.food;
  });

  // переводы: должники гасят кредиторов, каждый перевод округляем вверх до 50
  const debtors = order.map(k => units[k]).filter(u => u.bal < 0).sort((a, b) => a.bal - b.bal);
  const creditors = order.map(k => units[k]).filter(u => u.bal > 0).sort((a, b) => b.bal - a.bal);
  const rem = {};
  creditors.forEach(c => { rem[c.key] = c.bal; });
  debtors.forEach(d => {
    let need = -d.bal;
    while (need > 0) {
      const avail = creditors.filter(c => rem[c.key] > 0).sort((a, b) => rem[b.key] - rem[a.key]);
      if (!avail.length) break;
      const target = avail[0];
      const t = Math.min(need, rem[target.key]);
      const pay = Math.max(ceil50(t), 50);
      res.transfers.push({ from: d, to: target, amount: pay, exact: t });
      rem[target.key] -= t;
      need -= t;
    }
  });

  // бонус округления у каждого кредитора
  const bonus = {};
  res.transfers.forEach(t => {
    bonus[t.to.key] = (bonus[t.to.key] || 0) + (t.amount - t.exact);
  });
  res.rounding = Object.keys(bonus)
    .filter(k => bonus[k] > 0)
    .map(k => ({ name: units[k].name || '?', amount: bonus[k] }));

  // статистика по людям: числа в порядке покупок, 0 если не ел
  res.perPerson = at.map(a => {
    const parts = shares[a.participantId].map(v => v || 0);
    return {
      name: a.name,
      participantId: a.participantId,
      parts: parts,
      sum: parts.reduce((x, y) => x + y, 0)
    };
  });

  return res;
}

// подпись расчёта: меняется состав/веса/покупки/короны — все «Оплачено» сбрасываются
function calcSig() {
  const at = state.ev.attendees.map(a => ({
    id: a.participantId, w: Number(a.weight) || 1,
    f: String(a.familyId || ''), pay: a.isPayer ? 1 : 0
  }));
  const pus = (state.ev.purchases || []).map(p => ({
    id: p.id, b: String(p.buyerId), a: p.amount, n: p.note || '',
    na: (p.notAte || []).slice().sort()
  }));
  return JSON.stringify([at, pus]);
}

// кто может ставить галочку перевода: получатель с ВК — только он сам
function recipientVkId(t) {
  if (!state.ev || !state.ev.company) return '';
  const to = String(t.to.key || '');
  let pid = '';
  if (to.indexOf('I:') === 0) {
    const a = state.ev.attendees.find(x => x.epId === to.slice(2));
    pid = a ? a.participantId : '';
  } else if (to.indexOf('F:') === 0) {
    const fid = to.slice(2);
    const fam = state.ev.company.families.find(f => String(f.id) === String(fid));
    pid = fam ? fam.payerId : '';
    if (!pid) {
      const members = state.ev.attendees.filter(x => String(x.familyId) === String(fid));
      const payer = members.find(x => x.isPayer) || members[0];
      pid = payer ? payer.participantId : '';
    }
  }
  if (!pid) return '';
  const p = state.ev.company.participants.find(x => x.id === pid);
  return p ? String(p.vkId || '') : '';
}
function canToggleTransfer(t) {
  const vk = recipientVkId(t);
  if (!vk) return true;
  const me = String(window.VK_USER_ID || '');
  if (!me) return true;
  return vk === me;
}

function renderCalc() {
  const el = $('calc');
  if (!el) return;
  const r = computeCalc();
    const sig = calcSig();
  if (state.ev.paidSig !== sig) {
    state.ev.paid = {};
    state.ev.paidSig = sig;
    api('setTransferPaid', { eventId: eventId, companyId: companyId, sig: sig }).catch(function () {});
  }
  const paid = state.ev.paid || {};
  $('calc-count').textContent = r.transfers.length ? '(' + r.transfers.length + ')' : '';
  if (!state.ev.attendees.length) {
    el.innerHTML = '<div class="empty">Нет участников — считать нечего.</div>';
    return;
  }
  if (!r.transfers.length && !r.perPerson.length) {
    el.innerHTML = '<div class="empty">Пока не посчитано — добавьте покупки.</div>';
    return;
  }
  let html = '';
  if (r.transfers.length) {
    html += '<div class="fam-head"><span class="row-title">Кто кому переводит</span></div>';
     html += r.transfers.map(t => {
      const isOn = !!(paid[String(t.from.key) + '>' + String(t.to.key)]);
      const allowed = canToggleTransfer(t);
      return '<div class="row"><span class="row-title">' + esc(t.from.name) + ' → ' + esc(unitDisplayName(t.to)) + '</span>' +
        '<span class="pu-amount">' + t.amount.toLocaleString('ru-RU') + ' ₽</span>' +
        '<label class="check' + (isOn ? ' t-paid-on' : '') + '"><input type="checkbox" data-act="t-paid"' +
        ' data-from="' + esc(t.from.key) + '" data-to="' + esc(t.to.key) + '"' +
        (isOn ? ' checked' : '') + (allowed ? '' : ' disabled') + '> Оплачено</label></div>';
    }).join('');
    if (r.rounding.length) {
      html += '<div class="row"><span class="row-title muted">Округление в пользу:</span>' +
        '<span class="muted">' + r.rounding.map(x => esc(x.name) + ' +' + x.amount.toLocaleString('ru-RU') + ' ₽').join(' · ') + '</span></div>';
    }
  } else {
    html += '<div class="empty">Все расчёты сошлись — переводить не нужно.</div>';
  }
  const total = (state.ev.purchases || []).reduce((s, p) => s + (p.amount || 0), 0);
  html += '<div class="calc-total">Всего покупок: ' + total.toLocaleString('ru-RU') + ' ₽</div>';
  html += '<div class="fam-head"><span class="row-title">Статистика по участникам</span></div>';
  html += r.perPerson.map(p => {
    const allZero = p.parts.every(v => !v);
    const expr = (p.parts.length <= 1 || allZero) ? (p.sum.toLocaleString('ru-RU') + ' ₽')
      : p.parts.join(' + ') + ' = ' + p.sum.toLocaleString('ru-RU') + ' ₽';
        return '<div class="row"><span class="row-title av-wrap">' +
      avatarHtml(avFor('participant', p.participantId) || pPhoto(p.participantId), p.name, 'sm') +
      '<span>' + esc(p.name) + ': ' + expr + '</span></span></div>';
  }).join('');
  el.innerHTML = html;
}

// ---------- Фиксация ----------
function updateFreezeUI() {
  const frozen = state.ev && state.ev.frozen;
  document.body.classList.toggle('frozen', !!frozen);
  const btn = $('freeze-btn');
    if (btn) {
    btn.textContent = '❄';
    btn.className = frozen ? 'snow-btn snow-green' : 'snow-btn';
    const tip = frozen ? 'Отжать — снова можно редактировать' : 'Заморозить — состав и покупки фиксируются';
    btn.setAttribute('data-tip', tip);
    btn.setAttribute('title', tip);
  }

  const note = $('frozen-note');
  if (note) note.style.display = frozen ? 'block' : 'none';
  const ren = $('rename-event');
  if (ren) ren.style.display = frozen ? 'none' : '';
  const puAdd = $('pu-add');
  if (puAdd) puAdd.style.display = frozen ? 'none' : '';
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
            ' <span class="muted av-wrap">' + avatarHtml(avFor('participant', p.buyerId) || pPhoto(p.buyerId), p.buyerName || '?', 'sm') +
            esc(p.buyerName || '?') + '</span>' +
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
  setLoading(true);
  try {
    const d = await api(action, params);
    if (d && d.company) {
      state.ev = d;
      cacheSet('event:' + eventId, d);
    } else if (d && d.purchases && state.ev) {
      state.ev.purchases = d.purchases;
      cacheSet('event:' + eventId, state.ev);
    }
    setMsg('');
    return d;
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
    await reload(true); // откат оптимистичных правок к честному состоянию
    return null;
  } finally {
    setLoading(false);
    render();
  }
}

async function reload(force) {
  const key = 'event:' + eventId;
  const entry = cacheGet(key);
  // старый формат кэша (без company/attendees) не применяем
  if (entry && entry.v && entry.v.company && entry.v.attendees) {
    state.ev = entry.v;
    render();
  }
  if (!force && entry && entry.v && entry.v.company && entry.v.attendees && isFresh(entry)) return;
  setLoading(true);
  try {
    const d = await api('getEvent', { eventId: eventId, companyId: companyId });
    state.ev = d;
    cacheSet(key, d);
    setMsg('');
  } catch (e) {
    if (entry) setMsg('Нет связи — показаны сохранённые данные');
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
    setLoading(true);
    api('setTransferPaid', {
      eventId: eventId, companyId: companyId,
      from: el.getAttribute('data-from'), to: el.getAttribute('data-to'),
      paid: e.target.checked ? 'да' : '', sig: state.ev.paidSig
    }).then(function (d) {
      if (d && d.company) { state.ev = d; cacheSet('event:' + eventId, d); }
      setMsg('');
    }).catch(function (err) {
      setMsg('Ошибка: ' + err.message, true);
    }).finally(function () { setLoading(false); });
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
    await call('rememberKnown', {
      eventId: eventId, companyId: companyId, participantId: id,
      name: cName(id), familyId: familyId, familyName: famName(familyId),
      weight: $('dv-weight').value
    });
    state.editD = null;
    return;
  }
  if (act === 'dv-cancel') { state.editD = null; render(); return; }

  if (act === 'm-in') {
    const m = state.merge;
    if (!m) return;
    m.overlaps = m.overlaps.filter(x => x.epId !== ep);
    await call('updateEventParticipant', {
      eventId: eventId, companyId: companyId, epId: ep,
      familyId: m.fid, familyName: m.fname
    });
    const items = m.overlaps.length ? null : m.items;
    if (!m.overlaps.length) state.merge = null;
    render();
    if (items && items.length) {
      optimisticAdd(items);
      call('addEventMembers', { eventId: eventId, companyId: companyId, items: JSON.stringify(items) });
    }
    return;
  }
  if (act === 'm-out') {
    const m = state.merge;
    if (!m) return;
    m.overlaps = m.overlaps.filter(x => x.epId !== ep);
    const items = m.overlaps.length ? null : m.items;
    if (!m.overlaps.length) state.merge = null;
    render();
    if (items && items.length) {
      optimisticAdd(items);
      call('addEventMembers', { eventId: eventId, companyId: companyId, items: JSON.stringify(items) });
    }
    return;
  }

  if (act === 'pick-payer') {
    const pk = state.payerPick;
    if (!pk) return;
    state.payerPick = null;
    await call('deleteEventParticipant', { eventId: eventId, companyId: companyId, epId: pk.removedEpId, payerEpId: ep });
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
    await call('deleteEventParticipant', { eventId: eventId, companyId: companyId, epId: ep });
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
    await call('updateEventParticipant', {
      eventId: eventId, companyId: companyId, epId: ep,
      name: name, weight: $('ev-weight').value,
      familyId: familyId, familyName: famName(familyId)
    });
    state.editA = null;
    return;
  }
  if (act === 'ev-cancel') { state.editA = null; render(); return; }
  if (act === 'a-payer') {
    await call('setEventPayer', { eventId: eventId, companyId: companyId, epId: ep });
    return;
  }
  if (act === 'en-save') {
    const name = $('en-name').value.trim();
    if (!name) { setMsg('Название не может быть пустым', true); return; }
    state.editName = false;
    await call('updateEvent', { eventId: eventId, companyId: companyId, name: name });
    cacheDel('company:' + companyId);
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
    await call('deletePurchase', { eventId: eventId, companyId: companyId, purchaseId: id });
    if (state.puEdit === id) state.puEdit = null;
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
    if (pid === 'new') await call('addPurchase', puParams);
    else { puParams.purchaseId = pid; await call('updatePurchase', puParams); }
    state.puEdit = null;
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
    cacheDel('event:' + eventId);
    cacheDel('company:' + companyId);
    location.href = './company.html?id=' + encodeURIComponent(companyId);
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
    setLoading(false);
  }
});

$('refresh-avail').addEventListener('click', async function () {
  await reload(true);
});

$('freeze-btn').addEventListener('click', async function () {
  if (!state.ev) return;
  if (state.ev.frozen) {
    await call('setEventFreeze', { eventId: eventId, companyId: companyId, frozen: false });
  } else {
    if (!confirm('Зафиксировать состав и покупки? Правки будут недоступны, пока не отожмёте снежинку.')) return;
    state.editA = null; state.editD = null; state.editName = false;
    state.payerPick = null; state.merge = null; state.puEdit = null;
    await call('setEventFreeze', { eventId: eventId, companyId: companyId, frozen: true });
    cacheDel('company:' + companyId);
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
