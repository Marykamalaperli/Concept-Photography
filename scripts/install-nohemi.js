import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchesNohemi, nohemiDirectory, nohemiFilename, nohemiLength, readNohemi } from '../lib/nohemi-font.js';

function extractFont(archive) {
  // Read one known entry to stdout. The rest of the archive never touches the filesystem.
  const options = { maxBuffer: nohemiLength + 4096, timeout: 30_000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] };
  if (process.platform !== 'win32') {
    return execFileSync('unzip', ['-p', archive, nohemiFilename], options);
  }
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead($env:CONCEPT_NOHEMI_ARCHIVE)
    try {
      $entry = $archive.GetEntry('${nohemiFilename}')
      if ($null -eq $entry -or $entry.Length -ne ${nohemiLength}) { throw 'The expected variable font is missing or invalid.' }
      $stream = $entry.Open()
      try { $stream.CopyTo([Console]::OpenStandardOutput()) } finally { $stream.Dispose() }
    } finally { $archive.Dispose() }
  `], { ...options, env: { ...process.env, CONCEPT_NOHEMI_ARCHIVE: archive } });
}

function install(argument) {
  if (argument === '--check') {
    if (!readNohemi()) throw new Error('Install the supplied archive with npm run install:font -- "<path to ZIP>".');
    console.log('NOHEMI installation verified at public/fonts/nohemi/' + nohemiFilename);
    return;
  }
  const archive = resolve(argument);
  if (!statSync(archive).isFile()) throw new Error('Choose the original Nohemi-Font-Family.zip file.');
  const data = extractFont(archive);
  if (!matchesNohemi(data)) throw new Error('The archive does not contain the exact supplied NOHEMI variable font.');
  if (!readNohemi()) {
    const directory = fileURLToPath(nohemiDirectory);
    mkdirSync(directory, { recursive: true });
    const temporary = mkdtempSync(join(directory, '.install-'));
    try {
      const staged = join(temporary, nohemiFilename);
      writeFileSync(staged, data, { mode: 0o644 });
      renameSync(staged, join(directory, nohemiFilename));
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  }
  console.log('Installed and verified NOHEMI at public/fonts/nohemi/' + nohemiFilename);
}

try {
  if (process.argv.length !== 3) throw new Error('Usage: npm run install:font -- "<path to Nohemi-Font-Family.zip>"');
  install(process.argv[2]);
} catch (error) {
  if (error.code === 'ENOENT') {
    console.error('Provide the supplied ZIP and make sure unzip (Linux/macOS) or Windows PowerShell is available.');
  } else {
    console.error(error.status || error.code === 'ENOBUFS' ? 'Could not extract the supplied NOHEMI variable font.' : error.message);
  }
  process.exitCode = 1;
}
