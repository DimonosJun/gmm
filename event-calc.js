'use strict';

/* ===== Должок! — итоговый расчёт встречи (v5) ===== */
console.log('dolzhok: event-calc v5 — точные доли, округление до 50 в конце');

/* Округление до ближайших 50 рублей */
function round50(x) { return Math.round(x / 50) * 50; }
/* ceil50 оставлен: его могли звать другие модули */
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
    // делёж еды по весам; не поделился, если не ел никто.
    // v5: доли храним с дробной частью — остаток от деления больше не
    // присваивается одному человеку, дроби учитываются в общих балансах
    const eaters = at.filter(a => (p.notAte || []).indexOf(a.participantId) === -1);
    if (eaters.length) {
      const totalW = eaters.reduce((s, a) => s + (Number(a.weight) || 1), 0);
      eaters.forEach(a => {
        const w = Number(a.weight) || 1;
        shares[a.participantId][idx] = p.amount * w / totalW;
      });
    }
  });

  // балансы (точные, с дробями)
  order.forEach(k => {
    const u = units[k];
    u.food = u.members.reduce((s, m) => s + shares[m.participantId].reduce((x, y) => x + (y || 0), 0), 0);
    u.bal = u.paid - u.food;
  });

  // v5: округление только в конце, до 50 рублей, методом наибольших остатков
  // 1) каждый баланс — до ближайших 50
  const R = {};
  order.forEach(k => {
    const b = units[k].bal;
    R[k] = Math.abs(b) < 0.5 ? 0 : Math.round(b / 50) * 50;
  });
  // 2) расхождение округлений раздаём по 50 тем, у кого округление вышло
  //    самым грубым — итоги переводов сходятся ровно, без перекоса на одного
  let drift = Math.round(order.reduce((s, k) => s + R[k] - units[k].bal, 0) / 50);
  let guard = 0;
  while (drift > 0 && guard++ < 1000) {
    let best = null; let bestE = -Infinity;
    order.forEach(k => {
      const e = R[k] - units[k].bal;
      if (e > 0 && e > bestE) { bestE = e; best = k; }
    });
    if (best === null) break;
    R[best] -= 50; drift--;
  }
  while (drift < 0 && guard++ < 1000) {
    let best = null; let bestE = Infinity;
    order.forEach(k => {
      const e = R[k] - units[k].bal;
      if (e < 0 && e < bestE) { bestE = e; best = k; }
    });
    if (best === null) break;
    R[best] += 50; drift++;
  }
  // 3) переводы по округлённым балансам: суммы кратны 50 и сходятся точно
  const debtors = order.filter(k => R[k] < 0).sort((a, b) => R[a] - R[b]);
  const creditors = order.filter(k => R[k] > 0).sort((a, b) => R[b] - R[a]);
  const rem = {};
  creditors.forEach(c => { rem[c] = R[c]; });
  debtors.forEach(d => {
    let need = -R[d];
    while (need > 0) {
      const avail = creditors.filter(c => rem[c] > 0).sort((a, b) => rem[b] - rem[a]);
      if (!avail.length) break;
      const target = avail[0];
      const t = Math.min(need, rem[target]);
      res.transfers.push({ from: units[d], to: units[target], amount: t });
      rem[target] -= t;
      need -= t;
    }
  });

  // чьё округление в чью пользу: разница между округлённым и точным балансом
  // (плюс — в пользу юнита, минус — против)
  res.rounding = order
    .map(k => ({ key: k, unit: units[k], name: units[k].name || '?', amount: Math.round(R[k] - units[k].bal) }))
    .filter(x => x.amount !== 0)
    .sort((a, b) => b.amount - a.amount);

  // статистика по людям: показные числа в порядке покупок, 0 если не ел.
  // Дроби на экран не выходят: копейки раздаём по наибольшим остаткам так,
  // чтобы показанные части сходились к округлённому итогу
  res.perPerson = at.map(a => {
    const got = shares[a.participantId] || [];
    const exact = [];
    for (let idx = 0; idx < pus.length; idx++) exact.push(got[idx] || 0);
    const total = Math.round(exact.reduce((s, x) => s + x, 0));
    const parts = exact.map(x => Math.floor(x));
    let extra = total - parts.reduce((s, x) => s + x, 0);
    const fr = exact.map((x, i) => ({ i: i, f: x - Math.floor(x) }))
      .sort((p1, p2) => p2.f - p1.f);
    for (let n = 0; n < fr.length && extra > 0; n++) { parts[fr[n].i]++; extra--; }
    return {
      name: a.name,
      participantId: a.participantId,
      parts: parts,
      sum: parts.reduce((s, x) => s + x, 0)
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
      html += '<div class="row"><span class="row-title muted">Округление:</span>' +
        '<span class="muted">' + r.rounding.map(x =>
          unitAvatarHtml(x.unit, 'sm') +
          (x.amount > 0 ? ' +' : ' −') + Math.abs(x.amount).toLocaleString('ru-RU') + ' ₽'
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
