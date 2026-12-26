'use strict';

/* ===== Должок! — редакторы страницы компании: аватарки, участник, плательщик ===== */
function pickAndUpload(type, id) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.onchange = function () {
    const f = inp.files && inp.files[0];
    if (!f) return;
    setLoading(true);
    uploadAvatar(type, id, f, companyId, function () {
      setLoading(false);
      renderCompany();
    });
  };
  inp.click();
}

function participantEditor(p, c) {
  const fam = c.families.find(f => f.members.indexOf(p.id) !== -1);
  return '<div class="subcard">' +
    '<div class="frow"><label>Имя</label>' +
      '<input id="ep-name" value="' + esc(p.name) + '" placeholder="Имя"></div>' +
    '<div class="frow"><label>Вес</label>' +
      '<input id="ep-weight" type="number" min="0.5" step="0.5" value="' + (Number(p.weight) || 1) + '" title="Базовый вес"></div>' +
    '<div class="frow"><label>Семья</label>' +
      '<select id="ep-family">' +
        '<option value="">Без семьи</option>' +
        c.families.map(f =>
          '<option value="' + esc(f.id) + '"' + (fam && fam.id === f.id ? ' selected' : '') + '>' + esc(f.name) + '</option>').join('') +
      '</select></div>' +
    '<div class="inline">' +
      (p.vkId && p.photo ? '' : '<button data-act="p-av" data-id="' + esc(p.id) + '" class="ghost">Загрузить аватар</button>') +
      '<button data-act="ep-save" data-id="' + esc(p.id) + '">Сохранить</button>' +
      '<button data-act="ep-cancel" class="ghost">Отмена</button>' +
    '</div>' +
  '</div>';
}

function eventRow(ev) {
  return '<div class="row">' +
    '<a class="row-title av-wrap" href="./event.html?companyId=' + encodeURIComponent(companyId) + '&id=' + encodeURIComponent(ev.id) + '">' +
      avatarHtml(avFor('event', ev.id), ev.name, 'md') +
      '<span>' + (ev.frozen ? '<span class="ev-snow">\u2744</span> ' : '') + esc(ev.name) + '</span>' +
    '</a>' +
  '</div>';
}

function renderCompany() {
  const c = state.company;
  if (!c) return;

  // --- Заголовок ---
  $('cname').textContent = c.name || 'Компания';
  // аватар компании: если элемента в HTML нет — создаём сами перед названием
  const cname = $('cname');
  if (cname && !$('c-avatar')) {
    const sp = document.createElement('span');
    sp.id = 'c-avatar';
    sp.title = 'Загрузить аватарку';
    cname.parentNode.insertBefore(sp, cname);
  }
  const cav = $('c-avatar');
  if (cav) {
    cav.setAttribute('data-act', 'c-av');
    cav.innerHTML = avatarHtml(avFor('company', companyId), c.name || 'Компания', 'lg');
  }
  const nameArea = $('name-editor');
  if (nameArea) nameArea.outerHTML = (state.editName
    ? '<div id="name-editor" class="subcard">' +
        '<div class="frow"><label>Название</label>' +
          '<input id="cn-name" value="' + esc(c.name) + '" placeholder="Название компании"></div>' +
        '<div class="inline">' +
          '<button data-act="cn-save">Сохранить</button>' +
          '<button data-act="cn-cancel" class="ghost">Отмена</button>' +
        '</div>' +
      '</div>'
    : '<div id="name-editor"></div>');

  // --- Встречи: две последние сверху, остальные под раскрывашкой ---
  const events = (c.events || []).slice().sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
  const prevMore = document.getElementById('events-more');
  const moreOpen = prevMore && prevMore.open;
  const head = events.slice(0, 2);
  const rest = events.slice(2);
  if ($('ev-count')) $('ev-count').textContent = '(' + events.length + ')';
  let evHtml = head.length
    ? head.map(eventRow).join('')
    : '<div class="empty">Мероприятий пока нет.</div>';
  if (rest.length) {
    evHtml += '<details class="sec" id="events-more"' + (moreOpen ? ' open' : '') + '>' +
      '<summary>Показать все предыдущие (' + rest.length + ')</summary>' +
      '<div id="events-rest">' + rest.map(eventRow).join('') + '</div>' +
    '</details>';
  }
  $('events').innerHTML = evHtml;

  // --- Участники ---
  $('p-count').textContent = '(' + c.participants.length + ')';
  $('participants').innerHTML = c.participants.length
    ? c.participants.map(p => {
        const fam = c.families.find(f => f.members.indexOf(p.id) !== -1);
        const w = Number(p.weight) || 1;
        const famName = fam ? fam.name : '';
        let html = '<div class="row p-row">' +
          '<span class="row-title av-wrap p-info" title="' + esc(p.name) + (famName ? ' — ' + esc(famName) : '') + '">' +
            avatarHtml(avFor('participant', p.id) || pPhoto(p.id), p.name, 'md') +
            '<span class="p-cols">' +
              '<span class="p-name">' + esc(p.name) +
                (!p.vkId ? ' <span class="chip-sm guest-chip">гость</span>' : '') +
                (w !== 1 ? ' <span class="muted">вес ' + w + '</span>' : '') +
              '</span>' +
              '<span class="p-fam">' + esc(famName) + '</span>' +
            '</span>' +
          '</span>' +
          '<button class="icon-btn" data-act="p-edit" data-id="' + esc(p.id) + '" title="Редактировать">\u270e</button>' +
          '<button class="icon-btn" data-act="p-del" data-id="' + esc(p.id) + '" title="Удалить">\u2715</button>' +
        '</div>';
        if (state.editP === p.id) html += participantEditor(p, c);
        return html;
      }).join('')
    : '<div class="empty">Участников пока нет.</div>';

  // --- Семьи ---
  $('f-count').textContent = '(' + c.families.length + ')';
  $('families').innerHTML = c.families.length
    ? c.families.map(f => {
        let head;
        if (state.editF === f.id) {
          head = '<div class="subcard">' +
            '<div class="frow"><label>Название</label>' +
              '<input id="fe-name" value="' + esc(f.name) + '" placeholder="Название семьи"></div>' +
            '<div class="frow"><label>Плательщик</label>' +
              '<select id="fe-payer">' +
                f.members.map(id =>
                  '<option value="' + esc(id) + '"' + (f.payerId === id ? ' selected' : '') + '>\ud83d\udc51 ' + esc(pName(id)) + '</option>').join('') +
              '</select></div>' +
            '<div class="inline">' +
              '<button data-act="fe-save" data-fid="' + esc(f.id) + '">Сохранить</button>' +
              '<button data-act="fe-cancel" class="ghost">Отмена</button>' +
            '</div>' +
          '</div>';
        } else {
          head = '<div class="row">' +
            '<span class="row-title">\ud83d\udcda ' + esc(f.name) +
              (f.payerId ? ' <span class="badge">\ud83d\udc51 ' + esc(pName(f.payerId)) + '</span>' : '') +
            '</span>' +
            '<button class="icon-btn" data-act="f-edit" data-fid="' + esc(f.id) + '" title="Редактировать">\u270e</button>' +
            '<button class="icon-btn" data-act="f-del" data-fid="' + esc(f.id) + '" title="Распустить">\u2715</button>' +
          '</div>';
        }
        return '<div class="subcard">' + head +
          '<div class="chips">' +
            f.members.map(id =>
              '<span class="chip">' + avatarHtml(avFor('participant', id) || pPhoto(id), pName(id), 'sm') + esc(pName(id)) +
              '<button class="chip-x" data-act="rm-member" data-fid="' + esc(f.id) + '" data-id="' + esc(id) + '">\u2715</button></span>'
            ).join('') +
            (f.members.length ? '' : '<span class="muted">пусто</span>') +
          '</div>' +
          (state.payerPick && state.payerPick.familyId === f.id ? payerChooser(f) : '') +
        '</div>';
      }).join('')
    : '<div class="empty">Семей пока нет.</div>';

  // удалить компанию может только её создатель
  const dBtn = $('delete-company');
  if (dBtn) dBtn.style.display = (!c.ownerVkId || String(c.ownerVkId) === String(window.VK_USER_ID || '')) ? '' : 'none';
}

// панель «кого назначить плательщиком вместо ушедшего»
function payerChooser(f) {
  const pk = state.payerPick;
  const candidates = f.members.filter(m => m !== pk.removedId);
  const what = pk.mode === 'del' ? 'Удаляем участника' :
               pk.mode === 'move' ? 'Переводим участника в другую семью' : 'Убираем из семьи';
  return '<div class="subcard warn">' +
    '<div class="muted">' + what + ' — «' + esc(pName(pk.removedId)) + '» был плательщиком. Кого назначить вместо него?</div>' +
    '<div class="chips">' +
      candidates.map(id =>
        '<button class="chip chip-btn" data-act="pick-payer" data-id="' + esc(id) + '">' +
          avatarHtml(avFor('participant', id) || pPhoto(id), pName(id), 'sm') + esc(pName(id)) + '</button>').join('') +
      '<button class="chip chip-btn ghost-chip" data-act="pick-cancel">Отмена</button>' +
    '</div>' +
  '</div>';
}

