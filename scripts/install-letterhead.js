import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { unzipSync } from 'fflate';

const [company, source, directory = process.env.DOCUMENT_ASSET_DIRECTORY || join(dirname(process.env.DATABASE_PATH || 'data/workforce.sqlite'), 'document-assets')] = process.argv.slice(2);
const originalSizeLimit = 2 * 1024 * 1024;
if (!['concept','rio'].includes(company) || !source) {
  console.error('Usage: npm run install:letterhead -- concept "approved-letterhead.docx" [private-asset-directory]');
  console.error('Use a full-page JPEG for an approved Rio Ad Agency letterhead.');
  process.exitCode = 1;
} else {
  try {
    const input = await stat(source);
    if (!input.isFile() || input.size > 12 * 1024 * 1024) throw new Error('Select an approved local DOCX or JPEG below 12 MiB.');
    const bytes = await readFile(source);
    // The supplied Concept Photography document uses this full-page floating background in header2.xml.
    const asset = 'word/media/image2.jpeg';
    const artwork = company === 'concept' && /\.docx$/i.test(source) ? unzipSync(bytes, {
      filter: (entry) => entry.name === asset && entry.originalSize <= originalSizeLimit,
    })[asset] : bytes;
    if (!artwork || artwork.length > originalSizeLimit || artwork[0] !== 0xff || artwork[1] !== 0xd8) {
      throw new Error('The approved full-page JPEG was not found or exceeds 2 MiB.');
    }
    const target = resolve(directory, company + '-letterhead.jpg');
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await writeFile(target, artwork, { flag: 'wx', mode: 0o600 });
    console.log('Letterhead installed in the private document asset directory.');
    console.log('Artwork SHA-256 ' + createHash('sha256').update(artwork).digest('hex'));
  } catch (error) {
    console.error(error.code === 'EEXIST' ? 'A letterhead is already installed. Preserve a private copy before replacing it.' : error.message);
    process.exitCode = 1;
  }
}
