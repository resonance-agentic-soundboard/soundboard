import fs from 'node:fs';
import {
  getDb,
  getSoundById,
  listSounds,
} from '../db.js';
import {
  deleteAudioFile,
  generateSoundId,
  getAudioFilePath,
  resolveMimeType,
  saveAudioStream,
} from '../storage.js';
import { eventBus } from '../events.js';

function parseArrayField(val, fallback = []) {
  if (Array.isArray(val)) return val.map(String).map(s => s.trim()).filter(Boolean);
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return fallback;
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map(String).map(s => s.trim()).filter(Boolean);
      } catch {}
    }
    return trimmed.split(',').map(s => s.trim()).filter(Boolean);
  }
  return fallback;
}

export default async function soundsRoutes(fastify) {
  // List sounds with optional filters: profile, category, tag, q
  fastify.get('/api/sounds', async (request) => {
    const { profile, category, tag, q } = request.query || {};
    const sounds = listSounds({ profile, category, tag, q });
    return { sounds, total: sounds.length };
  });

  // Get single sound metadata
  fastify.get('/api/sounds/:id', async (request, reply) => {
    const sound = getSoundById(request.params.id);
    if (!sound) return reply.code(404).send({ error: 'Sound not found' });
    return sound;
  });

  // Stream raw audio file with Range support
  fastify.get('/api/sounds/:id/audio', async (request, reply) => {
    const sound = getSoundById(request.params.id);
    if (!sound) return reply.code(404).send({ error: 'Sound not found' });
    if (!sound.filename) {
      return reply.code(404).send({ error: 'No cached audio file for this sound (builtin synth)' });
    }

    const filePath = getAudioFilePath(sound.filename);
    if (!filePath || !fs.existsSync(filePath)) {
      return reply.code(404).send({ error: 'Audio file missing from cache' });
    }

    const stat = fs.statSync(filePath);
    const mimeType = resolveMimeType(sound.filename, sound.mimeType);
    const range = request.headers.range;

    reply.header('Accept-Ranges', 'bytes');
    reply.header('Content-Type', mimeType);
    reply.header('Cache-Control', 'public, max-age=3600');

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        return reply.code(416).header('Content-Range', `bytes */${stat.size}`).send();
      }
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
      if (start > end || start >= stat.size) {
        return reply.code(416).header('Content-Range', `bytes */${stat.size}`).send();
      }
      reply.code(206);
      reply.header('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      reply.header('Content-Length', end - start + 1);
      return reply.send(fs.createReadStream(filePath, { start, end }));
    }

    reply.header('Content-Length', stat.size);
    return reply.send(fs.createReadStream(filePath));
  });

  // Upload a new sound (multipart/form-data: file + metadata fields)
  fastify.post('/api/sounds', async (request, reply) => {
    const parts = request.parts();
    const fields = {};
    let savedFile = null;
    let originalName = null;
    const soundId = generateSoundId('snd');

    for await (const part of parts) {
      if (part.type === 'file') {
        originalName = part.filename || 'audio.bin';
        savedFile = await saveAudioStream(soundId, part.file, originalName, part.mimetype);
      } else {
        fields[part.fieldname] = part.value;
      }
    }

    if (!savedFile) {
      return reply.code(400).send({ error: 'Missing audio file in multipart form-data' });
    }

    const title = String(fields.title || originalName || 'Untitled Sound').trim().slice(0, 120);
    const desc = String(fields.desc || '').trim().slice(0, 500);
    const category = String(fields.category || 'General').trim() || 'General';
    const tags = parseArrayField(fields.tags, []);
    const profiles = parseArrayField(fields.profiles, ['default']);
    const color = String(fields.color || 'emerald').trim() || 'emerald';
    const mnemonic = String(fields.mnemonic || '').trim().slice(0, 1).toUpperCase();
    const volume = Math.max(0, Math.min(1.5, Number(fields.volume ?? 1.0) || 1.0));
    const durationMs = fields.durationMs ? Number(fields.durationMs) : null;
    const sourceUrl = fields.sourceUrl ? String(fields.sourceUrl).trim() : null;
    const sourceWindow = fields.sourceWindow || fields.sourceTime
      ? String(fields.sourceWindow || fields.sourceTime).trim()
      : null;
    const sourceProvider = fields.sourceProvider
      ? String(fields.sourceProvider).trim()
      : (sourceUrl ? 'external' : null);

    const now = new Date().toISOString();
    const db = getDb();
    db.prepare(`
      INSERT INTO sounds (
        id, title, desc, category, tags, profiles, color, mnemonic, volume,
        filename, original_name, mime_type, size_bytes, duration_ms,
        is_builtin, synth_type, source_url, source_window, source_provider,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, ?, ?)
    `).run(
      soundId,
      title,
      desc,
      category,
      JSON.stringify(tags),
      JSON.stringify(profiles),
      color,
      mnemonic,
      volume,
      savedFile.filename,
      originalName,
      savedFile.mimeType,
      savedFile.sizeBytes,
      durationMs,
      sourceUrl,
      sourceWindow,
      sourceProvider,
      now,
      now
    );

    const created = getSoundById(soundId);
    eventBus.emit('library.updated', { action: 'created', sound: created });
    return reply.code(201).send(created);
  });

  // Update sound metadata
  fastify.patch('/api/sounds/:id', async (request, reply) => {
    const existing = getSoundById(request.params.id);
    if (!existing) return reply.code(404).send({ error: 'Sound not found' });

    const body = request.body || {};
    const title = body.title !== undefined ? String(body.title).trim() || existing.title : existing.title;
    const desc = body.desc !== undefined ? String(body.desc).trim() : existing.desc;
    const category = body.category !== undefined ? String(body.category).trim() || 'General' : existing.category;
    const tags = body.tags !== undefined ? parseArrayField(body.tags, []) : existing.tags;
    const profiles = body.profiles !== undefined ? parseArrayField(body.profiles, ['default']) : existing.profiles;
    const color = body.color !== undefined ? String(body.color).trim() || 'emerald' : existing.color;
    const mnemonic = body.mnemonic !== undefined ? String(body.mnemonic).trim().slice(0, 1).toUpperCase() : existing.mnemonic;
    const volume = body.volume !== undefined ? Math.max(0, Math.min(1.5, Number(body.volume))) : existing.volume;
    const sourceUrl = body.sourceUrl !== undefined ? (body.sourceUrl ? String(body.sourceUrl).trim() : null) : existing.sourceUrl;
    const sourceWindow = (body.sourceWindow !== undefined || body.sourceTime !== undefined)
      ? ((body.sourceWindow ?? body.sourceTime) ? String(body.sourceWindow ?? body.sourceTime).trim() : null)
      : existing.sourceWindow;
    const sourceProvider = body.sourceProvider !== undefined
      ? (body.sourceProvider ? String(body.sourceProvider).trim() : null)
      : existing.sourceProvider;

    const now = new Date().toISOString();
    const db = getDb();
    db.prepare(`
      UPDATE sounds
      SET title = ?, desc = ?, category = ?, tags = ?, profiles = ?,
          color = ?, mnemonic = ?, volume = ?,
          source_url = ?, source_window = ?, source_provider = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      title,
      desc,
      category,
      JSON.stringify(tags),
      JSON.stringify(profiles),
      color,
      mnemonic,
      Number.isNaN(volume) ? existing.volume : volume,
      sourceUrl,
      sourceWindow,
      sourceProvider,
      now,
      existing.id
    );

    const updated = getSoundById(existing.id);
    eventBus.emit('library.updated', { action: 'updated', sound: updated });
    return updated;
  });

  // Delete sound + cached file
  fastify.delete('/api/sounds/:id', async (request, reply) => {
    const existing = getSoundById(request.params.id);
    if (!existing) return reply.code(404).send({ error: 'Sound not found' });

    const db = getDb();
    db.prepare('DELETE FROM sounds WHERE id = ?').run(existing.id);
    if (existing.filename) {
      deleteAudioFile(existing.filename);
    }

    eventBus.emit('library.updated', { action: 'deleted', soundId: existing.id });
    return { status: 'deleted', id: existing.id };
  });

  // Derived taxonomy endpoints for discovery
  fastify.get('/api/tags', async () => {
    const sounds = listSounds();
    const counts = new Map();
    for (const s of sounds) {
      for (const t of s.tags) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    const tags = [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { tags };
  });

  fastify.get('/api/categories', async () => {
    const sounds = listSounds();
    const counts = new Map();
    for (const s of sounds) {
      const cat = s.category || 'General';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    const categories = [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { categories };
  });
}
