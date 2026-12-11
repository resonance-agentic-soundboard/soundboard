import {
  APP_STATE,
  getBotBaseUrl,
  getVideologyBaseUrl,
  getBotHeaders,
  getSoundProfiles,
  getSoundCategory,
  getSoundTags,
  getSoundVolume,
  saveRoutingSettingsToStorage
} from './core.js';
import { audio } from './audio.js';
import { escapeHtml, showToast } from './ui_helpers.js';

const settingsModal = document.getElementById('settingsModal');
const settingsModalBackdrop = document.getElementById('settingsModalBackdrop');
const openSettingsModalBtn = document.getElementById('openSettingsModalBtn');
const closeSettingsModalBtn = document.getElementById('closeSettingsModalBtn');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const botSettingsSection = document.getElementById('botSettingsSection');
const botApiUrlInput = document.getElementById('botApiUrlInput');
const videologyApiUrlInput = document.getElementById('videologyApiUrlInput');
const botApiKeyInput = document.getElementById('botApiKeyInput');
const botLocalMonitorCheckbox = document.getElementById('botLocalMonitorCheckbox');
const botDiagStatusText = document.getElementById('botDiagStatusText');
const testBotConnBtn = document.getElementById('testBotConnBtn');
const syncLibraryToBotBtn = document.getElementById('syncLibraryToBotBtn');
const botHeaderStatusPill = document.getElementById('botHeaderStatusPill');
const botHeaderStatusText = document.getElementById('botHeaderStatusText');

export async function extractSoundAudioDataUrl(sound) {
  if (sound.audioData) return sound.audioData;
  if (sound.isBuiltin && sound.synthType) {
    return await audio.renderBuiltinToWavDataUrl(sound.synthType);
  }
  return null;
}

export function resolveProfileNamesForSound(sound) {
  const ids = getSoundProfiles(sound);
  if (!ids.length || ids.includes('*')) return ['*'];
  const names = ids
    .map(id => APP_STATE.profiles.find(p => p.id === id)?.name)
    .filter(Boolean);
  return names.length ? names : ['*'];
}

export async function cacheSoundToBot(baseUrl, sound) {
  const audioData = await extractSoundAudioDataUrl(sound);
  const res = await fetch(`${baseUrl}/api/sounds/cache`, {
    method: 'POST',
    headers: getBotHeaders(true),
    body: JSON.stringify({
      soundId: sound.id,
      title: sound.title,
      category: getSoundCategory(sound),
      tags: getSoundTags(sound),
      profiles: resolveProfileNamesForSound(sound),
      desc: sound.desc || '',
      audioData,
      sourceUrl: sound.sourceUrl || null,
      sourceTime: sound.sourceTime || null,
      volume: getSoundVolume(sound)
    })
  });
  if (!res.ok) {
    throw new Error(`Cache upload failed (${res.status})`);
  }
  return await res.json();
}

export async function syncSoundboardProfileToBot(explicitBaseUrl = null) {
  if (!explicitBaseUrl && APP_STATE.routingMode !== 'bot') return null;
  const baseUrl = getBotBaseUrl(explicitBaseUrl || APP_STATE.botWebhookUrl);
  if (!baseUrl) return null;
  const activeObj = APP_STATE.profiles.find(p => p.id === APP_STATE.profile);
  try {
    const res = await fetch(`${baseUrl}/api/soundboard/profile`, {
      method: 'POST',
      headers: getBotHeaders(true),
      body: JSON.stringify({
        profiles: APP_STATE.profiles.map(p => ({ id: p.id, name: p.name })),
        activeProfileId: APP_STATE.profile || '',
        activeProfileName: activeObj?.name || ''
      })
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    return null;
  }
}

export async function deleteSoundFromBot(soundId) {
  const baseUrl = getBotBaseUrl();
  if (!baseUrl) return;
  try {
    await fetch(`${baseUrl}/api/sounds/${encodeURIComponent(soundId)}`, {
      method: 'DELETE',
      headers: getBotHeaders(false)
    });
  } catch (err) {
    // Ignore if bot is offline
  }
}

export async function dispatchBotPlay(sound, buttonEl) {
  const baseUrl = getBotBaseUrl();
  if (!baseUrl) {
    showToast('Set your Discord Bot URL in Settings & Routing first', 'error');
    return;
  }

  if (!APP_STATE.stackMode) {
    document.querySelectorAll('.sound-btn').forEach(b => b.classList.remove('is-playing'));
  }
  if (buttonEl) buttonEl.classList.add('is-playing');

  const effectiveVolume = Math.min(1.5, Math.max(0, getSoundVolume(sound) * APP_STATE.masterVolume));

  const playPayload = JSON.stringify({
    soundId: sound.id,
    title: sound.title,
    category: getSoundCategory(sound),
    tags: getSoundTags(sound),
    stackMode: APP_STATE.stackMode,
    volume: effectiveVolume
  });

  try {
    let res = await fetch(`${baseUrl}/api/play`, {
      method: 'POST',
      headers: getBotHeaders(true),
      body: playPayload
    });

    if (res.status === 404) {
      showToast(`Syncing "${sound.title}" to bot cache...`, 'info');
      await cacheSoundToBot(baseUrl, sound);
      res = await fetch(`${baseUrl}/api/play`, {
        method: 'POST',
        headers: getBotHeaders(true),
        body: playPayload
      });
    }

    if (res.status === 409) {
      if (buttonEl) buttonEl.classList.remove('is-playing');
      showToast('Bot is not in a voice channel — run /join in Discord first', 'error');
      updateBotHeaderStatus(false);
      return;
    }

    if (res.status === 401) {
      if (buttonEl) buttonEl.classList.remove('is-playing');
      showToast('Bot rejected API Key (401 Unauthorized)', 'error');
      return;
    }

    if (!res.ok) {
      if (buttonEl) buttonEl.classList.remove('is-playing');
      showToast(`Bot playback error (${res.status})`, 'error');
      return;
    }

    const estDurationMs = sound.isBuiltin && sound.synthType
      ? audio.getSynthDuration(sound.synthType) * 1000
      : 1200;

    setTimeout(() => {
      if (buttonEl && !APP_STATE.botLocalMonitor) {
        buttonEl.classList.remove('is-playing');
      }
    }, estDurationMs);
  } catch (err) {
    if (buttonEl) buttonEl.classList.remove('is-playing');
    showToast('Cannot reach Discord Bot API — check URL & container', 'error');
    updateBotHeaderStatus(false);
  }
}

export async function dispatchBotStop() {
  const baseUrl = getBotBaseUrl();
  if (!baseUrl) return;
  try {
    await fetch(`${baseUrl}/api/stop`, {
      method: 'POST',
      headers: getBotHeaders(false)
    });
  } catch (e) {}
}

export async function triggerSoundPlayback(sound, buttonEl) {
  if (APP_STATE.routingMode === 'bot') {
    dispatchBotPlay(sound, buttonEl);
    if (!APP_STATE.botLocalMonitor) {
      return;
    }
  }

  if (buttonEl) buttonEl.classList.add('is-playing');

  await audio.playSound(sound, () => {
    if (buttonEl) buttonEl.classList.remove('is-playing');
  });
}

export function syncSettingsModalUI() {
  const radio = document.querySelector(`input[name="routingMode"][value="${APP_STATE.routingMode}"]`);
  if (radio) radio.checked = true;
  botSettingsSection.style.display = APP_STATE.routingMode === 'bot' ? 'flex' : 'none';
  botApiUrlInput.value = APP_STATE.botWebhookUrl || 'http://127.0.0.1:8443';
  if (videologyApiUrlInput) videologyApiUrlInput.value = APP_STATE.videologyUrl || 'http://127.0.0.1:8445';
  botApiKeyInput.value = APP_STATE.botApiKey || '';
  botLocalMonitorCheckbox.checked = APP_STATE.botLocalMonitor;
  document.getElementById('drawerRoutingModeBadge').textContent =
    APP_STATE.routingMode === 'local' ? 'Local (VoiceMeeter)' : 'Discord Bot Relay';
  audio.updateStopButtonState();
}

export async function updateBotHeaderStatus(showDiagMessage = false) {
  if (APP_STATE.routingMode !== 'bot') {
    botHeaderStatusPill.classList.remove('visible');
    return;
  }

  botHeaderStatusPill.classList.add('visible');
  const baseUrl = getBotBaseUrl(
    settingsModal.classList.contains('active') ? botApiUrlInput.value : APP_STATE.botWebhookUrl
  );

  if (!baseUrl) {
    botHeaderStatusPill.className = 'bot-status-pill visible offline';
    botHeaderStatusText.textContent = 'NO BOT URL';
    if (showDiagMessage) {
      botDiagStatusText.innerHTML = '<span style="color: var(--danger);">Enter a valid Bot Base URL first.</span>';
    }
    return;
  }

  try {
    const res = await fetch(`${baseUrl}/api/health`);

    if (APP_STATE.routingMode !== 'bot') return botHeaderStatusPill.classList.remove('visible');

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (!data.botReady) {
      botHeaderStatusPill.className = 'bot-status-pill visible offline';
      botHeaderStatusText.textContent = 'BOT OFFLINE';
      if (showDiagMessage) {
        botDiagStatusText.innerHTML = `<span style="color: var(--danger);">API reachable, but Discord client not ready${data.botError ? ': ' + escapeHtml(data.botError) : '.'}</span>`;
      }
      return;
    }

    const safeBotUser = escapeHtml(data.botUser || 'Bot');
    const safeChannel = escapeHtml(data.channelName || 'Voice');
    const safeCachedCount = Number(data.cachedSounds) || 0;

    if (data.vcConnected) {
      botHeaderStatusPill.className = 'bot-status-pill visible online';
      botHeaderStatusText.textContent = `VC: ${data.channelName}`;
      if (showDiagMessage) {
        botDiagStatusText.innerHTML = `<span style="color: var(--brand);">Connected as <strong>${safeBotUser}</strong></span><br>Active VC: <strong>${safeChannel}</strong> &bull; Cached sounds: <strong>${safeCachedCount}</strong>`;
      }
    } else {
      botHeaderStatusPill.className = 'bot-status-pill visible warn';
      botHeaderStatusText.textContent = 'BOT READY (NO VC)';
      if (showDiagMessage) {
        botDiagStatusText.innerHTML = `<span style="color: var(--amber);">Connected as <strong>${safeBotUser}</strong>, but not in a voice channel.</span><br>Type <code>/join</code> in Discord &bull; Cached sounds: <strong>${safeCachedCount}</strong>`;
      }
    }
  } catch (err) {
    if (APP_STATE.routingMode !== 'bot') return botHeaderStatusPill.classList.remove('visible');

    botHeaderStatusPill.className = 'bot-status-pill visible offline';
    botHeaderStatusText.textContent = 'BOT UNREACHABLE';
    if (showDiagMessage) {
      botDiagStatusText.innerHTML = `<span style="color: var(--danger);">Cannot reach ${escapeHtml(baseUrl)}/api/health</span><br>Check that the Docker container is running and CORS/network is reachable.`;
    }
  }
}

export function closeSettingsModal() {
  settingsModal.classList.remove('active');
}

export function isSettingsModalActive() {
  return settingsModal.classList.contains('active');
}

export function initSettingsModal({ closeDrawer }) {
  openSettingsModalBtn.addEventListener('click', () => {
    closeDrawer();
    syncSettingsModalUI();
    settingsModal.classList.add('active');
    if (APP_STATE.routingMode === 'bot') {
      updateBotHeaderStatus(true);
    }
  });

  botHeaderStatusPill.addEventListener('click', () => {
    syncSettingsModalUI();
    settingsModal.classList.add('active');
    updateBotHeaderStatus(true);
  });

  closeSettingsModalBtn.addEventListener('click', closeSettingsModal);
  settingsModalBackdrop.addEventListener('click', closeSettingsModal);

  document.querySelectorAll('input[name="routingMode"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      botSettingsSection.style.display = e.target.value === 'bot' ? 'flex' : 'none';
    });
  });

  testBotConnBtn.addEventListener('click', async () => {
    botDiagStatusText.textContent = 'Checking bot health...';
    await updateBotHeaderStatus(true);
  });

  syncLibraryToBotBtn.addEventListener('click', async () => {
    const baseUrl = getBotBaseUrl(botApiUrlInput.value);
    if (!baseUrl) {
      showToast('Enter a Bot Base URL first', 'error');
      return;
    }

    APP_STATE.botApiKey = botApiKeyInput.value.trim();

    syncLibraryToBotBtn.disabled = true;
    testBotConnBtn.disabled = true;
    const total = APP_STATE.sounds.length;
    let synced = 0;

    try {
      await syncSoundboardProfileToBot(baseUrl);
      for (const sound of APP_STATE.sounds) {
        botDiagStatusText.textContent = `Syncing ${synced + 1} of ${total}: "${sound.title}"...`;
        await cacheSoundToBot(baseUrl, sound);
        synced++;
      }
      await syncSoundboardProfileToBot(baseUrl);
      botDiagStatusText.innerHTML = `<span style="color: var(--brand);">Synced all <strong>${synced}</strong> sounds (including built-in presets) to Resonance Bot!</span>`;
      showToast(`Synced ${synced} sounds to Discord Bot`, 'info');
      await updateBotHeaderStatus(false);
    } catch (err) {
      botDiagStatusText.innerHTML = `<span style="color: var(--danger);">Sync stopped at ${synced}/${total}: ${escapeHtml(err.message)}</span>`;
      showToast('Failed to sync library to bot', 'error');
    } finally {
      syncLibraryToBotBtn.disabled = false;
      testBotConnBtn.disabled = false;
    }
  });

  saveSettingsBtn.addEventListener('click', async () => {
    const mode = document.querySelector('input[name="routingMode"]:checked')?.value || 'local';
    APP_STATE.routingMode = mode;
    APP_STATE.botWebhookUrl = getBotBaseUrl(botApiUrlInput.value) || 'http://127.0.0.1:8443';
    if (videologyApiUrlInput) {
      APP_STATE.videologyUrl = getVideologyBaseUrl(videologyApiUrlInput.value) || 'http://127.0.0.1:8445';
    }
    APP_STATE.botApiKey = botApiKeyInput.value.trim();
    APP_STATE.botLocalMonitor = botLocalMonitorCheckbox.checked;

    saveRoutingSettingsToStorage();
    syncSettingsModalUI();
    closeSettingsModal();
    showToast('Settings saved', 'info');

    if (APP_STATE.routingMode === 'bot') {
      await syncSoundboardProfileToBot();
      await updateBotHeaderStatus(false);
    } else {
      botHeaderStatusPill.classList.remove('visible');
    }
  });
}
