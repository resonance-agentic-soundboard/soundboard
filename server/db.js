import path from 'node:path';
import Database from 'better-sqlite3';
import { ensureStorageDirs, getDataDir } from './storage.js';

const DEFAULT_PROFILES = [
  { id: 'default', name: 'Default VC FX', sort_order: 0 },
  { id: 'gaming', name: 'Gaming Reactions', sort_order: 1 },
  { id: 'tabletop', name: 'Tabletop RPG', sort_order: 2 },
];

const DEFAULT_PRESET_SOUNDS = [
  { id: 'fx_airhorn', title: 'Air Horn', desc: 'Classic MLG triple burst', mnemonic: '1', category: 'Memes', tags: ['MLG', 'Horn', 'Loud'], color: 'emerald', synth_type: 'airhorn', profiles: ['default'] },
  { id: 'fx_bruh', title: 'Bruh Moment', desc: 'Deep robotic resonance', mnemonic: '2', category: 'Memes', tags: ['Bruh', 'Robotic', 'Voice'], color: 'rose', synth_type: 'bruh', profiles: ['default'] },
  { id: 'fx_rimshot', title: 'Ba-Dum Tss', desc: 'Punchline rimshot strike', mnemonic: '3', category: 'Reactions', tags: ['Punchline', 'Drums', 'Joke'], color: 'amber', synth_type: 'rimshot', profiles: ['default'] },
  { id: 'fx_laser', title: 'Pew Laser', desc: 'Retro sci-fi blaster zap', mnemonic: '4', category: 'Gaming', tags: ['Sci-Fi', 'Retro', 'Blaster'], color: 'sky', synth_type: 'laser', profiles: ['default'] },
  { id: 'fx_sad', title: 'Sad Trombone', desc: 'Wah-wah-wah fail brass', mnemonic: '5', category: 'Reactions', tags: ['Fail', 'Brass', 'Wah'], color: 'purple', synth_type: 'sad_trombone', profiles: ['default'] },
  { id: 'fx_coin', title: '1-Up Coin', desc: 'Retro arcade pickup ding', mnemonic: '6', category: 'Gaming', tags: ['Arcade', 'Pickup', 'Retro'], color: 'amber', synth_type: 'coin', profiles: ['default'] },
  { id: 'fx_alarm', title: 'Red Alert', desc: 'Intense tactical siren', mnemonic: '7', category: 'FX', tags: ['Siren', 'Tactical', 'Alarm'], color: 'rose', synth_type: 'siren', profiles: ['default'] },
  { id: 'fx_quack', title: 'Rubber Duck', desc: 'Squeaky pitch chirp', mnemonic: '8', category: 'Memes', tags: ['Squeak', 'Toy', 'Quack'], color: 'emerald', synth_type: 'quack', profiles: ['default'] },
  { id: 'fx_boing', title: 'Spring Boing', desc: 'Cartoon elastic jump', mnemonic: '9', category: 'Reactions', tags: ['Cartoon', 'Bounce', 'Elastic'], color: 'sky', synth_type: 'boing', profiles: ['default'] },
  { id: 'fx_bassdrop', title: 'Sub Bass Drop', desc: 'Deep 808 sub impact', mnemonic: '0', category: 'FX', tags: ['808', 'Impact', 'Bass'], color: 'purple', synth_type: 'bassdrop', profiles: ['default'] },
];

let dbInstance = null;

export function initDb() {
  if (dbInstance) return dbInstance;
  ensureStorageDirs();
  const dbPath = path.join(getDataDir(), 'soundboard.db');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sounds (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      desc TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'General',
      tags TEXT NOT NULL DEFAULT '[]',
      profiles TEXT NOT NULL DEFAULT '["default"]',
      color TEXT NOT NULL DEFAULT 'emerald',
      mnemonic TEXT NOT NULL DEFAULT '',
      volume REAL NOT NULL DEFAULT 1.0,
      filename TEXT,
      original_name TEXT,
      mime_type TEXT,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER,
      is_builtin INTEGER NOT NULL DEFAULT 0,
      synth_type TEXT,
      source_url TEXT,
      source_window TEXT,
      source_provider TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deck_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webhooks (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      events TEXT NOT NULL DEFAULT '["*"]',
      secret TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
  `);

  seedDefaults(db);
  dbInstance = db;
  return db;
}

export function getDb() {
  return dbInstance || initDb();
}

function seedDefaults(db) {
  const now = new Date().toISOString();

  const profileCount = db.prepare('SELECT COUNT(*) AS cnt FROM profiles').get().cnt;
  if (profileCount === 0) {
    const insertProfile = db.prepare(
      'INSERT INTO profiles (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)'
    );
    const tx = db.transaction(() => {
      for (const p of DEFAULT_PROFILES) {
        insertProfile.run(p.id, p.name, p.sort_order, now);
      }
    });
    tx();
  }

  const soundCount = db.prepare('SELECT COUNT(*) AS cnt FROM sounds').get().cnt;
  if (soundCount === 0) {
    const insertSound = db.prepare(`
      INSERT INTO sounds (
        id, title, desc, category, tags, profiles, color, mnemonic, volume,
        is_builtin, synth_type, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);
    const tx = db.transaction(() => {
      for (const s of DEFAULT_PRESET_SOUNDS) {
        insertSound.run(
          s.id,
          s.title,
          s.desc,
          s.category,
          JSON.stringify(s.tags),
          JSON.stringify(s.profiles),
          s.color,
          s.mnemonic,
          1.0,
          s.synth_type,
          now,
          now
        );
      }
    });
    tx();
  }

  const setDefaultState = db.prepare(
    'INSERT OR IGNORE INTO deck_state (key, value) VALUES (?, ?)'
  );
  setDefaultState.run('activeProfileId', JSON.stringify('default'));
  setDefaultState.run('stackMode', JSON.stringify(false));
  setDefaultState.run('masterVolume', JSON.stringify(1.0));
}

export function rowToSound(row) {
  if (!row) return null;
  let tags = [];
  let profiles = ['default'];
  try { tags = JSON.parse(row.tags || '[]'); } catch {}
  try { profiles = JSON.parse(row.profiles || '["default"]'); } catch {}
  return {
    id: row.id,
    title: row.title,
    desc: row.desc || '',
    category: row.category || 'General',
    tags: Array.isArray(tags) ? tags : [],
    profiles: Array.isArray(profiles) ? profiles : ['default'],
    color: row.color || 'emerald',
    mnemonic: row.mnemonic || '',
    volume: typeof row.volume === 'number' ? row.volume : 1.0,
    filename: row.filename || null,
    originalName: row.original_name || null,
    mimeType: row.mime_type || null,
    sizeBytes: row.size_bytes || 0,
    durationMs: row.duration_ms ?? null,
    audioUrl: row.filename ? `/api/sounds/${encodeURIComponent(row.id)}/audio` : null,
    isBuiltin: Boolean(row.is_builtin),
    synthType: row.synth_type || null,
    sourceUrl: row.source_url || null,
    sourceWindow: row.source_window || null,
    sourceProvider: row.source_provider || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getDeckState() {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM deck_state').all();
  const state = {
    activeProfileId: 'default',
    stackMode: false,
    masterVolume: 1.0,
  };
  for (const r of rows) {
    try {
      state[r.key] = JSON.parse(r.value);
    } catch {}
  }
  return state;
}

export function updateDeckState(patch) {
  const db = getDb();
  const upsert = db.prepare('INSERT OR REPLACE INTO deck_state (key, value) VALUES (?, ?)');
  const allowed = ['activeProfileId', 'stackMode', 'masterVolume'];
  const tx = db.transaction(() => {
    for (const k of allowed) {
      if (patch[k] !== undefined) {
        upsert.run(k, JSON.stringify(patch[k]));
      }
    }
  });
  tx();
  return getDeckState();
}

export function listSounds(filters = {}) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM sounds ORDER BY is_builtin ASC, created_at DESC').all();
  let sounds = rows.map(rowToSound);

  if (filters.profile && filters.profile !== '*') {
    sounds = sounds.filter(s => s.profiles.includes('*') || s.profiles.includes(filters.profile));
  }
  if (filters.category && filters.category !== 'all') {
    const cat = String(filters.category).toLowerCase();
    sounds = sounds.filter(s => s.category.toLowerCase() === cat);
  }
  if (filters.tag) {
    const tag = String(filters.tag).toLowerCase();
    sounds = sounds.filter(s => s.tags.some(t => t.toLowerCase() === tag));
  }
  if (filters.q) {
    const q = String(filters.q).toLowerCase().trim();
    if (q) {
      sounds = sounds.filter(s =>
        s.title.toLowerCase().includes(q) ||
        s.desc.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.tags.some(t => t.toLowerCase().includes(q))
      );
    }
  }
  return sounds;
}

export function getSoundById(id) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM sounds WHERE id = ?').get(id);
  return rowToSound(row);
}

export function listProfiles() {
  const db = getDb();
  return db.prepare('SELECT id, name, sort_order AS sortOrder, created_at AS createdAt FROM profiles ORDER BY sort_order ASC, created_at ASC').all();
}
