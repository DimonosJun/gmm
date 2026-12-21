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
    box.innerHTML = '<div class="empty">Пока нет ни одной компании — создайте первую.</div>';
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
  const entry = cacheGet('companies');
  if (entry) {
    state.companies = entry.v || [];
    renderCompanies();
  }
  setLoading(true);
  try {
    const d = await api('getCompanies');
    state.companies = d.companies || [];
    cacheSet('companies', state.companies);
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
  const owner = $('new-owner').value.trim();
  if (!name) { setMsg('Введите название компании', true); return; }
  if (!owner) { setMsg('Введите ваше имя — вы автоматически попадёте в участники', true); return; }
  setLoading(true);
  try {
    const d = await api('createCompany', { name: name, owner: owner });
    if (d && d.companies) {
      state.companies = d.companies;
      cacheSet('companies', state.companies);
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
  loadCompanies();
  loadAvatars('').then(function () { renderCompanies(); });
  setTimeout(unblock, 20000);
})();
window.avatarsChanged = function () { renderCompanies(); };