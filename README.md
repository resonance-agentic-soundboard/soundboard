# Resonance Soundboard (Standalone)

A standalone, API-first, MCP-exposed soundboard service with server-side raw binary audio caching and zero base64 storage.

## Features

- **Centralized Server Cache**: Audio files are stored on disk in their original uploaded format (`data/audio/<id>.<ext>`) alongside a SQLite metadata store (`data/soundboard.db`), so every connected browser, bot, or agent sees the exact same sounds and profiles.
- **Zero Base64**: Multipart binary uploads (`POST /api/sounds`), HTTP `Range`-capable audio streaming (`GET /api/sounds/:id/audio`), and raw `.zip` export/import (`GET /api/library/export`, `POST /api/library/import`).
- **Source Provenance**: Tracks optional `sourceUrl`, `sourceWindow`, and `sourceProvider` metadata when clips are pushed from external clippers like Videology.
- **Realtime Event Bus**:
  - **WebSocket (`/ws`)** for low-latency bot/app listeners (`sound.triggered`, `playback.stopped`, `library.updated`, `profile.changed`, `playback.state`).
  - **SSE (`/api/events`)** for multi-client browser sync.
  - **Outbound Webhooks (`/api/webhooks`)** for stateless HTTP consumers.
- **MCP Server (`/mcp`)**: Streamable HTTP Model Context Protocol server exposing `list_sounds`, `get_sound`, `trigger_sound`, `stop_all_sounds`, `list_profiles`, `switch_profile`, `update_sound_metadata`, `delete_sound`, plus `soundboard://manifest` and `soundboard://sound/{id}` resources.

## Deployment (Docker Compose)

```bash
docker compose up -d --build
```

Persists database and cached audio files in `./data`.

### Recommended Proxmox LXC Specs
This service is a lightweight Node.js + SQLite + static file server (no audio transcoding or FFmpeg inside the container):
- **OS Template**: Debian 12 (Bookworm) or Ubuntu 24.04 LTS
- **CPU**: 1–2 vCPU cores (1 core is plenty for typical use; 2 cores if serving many concurrent `.zip` exports)
- **RAM**: 512 MB (1 GB recommended if running Docker Engine inside the LXC)
- **Swap**: 512 MB
- **Disk**: 8–16 GB root + persistent storage sized for your raw audio library (e.g., 1,000 clips at ~500 KB avg ≈ 500 MB)
- **LXC Features**: Unprivileged container with `nesting=1` (required for Docker inside Proxmox LXC)

### Environment Variables
- `PORT` (default: `8440`)
- `HOST` (default: `0.0.0.0`)
- `DATA_DIR` (default: `./data`)
- `API_KEY` (optional — when set, protects mutating `/api/*` routes, `/ws`, and `/mcp` via `X-API-Key` or `Authorization: Bearer <key>`)

## REST API Summary

- `GET /api/health`
- `GET /api/sounds` (`?profile=&category=&tag=&q=`)
- `POST /api/sounds` (`multipart/form-data`: audio file + `title`, `desc`, `category`, `tags`, `profiles`, `color`, `mnemonic`, `volume`, `sourceUrl`, `sourceWindow`, `sourceProvider`)
- `GET /api/sounds/:id` & `GET /api/sounds/:id/audio`
- `PATCH /api/sounds/:id` & `DELETE /api/sounds/:id`
- `POST /api/sounds/:id/trigger` & `POST /api/playback/stop`
- `GET /api/playback/state` & `PATCH /api/playback/state`
- `GET /api/profiles`, `POST /api/profiles`, `PATCH /api/profiles/:id`, `DELETE /api/profiles/:id`
- `GET /api/tags` & `GET /api/categories`
- `GET /api/library/export` & `POST /api/library/import`
- `GET /api/webhooks`, `POST /api/webhooks`, `DELETE /api/webhooks/:id`
