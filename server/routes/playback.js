import { getDeckState, getSoundById, listProfiles, updateDeckState } from '../db.js';
import { eventBus } from '../events.js';

export function triggerSoundEvent(sound, options = {}) {
  const state = getDeckState();
  const stackMode = options.stackMode !== undefined ? Boolean(options.stackMode) : Boolean(state.stackMode);
  const masterVol = typeof state.masterVolume === 'number' ? state.masterVolume : 1.0;
  const clipVol = typeof options.volume === 'number' ? options.volume : sound.volume;
  const effectiveVolume = Math.max(0, Math.min(1.5, clipVol * masterVol));

  return eventBus.emit('sound.triggered', {
    soundId: sound.id,
    title: sound.title,
    category: sound.category,
    tags: sound.tags,
    audioUrl: sound.audioUrl,
    isBuiltin: sound.isBuiltin,
    synthType: sound.synthType,
    volume: effectiveVolume,
    stackMode,
    profileId: state.activeProfileId,
    triggeredBy: options.source || 'api',
  });
}

export default async function playbackRoutes(fastify) {
  fastify.post('/api/sounds/:id/trigger', async (request, reply) => {
    const sound = getSoundById(request.params.id);
    if (!sound) return reply.code(404).send({ error: 'Sound not found' });

    const body = request.body || {};
    const event = triggerSoundEvent(sound, {
      volume: body.volume,
      stackMode: body.stackMode,
      source: body.source || 'api',
    });

    return { status: 'triggered', event };
  });

  fastify.post('/api/playback/stop', async (request) => {
    const body = request.body || {};
    const event = eventBus.emit('playback.stopped', {
      triggeredBy: body.source || 'api',
    });
    return { status: 'stopped', event };
  });

  fastify.get('/api/playback/state', async () => {
    return getDeckState();
  });

  fastify.patch('/api/playback/state', async (request, reply) => {
    const body = request.body || {};
    const patch = {};

    if (body.stackMode !== undefined) {
      patch.stackMode = Boolean(body.stackMode);
    }
    if (body.masterVolume !== undefined) {
      const vol = Number(body.masterVolume);
      if (Number.isNaN(vol)) return reply.code(400).send({ error: 'Invalid masterVolume' });
      patch.masterVolume = Math.max(0, Math.min(1.5, vol));
    }
    if (body.activeProfileId !== undefined) {
      const profiles = listProfiles();
      if (!profiles.some(p => p.id === body.activeProfileId)) {
        return reply.code(404).send({ error: 'Profile not found' });
      }
      patch.activeProfileId = body.activeProfileId;
    }

    const updated = updateDeckState(patch);
    if (patch.activeProfileId !== undefined) {
      eventBus.emit('profile.changed', { action: 'switched', activeProfileId: updated.activeProfileId });
    }
    eventBus.emit('playback.state', { state: updated });
    return updated;
  });
}
