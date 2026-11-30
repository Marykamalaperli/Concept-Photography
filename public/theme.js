{
  const root = document.documentElement;
  const storageKey = 'concept-appearance';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const choices = ['system', 'light', 'dark'];

  function update(value) {
    const preference = choices.includes(value) ? value : 'system';
    const dark = preference === 'dark' || (preference === 'system' && system.matches);
    root.dataset.themePreference = preference;
    root.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#171b14' : '#23261a');
    for (const field of document.querySelectorAll('select[data-appearance]')) field.value = preference;
  }

  let saved;
  try { saved = localStorage.getItem(storageKey); } catch { /* Use the system preference. */ }
  update(saved);
  document.addEventListener('DOMContentLoaded', () => update(root.dataset.themePreference), { once: true });
  document.addEventListener('change', (event) => {
    if (!event.target.matches('select[data-appearance]')) return;
    update(event.target.value);
    try { localStorage.setItem(storageKey, root.dataset.themePreference); } catch { /* Keep the page preference. */ }
  });
  system.addEventListener('change', () => update(root.dataset.themePreference));
  addEventListener('storage', (event) => {
    if (event.key === storageKey || event.key === null) update(event.newValue);
  });
}
