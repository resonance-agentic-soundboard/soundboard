import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';

import { initDb, getDeckState, listProfiles, listSounds } from './db.js';
import { eventBus } from './events.js';
import soundsRoutes from './routes/sounds.js';
import profilesRoutes from './routes/profiles.js';
import playbackRoutes from './routes/playback.js';
import libraryRoutes from './routes/library.js';
import webhooksRoutes from './routes/webhooks.js';
import mcpRoutes from './mcp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const PORT = Number(process.env.PORT || 8440);
const HOST = process.env.HOST || '0.0.0.0';
const API_KEY = (process.env.API_KEY || '').trim();

initDb();

const fastify = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || 'info',
  },
  bodyLimit: 50 * 1024 * 1024, // 50MB
});

await fastify.register(cors, {
  origin: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
});

await fastify.register(multipart, {
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max audio upload / zip import
    files: 1,
  },
});

await fastify.register(websocket);

// Optional API key guard for mutating /api/* & /mcp requests when API_KEY is set
if (API_KEY) {
  fastify.addHook('onRequest', async (request, reply) => {
    const url = request.url || '';
    const isProtected = url.startsWith('/api/') || url.startsWith('/mcp');
    const isPublicRead =
      url === '/api/health' ||
      (request.method === 'GET' && url.startsWith('/api/sounds/') && url.endsWith('/audio'));

    if (!isProtected || isPublicRead) return;

    const provided =
      request.headers['x-api-key'] ||
      (request.headers.authorization || '').replace(/^Bearer\s+/i, '').trim() ||
      request.query?.api_key;

    if (provided !== API_KEY) {
      return reply.code(401).send({ error: 'Unauthorized: invalid or missing API key' });
    }
  });
}

// Health & discovery
fastify.get('/api/health', async () => {
  const sounds = listSounds();
  const profiles = listProfiles();
  const state = getDeckState();
  return {
    status: 'ok',
    service: 'resonance-soundboard',
    version: '2.0.0',
    soundsCount: sounds.length,
    profilesCount: profiles.length,
    activeProfileId: state.activeProfileId,
    wsClients: eventBus.wsClients.size,
    sseClients: eventBus.sseClients.size,
  };
});

// Realtime WebSocket for bots & external consumers
fastify.get('/ws', { websocket: true }, (socket, request) => {
  if (API_KEY) {
    const provided = request.query?.api_key || request.headers['x-api-key'];
    if (provided !== API_KEY) {
      socket.close(1008, 'Unauthorized');
      return;
    }
  }

  eventBus.addWsClient(socket);
  socket.send(
    JSON.stringify({
      type: 'hello',
      timestamp: new Date().toISOString(),
      state: getDeckState(),
      profiles: listProfiles(),
    })
  );
});

// Realtime SSE for browser UIs
fastify.get('/api/events', async (request, reply) => {
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });
  reply.raw.write(`event: hello\ndata: ${JSON.stringify({ state: getDeckState() })}\n\n`);
  eventBus.addSseClient(reply);
  return reply;
});

await fastify.register(soundsRoutes);
await fastify.register(profilesRoutes);
await fastify.register(playbackRoutes);
await fastify.register(libraryRoutes);
await fastify.register(webhooksRoutes);
await fastify.register(mcpRoutes);

// Serve static frontend assets (index.html, css/, js/)
await fastify.register(fastifyStatic, {
  root: ROOT_DIR,
  prefix: '/',
  wildcard: false,
  allowedPath: (pathName) => {
    return (
      pathName === '/' ||
      pathName === '/index.html' ||
      pathName.startsWith('/css/') ||
      pathName.startsWith('/js/')
    );
  },
});

try {
  await fastify.listen({ port: PORT, host: HOST });
  fastify.log.info(`Resonance Soundboard listening on http://${HOST}:${PORT}`);
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}
