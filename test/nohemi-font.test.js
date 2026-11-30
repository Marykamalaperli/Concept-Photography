import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { nohemiFilename, nohemiLength, readNohemi } from '../lib/nohemi-font.js';

test('font serving accepts only the original asset and tolerates a source-only checkout', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'concept-font-'));
  try {
    const directory = pathToFileURL(temporary + sep);
    assert.equal(readNohemi(directory), null);
    writeFileSync(new URL(nohemiFilename, directory), Buffer.alloc(nohemiLength));
    assert.equal(readNohemi(directory), null);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
