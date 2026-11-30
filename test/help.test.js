import assert from 'node:assert/strict';
import test from 'node:test';
import { validGuideProgress } from '../public/help-views.js';

test('onboarding restores valid progress and sanitizes stale browser preferences', () => {
  assert.deepEqual(validGuideProgress({ step: 3, status: 'skipped' }), { step: 3, status: 'skipped' });
  assert.deepEqual(validGuideProgress({ step: 5, status: 'complete' }), { step: 5, status: 'complete' });
  for (const value of [undefined, {}, { step: 6, status: 'invalid' }, { step: '2' }, { step: -1 }]) {
    assert.deepEqual(validGuideProgress(value), { step: 0, status: 'new' });
  }
});
