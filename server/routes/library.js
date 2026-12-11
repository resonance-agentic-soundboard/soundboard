import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { getDb, listProfiles, listSounds } from '../db.js';
import {
  generateSoundId,
  getAudioFilePath,
  resolveMimeType,
  saveAudioBuffer,
} from '../storage.js';
import { eventBus } from '../events.js';

export default async function libraryRoutes(fastify) {
  // Export library as a raw .zip (manifest.json + audio/* raw files, ZERO base64)
  fastify.get('/api/library/export', async (request, reply) => {
    const { profile } = request.query || {};
    const profiles = listProfiles();
    const sounds = listSounds({ profile });

    const zip = new AdmZip();
    const manifestSounds = [];

    for (const s of sounds) {
      let audioFile = null;
      if (s.filename) {
        const filePath = getAudioFilePath(s.filename);
        if (filePath && fs.existsSync(filePath)) {
          const entryName = `audio/${s.filename}`;
          zip.addLocalFile(filePath, 'audio', s.filename);
          audioFile = entryName;
        }
      }

      manifestSounds.push({
        id: s.id,
        title: s.title,
        desc: s.desc,
        category: s.category,
        tags: s.tags,
        profiles: s.profiles,
        color: s.color,
        mnemonic: s.mnemonic,
        volume: s.volume,
        isBuiltin: s.isBuiltin,
        synthType: s.synthType,
        mimeType: s.mimeType,
        originalName: s.originalName,
        durationMs: s.durationMs,
        sourceUrl: s.sourceUrl,
        sourceWindow: s.sourceWindow,
        sourceProvider: s.sourceProvider,
        audioFile,
      });
    }

    const manifest = {
      version: 2,
      exportedAt: new Date().toISOString(),
      profiles,
      sounds: manifestSounds,
    };

    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
    const zipBuffer = zip.toBuffer();
    const dateTag = new Date().toISOString().slice(0, 10);

    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', `attachment; filename="resonance-soundboard-${dateTag}.zip"`);
    reply.header('Content-Length', zipBuffer.length);
    return reply.send(zipBuffer);
  });

  // Import library from a raw .zip (manifest.json or legacy library.json + audio/*)
  fastify.post('/api/library/import', async (request, reply) => {
    const filePart = await request.file();
    if (!filePart) {
      return reply.code(400).send({ error: 'Missing .zip file upload' });
    }

    const chunks = [];
    for await (const chunk of filePart.file) {
      chunks.push(chunk);
    }
    const zipBuffer = Buffer.concat(chunks);

    let zip;
    try {
      zip = new AdmZip(zipBuffer);
    } catch {
      return reply.code(400).send({ error: 'Invalid ZIP archive' });
    }

    const manifestEntry = zip.getEntry('manifest.json') || zip.getEntry('library.json');
    if (!manifestEntry) {
      return reply.code(400).send({ error: 'ZIP archive missing manifest.json or library.json' });
    }

    let manifest;
    try {
      manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
    } catch {
      return reply.code(400).send({ error: 'Invalid JSON in manifest' });
    }

    const db = getDb();
    const now = new Date().toISOString();
    let importedProfiles = 0;
    let importedSounds = 0;

    if (Array.isArray(manifest.profiles)) {
      const insertProf = db.prepare(
        'INSERT OR IGNORE INTO profiles (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)'
      );
      manifest.profiles.forEach((p, idx) => {
        if (p && p.id && p.name) {
          const res = insertProf.run(String(p.id), String(p.name), p.sortOrder ?? idx, now);
          if (res.changes > 0) importedProfiles++;
        }
      });
    }

    const sounds = Array.isArray(manifest.sounds) ? manifest.sounds : [];
    const insertSound = db.prepare(`
      INSERT OR REPLACE INTO sounds (
        id, title, desc, category, tags, profiles, color, mnemonic, volume,
        filename, original_name, mime_type, size_bytes, duration_ms,
        is_builtin, synth_type, source_url, source_window, source_provider,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of sounds) {
      if (!item || !item.title) continue;
      const soundId = item.id ? String(item.id) : generateSoundId('snd');
      const audioRef = item.audioFile || item.audio_file || null;

      let filename = null;
      let mimeType = item.mimeType || null;
      let sizeBytes = 0;

      if (audioRef) {
        const normalizedRef = String(audioRef).replace(/^\/+/, '');
        const audioEntry = zip.getEntry(normalizedRef);
        if (audioEntry && !audioEntry.isDirectory) {
          const audioBuf = audioEntry.getData();
          const origName = item.originalName || path.basename(normalizedRef);
          const saved = saveAudioBuffer(
            soundId,
            audioBuf,
            origName,
            resolveMimeType(origName, mimeType || '')
          );
          filename = saved.filename;
          mimeType = saved.mimeType;
          sizeBytes = saved.sizeBytes;
        }
      }

      insertSound.run(
        soundId,
        String(item.title),
        String(item.desc || ''),
        String(item.category || 'General'),
        JSON.stringify(Array.isArray(item.tags) ? item.tags : []),
        JSON.stringify(Array.isArray(item.profiles) ? item.profiles : ['default']),
        String(item.color || 'emerald'),
        String(item.mnemonic || '').slice(0, 1).toUpperCase(),
        typeof item.volume === 'number' ? item.volume : 1.0,
        filename,
        item.originalName || null,
        mimeType,
        sizeBytes,
        item.durationMs ?? null,
        item.isBuiltin ? 1 : 0,
        item.synthType || null,
        item.sourceUrl || null,
        item.sourceWindow || item.sourceTime || null,
        item.sourceProvider || (item.sourceUrl ? 'import' : null),
        now,
        now
      );
      importedSounds++;
    }

    eventBus.emit('library.updated', { action: 'imported', importedSounds, importedProfiles });
    return { status: 'imported', importedSounds, importedProfiles };
  });
}
