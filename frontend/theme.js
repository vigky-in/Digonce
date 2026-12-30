// Run before the first paint. Appearance never touches project/session data.
(() => {
  const key = 'digonce.appearance.v1';
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  let preference = 'system';
  let controls = [];
  const valid = value => ['system', 'light', 'dark'].includes(value);

  function sync() {
    root.dataset.theme = preference === 'system' ? (media.matches ? 'dark' : 'light') : preference;
    for (const radio of controls) radio.checked = radio.value === preference;
  }

  try {
    const saved = localStorage.getItem(key);
    if (valid(saved)) preference = saved;
  } catch { /* Storage may be disabled in this profile. */ }
  sync();
  media.addEventListener('change', sync);
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    preference = valid(event.newValue) ? event.newValue : 'system';
    sync();
  });
  document.addEventListener('DOMContentLoaded', () => {
    controls = document.querySelectorAll('input[name="appearance"]');
    sync();
    for (const radio of controls) {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        preference = radio.value;
        sync();
        try {
          localStorage.setItem(key, preference);
          document.getElementById('theme-note').textContent = '';
        } catch {
          document.getElementById('theme-note').textContent = 'Theme applied for this page only. Browser storage is unavailable.';
        }
      });
    }
  });
  window.addEventListener('pageshow', sync);
})();
