import {
  APP_STATE,
  getBotBaseUrl,
  getVideologyBaseUrl,
  getSoundProfiles,
  getSoundCategory,
  getSoundTags,
  isSoundOnProfile
} from './core.js';
import { storage } from './storage.js';
import { audio } from './audio.js';
import { escapeHtml, showToast, createTagChipController, bindArmedAction } from './ui_helpers.js';
import { cacheSoundToBot, deleteSoundFromBot, triggerSoundPlayback } from './bot_relay.js';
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
const tabYoutubeBtn = document.getElementById('tabYoutubeBtn');
const tabLibraryBtn = document.getElementById('tabLibraryBtn');
const youtubeForm = document.getElementById('youtubeForm');
const libraryBrowserSection = document.getElementById('libraryBrowserSection');
const libraryCardsList = document.getElementById('libraryCardsList');
const libraryTotalCount = document.getElementById('libraryTotalCount');
const librarySearchInput = document.getElementById('librarySearchInput');
const closeLibraryTabBtn = document.getElementById('closeLibraryTabBtn');

const tagInputBox = document.getElementById('tagInputBox');
const tagChipsList = document.getElementById('tagChipsList');
const soundTagInput = document.getElementById('soundTagInput');
const ytTagInputBox = document.getElementById('ytTagInputBox');
const ytTagChipsList = document.getElementById('ytTagChipsList');
const ytSoundTagInput = document.getElementById('ytSoundTagInput');
const ytSubmitBtn = document.getElementById('ytSubmitBtn');

let stagedAudioBase64 = null;
let previewAudioElement = null;

const uploadTagCtrl = createTagChipController({
  boxEl: tagInputBox,
  chipsEl: tagChipsList,
  inputEl: soundTagInput
});

const ytTagCtrl = createTagChipController({
  boxEl: ytTagInputBox,
  chipsEl: ytTagChipsList,
  inputEl: ytSoundTagInput
});

export function populateSoundProfileSelect() {
  [soundProfileSelect, document.getElementById('ytProfileSelect')].forEach(sel => {
    if (!sel) return;
    sel.innerHTML = '';
    const currentActive = APP_STATE.profile;

    APP_STATE.profiles.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name + (p.id === currentActive ? ' (Current)' : '');
      if (p.id === currentActive) opt.selected = true;
      sel.appendChild(opt);
    });

    const allOpt = document.createElement('option');
    allOpt.value = '*';
    allOpt.textContent = 'All Profiles (Shared Across All)';
    sel.appendChild(allOpt);
  });
}

export function switchModalTab(tabName) {
  tabUploadBtn.classList.toggle('active', tabName === 'upload');
  tabYoutubeBtn.classList.toggle('active', tabName === 'youtube');
  tabLibraryBtn.classList.toggle('active', tabName === 'library');

  uploadForm.style.display = tabName === 'upload' ? 'flex' : 'none';
  youtubeForm.style.display = tabName === 'youtube' ? 'flex' : 'none';
  libraryBrowserSection.style.display = tabName === 'library' ? 'flex' : 'none';

  if (tabName === 'upload') {
    document.getElementById('soundModalHeaderTitle').textContent = 'Upload Audio File';
    document.getElementById('soundModalHeaderSub').textContent = 'Saved into browser IndexedDB storage (offline & permanent)';
  } else if (tabName === 'youtube') {
    document.getElementById('soundModalHeaderTitle').textContent = 'Import from YouTube';
    document.getElementById('soundModalHeaderSub').textContent = 'Extracts audio via Videology (:8445), saves to library, and plays immediately';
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
        <button type="button" class="btn-lib-delete" title="Permanently delete from Master Library &amp; Bot">Delete</button>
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
          currentProfs.push(currentActiveProfile);
          sound.profiles = currentProfs;
          if (!sound.isBuiltin) await storage.saveSound(sound);
          if (APP_STATE.routingMode === 'bot') {
            const baseUrl = getBotBaseUrl();
            if (baseUrl) cacheSoundToBot(baseUrl, sound).catch(() => {});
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
        if (!sound.isBuiltin) {
          await storage.deleteSound(sound.id);
        }
        APP_STATE.sounds = APP_STATE.sounds.filter(s => s.id !== sound.id);
        await deleteSoundFromBot(sound.id);
        refreshSoundboardView();
        renderLibraryBrowser();
        showToast(`Permanently deleted "${sound.title}"`, 'info');
      }
    });

    libraryCardsList.appendChild(card);
  });
}

function processAudioFile(file) {
  if (!file.type.startsWith('audio/') && !file.name.match(/\.(mp3|wav|ogg|m4a|webm|flac)$/i)) {
    showToast('Please upload a standard audio file (.mp3, .wav, .ogg)', 'error');
    return;
  }
  selectedFileName.textContent = file.name;
  selectedFileSize.textContent = `${(file.size / 1024).toFixed(1)} KB`;

  const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
  document.getElementById('soundTitleInput').value = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);

  const reader = new FileReader();
  reader.onload = (e) => {
    stagedAudioBase64 = e.target.result;
    dropzoneEmpty.style.display = 'none';
    dropzoneSelected.style.display = 'flex';
  };
  reader.readAsDataURL(file);
}

function resetUploadForm() {
  uploadForm.reset();
  stagedAudioBase64 = null;
  uploadTagCtrl.clear();
  dropzoneEmpty.style.display = 'block';
  dropzoneSelected.style.display = 'none';
  if (previewAudioElement) previewAudioElement.pause();
}

function resetYoutubeForm() {
  youtubeForm.reset();
  ytTagCtrl.clear();
  ytSubmitBtn.disabled = false;
  ytSubmitBtn.classList.remove('btn-loading');
  ytSubmitBtn.textContent = 'Download & Add';
}

export function closeUploadModal() {
  uploadModal.classList.remove('active');
  resetUploadForm();
  resetYoutubeForm();
}

export function isUploadModalActive() {
  return uploadModal.classList.contains('active');
}

export function initUploadModal({ closeDrawer }) {
  tabYoutubeBtn.addEventListener('click', () => switchModalTab('youtube'));
  document.getElementById('cancelYoutubeBtn').addEventListener('click', closeUploadModal);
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
    if (!stagedAudioBase64) return;
    if (previewAudioElement) previewAudioElement.pause();
    previewAudioElement = new Audio(stagedAudioBase64);
    previewAudioElement.play();
  });

  uploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!stagedAudioBase64) {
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

    const sound = {
      id: 'usr_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      title,
      category,
      mnemonic,
      tags,
      tag: tags.join(', '),
      profiles: targetProfile === '*' ? ['*'] : [targetProfile],
      desc,
      color,
      isBuiltin: false,
      audioData: stagedAudioBase64,
      createdAt: Date.now()
    };

    await storage.saveSound(sound);
    APP_STATE.sounds.unshift(sound);
    refreshSoundboardView();
    closeUploadModal();
    showToast(`Added "${title}" to soundboard!`, 'info');

    if (APP_STATE.routingMode === 'bot') {
      const baseUrl = getBotBaseUrl();
      if (baseUrl) {
        cacheSoundToBot(baseUrl, sound).catch(() => {});
      }
    }
  });

  youtubeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const baseUrl = getVideologyBaseUrl();
    if (!baseUrl) {
      showToast('Videology Extraction URL is not configured', 'error');
      return;
    }

    ytTagCtrl.flushInput();
    const ytTags = ytTagCtrl.getTags();

    const url = document.getElementById('ytUrlInput').value.trim();
    const rawStart = document.getElementById('ytStartInput').value.trim();
    const rawEnd = document.getElementById('ytEndInput').value.trim();

    const startSec = rawStart !== '' ? parseFloat(rawStart) : null;
    const endSec = rawEnd !== '' ? parseFloat(rawEnd) : null;
    let sourceTime = '';
    if (startSec !== null || endSec !== null) {
      sourceTime = `${startSec !== null ? startSec + 's' : '0s'} - ${endSec !== null ? endSec + 's' : 'end'}`;
    }

    const title = document.getElementById('ytTitleInput').value.trim();
    const category = document.getElementById('ytCategoryInput').value.trim() || 'General';
    const mnemonic = document.getElementById('ytMnemonicInput').value.trim().toUpperCase();
    const targetProfile = document.getElementById('ytProfileSelect').value || APP_STATE.profile;
    const desc = document.getElementById('ytDescInput').value.trim();
    const color = document.querySelector('input[name="ytButtonColor"]:checked')?.value || 'emerald';
    const autoPlay = document.getElementById('ytAutoPlayCheckbox').checked;

    const soundId = 'usr_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);

    ytSubmitBtn.disabled = true;
    ytSubmitBtn.classList.add('btn-loading');
    ytSubmitBtn.textContent = 'Extracting via Videology...';

    try {
      const res = await fetch(`${baseUrl}/api/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          soundId,
          title,
          category,
          tags: ytTags,
          desc,
          startSec,
          endSec,
          sourceTime
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Extraction failed (${res.status})`);
      }

      const sound = {
        id: data.soundId,
        title: data.title || title || 'YouTube Sound',
        category,
        mnemonic,
        tags: ytTags,
        tag: ytTags.join(', '),
        profiles: targetProfile === '*' ? ['*'] : [targetProfile],
        desc,
        color,
        isBuiltin: false,
        audioData: data.audioData,
        sourceUrl: url,
        sourceTime,
        createdAt: Date.now()
      };

      await storage.saveSound(sound);
      APP_STATE.sounds.unshift(sound);
      refreshSoundboardView();
      closeUploadModal();
      showToast(`Downloaded & added "${sound.title}"!`, 'info');

      if (APP_STATE.routingMode === 'bot') {
        const botUrl = getBotBaseUrl();
        if (botUrl) {
          cacheSoundToBot(botUrl, sound).catch(() => {});
        }
      }

      if (autoPlay) {
        const escapedId = window.CSS?.escape ? window.CSS.escape(sound.id) : sound.id;
        const btnEl = document.querySelector(`[data-id="${escapedId}"]`);
        triggerSoundPlayback(sound, btnEl);
      }
    } catch (err) {
      showToast(err.message || 'YouTube import failed', 'error');
      ytSubmitBtn.classList.remove('btn-loading');
      ytSubmitBtn.disabled = false;
      ytSubmitBtn.textContent = 'Download & Add';
    }
  });
}
