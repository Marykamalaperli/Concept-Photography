import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { unzipSync } from 'fflate';
import { advancedSchemaVersion } from '../../lib/advanced-studio-schema.js';
import { verifyAttachments, verifyDatabase } from '../database-backup.js';
import { isHash, requireThat, same } from './advanced-transfer-policy.js';

const manifestName = 'recovery-manifest.json';
const databaseName = 'workspace.sqlite';
const publishedArtwork = 'document-assets/concept-letterhead.jpg';
const originalDocument = 'concept-letterhead.docx';
const sourceLimit = 12 * 1024 * 1024;
const artworkLimit = 2 * 1024 * 1024;
const digest = (data) => createHash('sha256').update(data).digest('hex');

async function digestFile(path) {
  const hash = createHash('sha256');
  for await (const part of createReadStream(path)) hash.update(part);
  return hash.digest('hex');
}

async function inventory(directory, prefix = '') {
  const files = [];
  for (const name of (await readdir(directory)).sort()) {
    if (!prefix && name === manifestName) continue;
    const path = join(directory,name);
    const relative = prefix + name;
    const meta = await lstat(path);
    requireThat(!meta.isSymbolicLink(), 'The recovery directory contains a symbolic link.');
    if (meta.isDirectory()) files.push(...await inventory(path,relative+'/'));
    else {
      requireThat(meta.isFile(), 'The recovery directory contains an unsupported file.');
      const checksum = await digestFile(path);
      const current = await lstat(path);
      requireThat(meta.ino === current.ino && meta.mtimeMs === current.mtimeMs && meta.size === current.size,
        'A recovery file changed during verification.');
      files.push({ path:relative,bytes:meta.size,sha256:checksum });
    }
  }
  return files;
}

export async function verifyAdvancedRecovery({ directory,letterheadSha,verify = false }) {
  requireThat(typeof directory === 'string' && directory && isHash(letterheadSha),'Supply a private directory and the separately trusted letterhead SHA-256.');
  const root = resolve(directory);
  requireThat((await lstat(root)).isDirectory(),'Choose an ordinary private recovery directory.');
  const files = await inventory(root);
  const document = files.find(({path}) => path === originalDocument);
  const artwork = files.find(({path}) => path === publishedArtwork);
  requireThat(files.some(({path}) => path === databaseName) &&
    !files.some(({path}) => ['-wal','-shm','-journal'].some((suffix) => path === databaseName+suffix)),
  'Use a clean standalone workspace.sqlite recovery snapshot.');
  requireThat(document && document.bytes <= sourceLimit && artwork && artwork.bytes <= artworkLimit && artwork.sha256 === letterheadSha,
    'The original DOCX or installed artwork is missing or fails its approved checksum.');
  const original = await readFile(join(root,originalDocument));
  const name = 'word/media/image2.jpeg';
  const jpeg = unzipSync(original,{filter:(entry) => entry.name === name && entry.originalSize <= artworkLimit})[name];
  requireThat(jpeg && jpeg[0] === 0xff && jpeg[1] === 0xd8 && digest(jpeg) === letterheadSha,
    'The original DOCX does not contain the approved installed JPEG.');
  requireThat(files.some(({path}) => path.startsWith('fonts/') && /\.(ttf|otf|woff2?)$/i.test(path)) &&
    files.some(({path}) => path.startsWith('private-config/')), 'Include the authorized font files and required private configuration.');
  const database = join(root,databaseName);
  const {schema} = verifyDatabase(database);
  requireThat(schema === advancedSchemaVersion,'The recovery database must be schema 31.');
  const attachments = await verifyAttachments(database,join(root,databaseName+'.files'),undefined,{includeRetained:true});
  const result = { format:1,schema,attachments,letterheadSha,files };
  const manifest = join(root,manifestName);
  if (verify) {
    const meta = await lstat(manifest);
    requireThat(meta.isFile() && !meta.isSymbolicLink(),'The recovery manifest must be a regular file.');
    requireThat(same(JSON.parse(await readFile(manifest,'utf8')),result),'The decrypted recovery files differ from their verified manifest.');
  } else {
    await writeFile(manifest,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.platform !== 'win32') process.umask(0o077);
  try {
    const {values} = parseArgs({options:{directory:{type:'string'},'letterhead-sha':{type:'string'},verify:{type:'boolean'}}});
    const {schema,attachments,letterheadSha,files} = await verifyAdvancedRecovery({
      directory:values.directory,letterheadSha:values['letterhead-sha'],verify:values.verify });
    console.log(JSON.stringify({schema,attachments,letterheadSha,files:files.length}));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
