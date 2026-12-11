import crypto from 'node:crypto';
import { getDb, getDeckState, listProfiles, updateDeckState } from '../db.js';
import { eventBus } from '../events.js';

export default async function profilesRoutes(fastify) {
  fastify.get('/api/profiles', async () => {
    const profiles = listProfiles();
    const state = getDeckState();
    return {
      profiles,
      activeProfileId: state.activeProfileId,
    };
  });

  fastify.post('/api/profiles', async (request, reply) => {
    const body = request.body || {};
    const name = String(body.name || '').trim();
    if (!name) return reply.code(400).send({ error: 'Profile name is required' });

    const id = body.id
      ? String(body.id).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_')
      : `prof_${crypto.randomBytes(4).toString('hex')}`;

    const db = getDb();
    const existing = db.prepare('SELECT id FROM profiles WHERE id = ?').get(id);
    if (existing) return reply.code(409).send({ error: 'Profile ID already exists' });

    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM profiles').get().m;
    const now = new Date().toISOString();
    db.prepare('INSERT INTO profiles (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)')
      .run(id, name, maxOrder + 1, now);

    const created = { id, name, sortOrder: maxOrder + 1, createdAt: now };
    eventBus.emit('profile.changed', { action: 'created', profile: created });
    return reply.code(201).send(created);
  });

  fastify.patch('/api/profiles/:id', async (request, reply) => {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM profiles WHERE id = ?').get(request.params.id);
    if (!existing) return reply.code(404).send({ error: 'Profile not found' });

    const body = request.body || {};
    const name = body.name !== undefined ? String(body.name).trim() || existing.name : existing.name;
    const sortOrder = body.sortOrder !== undefined ? Number(body.sortOrder) : existing.sort_order;

    db.prepare('UPDATE profiles SET name = ?, sort_order = ? WHERE id = ?')
      .run(name, Number.isNaN(sortOrder) ? existing.sort_order : sortOrder, existing.id);

    const updated = { id: existing.id, name, sortOrder: Number.isNaN(sortOrder) ? existing.sort_order : sortOrder };
    eventBus.emit('profile.changed', { action: 'updated', profile: updated });
    return updated;
  });

  fastify.delete('/api/profiles/:id', async (request, reply) => {
    const db = getDb();
    const all = listProfiles();
    if (all.length <= 1) {
      return reply.code(400).send({ error: 'Cannot delete the last remaining profile' });
    }
    const existing = all.find(p => p.id === request.params.id);
    if (!existing) return reply.code(404).send({ error: 'Profile not found' });

    db.prepare('DELETE FROM profiles WHERE id = ?').run(existing.id);

    const state = getDeckState();
    if (state.activeProfileId === existing.id) {
      const next = all.find(p => p.id !== existing.id);
      updateDeckState({ activeProfileId: next ? next.id : 'default' });
    }

    eventBus.emit('profile.changed', { action: 'deleted', profileId: existing.id });
    return { status: 'deleted', id: existing.id };
  });
}
