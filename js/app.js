import {
  APP_STATE,
  getSoundProfiles,
  getSoundCategory,
  getSoundTags,
  isSoundOnProfile,
} from './core.js';
import { api } from './api_client.js';
import { audio } from './audio.js';
import { showToast } from './ui_helpers.js';
import {
  triggerSoundPlayback,
  dispatchExternalStop,
  syncSettingsModalUI,
  updateServerHeaderStatus,
  closeSettingsModal,
  isSettingsModalActive,
  initSettingsModal,
} from './playback.js';
import {
  refreshSoundboardView,
  closeTagTray,
  focusSearchInput,
  initGridAndFilters,
} from './grid_view.js';
import {
  closeDrawer,
  isDrawerOpen,
  renderProfiles,
  initProfilesDrawer,
} from './profiles_drawer.js';
import {
  closeUploadModal,
  isUploadModalActive,
  initUploadModal,
} from './upload_modal.js';
import {
  openEditSoundModal,
  closeEditSoundModal,
  isEditSoundModalActive,
  openRemovePrompt,
  closeRemovePrompt,
  isRemovePromptActive,
  initSoundModals,
} from './sound_modals.js';
import {
  closeExportLibraryModal,
  isExportLibraryModalActive,
  closeImportLibraryModal,
  isImportLibraryModalActive,
  initTransferModals,
} from './transfer_modal.js';

export async function loadSoundCatalog() {
  try {
    const [soundsRes, profilesRes, stateRes] = await Promise.all([
      api.listSounds(),
      api.listProfiles(),
      api.getPlaybackState(),
    ]);

    APP_STATE.profiles = profilesRes.profiles || [];
    APP_STATE.profile = stateRes.activeProfileId || (APP_STATE.profiles[0]?.id ?? 'default');
    APP_STATE.stackMode = Boolean(stateRes.stackMode);
    APP_STATE.masterVolume = typeof stateRes.masterVolume === 'number' ? stateRes.masterVolume : 1.0;

    APP_STATE.sounds = (soundsRes.sounds || []).map(s => ({
      ...s,
      profiles: getSoundProfiles(s),
      category: getSoundCategory(s),
      tags: getSoundTags(s),
      volume: typeof s.volume === 'number' ? s.volume : 1.0,
    }));

    syncDeckToolbarUI();
    syncSettingsModalUI();
    renderProfiles();
    refreshSoundboardView();
    updateServerHeaderStatus(false);
  } catch (err) {
    showToast(`Failed to load soundboard: ${err.message}`, 'error');
  }
}

function syncDeckToolbarUI() {
  const stackBtn = document.getElementById('stackModeToggle');
  const stackText = document.getElementById('stackStatusText');
  const stackDot = document.getElementById('stackIndicatorDot');
  if (stackBtn && stackText && stackDot) {
    stackText.textContent = APP_STATE.stackMode ? 'OVERLAP' : 'CUT';
    stackBtn.classList.toggle('is-active', APP_STATE.stackMode);
    stackDot.classList.toggle('is-on', APP_STATE.stackMode);
  }

  const volSlider = document.getElementById('masterVolSlider');
  const volLabel = document.getElementById('masterVolLabel');
  if (volSlider && volLabel) {
    volSlider.value = APP_STATE.masterVolume;
    volLabel.textContent = `${Math.round(APP_STATE.masterVolume * 100)}%`;
  }
  audio.setMasterVolume(APP_STATE.masterVolume);
}

function initRealtimeSync() {
  api.subscribeEvents({
    onLibraryUpdated: () => loadSoundCatalog(),
    onProfileChanged: () => loadSoundCatalog(),
    onPlaybackState: (data) => {
      if (!data?.state) return;
      APP_STATE.stackMode = Boolean(data.state.stackMode);
      APP_STATE.masterVolume = typeof data.state.masterVolume === 'number' ? data.state.masterVolume : 1.0;
      if (data.state.activeProfileId && data.state.activeProfileId !== APP_STATE.profile) {
        APP_STATE.profile = data.state.activeProfileId;
        renderProfiles();
        refreshSoundboardView();
      }
      syncDeckToolbarUI();
    },
    onPlaybackStopped: (data) => {
      if (data?.triggeredBy !== 'ui') {
        audio.stopAll();
      }
    },
  });
}

initGridAndFilters({
  onEditSound: openEditSoundModal,
  onRemoveSound: openRemovePrompt,
});
initProfilesDrawer();
initSettingsModal({ closeDrawer });
initUploadModal({ closeDrawer });
initSoundModals();
initTransferModals({ closeDrawer, loadSoundCatalog });

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (APP_STATE.isTagTrayOpen) return closeTagTray();
    if (isRemovePromptActive()) return closeRemovePrompt();
    if (isEditSoundModalActive()) return closeEditSoundModal();
    if (isUploadModalActive()) return closeUploadModal();
    if (isSettingsModalActive()) return closeSettingsModal();
    if (isExportLibraryModalActive()) return closeExportLibraryModal();
    if (isImportLibraryModalActive()) return closeImportLibraryModal();
    if (isDrawerOpen()) return closeDrawer();
  }

  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    if (e.key === 'Escape') document.activeElement.blur();
    return;
  }

  if (e.key === '/') {
    e.preventDefault();
    focusSearchInput();
    return;
  }

  if (e.key === 'Escape' || e.code === 'Space') {
    e.preventDefault();
    audio.stopAll();
    if (APP_STATE.outputMode === 'external' || APP_STATE.outputMode === 'both') {
      dispatchExternalStop();
    }
    showToast('All audio playback stopped', 'info');
    return;
  }

  const key = e.key.toUpperCase();
  const currentProfileSounds = APP_STATE.sounds.filter(item => isSoundOnProfile(item, APP_STATE.profile));
  const matched = currentProfileSounds.find(s => s.mnemonic && s.mnemonic.toUpperCase() === key);
  if (matched) {
    const btn = document.querySelector(`[data-id="${matched.id}"]`);
    triggerSoundPlayback(matched, btn);
  }
});

window.addEventListener('DOMContentLoaded', () => {
  loadSoundCatalog();
  initRealtimeSync();
  document.body.addEventListener('click', () => audio.init(), { once: true });
});
