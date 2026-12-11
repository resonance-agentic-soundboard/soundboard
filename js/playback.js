import { APP_STATE, getSoundVolume, saveSettingsToStorage } from './core.js';
import { audio } from './audio.js';
import { api } from './api_client.js';
import { escapeHtml, showToast } from './ui_helpers.js';

const settingsModal = document.getElementById('settingsModal');
const settingsModalBackdrop = document.getElementById('settingsModalBackdrop');
const openSettingsModalBtn = document.getElementById('openSettingsModalBtn');
const closeSettingsModalBtn = document.getElementById('closeSettingsModalBtn');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const apiKeyInput = document.getElementById('apiKeyInput');
const serverDiagStatusText = document.getElementById('serverDiagStatusText');
const testServerConnBtn = document.getElementById('testServerConnBtn');
const serverHeaderStatusPill = document.getElementById('botHeaderStatusPill');
const serverHeaderStatusText = document.getElementById('botHeaderStatusText');

export async function dispatchExternalTrigger(sound, buttonEl) {
  if (!APP_STATE.stackMode) {
    document.querySelectorAll('.sound-btn').forEach(b => b.classList.remove('is-playing'));
  }
  if (buttonEl) buttonEl.classList.add('is-playing');

  try {
    await api.triggerSound(sound.id, {
      volume: getSoundVolume(sound),
      stackMode: APP_STATE.stackMode,
      source: 'ui',
    });

    if (APP_STATE.outputMode === 'external') {
      const estDurationMs = sound.isBuiltin && sound.synthType
        ? audio.getSynthDuration(sound.synthType) * 1000
        : (sound.durationMs || 1200);
      setTimeout(() => {
        if (buttonEl) buttonEl.classList.remove('is-playing');
      }, estDurationMs);
    }
  } catch (err) {
    if (buttonEl) buttonEl.classList.remove('is-playing');
    showToast(`Trigger failed: ${err.message}`, 'error');
  }
}

export async function dispatchExternalStop() {
  try {
    await api.stopPlayback('ui');
  } catch {}
}

export async function triggerSoundPlayback(sound, buttonEl) {
  const mode = APP_STATE.outputMode || 'local';

  if (mode === 'external' || mode === 'both') {
    dispatchExternalTrigger(sound, buttonEl);
    if (mode === 'external') return;
  }

  if (buttonEl) buttonEl.classList.add('is-playing');
  await audio.playSound(sound, () => {
    if (buttonEl) buttonEl.classList.remove('is-playing');
  });
}

export function syncSettingsModalUI() {
  const mode = APP_STATE.outputMode || 'local';
  const radio = document.querySelector(`input[name="outputMode"][value="${mode}"]`);
  if (radio) radio.checked = true;
  if (apiKeyInput) apiKeyInput.value = APP_STATE.apiKey || '';

  const badge = document.getElementById('drawerRoutingModeBadge');
  if (badge) {
    if (mode === 'external') badge.textContent = 'External (API / WS)';
    else if (mode === 'both') badge.textContent = 'Local + External';
    else badge.textContent = 'Local Browser';
  }
  audio.updateStopButtonState();
}

export async function updateServerHeaderStatus(showDiagMessage = false) {
  if (!serverHeaderStatusPill) return;
  try {
    const data = await api.getHealth();
    serverHeaderStatusPill.style.display = 'inline-flex';
    serverHeaderStatusPill.className = 'bot-status-pill visible online';
    const wsCount = Number(data.wsClients) || 0;
    serverHeaderStatusText.textContent = wsCount > 0 ? `LIVE • ${wsCount} WS` : 'API READY';
    if (showDiagMessage && serverDiagStatusText) {
      serverDiagStatusText.innerHTML = `<span style="color: var(--brand);">Connected to Soundboard API v${escapeHtml(data.version || '2.0.0')}</span><br>Sounds: <strong>${Number(data.soundsCount) || 0}</strong> &bull; Profiles: <strong>${Number(data.profilesCount) || 0}</strong> &bull; WS Listeners: <strong>${wsCount}</strong>`;
    }
  } catch (err) {
    serverHeaderStatusPill.style.display = 'inline-flex';
    serverHeaderStatusPill.className = 'bot-status-pill visible offline';
    serverHeaderStatusText.textContent = 'API OFFLINE';
    if (showDiagMessage && serverDiagStatusText) {
      serverDiagStatusText.innerHTML = `<span style="color: var(--danger);">Cannot reach Soundboard API: ${escapeHtml(err.message)}</span>`;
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
    updateServerHeaderStatus(true);
  });

  if (serverHeaderStatusPill) {
    serverHeaderStatusPill.addEventListener('click', () => {
      syncSettingsModalUI();
      settingsModal.classList.add('active');
      updateServerHeaderStatus(true);
    });
  }

  closeSettingsModalBtn.addEventListener('click', closeSettingsModal);
  settingsModalBackdrop.addEventListener('click', closeSettingsModal);

  if (testServerConnBtn) {
    testServerConnBtn.addEventListener('click', async () => {
      if (serverDiagStatusText) serverDiagStatusText.textContent = 'Checking Soundboard API health...';
      await updateServerHeaderStatus(true);
    });
  }

  saveSettingsBtn.addEventListener('click', async () => {
    const mode = document.querySelector('input[name="outputMode"]:checked')?.value || 'local';
    APP_STATE.outputMode = mode;
    APP_STATE.apiKey = apiKeyInput ? apiKeyInput.value.trim() : '';

    saveSettingsToStorage();
    syncSettingsModalUI();
    closeSettingsModal();
    showToast('Settings saved', 'info');
    updateServerHeaderStatus(false);
  });
}
