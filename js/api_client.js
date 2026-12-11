import { APP_STATE } from './core.js';

function getHeaders(isJson = true) {
  const headers = {};
  if (isJson) headers['Content-Type'] = 'application/json';
  if (APP_STATE.apiKey && APP_STATE.apiKey.trim()) {
    headers['X-API-Key'] = APP_STATE.apiKey.trim();
  }
  return headers;
}

async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...getHeaders(!(options.body instanceof FormData)),
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (err && err.error) msg = err.error;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  getHealth() {
    return requestJson('/api/health', { headers: getHeaders(false) });
  },

  listSounds(params = {}) {
    const qs = new URLSearchParams();
    if (params.profile) qs.set('profile', params.profile);
    if (params.category) qs.set('category', params.category);
    if (params.tag) qs.set('tag', params.tag);
    if (params.q) qs.set('q', params.q);
    const query = qs.toString();
    return requestJson(`/api/sounds${query ? `?${query}` : ''}`);
  },

  uploadSound(formData) {
    return requestJson('/api/sounds', {
      method: 'POST',
      body: formData,
    });
  },

  updateSound(id, patch) {
    return requestJson(`/api/sounds/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteSound(id) {
    return requestJson(`/api/sounds/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  triggerSound(id, payload = {}) {
    return requestJson(`/api/sounds/${encodeURIComponent(id)}/trigger`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  stopPlayback(source = 'ui') {
    return requestJson('/api/playback/stop', {
      method: 'POST',
      body: JSON.stringify({ source }),
    });
  },

  getPlaybackState() {
    return requestJson('/api/playback/state');
  },

  updatePlaybackState(patch) {
    return requestJson('/api/playback/state', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  listProfiles() {
    return requestJson('/api/profiles');
  },

  createProfile(name) {
    return requestJson('/api/profiles', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  deleteProfile(id) {
    return requestJson(`/api/profiles/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async exportLibraryZip(profileId = null) {
    const qs = profileId && profileId !== '*' ? `?profile=${encodeURIComponent(profileId)}` : '';
    const res = await fetch(`/api/library/export${qs}`, {
      headers: getHeaders(false),
    });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    return res.blob();
  },

  importLibraryZip(file) {
    const fd = new FormData();
    fd.append('file', file);
    return requestJson('/api/library/import', {
      method: 'POST',
      body: fd,
    });
  },

  subscribeEvents(handlers = {}) {
    const es = new EventSource('/api/events');
    const bind = (eventName, fn) => {
      if (typeof fn === 'function') {
        es.addEventListener(eventName, (e) => {
          try {
            fn(JSON.parse(e.data));
          } catch {}
        });
      }
    };
    bind('hello', handlers.onHello);
    bind('library.updated', handlers.onLibraryUpdated);
    bind('profile.changed', handlers.onProfileChanged);
    bind('playback.state', handlers.onPlaybackState);
    bind('sound.triggered', handlers.onSoundTriggered);
    bind('playback.stopped', handlers.onPlaybackStopped);
    return es;
  },
};
