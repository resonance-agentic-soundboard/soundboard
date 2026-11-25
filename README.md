# Resonance Portable Soundboard

The Soundboard module is a zero-build static web deck served via the Unified Web Shell (`resonance_web`, port `8440`) and synced to the Discord Bot Gateway (`:8443`).

## Core Capabilities

- **Browser-Local Clip Library**: Stores soundboard audio blobs, tags, categories, profiles, per-clip gain, and keyboard shortcuts in browser `IndexedDB` + `localStorage`.
- **Dual Output Routing**: Plays locally via Web Audio API and/or triggers Discord VC playback on Bot (`POST /api/play`) in `CUT` or `STACK` mode.
- **Cache Sync & Import**: Uploads and caches individual clips or full libraries to the Bot Gateway (`POST /api/sounds/cache`, `DELETE /api/sounds/{id}`), imports trimmed clips from Videology (`POST /api/extract`), and receives shell deck commands (`RESONANCE_PANIC_STOP`, `RESONANCE_SET_VOLUME`, `RESONANCE_TOGGLE_STACK`, `RESONANCE_SET_SEARCH`) via `resonance-bridge.js`.
