'use strict';

/* ===== Должок! — редакторы встречи: участник встречи, покупка ===== */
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
