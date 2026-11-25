export const DEFAULT_PROFILES = [
  { id: 'default', name: 'Default VC FX' },
  { id: 'gaming', name: 'Gaming Reactions' },
  { id: 'tabletop', name: 'Tabletop RPG' }
];

function loadSavedProfiles() {
  try {
    const stored = localStorage.getItem('resonance_profiles');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {}
  return [...DEFAULT_PROFILES];
}

function loadActiveProfileId(availableProfiles) {
  try {
    const stored = localStorage.getItem('resonance_active_profile');
    if (stored && availableProfiles.some(p => p.id === stored)) return stored;
  } catch (e) {}
  return availableProfiles[0] ? availableProfiles[0].id : 'default';
}

function loadRoutingSettings() {
  const host = window.location.hostname || '127.0.0.1';
  const origin = window.location.origin.replace(/\/+$/, '');
  const useProxyDefault = window.location.protocol === 'https:' || window.location.pathname.startsWith('/modules/');
  const defaultBotUrl = window.__RESONANCE_ENDPOINTS?.bot || (useProxyDefault ? `${origin}/proxy/bot` : `http://${host}:8443`);
  const defaultVideoUrl = window.__RESONANCE_ENDPOINTS?.videology || (useProxyDefault ? `${origin}/proxy/videology` : `http://${host}:8445`);
  const resolveUrl = (saved, fallback) => {
    if (typeof saved !== 'string' || !saved.trim()) return fallback;
    const trimmed = saved.trim();
    if (window.location.protocol === 'https:' && trimmed.startsWith('http://')) {
      return fallback;
    }
    return trimmed;
  };
  try {
    const stored = localStorage.getItem('resonance_routing_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      return {
        routingMode: parsed.routingMode === 'bot' ? 'bot' : 'local',
        botWebhookUrl: resolveUrl(parsed.botWebhookUrl, defaultBotUrl),
        videologyUrl: resolveUrl(parsed.videologyUrl, defaultVideoUrl),
        botApiKey: typeof parsed.botApiKey === 'string' ? parsed.botApiKey : '',
        botLocalMonitor: Boolean(parsed.botLocalMonitor)
      };
    }
  } catch (e) {}
  return {
    routingMode: 'local',
    botWebhookUrl: defaultBotUrl,
    videologyUrl: defaultVideoUrl,
    botApiKey: '',
    botLocalMonitor: false
  };
}

const initialProfiles = loadSavedProfiles();
const initialRouting = loadRoutingSettings();

export const APP_STATE = {
  profiles: initialProfiles,
  profile: loadActiveProfileId(initialProfiles),
  stackMode: false,
  masterVolume: 1.0,
  activeCategory: 'all',
  selectedTags: new Set(),
  tagTraySearchQuery: '',
  isTagTrayOpen: false,
  searchQuery: '',
  routingMode: initialRouting.routingMode,
  botWebhookUrl: initialRouting.botWebhookUrl,
  videologyUrl: initialRouting.videologyUrl,
  botApiKey: initialRouting.botApiKey,
  botLocalMonitor: initialRouting.botLocalMonitor,
  sounds: []
};
window.APP_STATE = APP_STATE;

export function saveProfilesToStorage() {
  try {
    localStorage.setItem('resonance_profiles', JSON.stringify(APP_STATE.profiles));
    localStorage.setItem('resonance_active_profile', APP_STATE.profile);
  } catch (e) {}
}

export function saveRoutingSettingsToStorage() {
  try {
    localStorage.setItem('resonance_routing_settings', JSON.stringify({
      routingMode: APP_STATE.routingMode,
      botWebhookUrl: APP_STATE.botWebhookUrl,
      videologyUrl: APP_STATE.videologyUrl,
      botApiKey: APP_STATE.botApiKey,
      botLocalMonitor: APP_STATE.botLocalMonitor
    }));
  } catch (e) {}
}

export function getBotBaseUrl(overrideUrl) {
  let url = (overrideUrl !== undefined ? overrideUrl : APP_STATE.botWebhookUrl || '').trim();
  url = url.replace(/\/+$/, '');
  url = url.replace(/\/api\/play$/i, '');
  url = url.replace(/\/api$/i, '');
  return url;
}

export function getVideologyBaseUrl(overrideUrl) {
  let url = (overrideUrl !== undefined ? overrideUrl : APP_STATE.videologyUrl || 'http://127.0.0.1:8445').trim();
  url = url.replace(/\/+$/, '');
  url = url.replace(/\/api\/youtube\/import$/i, '');
  url = url.replace(/\/api\/extract$/i, '');
  url = url.replace(/\/api$/i, '');
  return url;
}

export function getBotHeaders(includeJson = true) {
  const headers = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (APP_STATE.botApiKey && APP_STATE.botApiKey.trim()) {
    headers['X-API-Key'] = APP_STATE.botApiKey.trim();
  }
  return headers;
}

export const DEFAULT_PRESET_SOUNDS = [
  { id: 'fx_airhorn', title: 'Air Horn', desc: 'Classic MLG triple burst', mnemonic: '1', category: 'Memes', tags: ['MLG', 'Horn', 'Loud'], color: 'emerald', synthType: 'airhorn', isBuiltin: true, profiles: ['default'] },
  { id: 'fx_bruh', title: 'Bruh Moment', desc: 'Deep robotic resonance', mnemonic: '2', category: 'Memes', tags: ['Bruh', 'Robotic', 'Voice'], color: 'rose', synthType: 'bruh', isBuiltin: true, profiles: ['default'] },
  { id: 'fx_rimshot', title: 'Ba-Dum Tss', desc: 'Punchline rimshot strike', mnemonic: '3', category: 'Reactions', tags: ['Punchline', 'Drums', 'Joke'], color: 'amber', synthType: 'rimshot', isBuiltin: true, profiles: ['default'] },
  { id: 'fx_laser', title: 'Pew Laser', desc: 'Retro sci-fi blaster zap', mnemonic: '4', category: 'Gaming', tags: ['Sci-Fi', 'Retro', 'Blaster'], color: 'sky', synthType: 'laser', isBuiltin: true, profiles: ['default'] },
  { id: 'fx_sad', title: 'Sad Trombone', desc: 'Wah-wah-wah fail brass', mnemonic: '5', category: 'Reactions', tags: ['Fail', 'Brass', 'Wah'], color: 'purple', synthType: 'sad_trombone', isBuiltin: true, profiles: ['default'] },
  { id: 'fx_coin', title: '1-Up Coin', desc: 'Retro arcade pickup ding', mnemonic: '6', category: 'Gaming', tags: ['Arcade', 'Pickup', 'Retro'], color: 'amber', synthType: 'coin', isBuiltin: true, profiles: ['default'] },
  { id: 'fx_alarm', title: 'Red Alert', desc: 'Intense tactical siren', mnemonic: '7', category: 'FX', tags: ['Siren', 'Tactical', 'Alarm'], color: 'rose', synthType: 'siren', isBuiltin: true, profiles: ['default'] },
  { id: 'fx_quack', title: 'Rubber Duck', desc: 'Squeaky pitch chirp', mnemonic: '8', category: 'Memes', tags: ['Squeak', 'Toy', 'Quack'], color: 'emerald', synthType: 'quack', isBuiltin: true, profiles: ['default'] },
  { id: 'fx_boing', title: 'Spring Boing', desc: 'Cartoon elastic jump', mnemonic: '9', category: 'Reactions', tags: ['Cartoon', 'Bounce', 'Elastic'], color: 'sky', synthType: 'boing', isBuiltin: true, profiles: ['default'] },
  { id: 'fx_bassdrop', title: 'Sub Bass Drop', desc: 'Deep 808 sub impact', mnemonic: '0', category: 'FX', tags: ['808', 'Impact', 'Bass'], color: 'purple', synthType: 'bassdrop', isBuiltin: true, profiles: ['default'] }
];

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