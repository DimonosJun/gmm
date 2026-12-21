// Виджет привязки: на страницах компании и встречи показывает,
// вошёл ли текущий пользователь ВК как один из участников,
// и даёт привязать/сменить себя. Вне ВК молча исчезает.
(function () {
  function boot() {
    const params = new URLSearchParams(location.search);
    const companyId = params.get('companyId');
    if (!companyId || !window.VK_USER_ID) return;
    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'vk-identity';
    const anchor = document.body.querySelector('.card');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(card, anchor);
    else document.body.insertBefore(card, document.body.firstChild);
    render(card, companyId);
  }

  async function render(card, companyId) {
    let comp = null;
    try { comp = await window.api('getCompany', { companyId: companyId }); } catch (e) { card.remove(); return; }
    if (!comp) { card.remove(); return; }
    const me = comp.participants.find(p => String(p.vkId || '') === String(window.VK_USER_ID));
    if (me) {
      card.innerHTML = '<div class="row"><span class="row-title">Вы вошли как <b>' + esc(me.name) + '</b></span>' +
        '<button data-act="vk-unbind" class="ghost">Сменить</button></div>';
    } else {
      card.innerHTML = '<div class="row"><span class="row-title">Кто вы в этой компании?</span></div>' +
        '<div class="inline"><select id="vk-me">' +
        comp.participants.map(p => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>').join('') +
        '</select><button data-act="vk-bind">Это я</button></div>';
    }
    card.onclick = function (e) {
      const btn = e.target.closest('button');
      if (!btn) return;
      const act = btn.getAttribute('data-act');
      if (act === 'vk-bind') {
        const sel = card.querySelector('#vk-me');
        window.api('bindVk', { companyId: companyId, participantId: sel.value, vkUserId: window.VK_USER_ID })
          .then(function () { location.reload(); })
          .catch(function (err) { setMsg('Ошибка: ' + err.message, true); });
      } else if (act === 'vk-unbind') {
        window.api('bindVk', { companyId: companyId, participantId: me.id, vkUserId: '' })
          .then(function () { location.reload(); })
          .catch(function (err) { setMsg('Ошибка: ' + err.message, true); });
      }
    };
  }

  if (window.VK_READY) window.VK_READY.then(boot); else boot();
})();
