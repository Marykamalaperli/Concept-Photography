import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const nohemiFilename = 'Nohemi-VF-BF6438cc58ad63d.ttf';
export const nohemiPath = '/fonts/nohemi/' + nohemiFilename;
export const nohemiDirectory = new URL('../public/fonts/nohemi/', import.meta.url);
export const nohemiDigest = '499da68f55810a2dac6bc55dbdb10d585001f09a6afa2e83b10bfd7cfeef4d6e';
export const nohemiLength = 89_784;

export function matchesNohemi(data) {
  return data.length === nohemiLength && createHash('sha256').update(data).digest('hex') === nohemiDigest;
}

export function readNohemi(directory = nohemiDirectory) {
  try {
    const data = readFileSync(new URL(nohemiFilename, directory));
    return matchesNohemi(data) ? data : null;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}
