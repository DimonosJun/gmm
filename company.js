const companyId = new URLSearchParams(location.search).get('id');
const state = { company: null, editP: null, editF: null, editName: false, payerPick: null };

function pName(id) {
  const p = (state.company && state.company.participants || []).find(x => x.id === id);
  return p ? p.name : '?';
}
// фото участника из данных компании (колонка photo листа Participants):
// доступно сразу, не дожидаясь ответа getAvatars
function pPhoto(id) {
  const p = (state.company && state.company.participants || []).find(x => x.id === id);
  return (p && p.photo) ? p.photo : '';
}

// выбор файла и загрузка аватарки (компания или участник)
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
        let html = '<div class="row">' +
          '<span class="row-title av-wrap">' +
            avatarHtml(avFor('participant', p.id) || pPhoto(p.id), p.name, 'md') +
            '<span>' + esc(p.name) +
              (!p.vkId ? ' <span class="chip-sm guest-chip">гость</span>' : '') +
              (w !== 1 ? ' <span class="muted">вес ' + w + '</span>' : '') +
              (fam ? ' <span class="chip-sm">' + esc(fam.name) + '</span>' : '') +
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

function applyCompany(d) {
  if (d && d.participants) {
    state.company = d;
    cacheSet('company:' + companyId, d);
    renderCompany();
  }
}

async function reload(force) {
  const key = 'company:' + companyId;
  const entry = cacheGet(key);
  if (entry) { state.company = entry.v; renderCompany(); }
  setLoading(true);
  try {
    const d = await api('getCompany', { companyId: companyId });
    state.company = d;
    cacheSet(key, d);
    setMsg('');
  } catch (e) {
    if (entry) setMsg('Нет связи — показаны сохранённые данные');
    else setMsg('Ошибка: ' + e.message, true);
  } finally {
    setLoading(false);
    renderCompany();
  }
}

async function mutate(action, params, optimistic) {
  if (optimistic) { optimistic(); renderCompany(); }
  setLoading(true);
  try {
    const d = await api(action, params);
    applyCompany(d);
    setMsg('');
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
    await reload(true);
  } finally {
    setLoading(false);
  }
}

document.body.addEventListener('click', async function (e) {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.getAttribute('data-act');
  const id = el.getAttribute('data-id');
  const fid = el.getAttribute('data-fid');

  if (act === 'c-av') {
    pickAndUpload('company', companyId);
    return;
  } else if (act === 'p-av') {
    pickAndUpload('participant', id);
    return;
  }

  if (act === 'vk-add') {
    if (window.vkAddParticipant) window.vkAddParticipant(companyId, function () {
      reload(true);
      loadAvatars('').then(function () { renderCompany(); });
    });
    return;
  } else if (act === 'pick-payer') {
    const pk = state.payerPick;
    if (!pk) return;
    state.payerPick = null;
    if (pk.mode === 'rm') {
      await mutate('removeFamilyMember',
        { companyId: companyId, familyId: pk.familyId, participantId: pk.removedId, payerId: id },
        () => {
          const f = state.company.families.find(x => x.id === pk.familyId);
          if (f) { f.members = f.members.filter(m => m !== pk.removedId); f.payerId = id; }
        });
    } else if (pk.mode === 'del') {
      await mutate('deleteParticipant',
        { companyId: companyId, participantId: pk.removedId, payerId: id },
        () => {
          state.company.participants = state.company.participants.filter(p => p.id !== pk.removedId);
          state.company.families.forEach(f => {
            f.members = f.members.filter(m => m !== pk.removedId);
            if (f.payerId === pk.removedId) f.payerId = id;
          });
        });
    } else if (pk.mode === 'move') {
      await mutate('updateParticipant',
        { companyId: companyId, participantId: pk.removedId, name: pk.name, weight: pk.weight, familyId: pk.target, payerId: id },
        () => {
          const p = state.company.participants.find(x => x.id === pk.removedId);
          if (p) { p.name = pk.name; p.weight = Number(pk.weight) || 1; }
          state.company.families.forEach(f => {
            const had = f.members.indexOf(pk.removedId) !== -1;
            if (had && f.id !== pk.target) {
              f.members = f.members.filter(m => m !== pk.removedId);
              if (f.payerId === pk.removedId) f.payerId = id;
            }
            if (!had && f.id === pk.target) {
              f.members.push(pk.removedId);
              if (!f.payerId) f.payerId = pk.removedId;
            }
          });
        });
    }
    return;
  } else if (act === 'pick-cancel') {
    state.payerPick = null;
    renderCompany();
    return;
  }

  if (act === 'p-del') {
    if (!confirm('Удалить участника?')) return;
    const fam = state.company.families.find(f => f.payerId === id);
    if (fam && fam.members.filter(m => m !== id).length > 1) {
      state.payerPick = { familyId: fam.id, removedId: id, mode: 'del' };
      renderCompany();
      return;
    }
    await mutate('deleteParticipant', { companyId: companyId, participantId: id }, () => {
      state.company.participants = state.company.participants.filter(p => p.id !== id);
      state.company.families.forEach(f => {
        f.members = f.members.filter(m => m !== id);
        if (f.payerId === id) f.payerId = f.members[0] || '';
      });
    });
  } else if (act === 'p-edit') {
    state.editF = null;
    state.payerPick = null;
    state.editP = (state.editP === id) ? null : id;
    renderCompany();
  } else if (act === 'ep-save') {
    const name = $('ep-name').value.trim();
    if (!name) { setMsg('Имя не может быть пустым', true); return; }
    const weight = $('ep-weight').value;
    const target = $('ep-family').value;
    const oldFam = state.company.families.find(f => f.members.indexOf(id) !== -1);
    if (oldFam && oldFam.id !== target && oldFam.payerId === id &&
        oldFam.members.filter(m => m !== id).length > 1) {
      state.payerPick = { familyId: oldFam.id, removedId: id, mode: 'move', name: name, weight: weight, target: target };
      renderCompany();
      return;
    }
    await mutate('updateParticipant', {
      companyId: companyId, participantId: id, name: name, weight: weight, familyId: target
    }, () => {
      const p = state.company.participants.find(x => x.id === id);
      if (p) { p.name = name; p.weight = Number(weight) || 1; }
      state.company.families.forEach(f => {
        const had = f.members.indexOf(id) !== -1;
        if (had && f.id !== target) {
          f.members = f.members.filter(m => m !== id);
          if (f.payerId === id) f.payerId = f.members[0] || '';
        }
        if (!had && f.id === target) {
          f.members.push(id);
          if (!f.payerId) f.payerId = id;
        }
      });
    });
    state.editP = null;
  } else if (act === 'ep-cancel') {
    state.editP = null;
    renderCompany();
  } else if (act === 'f-edit') {
    state.editP = null;
    state.payerPick = null;
    state.editF = (state.editF === fid) ? null : fid;
    renderCompany();
  } else if (act === 'fe-save') {
    const name = $('fe-name').value.trim();
    if (!name) { setMsg('Введите название семьи', true); return; }
    const payer = $('fe-payer').value;
    await mutate('renameFamily', { companyId: companyId, familyId: fid, name: name, payerId: payer }, () => {
      const f = state.company.families.find(x => x.id === fid);
      if (f) { f.name = name; f.payerId = payer; }
    });
    state.editF = null;
  } else if (act === 'fe-cancel') {
    state.editF = null;
    renderCompany();
  } else if (act === 'f-del') {
    if (!confirm('Распустить семью?')) return;
    await mutate('dissolveFamily', { companyId: companyId, familyId: fid }, () => {
      state.company.families = state.company.families.filter(f => f.id !== fid);
    });
  } else if (act === 'rm-member') {
    const f = state.company.families.find(x => x.id === fid);
    if (f && f.payerId === id && f.members.filter(m => m !== id).length > 1) {
      state.payerPick = { familyId: fid, removedId: id, mode: 'rm' };
      renderCompany();
      return;
    }
    await mutate('removeFamilyMember', { companyId: companyId, familyId: fid, participantId: id }, () => {
      const ff = state.company.families.find(x => x.id === fid);
      if (ff) {
        ff.members = ff.members.filter(m => m !== id);
        if (ff.payerId === id) ff.payerId = ff.members[0] || '';
      }
    });
  } else if (act === 'cn-save') {
    const name = $('cn-name').value.trim();
    if (!name) { setMsg('Название не может быть пустым', true); return; }
    state.editName = false;
    await mutate('updateCompany', { companyId: companyId, name: name }, () => {
      state.company.name = name;
    });
  } else if (act === 'cn-cancel') {
    state.editName = false;
    renderCompany();
  }
});

$('rename-company').addEventListener('click', function () {
  state.editP = null;
  state.editF = null;
  state.payerPick = null;
  state.editName = !state.editName;
  renderCompany();
  if (state.editName) $('cn-name').focus();
});

$('delete-company').addEventListener('click', async function () {
  if (!confirm('Удалить компанию целиком? Участники, семьи и все мероприятия будут удалены безвозвратно.')) return;
  setLoading(true);
  try {
    await api('deleteCompany', { companyId: companyId });
    cacheDel('company:' + companyId);
    cacheDel('companies');
    location.href = './index.html';
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
    setLoading(false);
  }
});

$('add-participant').addEventListener('click', async function () {
  const name = $('new-participant').value.trim();
  if (!name) return;
  $('new-participant').value = '';
  await mutate('addParticipant', { companyId: companyId, name: name }, () => {
    state.company.participants.push({ id: 'tmp' + Date.now(), name: name, weight: 1 });
  });
});

$('add-family').addEventListener('click', async function () {
  const name = $('new-family').value.trim();
  if (!name) return;
  $('new-family').value = '';
  await mutate('addFamily', { companyId: companyId, name: name }, () => {
    state.company.families.push({ id: 'tmp' + Date.now(), name: name, payerId: '', members: [] });
  });
});

$('create-event').addEventListener('click', async function () {
  const name = $('new-event').value.trim();
  if (!name) return;
  setLoading(true);
  try {
    const d = await api('createEvent', { companyId: companyId, name: name });
    if (d && d.id) {
      location.href = './event.html?companyId=' + encodeURIComponent(companyId) + '&id=' + encodeURIComponent(d.id);
      return;
    }
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
    setLoading(false);
  }
});

(async function () {
  await initPage();
  if (!companyId) { setMsg('Не указан id компании', true); return; }
  // внутри ВК: кнопка «Добавить из ВК» над строкой гостя
  if (window.VK_USER_ID && $('new-participant')) {
    const btnG = $('add-participant');
    if (btnG) btnG.textContent = 'Добавить гостя';
    const inp = $('new-participant');
    const vkBtn = document.createElement('button');
    vkBtn.setAttribute('data-act', 'vk-add');
    vkBtn.textContent = 'Добавить из ВК';
    const holder = inp.closest('.inline') || inp.closest('.frow') || inp;
    if (holder === inp) inp.parentNode.insertBefore(vkBtn, inp);
    else holder.parentNode.insertBefore(vkBtn, holder);
  }
  loadAvatars('').then(function () { renderCompany(); });
  await reload(false);
})();
window.avatarsChanged = function () { renderCompany(); };
