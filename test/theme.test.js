import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../public/theme.js', import.meta.url), 'utf8');

function browser(saved, systemDark) {
  const documentListeners = {};
  const windowListeners = {};
  const root = { dataset: {} };
  const meta = { setAttribute(_name, color) { this.color = color; } };
  const field = { value: '', matches: (selector) => selector === 'select[data-appearance]' };
  const system = { matches: systemDark, addEventListener: (_event, handler) => { system.change = handler; } };
  runInNewContext(script, {
    document: {
      documentElement: root, querySelector: () => meta, querySelectorAll: () => [field],
      addEventListener: (event, handler) => { documentListeners[event] = handler; },
    },
    localStorage: {
      getItem: () => saved,
      setItem: (_key, value) => { saved = value; },
    },
    matchMedia: () => system,
    addEventListener: (event, handler) => { windowListeners[event] = handler; },
  });
  return { root, meta, field, documentListeners, windowListeners, system, saved: () => saved };
}

test('the appearance bootstrap restores overrides and follows the system when selected', () => {
  const page = browser('light', true);
  assert.equal(page.root.dataset.theme, 'light');
  assert.equal(page.meta.color, '#1b365d');
  page.field.value = 'system';
  page.documentListeners.change({ target: page.field });
  assert.equal(page.saved(), 'system');
  assert.equal(page.root.dataset.theme, 'dark');
  assert.equal(page.meta.color, '#142b49');
  page.system.matches = false;
  page.system.change();
  assert.equal(page.root.dataset.theme, 'light');
  page.windowListeners.storage({ key: 'concept-appearance', newValue: 'dark' });
  assert.equal(page.root.dataset.theme, 'dark');
  assert.equal(page.field.value, 'dark');
});
