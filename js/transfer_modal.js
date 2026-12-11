import {
  APP_STATE,
  DEFAULT_PROFILES,
  getBotBaseUrl,
  getSoundProfiles,
  getSoundCategory,
  getSoundTags,
  getSoundVolume,
  isSoundOnProfile,
  saveProfilesToStorage
} from './core.js';
import { storage } from './storage.js';
import { createZip, parseZip, sanitizeZipPath } from './zip.js';
import { escapeHtml, showToast, formatByteSize, sanitizeArchiveSlug } from './ui_helpers.js';
import { cacheSoundToBot, syncSoundboardProfileToBot } from './bot_relay.js';

const exportLibraryModal = document.getElementById('exportLibraryModal');
const exportLibraryBackdrop = document.getElementById('exportLibraryBackdrop');
const closeExportLibraryBtn = document.getElementById('closeExportLibraryBtn');
const cancelExportLibraryBtn = document.getElementById('cancelExportLibraryBtn');
const confirmExportLibraryBtn = document.getElementById('confirmExportLibraryBtn');
const exportLibrarySummary = document.getElementById('exportLibrarySummary');
const exportLibraryProgress = document.getElementById('exportLibraryProgress');

const importLibraryModal = document.getElementById('importLibraryModal');
const importLibraryBackdrop = document.getElementById('importLibraryBackdrop');
const closeImportLibraryBtn = document.getElementById('closeImportLibraryBtn');
const cancelImportLibraryBtn = document.getElementById('cancelImportLibraryBtn');
const confirmImportLibraryBtn = document.getElementById('confirmImportLibraryBtn');
const importLibrarySummary = document.getElementById('importLibrarySummary');
const importLibrarySubtitle = document.getElementById('importLibrarySubtitle');
const importLibraryProgress = document.getElementById('importLibraryProgress');
const importSyncBotRow = document.getElementById('importSyncBotRow');
const importSyncBotCheckbox = document.getElementById('importSyncBotCheckbox');

let pendingImportBundle = null;

const AUDIO_EXT_BY_MIME = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/flac': 'flac'
};

const AUDIO_MIME_BY_EXT = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  webm: 'audio/webm',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac'
};

function dataUriToBytes(dataUri) {
  const raw = String(dataUri || '');
  const idx = raw.indexOf(';base64,');
  if (idx < 0) return null;
  const mime = raw.slice(0, idx).replace(/^data:/i, '').trim().toLowerCase() || 'audio/mpeg';
  const b64 = raw.slice(idx + 8);
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  const ext = AUDIO_EXT_BY_MIME[mime] || 'bin';
  return { bytes, mime, ext };
}

function bytesToDataUri(bytes, mime) {
  const safeMime = mime || 'audio/mpeg';
  const CHUNK = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
  }
  return `data:${safeMime};base64,${btoa(parts.join(''))}`;
}

function computeExportSelection(scope) {
  const activeProf = APP_STATE.profiles.find(p => p.id === APP_STATE.profile) || APP_STATE.profiles[0] || { id: 'default', name: 'Default' };
  const sounds = scope === 'profile'
    ? APP_STATE.sounds.filter(s => isSoundOnProfile(s, activeProf.id))
    : [...APP_STATE.sounds];
  const profiles = scope === 'profile' ? [activeProf] : [...APP_STATE.profiles];

  let audioBytes = 0;
  let customAudioCount = 0;
  sounds.forEach(s => {
    if (s.audioData && typeof s.audioData === 'string') {
      const idx = s.audioData.indexOf(';base64,');
      if (idx >= 0) {
        customAudioCount += 1;
        audioBytes += Math.floor((s.audioData.length - idx - 8) * 0.75);
      }
    }
  });

  return {
    scope,
    activeProf,
    profiles,
    sounds,
    customAudioCount,
    estimatedBytes: audioBytes
  };
}

function renderExportSummary() {
  const scope = document.querySelector('input[name="sbExportScope"]:checked')?.value || 'all';
  const info = computeExportSelection(scope);
  const nameEl = document.getElementById('exportActiveProfileName');
  if (nameEl) nameEl.textContent = info.activeProf.name;

  exportLibrarySummary.innerHTML = `
    <div class="transfer-summary-row">
      <span>Profiles Included</span>
      <span class="transfer-summary-val">${info.profiles.length}</span>
    </div>
    <div class="transfer-summary-row">
      <span>Total Effects / Pads</span>
      <span class="transfer-summary-val">${info.sounds.length}</span>
    </div>
    <div class="transfer-summary-row">
      <span>Audio Binary Files</span>
      <span class="transfer-summary-val">${info.customAudioCount} (${formatByteSize(info.estimatedBytes)})</span>
    </div>
  `;
}

export function closeExportLibraryModal() {
  exportLibraryModal.classList.remove('active');
}

export function isExportLibraryModalActive() {
  return exportLibraryModal.classList.contains('active');
}

export function closeImportLibraryModal() {
  importLibraryModal.classList.remove('active');
  pendingImportBundle = null;
}

export function isImportLibraryModalActive() {
  return importLibraryModal.classList.contains('active');
}

async function parseImportArchiveFile(file) {
  const lower = (file.name || '').toLowerCase();
  if (lower.endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const sounds = Array.isArray(parsed)
      ? parsed
      : (parsed && Array.isArray(parsed.sounds) ? parsed.sounds : null);
    if (!sounds) {
      throw new Error('JSON file does not contain a valid soundboard sounds array.');
    }
    const profiles = Array.isArray(parsed.profiles) ? parsed.profiles : [];
    const activeProfile = parsed.active_profile || parsed.activeProfile || null;
    return {
      sourceType: 'Legacy JSON',
      fileName: file.name,
      scope: parsed.scope || 'all',
      profiles,
      activeProfile,
      sounds: sounds.map(s => ({ ...s }))
    };
  }

  const buffer = await file.arrayBuffer();
  const entries = await parseZip(buffer);
  const manifestBytes = entries.get('library.json');
  if (!manifestBytes) {
    throw new Error('ZIP archive is missing library.json.');
  }
  const manifestText = new TextDecoder('utf-8').decode(manifestBytes);
  const manifest = JSON.parse(manifestText);
  if (!manifest || !Array.isArray(manifest.sounds)) {
    throw new Error('library.json is missing a valid sounds array.');
  }

  const reconstructedSounds = [];
  for (const item of manifest.sounds) {
    const soundObj = { ...item };
    const audioPath = sanitizeZipPath(item.audio_file || '');
    if (audioPath && entries.has(audioPath)) {
      const audioBytes = entries.get(audioPath);
      const ext = audioPath.split('.').pop()?.toLowerCase() || '';
      const mime = item.mime_type || AUDIO_MIME_BY_EXT[ext] || 'audio/mpeg';
      soundObj.audioData = bytesToDataUri(audioBytes, mime);
      delete soundObj.audio_file;
      delete soundObj.mime_type;
    }
    reconstructedSounds.push(soundObj);
  }

  return {
    sourceType: 'ZIP Archive',
    fileName: file.name,
    scope: manifest.scope || 'all',
    profiles: Array.isArray(manifest.profiles) ? manifest.profiles : [],
    activeProfile: manifest.active_profile || manifest.activeProfile || null,
    sounds: reconstructedSounds
  };
}

export function initTransferModals({ closeDrawer, loadSoundCatalog }) {
  function openExportLibraryModal() {
    closeDrawer();
    exportLibraryProgress.style.display = 'none';
    exportLibraryProgress.textContent = '';
    confirmExportLibraryBtn.disabled = false;
    renderExportSummary();
    exportLibraryModal.classList.add('active');
  }

  document.getElementById('exportDataBtn').addEventListener('click', openExportLibraryModal);
  closeExportLibraryBtn.addEventListener('click', closeExportLibraryModal);
  cancelExportLibraryBtn.addEventListener('click', closeExportLibraryModal);
  exportLibraryBackdrop.addEventListener('click', closeExportLibraryModal);
  document.querySelectorAll('input[name="sbExportScope"]').forEach(r => {
    r.addEventListener('change', renderExportSummary);
  });

  confirmExportLibraryBtn.addEventListener('click', async () => {
    const scope = document.querySelector('input[name="sbExportScope"]:checked')?.value || 'all';
    const info = computeExportSelection(scope);

    confirmExportLibraryBtn.disabled = true;
    exportLibraryProgress.style.display = 'block';
    exportLibraryProgress.textContent = 'Preparing soundboard metadata...';

    try {
      const zipEntries = [];
      const usedPaths = new Set();
      const manifestSounds = [];

      for (const s of info.sounds) {
        const entry = {
          id: s.id,
          title: s.title,
          desc: s.desc || '',
          mnemonic: s.mnemonic || '',
          category: getSoundCategory(s),
          tags: getSoundTags(s),
          color: s.color || 'emerald',
          volume: getSoundVolume(s),
          profiles: scope === 'profile'
            ? (getSoundProfiles(s).includes('*') ? ['*'] : [info.activeProf.id])
            : getSoundProfiles(s),
          sourceUrl: s.sourceUrl || '',
          sourceTime: s.sourceTime || '',
          synthType: s.synthType || '',
          isBuiltin: Boolean(s.isBuiltin)
        };

        if (s.audioData && typeof s.audioData === 'string') {
          const decoded = dataUriToBytes(s.audioData);
          if (decoded && decoded.bytes.length > 0) {
            const baseSlug = sanitizeArchiveSlug(s.id, 'sound');
            let candidate = `audio/${baseSlug}.${decoded.ext}`;
            let counter = 1;
            while (usedPaths.has(candidate)) {
              candidate = `audio/${baseSlug}_${counter++}.${decoded.ext}`;
            }
            usedPaths.add(candidate);
            entry.audio_file = candidate;
            entry.mime_type = decoded.mime;

            const shouldCompress = decoded.ext === 'wav';
            zipEntries.push({ name: candidate, data: decoded.bytes, compress: shouldCompress });
          }
        }

        manifestSounds.push(entry);
      }

      const libraryJson = {
        format: 'resonance.soundboard.library',
        schema_version: 1,
        scope,
        exported_at: new Date().toISOString(),
        active_profile: info.activeProf.id,
        profiles: info.profiles.map(p => ({ id: p.id, name: p.name })),
        sounds: manifestSounds
      };

      zipEntries.unshift({
        name: 'library.json',
        data: JSON.stringify(libraryJson, null, 2),
        compress: true
      });

      const blob = await createZip(zipEntries, (done, total, name) => {
        exportLibraryProgress.textContent = `Packing ${done}/${total}: ${name}`;
      });

      const dateTag = new Date().toISOString().slice(0, 10);
      const scopeSlug = scope === 'profile' ? sanitizeArchiveSlug(info.activeProf.name || info.activeProf.id, 'profile').toLowerCase() : 'all';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `resonance-soundboard-${scopeSlug}-${dateTag}.zip`;
      a.click();
      URL.revokeObjectURL(url);

      closeExportLibraryModal();
      showToast(`Exported ${manifestSounds.length} sound(s) to .zip (${formatByteSize(blob.size)})`, 'info');
    } catch (err) {
      exportLibraryProgress.textContent = `Export failed: ${err.message}`;
      showToast(`Export failed: ${err.message}`, 'error');
    } finally {
      confirmExportLibraryBtn.disabled = false;
    }
  });

  closeImportLibraryBtn.addEventListener('click', closeImportLibraryModal);
  cancelImportLibraryBtn.addEventListener('click', closeImportLibraryModal);
  importLibraryBackdrop.addEventListener('click', closeImportLibraryModal);

  document.getElementById('importDataInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const bundle = await parseImportArchiveFile(file);
      pendingImportBundle = bundle;

      const customAudioCount = bundle.sounds.filter(s => !s.isBuiltin && Boolean(s.audioData)).length;
      importLibrarySubtitle.textContent = `${bundle.fileName} (${bundle.sourceType})`;
      importLibrarySummary.innerHTML = `
        <div class="transfer-summary-row">
          <span>Archive Format</span>
          <span class="transfer-summary-val">${escapeHtml(bundle.sourceType)} · ${escapeHtml(bundle.scope)}</span>
        </div>
        <div class="transfer-summary-row">
          <span>Profiles Detected</span>
          <span class="transfer-summary-val">${bundle.profiles.length}</span>
        </div>
        <div class="transfer-summary-row">
          <span>Total Effects / Custom Audio</span>
          <span class="transfer-summary-val">${bundle.sounds.length} / ${customAudioCount} audio file(s)</span>
        </div>
      `;

      const botConnected = APP_STATE.routingMode === 'bot' && Boolean(getBotBaseUrl());
      importSyncBotRow.style.display = botConnected ? 'flex' : 'none';
      importSyncBotCheckbox.checked = botConnected;
      importLibraryProgress.style.display = 'none';
      importLibraryProgress.textContent = '';
      confirmImportLibraryBtn.disabled = false;

      closeDrawer();
      importLibraryModal.classList.add('active');
    } catch (err) {
      showToast(`Import error: ${err.message}`, 'error');
    }
  });

  confirmImportLibraryBtn.addEventListener('click', async () => {
    if (!pendingImportBundle) return;
    const bundle = pendingImportBundle;
    const mode = document.querySelector('input[name="sbImportMode"]:checked')?.value || 'merge';

    confirmImportLibraryBtn.disabled = true;
    importLibraryProgress.style.display = 'block';
    importLibraryProgress.textContent = mode === 'replace'
      ? 'Clearing previous library...'
      : 'Merging profiles and effects...';

    try {
      if (mode === 'replace') {
        await storage.clearAll();
        if (bundle.profiles.length > 0) {
          APP_STATE.profiles = bundle.profiles.map(p => ({ id: String(p.id), name: String(p.name || p.id) }));
          if (bundle.activeProfile && APP_STATE.profiles.some(p => p.id === bundle.activeProfile)) {
            APP_STATE.profile = bundle.activeProfile;
          } else {
            APP_STATE.profile = APP_STATE.profiles[0].id;
          }
        } else {
          APP_STATE.profiles = [...DEFAULT_PROFILES];
          APP_STATE.profile = 'default';
        }
        saveProfilesToStorage();
      } else if (bundle.profiles.length > 0) {
        const existingById = new Map(APP_STATE.profiles.map(p => [p.id, p]));
        bundle.profiles.forEach(p => {
          if (p && p.id && !existingById.has(p.id)) {
            APP_STATE.profiles.push({ id: String(p.id), name: String(p.name || p.id) });
          }
        });
        saveProfilesToStorage();
      }

      const customToSave = bundle.sounds.filter(s => !s.isBuiltin && s.id);
      for (let i = 0; i < customToSave.length; i++) {
        const s = customToSave[i];
        if (!Array.isArray(s.profiles) || s.profiles.length === 0) {
          s.profiles = [APP_STATE.profile];
        }
        importLibraryProgress.textContent = `Saving ${i + 1}/${customToSave.length}: ${s.title || s.id}`;
        await storage.saveSound(s);
      }

      await loadSoundCatalog();

      if (importSyncBotRow.style.display !== 'none' && importSyncBotCheckbox.checked) {
        const baseUrl = getBotBaseUrl();
        if (baseUrl) {
          await syncSoundboardProfileToBot(baseUrl);
          for (let i = 0; i < customToSave.length; i++) {
            const s = customToSave[i];
            importLibraryProgress.textContent = `Syncing to Bot ${i + 1}/${customToSave.length}: ${s.title || s.id}`;
            await cacheSoundToBot(baseUrl, s).catch(() => {});
          }
        }
      }

      closeImportLibraryModal();
      showToast(`Imported ${customToSave.length} sound(s) (${mode} mode)`, 'info');
    } catch (err) {
      importLibraryProgress.textContent = `Import failed: ${err.message}`;
      showToast(`Import failed: ${err.message}`, 'error');
    } finally {
      confirmImportLibraryBtn.disabled = false;
    }
  });
}
