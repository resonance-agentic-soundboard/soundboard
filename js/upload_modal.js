import {
  APP_STATE,
  getSoundProfiles,
  getSoundCategory,
  getSoundTags,
  isSoundOnProfile,
} from './core.js';
import { api } from './api_client.js';
import { audio } from './audio.js';
import { escapeHtml, showToast, createTagChipController, bindArmedAction } from './ui_helpers.js';
import { refreshSoundboardView } from './grid_view.js';

const uploadModal = document.getElementById('uploadModal');
const uploadModalBackdrop = document.getElementById('uploadModalBackdrop');
const openUploadModalBtn = document.getElementById('openUploadModalBtn');
const closeUploadModalBtn = document.getElementById('closeUploadModalBtn');
const cancelUploadBtn = document.getElementById('cancelUploadBtn');
const uploadForm = document.getElementById('uploadForm');
const soundFileInput = document.getElementById('soundFileInput');
const fileDropzone = document.getElementById('fileDropzone');
const dropzoneEmpty = document.getElementById('dropzoneEmpty');
const dropzoneSelected = document.getElementById('dropzoneSelected');
const selectedFileName = document.getElementById('selectedFileName');
const selectedFileSize = document.getElementById('selectedFileSize');
const previewSelectedAudioBtn = document.getElementById('previewSelectedAudioBtn');
const soundProfileSelect = document.getElementById('soundProfileSelect');
const soundCategoryInput = document.getElementById('soundCategoryInput');

const tabUploadBtn = document.getElementById('tabUploadBtn');
const tabLibraryBtn = document.getElementById('tabLibraryBtn');
const libraryBrowserSection = document.getElementById('libraryBrowserSection');
const libraryCardsList = document.getElementById('libraryCardsList');
const libraryTotalCount = document.getElementById('libraryTotalCount');
const librarySearchInput = document.getElementById('librarySearchInput');
const closeLibraryTabBtn = document.getElementById('closeLibraryTabBtn');

const tagInputBox = document.getElementById('tagInputBox');
const tagChipsList = document.getElementById('tagChipsList');
const soundTagInput = document.getElementById('soundTagInput');

let stagedAudioFile = null;
let stagedPreviewUrl = null;
let previewAudioElement = null;

const uploadTagCtrl = createTagChipController({
  boxEl: tagInputBox,
  chipsEl: tagChipsList,
  inputEl: soundTagInput,
});

export function populateSoundProfileSelect() {
  if (!soundProfileSelect) return;
  soundProfileSelect.innerHTML = '';
  const currentActive = APP_STATE.profile;

  APP_STATE.profiles.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name + (p.id === currentActive ? ' (Current)' : '');
    if (p.id === currentActive) opt.selected = true;
    soundProfileSelect.appendChild(opt);
  });

  const allOpt = document.createElement('option');
  allOpt.value = '*';
  allOpt.textContent = 'All Profiles (Shared Across All)';
  soundProfileSelect.appendChild(allOpt);
}

export function switchModalTab(tabName) {
  tabUploadBtn.classList.toggle('active', tabName === 'upload');
  tabLibraryBtn.classList.toggle('active', tabName === 'library');

  uploadForm.style.display = tabName === 'upload' ? 'flex' : 'none';
  libraryBrowserSection.style.display = tabName === 'library' ? 'flex' : 'none';

  if (tabName === 'upload') {
    document.getElementById('soundModalHeaderTitle').textContent = 'Upload Audio File';
    document.getElementById('soundModalHeaderSub').textContent = 'Stored in original format on the Soundboard server';
  } else {
    document.getElementById('soundModalHeaderTitle').textContent = 'Master Sound Library';
    document.getElementById('soundModalHeaderSub').textContent = 'Pick any sound in your library to add to the current profile';
    renderLibraryBrowser();
  }
}

export function renderLibraryBrowser() {
  libraryTotalCount.textContent = APP_STATE.sounds.length;
  const query = librarySearchInput.value.toLowerCase().trim();
  const currentActiveProfile = APP_STATE.profile;

  const filtered = APP_STATE.sounds.filter(s => {
    return !query ||
      s.title.toLowerCase().includes(query) ||
      getSoundCategory(s).toLowerCase().includes(query) ||
      getSoundTags(s).some(t => t.toLowerCase().includes(query));
  });

  libraryCardsList.innerHTML = '';

  if (filtered.length === 0) {
    libraryCardsList.innerHTML = `
      <div style="text-align: center; padding: 30px 10px; color: var(--text-dim); font-size: 13px;">
        No sounds found in Master Library. Upload a sound first!
      </div>
    `;
    return;
  }

  filtered.forEach(sound => {
    const onCurrentProfile = isSoundOnProfile(sound, currentActiveProfile);
    const card = document.createElement('div');
    card.className = 'library-item-card';

    card.innerHTML = `
      <div class="library-item-left">
        <div class="library-item-title">${escapeHtml(sound.title)}</div>
        <div class="library-item-meta">
          <span class="category-badge">${escapeHtml(getSoundCategory(sound))}</span>
          ${getSoundTags(sound).map(t => `<span class="tag-badge">${escapeHtml(t)}</span>`).join('')}
        </div>
      </div>
      <div class="library-item-actions">
        <button type="button" class="btn-secondary btn-preview-lib" style="padding: 4px 8px; font-size: 11px;">▶</button>
        ${onCurrentProfile ? `
          <span style="font-family: var(--font-mono); font-size: 11px; color: var(--brand); padding: 4px 8px;">ADDED</span>
        ` : `
          <button type="button" class="btn-primary btn-add-to-profile" style="padding: 4px 10px; font-size: 11px;">+ Add</button>
        `}
        <button type="button" class="btn-lib-delete" title="Permanently delete from Master Library">Delete</button>
      </div>
    `;

    card.querySelector('.btn-preview-lib').addEventListener('click', () => {
      audio.playSound(sound);
    });

    const addBtn = card.querySelector('.btn-add-to-profile');
    if (addBtn) {
      addBtn.addEventListener('click', async () => {
        const currentProfs = getSoundProfiles(sound);
        if (!currentProfs.includes(currentActiveProfile)) {
          const nextProfs = [...currentProfs, currentActiveProfile];
          try {
            const updated = await api.updateSound(sound.id, { profiles: nextProfs });
            Object.assign(sound, updated);
          } catch (err) {
            showToast(`Failed to update sound: ${err.message}`, 'error');
            return;
          }
        }
        renderLibraryBrowser();
        refreshSoundboardView();
        showToast(`Added "${sound.title}" to active profile`, 'info');
      });
    }

    const permDelBtn = card.querySelector('.btn-lib-delete');
    bindArmedAction(permDelBtn, {
      armedText: 'Delete?',
      defaultText: 'Delete',
      disableOnConfirm: true,
      onConfirm: async () => {
        try {
          await api.deleteSound(sound.id);
          APP_STATE.sounds = APP_STATE.sounds.filter(s => s.id !== sound.id);
          refreshSoundboardView();
          renderLibraryBrowser();
          showToast(`Permanently deleted "${sound.title}"`, 'info');
        } catch (err) {
          showToast(`Delete failed: ${err.message}`, 'error');
        }
      },
    });

    libraryCardsList.appendChild(card);
  });
}

function processAudioFile(file) {
  if (!file.type.startsWith('audio/') && !file.name.match(/\.(mp3|wav|ogg|opus|m4a|webm|flac|aac)$/i)) {
    showToast('Please upload a standard audio file (.mp3, .wav, .ogg, .m4a, .webm, .flac)', 'error');
    return;
  }
  stagedAudioFile = file;
  if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
  stagedPreviewUrl = URL.createObjectURL(file);

  selectedFileName.textContent = file.name;
  selectedFileSize.textContent = `${(file.size / 1024).toFixed(1)} KB`;

  const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
  document.getElementById('soundTitleInput').value = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);

  dropzoneEmpty.style.display = 'none';
  dropzoneSelected.style.display = 'flex';
}

function resetUploadForm() {
  uploadForm.reset();
  stagedAudioFile = null;
  if (stagedPreviewUrl) {
    URL.revokeObjectURL(stagedPreviewUrl);
    stagedPreviewUrl = null;
  }
  uploadTagCtrl.clear();
  dropzoneEmpty.style.display = 'block';
  dropzoneSelected.style.display = 'none';
  if (previewAudioElement) previewAudioElement.pause();
}

export function closeUploadModal() {
  uploadModal.classList.remove('active');
  resetUploadForm();
}

export function isUploadModalActive() {
  return uploadModal.classList.contains('active');
}

export function initUploadModal({ closeDrawer }) {
  tabUploadBtn.addEventListener('click', () => switchModalTab('upload'));
  tabLibraryBtn.addEventListener('click', () => switchModalTab('library'));
  closeLibraryTabBtn.addEventListener('click', closeUploadModal);
  librarySearchInput.addEventListener('input', renderLibraryBrowser);

  openUploadModalBtn.addEventListener('click', () => {
    closeDrawer();
    populateSoundProfileSelect();
    switchModalTab('upload');
    uploadModal.classList.add('active');
  });

  document.getElementById('emptyStateUploadBtn').addEventListener('click', () => {
    populateSoundProfileSelect();
    switchModalTab('upload');
    uploadModal.classList.add('active');
  });

  document.getElementById('emptyStateLibraryBtn').addEventListener('click', () => {
    populateSoundProfileSelect();
    switchModalTab('library');
    uploadModal.classList.add('active');
  });

  closeUploadModalBtn.addEventListener('click', closeUploadModal);
  cancelUploadBtn.addEventListener('click', closeUploadModal);
  uploadModalBackdrop.addEventListener('click', closeUploadModal);

  fileDropzone.addEventListener('click', () => soundFileInput.click());
  fileDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    fileDropzone.classList.add('drag-active');
  });
  fileDropzone.addEventListener('dragleave', () => fileDropzone.classList.remove('drag-active'));
  fileDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    fileDropzone.classList.remove('drag-active');
    if (e.dataTransfer.files.length) processAudioFile(e.dataTransfer.files[0]);
  });
  soundFileInput.addEventListener('change', (e) => {
    if (e.target.files.length) processAudioFile(e.target.files[0]);
  });

  previewSelectedAudioBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!stagedPreviewUrl) return;
    if (previewAudioElement) previewAudioElement.pause();
    previewAudioElement = new Audio(stagedPreviewUrl);
    previewAudioElement.play();
  });

  uploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!stagedAudioFile) {
      showToast('Please select an audio file first', 'error');
      return;
    }

    uploadTagCtrl.flushInput();

    const title = document.getElementById('soundTitleInput').value.trim();
    const category = soundCategoryInput.value.trim() || 'General';
    const mnemonic = document.getElementById('soundMnemonicInput').value.trim().toUpperCase();
    const tags = uploadTagCtrl.getTags();
    const targetProfile = soundProfileSelect.value || APP_STATE.profile;
    const desc = document.getElementById('soundDescInput').value.trim();
    const color = document.querySelector('input[name="buttonColor"]:checked')?.value || 'emerald';
    const sourceUrl = document.getElementById('soundSourceUrlInput')?.value.trim() || '';
    const sourceWindow = document.getElementById('soundSourceWindowInput')?.value.trim() || '';

    const fd = new FormData();
    fd.append('file', stagedAudioFile);
    fd.append('title', title);
    fd.append('category', category);
    fd.append('mnemonic', mnemonic);
    fd.append('tags', JSON.stringify(tags));
    fd.append('profiles', JSON.stringify(targetProfile === '*' ? ['*'] : [targetProfile]));
    fd.append('desc', desc);
    fd.append('color', color);
    if (sourceUrl) fd.append('sourceUrl', sourceUrl);
    if (sourceWindow) fd.append('sourceWindow', sourceWindow);

    try {
      const created = await api.uploadSound(fd);
      APP_STATE.sounds.unshift(created);
      refreshSoundboardView();
      closeUploadModal();
      showToast(`Uploaded "${created.title}" to soundboard!`, 'info');
    } catch (err) {
      showToast(`Upload failed: ${err.message}`, 'error');
    }
  });
}
