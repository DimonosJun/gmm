'use strict';

/* ===== Должок! — итоговый расчёт встречи (v9: дроби внутри, на экране одинаковые доли) ===== */
console.log('dolzhok: event-calc v9 — дроби внутри, одинаковые доли на экране, одно округление герою');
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

const EPS = 0.000001;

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
      units[key] = { key: key, name: name, members: [], paid: 0, food: 0, bal: 0, exactBal: 0, absentBuyers: [], external: false };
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

  // Шаг 1. Доли по покупкам — точные дроби, без остатков и без округлений.
  const shares = {};
  at.forEach(a => { shares[a.participantId] = []; });
  const buyerKeys = [];
  pus.forEach((p, idx) => {
    // зачисление денег покупателю или его семье
    const buyerAt = at.find(a => a.participantId === p.buyerId);
    let buyKey = '';
    if (buyerAt) {
      buyKey = buyerAt.familyId ? 'F:' + String(buyerAt.familyId) : 'I:' + buyerAt.epId;
      if (units[buyKey]) units[buyKey].paid += p.amount;
    } else {
      const fam = state.ev.company.families.find(f => f.members.indexOf(p.buyerId) !== -1);
      const famUnitKey = fam ? 'F:' + String(fam.id) : null;
      if (famUnitKey && units[famUnitKey]) {
        buyKey = famUnitKey;
        units[famUnitKey].paid += p.amount;
        if (units[famUnitKey].absentBuyers.indexOf(p.buyerName || '?') === -1) {
          units[famUnitKey].absentBuyers.push(p.buyerName || '?');
        }
      } else {
        const u = unit('X:' + String(p.buyerId), p.buyerName || '?');
        buyKey = u.key;
        u.external = true;
        u.paid += p.amount;
      }
    }
    buyerKeys.push(buyKey);
    // делёж еды по весам: точная дробь, храним как есть
    const eaters = at.filter(a => (p.notAte || []).indexOf(a.participantId) === -1);
    if (eaters.length) {
      const totalW = eaters.reduce((s, a) => s + (Number(a.weight) || 1), 0);
      eaters.forEach(a => {
        const w = Number(a.weight) || 1;
        shares[a.participantId][idx] = p.amount * w / totalW;
      });
    }
  });

  // Шаг 2-3. Точные балансы юнитов (заплатил минус съел).
  order.forEach(k => {
    const u = units[k];
    u.food = u.members.reduce((s, m) => s + shares[m.participantId].reduce((x, y) => x + (y || 0), 0), 0);
    u.exactBal = u.paid - u.food;
  });

  const totalFood = order.reduce((s, k) => s + units[k].food, 0);
  const totalPaid = order.reduce((s, k) => s + units[k].paid, 0);

  if (totalPaid - totalFood < 0.005) {
    // Шаг 4-5. Округление один раз: все, кроме героя, — вниз до ближайших 50,
    // вся разница — одной положительной поправкой покупателю самой дорогой покупки.
    let heroKey = '';
    let bestAmt = -1;
    pus.forEach((p, idx) => {
      if (p.amount > bestAmt) { bestAmt = p.amount; heroKey = buyerKeys[idx]; }
    });
    if (heroKey && units[heroKey]) {
      let flooredOthers = 0;
      order.forEach(k => {
        const u = units[k];
        if (k === heroKey) return;
        u.bal = Math.floor((u.exactBal + EPS) / 50) * 50;
        flooredOthers += u.bal;
      });
      units[heroKey].bal = -flooredOthers;
      const diff = units[heroKey].bal - units[heroKey].exactBal;
      if (Math.abs(diff) >= 0.005) {
        res.rounding = [{ key: heroKey, unit: units[heroKey], name: units[heroKey].name || '?', amount: Math.round(diff) }];
      }
    }
    // переводы из округлённых сумм: все кратны 50, платим ровно долг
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
        res.transfers.push({ from: d, to: target, amount: t, exact: t });
        rem[target.key] -= t;
        need -= t;
      }
    });
  } else {
    // редкий случай: есть покупка, которую не ел никто — суммы не сходятся,
    // работаем по старой схеме (округление каждого перевода вверх до 50)
    const debtors = order.map(k => units[k]).filter(u => u.exactBal < 0).sort((a, b) => a.exactBal - b.exactBal);
    const creditors = order.map(k => units[k]).filter(u => u.exactBal > 0).sort((a, b) => b.exactBal - a.exactBal);
    order.forEach(k => { units[k].bal = units[k].exactBal; });
    const rem = {};
    creditors.forEach(c => { rem[c.key] = c.exactBal; });
    debtors.forEach(d => {
      let need = -d.exactBal;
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
    const bonus = {};
    res.transfers.forEach(t => {
      bonus[t.to.key] = (bonus[t.to.key] || 0) + (t.amount - t.exact);
    });
    res.rounding = Object.keys(bonus)
      .filter(k => bonus[k] > 0)
      .map(k => ({ key: k, unit: units[k], name: units[k].name || '?', amount: bonus[k] }));
  }

  // Шаг 6. Статистика по людям: внутри — дроби, на экране — целая часть,
  // одинаковая у всех едоков одной покупки (1000/3 -> 333 у каждого).
  res.perPerson = at.map(a => {
    const got = shares[a.participantId] || [];
    const parts = [];
    for (let idx = 0; idx < pus.length; idx++) {
      const v = got[idx];
      parts.push(v ? Math.floor(v + EPS) : 0);
    }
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
