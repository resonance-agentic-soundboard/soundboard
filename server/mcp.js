import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import {
  getDb,
  getDeckState,
  getSoundById,
  listProfiles,
  listSounds,
  updateDeckState,
} from './db.js';
import { deleteAudioFile } from './storage.js';
import { eventBus } from './events.js';
import { triggerSoundEvent } from './routes/playback.js';

export function createSoundboardMcpServer() {
  const server = new McpServer({
    name: 'resonance-soundboard',
    version: '2.0.0',
  });

  // --- Tools ---

  server.tool(
    'list_sounds',
    'List sounds in the soundboard library with optional filters by profile, category, tag, or search query.',
    {
      profile: z.string().optional().describe('Profile ID (or "*" for all)'),
      category: z.string().optional().describe('Category name'),
      tag: z.string().optional().describe('Tag name'),
      query: z.string().optional().describe('Search text across title, description, category, and tags'),
    },
    async ({ profile, category, tag, query }) => {
      const sounds = listSounds({ profile, category, tag, q: query });
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ total: sounds.length, sounds }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    'get_sound',
    'Get full metadata, audio URL, and source provenance (URL & clip window) for a sound by ID.',
    {
      soundId: z.string().describe('The sound ID'),
    },
    async ({ soundId }) => {
      const sound = getSoundById(soundId);
      if (!sound) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Sound "${soundId}" not found.` }],
        };
      }
      return {
        content: [{ type: 'text', text: JSON.stringify(sound, null, 2) }],
      };
    }
  );

  server.tool(
    'trigger_sound',
    'Trigger playback of a sound effect on connected outputs/bots by soundId or title search.',
    {
      soundId: z.string().optional().describe('Exact sound ID to trigger'),
      query: z.string().optional().describe('Title/keyword to match if soundId is not known'),
      volume: z.number().min(0).max(1.5).optional().describe('Override clip volume (0.0 to 1.5)'),
      stackMode: z.boolean().optional().describe('Override stack mode (true = layer, false = cut previous)'),
    },
    async ({ soundId, query, volume, stackMode }) => {
      let sound = soundId ? getSoundById(soundId) : null;
      if (!sound && query) {
        const matches = listSounds({ q: query });
        if (matches.length > 0) {
          const exact = matches.find(s => s.title.toLowerCase() === query.toLowerCase());
          sound = exact || matches[0];
        }
      }
      if (!sound) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'No matching sound found to trigger.' }],
        };
      }

      const event = triggerSoundEvent(sound, {
        volume,
        stackMode,
        source: 'mcp',
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ status: 'triggered', sound: sound.title, event }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    'stop_all_sounds',
    'Immediately stop all active soundboard playback (panic stop).',
    {},
    async () => {
      const event = eventBus.emit('playback.stopped', { triggeredBy: 'mcp' });
      return {
        content: [{ type: 'text', text: JSON.stringify({ status: 'stopped', event }, null, 2) }],
      };
    }
  );

  server.tool(
    'list_profiles',
    'List all soundboard profiles and the currently active profile.',
    {},
    async () => {
      const profiles = listProfiles();
      const state = getDeckState();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ activeProfileId: state.activeProfileId, profiles }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    'switch_profile',
    'Switch the active soundboard profile.',
    {
      profileId: z.string().describe('Target profile ID'),
    },
    async ({ profileId }) => {
      const profiles = listProfiles();
      if (!profiles.some(p => p.id === profileId)) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Profile "${profileId}" not found.` }],
        };
      }
      const updated = updateDeckState({ activeProfileId: profileId });
      eventBus.emit('profile.changed', { action: 'switched', activeProfileId: profileId });
      return {
        content: [{ type: 'text', text: JSON.stringify(updated, null, 2) }],
      };
    }
  );

  server.tool(
    'update_sound_metadata',
    'Update metadata for an existing sound (title, description, category, tags, profiles, volume, mnemonic, color).',
    {
      soundId: z.string().describe('The sound ID to update'),
      title: z.string().optional(),
      desc: z.string().optional(),
      category: z.string().optional(),
      tags: z.array(z.string()).optional(),
      profiles: z.array(z.string()).optional(),
      volume: z.number().min(0).max(1.5).optional(),
      mnemonic: z.string().max(1).optional(),
      color: z.string().optional(),
    },
    async ({ soundId, ...patch }) => {
      const existing = getSoundById(soundId);
      if (!existing) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Sound "${soundId}" not found.` }],
        };
      }

      const now = new Date().toISOString();
      const db = getDb();
      db.prepare(`
        UPDATE sounds
        SET title = ?, desc = ?, category = ?, tags = ?, profiles = ?,
            color = ?, mnemonic = ?, volume = ?, updated_at = ?
        WHERE id = ?
      `).run(
        patch.title ?? existing.title,
        patch.desc ?? existing.desc,
        patch.category ?? existing.category,
        JSON.stringify(patch.tags ?? existing.tags),
        JSON.stringify(patch.profiles ?? existing.profiles),
        patch.color ?? existing.color,
        (patch.mnemonic ?? existing.mnemonic).toUpperCase(),
        patch.volume ?? existing.volume,
        now,
        soundId
      );

      const updated = getSoundById(soundId);
      eventBus.emit('library.updated', { action: 'updated', sound: updated });
      return {
        content: [{ type: 'text', text: JSON.stringify(updated, null, 2) }],
      };
    }
  );

  server.tool(
    'delete_sound',
    'Delete a sound from the soundboard library and remove its cached audio file.',
    {
      soundId: z.string().describe('The sound ID to delete'),
    },
    async ({ soundId }) => {
      const existing = getSoundById(soundId);
      if (!existing) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Sound "${soundId}" not found.` }],
        };
      }
      const db = getDb();
      db.prepare('DELETE FROM sounds WHERE id = ?').run(soundId);
      if (existing.filename) deleteAudioFile(existing.filename);
      eventBus.emit('library.updated', { action: 'deleted', soundId });
      return {
        content: [{ type: 'text', text: JSON.stringify({ status: 'deleted', id: soundId }) }],
      };
    }
  );

  // --- Resources ---

  server.resource(
    'manifest',
    'soundboard://manifest',
    { description: 'Current soundboard library manifest, profiles, and deck state', mimeType: 'application/json' },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify({
            state: getDeckState(),
            profiles: listProfiles(),
            sounds: listSounds(),
          }, null, 2),
        },
      ],
    })
  );

  server.resource(
    'sound',
    new ResourceTemplate('soundboard://sound/{id}', { list: undefined }),
    { description: 'Metadata and source provenance for a single sound', mimeType: 'application/json' },
    async (uri, { id }) => {
      const sound = getSoundById(id);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(sound || { error: 'Not found' }, null, 2),
          },
        ],
      };
    }
  );

  return server;
}

export default async function mcpRoutes(fastify) {
  fastify.all('/mcp', async (request, reply) => {
    const server = createSoundboardMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    reply.hijack();
    await server.connect(transport);
    try {
      await transport.handleRequest(request.raw, reply.raw, request.body);
    } finally {
      await transport.close().catch(() => {});
      await server.close().catch(() => {});
    }
  });
}
