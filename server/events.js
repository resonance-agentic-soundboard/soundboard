import crypto from 'node:crypto';
import { getDb } from './db.js';

class EventBus {
  constructor() {
    this.wsClients = new Set();
    this.sseClients = new Set();
  }

  addWsClient(socket) {
    this.wsClients.add(socket);
    socket.on('close', () => this.wsClients.delete(socket));
    socket.on('error', () => this.wsClients.delete(socket));
  }

  addSseClient(reply) {
    this.sseClients.add(reply);
    reply.raw.on('close', () => this.sseClients.delete(reply));
  }

  emit(type, payload = {}) {
    const event = {
      type,
      timestamp: new Date().toISOString(),
      ...payload,
    };
    const json = JSON.stringify(event);

    for (const ws of this.wsClients) {
      if (ws.readyState === 1) {
        try {
          ws.send(json);
        } catch {}
      }
    }

    const sseFrame = `event: ${type}\ndata: ${json}\n\n`;
    for (const reply of this.sseClients) {
      try {
        reply.raw.write(sseFrame);
      } catch {
        this.sseClients.delete(reply);
      }
    }

    this.dispatchWebhooks(type, event).catch(() => {});
    return event;
  }

  async dispatchWebhooks(type, event) {
    const db = getDb();
    const hooks = db.prepare('SELECT id, url, events, secret FROM webhooks WHERE enabled = 1').all();
    if (!hooks.length) return;

    const body = JSON.stringify(event);
    await Promise.allSettled(
      hooks.map(async (hook) => {
        let subscribed = ['*'];
        try {
          subscribed = JSON.parse(hook.events || '["*"]');
        } catch {}
        if (!subscribed.includes('*') && !subscribed.includes(type)) return;

        const headers = {
          'Content-Type': 'application/json',
          'X-Soundboard-Event': type,
        };
        if (hook.secret) {
          const sig = crypto.createHmac('sha256', hook.secret).update(body).digest('hex');
          headers['X-Soundboard-Signature'] = `sha256=${sig}`;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          await fetch(hook.url, {
            method: 'POST',
            headers,
            body,
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }
      })
    );
  }
}

export const eventBus = new EventBus();
