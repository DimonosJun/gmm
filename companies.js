let ready = false;
const state = { companies: [] };

function unblock() {
  if (ready) return;
  ready = true;
  $('boot').style.display = 'none';
  $('main').style.display = 'block';
}

function renderCompanies() {
  const box = $('company-list');
  if (!state.companies.length) {
    box.innerHTML = window.VK_USER_ID
      ? '<div class="empty">Вы пока ни в одной компании. Создайте свою — или попросите родню добавить вас: они найдут вас по имени, ID или ссылке на профиль.</div>'
      : '<div class="empty">Откройте приложение из ВК — здесь появится список ваших компаний.</div>';
    return;
  }
  box.innerHTML = state.companies.map(c =>
    '<div class="row">' +
      '<a class="row-title av-wrap" href="./company.html?id=' + encodeURIComponent(c.id) + '">' +
        avatarHtml(avFor('company', c.id), c.name, 'md') +
        '<span>' + esc(c.name) + '</span>' +
      '</a>' +
      (c.owner ? '<span class="muted">' + esc(c.owner) + '</span>' : '') +
    '</div>'
  ).join('');
}

// кэш рисуем мгновенно, а после — всегда перепроверяем по сети (stale-while-revalidate)
async function loadCompanies() {
  const entry = cacheGet(ckKey('companies'));
  if (entry) {
    state.companies = entry.v || [];
    renderCompanies();
  }
  setLoading(true);
  try {
    const d = await api('getCompanies');
    state.companies = d.companies || [];
    cacheSet(ckKey('companies'), state.companies);
    setMsg('');
  } catch (e) {
    if (entry) setMsg('Нет связи — показаны сохранённые данные');
    else setMsg('Ошибка: ' + e.message, true);
  } finally {
    setLoading(false);
    unblock();
    renderCompanies();
  }
}

$('create-company').addEventListener('click', async function () {
  const name = $('new-company').value.trim();
  if (!name) { setMsg('Введите название компании', true); return; }
  setLoading(true);
  try {
    // создатель попадает в участники автоматически — по профилю ВК
    const d = await api('createCompany', {
      name: name,
      owner: window.VK_USER_NAME || '',
      vkName: window.VK_USER_NAME || '',
      vkPhoto: window.VK_USER_PHOTO || ''
    });
    if (d && d.companies) {
      state.companies = d.companies;
      cacheSet(ckKey('companies'), state.companies);
    }
    setMsg('');
    if (d && d.id) {
      location.href = './company.html?id=' + encodeURIComponent(d.id);
      return;
    }
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
  } finally {
    setLoading(false);
    unblock();
    renderCompanies();
  }
});

(async function () {
  await initPage();
  // в ВК создатель вписывается сам собой — поле имени убираем
  if (window.VK_USER_ID && $('new-owner')) {
    const el = $('new-owner');
    const holder = el.closest('.frow') || el.closest('.inline') || el;
    holder.style.display = 'none';
  }
  loadCompanies();
  loadAvatars('').then(function () { renderCompanies(); });
  setTimeout(unblock, 20000);
})();
window.avatarsChanged = function () { renderCompanies(); };
