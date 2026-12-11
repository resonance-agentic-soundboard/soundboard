import {
  APP_STATE,
  getBotBaseUrl,
  getSoundProfiles,
  getSoundCategory,
  getSoundTags,
  getSoundVolume
} from './core.js';
import { storage } from './storage.js';
import { escapeHtml, showToast, createTagChipController } from './ui_helpers.js';
import { cacheSoundToBot, deleteSoundFromBot, triggerSoundPlayback } from './bot_relay.js';
import { refreshSoundboardView } from './grid_view.js';

// Unlink / Delete Prompt Modal
const removePromptModal = document.getElementById('removePromptModal');
const removePromptBackdrop = document.getElementById('removePromptBackdrop');
const closeRemovePromptBtn = document.getElementById('closeRemovePromptBtn');
const cancelRemoveBtn = document.getElementById('cancelRemoveBtn');
const unlinkFromProfileBtn = document.getElementById('unlinkFromProfileBtn');
const deletePermanentBtn = document.getElementById('deletePermanentBtn');
const removeSoundTitle = document.getElementById('removeSoundTitle');

// Edit Sound Metadata & Volume Modal
const editSoundModal = document.getElementById('editSoundModal');
const editSoundBackdrop = document.getElementById('editSoundBackdrop');
const closeEditSoundModalBtn = document.getElementById('closeEditSoundModalBtn');
const cancelEditSoundBtn = document.getElementById('cancelEditSoundBtn');
const editSoundForm = document.getElementById('editSoundForm');
const editSoundVolSlider = document.getElementById('editSoundVolSlider');
const editSoundVolLabel = document.getElementById('editSoundVolLabel');
const previewEditSoundBtn = document.getElementById('previewEditSoundBtn');
const editTagInputBox = document.getElementById('editTagInputBox');
const editTagChipsList = document.getElementById('editTagChipsList');
const editSoundTagInput = document.getElementById('editSoundTagInput');
const editSoundProfilesList = document.getElementById('editSoundProfilesList');

let soundTargetedForRemoval = null;
let soundBeingEdited = null;

const editTagCtrl = createTagChipController({
  boxEl: editTagInputBox,
  chipsEl: editTagChipsList,
  inputEl: editSoundTagInput,
  updatePlaceholder: false
});

export function openRemovePrompt(sound) {
  soundTargetedForRemoval = sound;
  removeSoundTitle.textContent = `Remove "${sound.title}"`;
  const currentProfileObj = APP_STATE.profiles.find(p => p.id === APP_STATE.profile) || { name: 'Current Profile' };
  document.getElementById('removeSoundDesc').textContent =
    `Choose whether to remove this button from "${currentProfileObj.name}" or permanently delete the audio asset from your library.`;
  removePromptModal.classList.add('active');
}

export function closeRemovePrompt() {
  removePromptModal.classList.remove('active');
  soundTargetedForRemoval = null;
}

export function isRemovePromptActive() {
  return removePromptModal.classList.contains('active');
}

export function openEditSoundModal(sound) {
  soundBeingEdited = sound;
  const vol = getSoundVolume(sound);
  editSoundVolSlider.value = vol;
  editSoundVolLabel.textContent = `${Math.round(vol * 100)}%`;

  document.getElementById('editSoundTitleInput').value = sound.title || '';
  document.getElementById('editSoundCategoryInput').value = getSoundCategory(sound);
  document.getElementById('editSoundMnemonicInput').value = sound.mnemonic || '';
  document.getElementById('editSoundDescInput').value = sound.desc || '';

  const sourceGroup = document.getElementById('editSoundSourceGroup');
  if (sound.sourceUrl) {
    sourceGroup.style.display = 'flex';
    const linkEl = document.getElementById('editSoundSourceLink');
    const timeEl = document.getElementById('editSoundSourceTime');
    linkEl.href = /^https?:\/\//i.test(sound.sourceUrl) ? sound.sourceUrl : '#';
    linkEl.textContent = sound.sourceUrl;
    if (sound.sourceTime) {
      timeEl.style.display = 'inline-block';
      timeEl.textContent = sound.sourceTime;
    } else {
      timeEl.style.display = 'none';
    }
  } else {
    sourceGroup.style.display = 'none';
  }

  editTagCtrl.setTags(getSoundTags(sound));

  const colorRadio = document.querySelector(`input[name="editButtonColor"][value="${sound.color || 'emerald'}"]`);
  if (colorRadio) colorRadio.checked = true;

  const assigned = getSoundProfiles(sound);
  const isAll = assigned.includes('*');
  editSoundProfilesList.innerHTML = '';
  APP_STATE.profiles.forEach(p => {
    const label = document.createElement('label');
    label.className = 'profile-check-chip';
    const checked = isAll || assigned.includes(p.id);
    label.innerHTML = `<input type="checkbox" value="${escapeHtml(p.id)}" ${checked ? 'checked' : ''}><span>${escapeHtml(p.name)}</span>`;
    editSoundProfilesList.appendChild(label);
  });

  editSoundModal.classList.add('active');
}

export function closeEditSoundModal() {
  editSoundModal.classList.remove('active');
  soundBeingEdited = null;
}

export function isEditSoundModalActive() {
  return editSoundModal.classList.contains('active');
}

export function initSoundModals() {
  closeRemovePromptBtn.addEventListener('click', closeRemovePrompt);
  cancelRemoveBtn.addEventListener('click', closeRemovePrompt);
  removePromptBackdrop.addEventListener('click', closeRemovePrompt);

  unlinkFromProfileBtn.addEventListener('click', async () => {
    if (!soundTargetedForRemoval) return;
    const sound = soundTargetedForRemoval;
    const currentProfile = APP_STATE.profile;
    const profs = getSoundProfiles(sound);

    sound.profiles = profs.filter(id => id !== currentProfile && id !== '*');
    if (!sound.isBuiltin) await storage.saveSound(sound);

    if (APP_STATE.routingMode === 'bot') {
      const baseUrl = getBotBaseUrl();
      if (baseUrl) {
        cacheSoundToBot(baseUrl, sound).catch(() => {});
      }
    }

    refreshSoundboardView();
    closeRemovePrompt();
    showToast('Removed from this profile sheet (Remains in Library)', 'info');
  });

  deletePermanentBtn.addEventListener('click', async () => {
    if (!soundTargetedForRemoval) return;
    const sound = soundTargetedForRemoval;

    if (!sound.isBuiltin) {
      await storage.deleteSound(sound.id);
    }
    APP_STATE.sounds = APP_STATE.sounds.filter(s => s.id !== sound.id);
    await deleteSoundFromBot(sound.id);

    refreshSoundboardView();
    closeRemovePrompt();
    showToast(`Permanently deleted "${sound.title}" from library`, 'info');
  });

  editSoundVolSlider.addEventListener('input', () => {
    editSoundVolLabel.textContent = `${Math.round(parseFloat(editSoundVolSlider.value) * 100)}%`;
  });

  previewEditSoundBtn.addEventListener('click', () => {
    if (!soundBeingEdited) return;
    const tempSound = {
      ...soundBeingEdited,
      volume: parseFloat(editSoundVolSlider.value)
    };
    triggerSoundPlayback(tempSound, null);
  });

  closeEditSoundModalBtn.addEventListener('click', closeEditSoundModal);
  cancelEditSoundBtn.addEventListener('click', closeEditSoundModal);
  editSoundBackdrop.addEventListener('click', closeEditSoundModal);

  editSoundForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!soundBeingEdited) return;

    const editedSound = soundBeingEdited;
    editTagCtrl.flushInput();
    const editedTags = editTagCtrl.getTags();

    editedSound.title = document.getElementById('editSoundTitleInput').value.trim();
    editedSound.category = document.getElementById('editSoundCategoryInput').value.trim() || 'General';
    editedSound.mnemonic = document.getElementById('editSoundMnemonicInput').value.trim().toUpperCase();
    editedSound.desc = document.getElementById('editSoundDescInput').value.trim();
    editedSound.volume = parseFloat(editSoundVolSlider.value);
    editedSound.tags = editedTags;
    editedSound.tag = editedTags.join(', ');
    editedSound.color = document.querySelector('input[name="editButtonColor"]:checked')?.value || 'emerald';

    const selectedProfs = Array.from(editSoundProfilesList.querySelectorAll('input:checked')).map(cb => cb.value);
    editedSound.profiles = selectedProfs;

    await storage.saveSound(editedSound);

    if (APP_STATE.routingMode === 'bot') {
      const baseUrl = getBotBaseUrl();
      if (baseUrl) {
        cacheSoundToBot(baseUrl, editedSound).catch(() => {});
      }
    }

    refreshSoundboardView();
    closeEditSoundModal();
    showToast(`Saved "${editedSound.title}" (${Math.round(editedSound.volume * 100)}% vol)`, 'info');
  });
}
