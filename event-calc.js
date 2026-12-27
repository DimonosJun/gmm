'use strict';

/* ===== Должок! — итоговый расчёт встречи ===== */
console.log('dolzhok: event-calc v6 — точные доли, округление в пользу крупнейшего покупателя');
function ceil50(x) { return Math.ceil(x / 50) * 50; }
function nearest50(x) { return Math.round(x / 50) * 50; }
function frac50(x) { return x - Math.floor(x / 50) * 50; }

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
    // делёж еды по весам: точные доли, без округления (дробь живёт только в памяти)
    const eaters = at.filter(a => (p.notAte || []).indexOf(a.participantId) === -1);
    if (eaters.length) {
      const totalW = eaters.reduce((s, a) => s + (Number(a.weight) || 1), 0);
      eaters.forEach(a => {
        const w = Number(a.weight) || 1;
        shares[a.participantId][idx] = p.amount * w / totalW;
      });
    }
  });

  // балансы: точные, с дробной частью
  order.forEach(k => {
    const u = units[k];
    u.food = u.members.reduce((s, m) => s + shares[m.participantId].reduce((x, y) => x + (y || 0), 0), 0);
    u.bal = u.paid - u.food;
  });

  // ---- округление до 50 ----
  // итоговые балансы кратны 50 и в сумме дают ровно ноль.
  // крупнейший покупатель (юнит с максимумом оплаченного) от округления не проигрывает:
  // его итог никогда не ниже точного баланса — по договорённости «округление в его пользу»
  let topKey = null, topPaid = -1;
  order.forEach(k => {
    if (units[k].paid > topPaid) { topPaid = units[k].paid; topKey = k; }
  });

  const finalBal = {};
  order.forEach(k => { finalBal[k] = nearest50(units[k].bal); });
  if (topKey !== null && finalBal[topKey] < units[topKey].bal) {
    finalBal[topKey] = ceil50(units[topKey].bal);
  }
  // сводим сумму итогов точно в ноль поправками по 50 ₽
  let D = 0;
  order.forEach(k => { D += finalBal[k]; });
  let need = Math.round(-D / 50) * 50;
  if (need !== 0) {
    const balOf = k => units[k].bal;
    const byFrac = (list, desc) => list.slice().sort((a, b) => {
      const fa = frac50(balOf(a)), fb = frac50(balOf(b));
      return desc ? fb - fa : fa - fb;
    });
    const others = order.filter(k => k !== topKey);
    const upR = others.filter(k => finalBal[k] > balOf(k) + 1e-6);   // округлило вверх
    const downR = others.filter(k => finalBal[k] < balOf(k) - 1e-6); // округлило вниз
    const eq = others.filter(k => Math.abs(finalBal[k] - balOf(k)) <= 1e-6);
    let i = 0;
    if (need > 0) {
      // прибавляем: сначала тем, кого округлило вниз (поправка вернёт их ближе к точному),
      // затем крупнейшему покупателю (одна ступень — его доля выгоды),
      // затем остальным по наибольшему остатку
      const seq = byFrac(downR, true).concat(topKey !== null ? [topKey] : [], byFrac(eq, true), byFrac(upR, true));
      while (need > 0 && i < seq.length) { finalBal[seq[i]] += 50; need -= 50; i++; }
      const rest = byFrac(downR, true).concat(byFrac(eq, true), byFrac(upR, true));
      i = 0;
      while (need > 0 && rest.length) { finalBal[rest[i % rest.length]] += 50; need -= 50; i++; }
    } else {
      // отнимаем: только у остальных, крупнейший покупатель не трогается;
      // сначала те, кого округлило вверх (поправка вернёт их ближе к точному)
      const seq = byFrac(upR, false).concat(byFrac(eq, true), byFrac(downR, false));
      while (need < 0 && i < seq.length) { finalBal[seq[i]] -= 50; need += 50; i++; }
      const rest = byFrac(upR, false).concat(byFrac(eq, true), byFrac(downR, false));
      i = 0;
      while (need < 0 && rest.length) { finalBal[rest[i % rest.length]] -= 50; need += 50; i++; }
    }
  }

  // переводы: должники гасят кредиторов ровно по итоговым (кратным 50) балансам
  const debtors = order.map(k => units[k]).filter(u => finalBal[u.key] < 0).sort((a, b) => finalBal[a.key] - finalBal[b.key]);
  const creditors = order.map(k => units[k]).filter(u => finalBal[u.key] > 0).sort((a, b) => finalBal[b.key] - finalBal[a.key]);
  const rem = {};
  creditors.forEach(c => { rem[c.key] = finalBal[c.key]; });
  debtors.forEach(d => {
    let owe = -finalBal[d.key];
    while (owe > 0) {
      const avail = creditors.filter(c => rem[c.key] > 0).sort((a, b) => rem[b.key] - rem[a.key]);
      if (!avail.length) break;
      const target = avail[0];
      const t = Math.min(owe, rem[target.key]);
      res.transfers.push({ from: d, to: target, amount: t });
      rem[target.key] -= t;
      owe -= t;
    }
  });

  // строка «Округление»: у кого итог ушёл от точного баланса и в какую сторону
  res.rounding = order
    .map(k => ({ key: k, unit: units[k], diff: finalBal[k] - units[k].bal }))
    .filter(x => Math.abs(x.diff) >= 0.5)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  // статистика по людям: целые числа, сумма частей каждой покупки равна её сумме,
  // «лишний» рубль ходит по кругу, а не закрепляется за одним человеком
  const disp = {};
  at.forEach(a => { disp[a.participantId] = []; });
  pus.forEach((p, idx) => {
    const eaters = at.filter(a => (p.notAte || []).indexOf(a.participantId) === -1);
    if (!eaters.length) return;
    const totalW = eaters.reduce((s, a) => s + (Number(a.weight) || 1), 0);
    const exacts = eaters.map(a => p.amount * (Number(a.weight) || 1) / totalW);
    const parts = exacts.map(x => Math.floor(x));
    let rub = p.amount - parts.reduce((s, x) => s + x, 0);
    const idxs = eaters.map((_, i) => i).sort((a, b) => (exacts[b] - parts[b]) - (exacts[a] - parts[a]));
    let j = 0;
    while (rub > 0) { parts[idxs[(idx + j) % idxs.length]] += 1; rub -= 1; j++; }
    eaters.forEach((a, i2) => { disp[a.participantId][idx] = parts[i2]; });
  });

  res.perPerson = at.map(a => {
    const got = disp[a.participantId] || [];
    const parts = [];
    for (let idx = 0; idx < pus.length; idx++) parts.push(got[idx] || 0);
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
      html += '<div class="row"><span class="row-title muted">Округление:</span>' +
        '<span class="muted">' + r.rounding.map(x => {
          const v = Math.round(x.diff);
          return unitAvatarHtml(x.unit, 'sm') + ' ' + (v > 0 ? '+' : '\u2212') + Math.abs(v).toLocaleString('ru-RU') + ' ₽';
        }).join('<span style="margin:0 5px">·</span>') + '</span></div>';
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
