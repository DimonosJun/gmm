'use strict';

/* ===== Должок! — фиксация встречи (снежинка) и меню действий шапки (v5) ===== */
console.log('dolzhok: event-freeze v5 — подпись кнопки по состоянию');
function updateFreezeUI() {
  const frozen = state.ev && state.ev.frozen;
  document.body.classList.toggle('frozen', !!frozen);
  const btn = $('freeze-btn');
  if (btn) {
    btn.textContent = frozen ? '❄ Разморозить' : '❄ Заморозить';
    btn.className = 'ev-menu-item' + (frozen ? ' snow-green' : '');
    btn.title = frozen ? 'Разморозить — снова можно редактировать' : 'Заморозить — состав и покупки фиксируются';
  }
  // при каждой перерисовке меню закрывается — открытым оно бывает только по клику
  const menu = $('ev-menu');
  if (menu) menu.hidden = true;
  const ren = $('rename-event');
  if (ren) ren.style.display = frozen ? 'none' : '';
  const puAdd = $('pu-add');
  if (puAdd) puAdd.style.display = frozen ? 'none' : '';
}

/* Меню действий в шапке: открывается по шестерёнке, закрывается
   по клику мимо, по выбору пункта и по Escape. */
(function () {
  const btn = $('ev-menu-btn');
  const menu = $('ev-menu');
  if (!btn || !menu) return;
  function close() { menu.hidden = true; }
  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
  });
  document.addEventListener('click', function (e) {
    if (menu.hidden) return;
    if (menu.contains(e.target)) close(); // выбор пункта — тоже закрывает
    else if (!btn.contains(e.target)) close();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
  });
})();
