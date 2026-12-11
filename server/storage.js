import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';

const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const AUDIO_DIR = path.join(DATA_DIR, 'audio');

export function ensureStorageDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
}

export function getDataDir() {
  return DATA_DIR;
}

export function getAudioDir() {
  return AUDIO_DIR;
}

const MIME_TO_EXT = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/wave': '.wav',
  'audio/x-wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/webm': '.webm',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/flac': '.flac',
};

const EXT_TO_MIME = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.webm': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
};

export function resolveExtension(originalName = '', mimeType = '') {
  const ext = path.extname(String(originalName || '')).toLowerCase();
  if (ext && /^[a-z0-9.]+$/i.test(ext) && ext.length <= 10) {
    return ext;
  }
  const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  return MIME_TO_EXT[cleanMime] || '.bin';
}

export function resolveMimeType(filename = '', fallbackMime = '') {
  if (fallbackMime && fallbackMime !== 'application/octet-stream') {
    return fallbackMime.split(';')[0].trim();
  }
  const ext = path.extname(filename).toLowerCase();
  return EXT_TO_MIME[ext] || 'application/octet-stream';
}

export function generateSoundId(prefix = 'snd') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function sanitizeAudioFilename(filename) {
  const base = path.basename(String(filename || ''));
  if (!base || base === '.' || base === '..') return null;
  return base.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function getAudioFilePath(filename) {
  const safe = sanitizeAudioFilename(filename);
  if (!safe) return null;
  const resolved = path.resolve(AUDIO_DIR, safe);
  if (!resolved.startsWith(path.resolve(AUDIO_DIR) + path.sep)) {
    return null;
  }
  return resolved;
}

export async function saveAudioStream(soundId, stream, originalName, mimeType) {
  ensureStorageDirs();
  const ext = resolveExtension(originalName, mimeType);
  const filename = sanitizeAudioFilename(`${soundId}${ext}`);
  const filePath = getAudioFilePath(filename);
  await pipeline(stream, fs.createWriteStream(filePath));
  const stat = fs.statSync(filePath);
  return {
    filename,
    sizeBytes: stat.size,
    mimeType: resolveMimeType(filename, mimeType),
  };
}

export function saveAudioBuffer(soundId, buffer, originalName, mimeType) {
  ensureStorageDirs();
  const ext = resolveExtension(originalName, mimeType);
  const filename = sanitizeAudioFilename(`${soundId}${ext}`);
  const filePath = getAudioFilePath(filename);
  fs.writeFileSync(filePath, buffer);
  return {
    filename,
    sizeBytes: buffer.length,
    mimeType: resolveMimeType(filename, mimeType),
  };
}

export function deleteAudioFile(filename) {
  const filePath = getAudioFilePath(filename);
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    return true;
  }
  return false;
}
