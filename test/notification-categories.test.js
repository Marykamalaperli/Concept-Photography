import assert from 'node:assert/strict';
import test from 'node:test';
import { noticeCategory } from '../lib/studio-notices.js';

test('operational notifications use event categories independently of their display copy', () => {
  const cases = [
    ['emergency-admin:24', 'urgent'], ['assigned:24:20', 'assignments'], ['finish:24', 'tasks'],
    ['lunch-last-five:3', 'attendance'], ['offline-conflict:7', 'attendance'], ['change-reviewed:2', 'approvals'],
    ['footage-submitted:8', 'footage'], ['maintenance', 'system'],
  ];
  for (const [key, expected] of cases) assert.equal(noticeCategory(key), expected);
});
