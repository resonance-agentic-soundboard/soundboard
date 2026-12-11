export const DEFAULT_PROFILES = [
  { id: 'default', name: 'Default VC FX' },
  { id: 'gaming', name: 'Gaming Reactions' },
  { id: 'tabletop', name: 'Tabletop RPG' },
];

function loadClientSettings() {
  try {
    const stored = localStorage.getItem('resonance_soundboard_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      const mode = ['local', 'external', 'both'].includes(parsed.outputMode)
        ? parsed.outputMode
        : 'local';
      return {
        outputMode: mode,
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      };
    }
  } catch {}
  return {
    outputMode: 'local',
    apiKey: '',
  };
}

const initialSettings = loadClientSettings();

export const APP_STATE = {
  profiles: [...DEFAULT_PROFILES],
  profile: 'default',
  stackMode: false,
  masterVolume: 1.0,
  activeCategory: 'all',
  selectedTags: new Set(),
  tagTraySearchQuery: '',
  isTagTrayOpen: false,
  searchQuery: '',
  outputMode: initialSettings.outputMode,
  apiKey: initialSettings.apiKey,
  sounds: [],
};
window.APP_STATE = APP_STATE;

export function saveSettingsToStorage() {
  try {
    localStorage.setItem(
      'resonance_soundboard_settings',
      JSON.stringify({
        outputMode: APP_STATE.outputMode,
        apiKey: APP_STATE.apiKey,
      })
    );
  } catch {}
}

export function getSoundProfiles(sound) {
  if (Array.isArray(sound.profiles)) return sound.profiles;
  if (sound.profileId) return sound.profileId === 'all' ? ['*'] : [sound.profileId];
  return ['default'];
}

export function getSoundCategory(sound) {
  if (sound.category && typeof sound.category === 'string' && sound.category.trim()) {
    return sound.category.trim();
  }
  if (Array.isArray(sound.tags) && sound.tags.length > 0) {
    return sound.tags[0].trim();
  }
  if (typeof sound.tag === 'string' && sound.tag.trim()) {
    return sound.tag.split(',')[0].trim();
  }
  return 'General';
}

export function getSoundTags(sound) {
  let rawTags = [];
  if (Array.isArray(sound.tags) && sound.tags.length > 0) {
    rawTags = sound.tags;
  } else if (typeof sound.tag === 'string' && sound.tag.trim()) {
    rawTags = sound.tag.split(',').map(t => t.trim()).filter(Boolean);
  }
  return rawTags.map(t => t.trim()).filter(Boolean);
}

export function isSoundOnProfile(sound, profileId) {
  const profs = getSoundProfiles(sound);
  return profs.includes('*') || profs.includes(profileId);
}

export function getSoundVolume(sound) {
  if (sound && typeof sound.volume === 'number' && !Number.isNaN(sound.volume)) {
    return Math.max(0, Math.min(1.5, sound.volume));
  }
  return 1.0;
}
