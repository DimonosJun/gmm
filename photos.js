'use strict';

/* ===== Должок! — нормализация ссылок на фото ВК =====
   Рабочий формат подтверждён тестом: без u= и с cs=50x50.
   Хук ловит любую не загрузившуюся картинку ВК и перезапрашивает
   её в рабочем виде до того, как сработает замена на инициалы. */

function normVkPhoto(url) {
  let s = String(url || '');
  if (!s || s.indexOf('data:') === 0) return s;
  if (!/vkuserphoto\.ru|userapi\.com/.test(s)) return s;
  s = s.replace(/([?&])u=[^&]*/, '$1')
       .replace(/cs=[^&]*/, 'cs=50x50')
       .replace(/[?&]+$/, '');
  return s;
}
window.normVkPhoto = normVkPhoto;

document.addEventListener('error', function (e) {
  const img = e.target;
  if (!(img && img.tagName === 'IMG')) return;
  const sr = img.getAttribute('src') || '';
  if (!/vkuserphoto\.ru|userapi\.com/.test(sr)) return;
  if (img.dataset.vkRetry) return;
  img.dataset.vkRetry = '1';
  const fixed = normVkPhoto(sr);
  if (fixed && fixed !== sr) img.src = fixed;
}, true);
