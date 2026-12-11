import {
  APP_STATE,
  getSoundProfiles,
  getSoundCategory,
  getSoundTags,
  getSoundVolume
} from './core.js';
import { api } from './api_client.js';
import { escapeHtml, showToast, createTagChipController } from './ui_helpers.js';
import { triggerSoundPlayback } from './playback.js';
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
    const sourceWindow = sound.sourceWindow || sound.sourceTime;
    if (sourceWindow) {
      timeEl.style.display = 'inline-block';
      timeEl.textContent = sourceWindow;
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

    const nextProfiles = profs.filter(id => id !== currentProfile && id !== '*');
    try {
      const updated = await api.updateSound(sound.id, { profiles: nextProfiles });
      Object.assign(sound, updated);
      refreshSoundboardView();
      closeRemovePrompt();
      showToast('Removed from this profile sheet (Remains in Library)', 'info');
    } catch (err) {
      showToast(`Failed to update sound: ${err.message}`, 'error');
    }
  });

  deletePermanentBtn.addEventListener('click', async () => {
    if (!soundTargetedForRemoval) return;
    const sound = soundTargetedForRemoval;

    try {
      await api.deleteSound(sound.id);
      APP_STATE.sounds = APP_STATE.sounds.filter(s => s.id !== sound.id);
      refreshSoundboardView();
      closeRemovePrompt();
      showToast(`Permanently deleted "${sound.title}" from library`, 'info');
    } catch (err) {
      showToast(`Failed to delete sound: ${err.message}`, 'error');
    }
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

    try {
      const updated = await api.updateSound(editedSound.id, {
        title: editedSound.title,
        category: editedSound.category,
        mnemonic: editedSound.mnemonic,
        desc: editedSound.desc,
        volume: editedSound.volume,
        tags: editedTags,
        color: editedSound.color,
        profiles: selectedProfs,
      });
      Object.assign(editedSound, updated);
      refreshSoundboardView();
      closeEditSoundModal();
      showToast(`Saved "${editedSound.title}" (${Math.round(editedSound.volume * 100)}% vol)`, 'info');
    } catch (err) {
      showToast(`Failed to save sound: ${err.message}`, 'error');
    }
  });
}
