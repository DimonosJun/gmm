'use strict';

/* ===== Должок! — фиксация встречи (снежинка) ===== */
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

