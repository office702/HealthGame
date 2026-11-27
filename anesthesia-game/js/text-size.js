/* 全局字号可在通知单和游戏顶栏调节，刷新前即应用已保存的设置。 */
(() => {
  const storageKey = 'lc_text_size_v1';
  const sizes = new Set(['100', '115', '130', '145']);
  let selected = '100';
  try {
    const saved = localStorage.getItem(storageKey);
    if (sizes.has(saved)) selected = saved;
  } catch {}

  let controls = [];
  function apply() {
    document.documentElement.style.setProperty('--game-text-scale', Number(selected) / 100);
    for (const control of controls) control.value = selected;
  }
  apply();

  document.addEventListener('DOMContentLoaded', () => {
    controls = document.querySelectorAll('[data-text-size]');
    apply();
    for (const control of controls) {
      control.addEventListener('change', () => {
        if (!sizes.has(control.value)) return;
        selected = control.value;
        apply();
        try { localStorage.setItem(storageKey, selected); } catch {}
      });
    }
  });
})();
