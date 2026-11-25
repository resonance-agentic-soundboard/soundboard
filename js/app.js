import {
  APP_STATE,
  DEFAULT_PRESET_SOUNDS,
  getSoundProfiles,
  getSoundCategory,
  getSoundTags,
  isSoundOnProfile
} from './core.js';
import { storage } from './storage.js';
import { audio } from './audio.js';
import { showToast } from './ui_helpers.js';
import {
  triggerSoundPlayback,
  dispatchBotStop,
  syncSettingsModalUI,
  syncSoundboardProfileToBot,
  updateBotHeaderStatus,
  closeSettingsModal,
  isSettingsModalActive,
  initSettingsModal
} from './bot_relay.js';
import {
  refreshSoundboardView,
  closeTagTray,
  focusSearchInput,
  initGridAndFilters
} from './grid_view.js';
import {
  closeDrawer,
  isDrawerOpen,
  renderProfiles,
  initProfilesDrawer
} from './profiles_drawer.js';
import {
  closeUploadModal,
  isUploadModalActive,
  initUploadModal
} from './upload_modal.js';
import {
  openEditSoundModal,
  closeEditSoundModal,
  isEditSoundModalActive,
  openRemovePrompt,
  closeRemovePrompt,
  isRemovePromptActive,
  initSoundModals
} from './sound_modals.js';
import {
  closeExportLibraryModal,
  isExportLibraryModalActive,
  closeImportLibraryModal,
  isImportLibraryModalActive,
  initTransferModals
} from './transfer_modal.js';

export async function loadSoundCatalog() {
  await storage.init();
  const customSounds = await storage.getAllSounds();

  const normalizedCustom = customSounds.map(s => {
    if (!s.profiles) s.profiles = getSoundProfiles(s);
    if (!s.category) s.category = getSoundCategory(s);
    if (!s.tags) s.tags = getSoundTags(s);
    if (typeof s.volume !== 'number') s.volume = 1.0;
    return s;
  });

  const savedIds = new Set(normalizedCustom.map(s => s.id));
  const remainingPresets = DEFAULT_PRESET_SOUNDS.filter(p => !savedIds.has(p.id));

  APP_STATE.sounds = [...normalizedCustom, ...remainingPresets];
  syncSettingsModalUI();
  renderProfiles();
  refreshSoundboardView();
  if (APP_STATE.routingMode === 'bot') {
    syncSoundboardProfileToBot();
    updateBotHeaderStatus(false);
  }
}

initGridAndFilters({
  onEditSound: openEditSoundModal,
  onRemoveSound: openRemovePrompt
});
initProfilesDrawer();
initSettingsModal({ closeDrawer });
initUploadModal({ closeDrawer });
initSoundModals();
initTransferModals({ closeDrawer, loadSoundCatalog });

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (APP_STATE.isTagTrayOpen) {
      closeTagTray();
      return;
    }
    if (isRemovePromptActive()) {
      closeRemovePrompt();
      return;
    }
    if (isEditSoundModalActive()) {
      closeEditSoundModal();
      return;
    }
    if (isUploadModalActive()) {
      closeUploadModal();
      return;
    }
    if (isSettingsModalActive()) {
      closeSettingsModal();
      return;
    }
    if (isExportLibraryModalActive()) {
      closeExportLibraryModal();
      return;
    }
    if (isImportLibraryModalActive()) {
      closeImportLibraryModal();
      return;
    }
    if (isDrawerOpen()) {
      closeDrawer();
      return;
    }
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
    if (APP_STATE.routingMode === 'bot') {
      dispatchBotStop();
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

window.addEventListener('resonance:sync', (event) => {
  const endpoints = event?.detail?.endpoints;
  if (!endpoints) return;
  let changed = false;
  if (endpoints.bot && endpoints.bot !== APP_STATE.botWebhookUrl) {
    APP_STATE.botWebhookUrl = endpoints.bot;
    changed = true;
  }
  if (endpoints.videology && endpoints.videology !== APP_STATE.videologyUrl) {
    APP_STATE.videologyUrl = endpoints.videology;
    changed = true;
  }
  if (changed) {
    syncSettingsModalUI();
    if (APP_STATE.routingMode === 'bot') {
      syncSoundboardProfileToBot();
      updateBotHeaderStatus(false);
    }
  }
});

window.addEventListener('DOMContentLoaded', () => {
  loadSoundCatalog();
  document.body.addEventListener('click', () => audio.init(), { once: true });
});
