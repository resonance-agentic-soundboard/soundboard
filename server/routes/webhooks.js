import crypto from 'node:crypto';
import { getDb } from '../db.js';

export default async function webhooksRoutes(fastify) {
  fastify.get('/api/webhooks', async () => {
    const db = getDb();
    const rows = db.prepare('SELECT id, url, events, enabled, created_at AS createdAt FROM webhooks ORDER BY created_at DESC').all();
    return {
      webhooks: rows.map(r => ({
        ...r,
        events: (() => { try { return JSON.parse(r.events); } catch { return ['*']; } })(),
        enabled: Boolean(r.enabled),
      })),
    };
  });

  fastify.post('/api/webhooks', async (request, reply) => {
    const body = request.body || {};
    const url = String(body.url || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      return reply.code(400).send({ error: 'Valid http(s) webhook URL is required' });
    }
    const events = Array.isArray(body.events) && body.events.length ? body.events.map(String) : ['*'];
    const secret = body.secret ? String(body.secret) : null;
    const id = `wh_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();

    const db = getDb();
    db.prepare('INSERT INTO webhooks (id, url, events, secret, enabled, created_at) VALUES (?, ?, ?, ?, 1, ?)')
      .run(id, url, JSON.stringify(events), secret, now);

    return reply.code(201).send({ id, url, events, enabled: true, createdAt: now });
  });

  fastify.delete('/api/webhooks/:id', async (request, reply) => {
    const db = getDb();
    const res = db.prepare('DELETE FROM webhooks WHERE id = ?').run(request.params.id);
    if (res.changes === 0) return reply.code(404).send({ error: 'Webhook not found' });
    return { status: 'deleted', id: request.params.id };
  });
}
