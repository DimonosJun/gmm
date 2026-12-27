'use strict';

/* ===== Должок! — итоговый расчёт встречи ===== */
function ceil50(x) { return Math.ceil(x / 50) * 50; }

function unitDisplayName(u) {
  let n = u.name || '?';
  if (u.absentBuyers && u.absentBuyers.length) n += ' (' + u.absentBuyers.join(', ') + ')';
  return n;
}

/* аватар юнита расчёта вместо имени: подсказка держит название (у семьи — с пометкой
   о покупках «не евших» участников) */
function unitAvatarHtml(u, size) {
  const at = (state.ev && state.ev.attendees) || [];
  const k = String(u.key || '');
  let pid = '';
  if (k.indexOf('I:') === 0) {
    const a = at.find(x => x.epId === k.slice(2));
    if (a) pid = a.participantId;
  } else if (k.indexOf('F:') === 0) {
    const fid = k.slice(2);
    const members = at.filter(x => String(x.familyId) === String(fid));
    const payer = members.find(x => x.isPayer) || members[0];
    if (payer) pid = payer.participantId;
  } else if (k.indexOf('X:') === 0) {
    pid = k.slice(2); // внешний покупатель — это реальный участник компании
  }
  if (!pid) {
    const nm = u.name || '?';
    const ch = (typeof initialsFor === 'function') ? initialsFor(nm) : nm.charAt(0).toUpperCase();
    return '<span class="avatar av-' + (size || 'sm') + '" title="' + esc(nm) + '">' +
      '<span class="av-letter">' + esc(ch) + '</span></span>';
  }
  return '<span class="av-tip" title="' + esc(unitDisplayName(u)) + '">' +
    avatarHtml(avFor('participant', pid) || pPhoto(pid), u.name || '?', size || 'sm') + '</span>';
}

function computeCalc() {
  const res = { transfers: [], rounding: [], perPerson: [] };
  if (!state.ev || !state.ev.attendees) return res;
  const at = state.ev.attendees;
  const pus = state.ev.purchases || [];
  if (!at.length) return res;

  /* --- единицы расчёта: семья (во главе плательщик) и одиночки --- */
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

  /* юнит покупки: покупатель-участник -> его семья или он сам;
     покупатель вне встречи -> его семья, иначе внешний юнит X */
  function buyerKey(p) {
    const buyerAt = at.find(a => a.participantId === p.buyerId);
    if (buyerAt) {
      return buyerAt.familyId ? 'F:' + String(buyerAt.familyId) : 'I:' + buyerAt.epId;
    }
    const fam = state.ev.company.families.find(f => f.members.indexOf(p.buyerId) !== -1);
    return fam ? 'F:' + String(fam.id) : 'X:' + String(p.buyerId);
  }

  /* --- шаг 1. точные доли по людям: дроби НЕ округляем --- */
  const shares = {};
  const disp = {}; /* целые части только для отображения */
  at.forEach(a => { shares[a.participantId] = []; disp[a.participantId] = []; });

  pus.forEach((p, idx) => {
    /* зачисление денег покупателю или его семье */
    const k = buyerKey(p);
    if (units[k]) {
      units[k].paid += p.amount;
      if (k.indexOf('F:') === 0) {
        const buyerAt = at.find(a => a.participantId === p.buyerId);
        if (!buyerAt) {
          const u = units[k];
          if (u.absentBuyers.indexOf(p.buyerName || '?') === -1) u.absentBuyers.push(p.buyerName || '?');
        }
      }
    } else {
      const u = unit(k, p.buyerName || '?');
      u.external = true;
      u.paid += p.amount;
    }
    /* делёж еды точными долями по весам; не поделился, если не ел никто */
    const eaters = at.filter(a => (p.notAte || []).indexOf(a.participantId) === -1);
    if (!eaters.length) return;
    const totalW = eaters.reduce((s, a) => s + (Number(a.weight) || 1), 0);
    eaters.forEach(a => {
      const w = Number(a.weight) || 1;
      shares[a.participantId][idx] = p.amount * w / totalW;
    });
    /* отображение: метод наибольших остатков, в сумме ровно цена покупки */
    const fr = eaters.map(a => {
      const f = p.amount * (Number(a.weight) || 1) / totalW;
      return { a: a, base: Math.floor(f), frac: f - Math.floor(f) };
    });
    let assigned = 0;
    fr.forEach(x => { disp[x.a.participantId][idx] = x.base; assigned += x.base; });
    fr.sort((x, y) => y.frac - x.frac || String(x.a.participantId).localeCompare(String(y.a.participantId)));
    for (let i = 0; i < p.amount - assigned; i++) disp[fr[i % fr.length].a.participantId][idx] += 1;
  });

  /* --- шаги 2-3. суммирование по семьям и точные балансы юнитов --- */
  order.forEach(k => {
    const u = units[k];
    u.food = u.members.reduce((s, m) => s + shares[m.participantId].reduce((x, y) => x + (y || 0), 0), 0);
    u.bal = u.paid - u.food;
  });

  /* --- шаг 4. округление получившихся сумм: у всех юнитов вниз до ближайших 50 --- */
  function floor50(x) {
    if (Math.abs(x) < 0.01) return 0;
    return Math.floor(x / 50 + 1e-9) * 50;
  }
  const floored = {};
  order.forEach(k => { floored[k] = floor50(units[k].bal); });
  /* разница = ровно то, что срезало округление; всегда кратна 50 */
  const diff = -order.reduce((s, k) => s + floored[k], 0);

  /* --- шаг 5. вся разница достаётся герою: покупателю самой дорогой покупки --- */
  let heroKey = null;
  let top = null;
  pus.forEach(p => { if (!top || p.amount > top.amount) top = p; });
  if (top) {
    const hk = buyerKey(top);
    if (units[hk]) heroKey = hk;
  }
  if (heroKey) floored[heroKey] += diff;
  if (heroKey && diff > 0) {
    res.rounding = [{ key: heroKey, unit: units[heroKey], name: units[heroKey].name || '?', amount: diff }];
  }

  /* --- шаг 6. переводы из округлённых балансов: все суммы кратны 50 --- */
  const debtors = order.map(k => units[k]).filter(u => floored[u.key] < 0).sort((a, b) => floored[a.key] - floored[b.key]);
  const creditors = order.map(k => units[k]).filter(u => floored[u.key] > 0).sort((a, b) => floored[b.key] - floored[a.key]);
  const rem = {};
  creditors.forEach(c => { rem[c.key] = floored[c.key]; });
  debtors.forEach(d => {
    let need = -floored[d.key];
    while (need > 0) {
      const avail = creditors.filter(c => rem[c.key] > 0).sort((a, b) => rem[b.key] - rem[a.key]);
      if (!avail.length) break;
      const target = avail[0];
      const t = Math.min(need, rem[target.key]);
      res.transfers.push({ from: d, to: target, amount: t, exact: t });
      rem[target.key] -= t;
      need -= t;
    }
  });

  /* --- статистика по людям: отображение с целыми частями --- */
  res.perPerson = at.map(a => {
    const parts = [];
    for (let idx = 0; idx < pus.length; idx++) parts.push(disp[a.participantId][idx] || 0);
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
      return '<div class="row"><span class="row-title av-wrap">' +
        unitAvatarHtml(t.from, 'sm') +
        '<span class="muted" style="margin:0 5px">→</span>' +
        unitAvatarHtml(t.to, 'sm') +
        '</span>' +
        '<span class="pu-amount">' + t.amount.toLocaleString('ru-RU') + ' ₽</span>' +
        '<label class="check' + (isOn ? ' t-paid-on' : '') + '"><input type="checkbox" data-act="t-paid"' +
        ' data-from="' + esc(t.from.key) + '" data-to="' + esc(t.to.key) + '"' +
        (isOn ? ' checked' : '') + (allowed ? '' : ' disabled') + '> Оплачено</label></div>';
    }).join('');
    if (r.rounding.length) {
      html += '<div class="row"><span class="row-title muted">Округление в пользу:</span>' +
        '<span class="muted">' + r.rounding.map(x =>
          unitAvatarHtml(x.unit, 'sm') + ' +' + x.amount.toLocaleString('ru-RU') + ' ₽'
        ).join('<span style="margin:0 5px">·</span>') + '</span></div>';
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
      '<span class="av-tip" title="' + esc(p.name) + '">' +
        avatarHtml(avFor('participant', p.participantId) || pPhoto(p.participantId), p.name, 'sm') +
      '</span>' +
      '<span style="margin-left:5px">' + expr + '</span></span></div>';
  }).join('');
  el.innerHTML = html;
}

// ---------- Фиксация ----------

console.log('dolzhok: event-calc v8 — точные доли → семьи → балансы → одно округление герою');
