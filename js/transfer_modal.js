import { APP_STATE, isSoundOnProfile } from './core.js';
import { api } from './api_client.js';
import { escapeHtml, showToast } from './ui_helpers.js';

const exportDataBtn = document.getElementById('exportDataBtn');
const importDataInput = document.getElementById('importDataInput');
const exportLibraryModal = document.getElementById('exportLibraryModal');
const exportLibraryBackdrop = document.getElementById('exportLibraryBackdrop');
const closeExportLibraryModalBtn = document.getElementById('closeExportLibraryModalBtn');
const cancelExportLibraryBtn = document.getElementById('cancelExportLibraryBtn');
const confirmExportLibraryBtn = document.getElementById('confirmExportLibraryBtn');
const exportActiveProfileName = document.getElementById('exportActiveProfileName');
const exportLibrarySummary = document.getElementById('exportLibrarySummary');
const exportLibraryProgress = document.getElementById('exportLibraryProgress');

const importLibraryModal = document.getElementById('importLibraryModal');
const importLibraryBackdrop = document.getElementById('importLibraryBackdrop');
const closeImportLibraryModalBtn = document.getElementById('closeImportLibraryModalBtn');
const cancelImportLibraryBtn = document.getElementById('cancelImportLibraryBtn');
const confirmImportLibraryBtn = document.getElementById('confirmImportLibraryBtn');
const importLibrarySubtitle = document.getElementById('importLibrarySubtitle');
const importLibrarySummary = document.getElementById('importLibrarySummary');
const importLibraryProgress = document.getElementById('importLibraryProgress');

let stagedZipFile = null;

function formatByteSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getExportScope() {
  return document.querySelector('input[name="exportScope"]:checked')?.value || 'all';
}

function updateExportSummary() {
  const scope = getExportScope();
  const activeProfile = APP_STATE.profiles.find(p => p.id === APP_STATE.profile);
  exportActiveProfileName.textContent = activeProfile ? activeProfile.name : 'Current';

  const sounds = scope === 'active'
    ? APP_STATE.sounds.filter(s => isSoundOnProfile(s, APP_STATE.profile))
    : APP_STATE.sounds;

  const totalBytes = sounds.reduce((acc, s) => acc + (Number(s.sizeBytes) || 0), 0);
  const profileCount = scope === 'active' ? 1 : APP_STATE.profiles.length;

  exportLibrarySummary.innerHTML = `
    <div class="transfer-stat"><span>Profiles</span><strong>${profileCount}</strong></div>
    <div class="transfer-stat"><span>Sounds</span><strong>${sounds.length}</strong></div>
    <div class="transfer-stat"><span>Raw Audio</span><strong>${formatByteSize(totalBytes)}</strong></div>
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
  stagedZipFile = null;
}

export function isImportLibraryModalActive() {
  return importLibraryModal.classList.contains('active');
}

export function initTransferModals({ closeDrawer, loadSoundCatalog }) {
  exportDataBtn.addEventListener('click', () => {
    closeDrawer();
    updateExportSummary();
    exportLibraryProgress.style.display = 'none';
    exportLibraryModal.classList.add('active');
  });

  document.querySelectorAll('input[name="exportScope"]').forEach(r => {
    r.addEventListener('change', updateExportSummary);
  });

  closeExportLibraryModalBtn.addEventListener('click', closeExportLibraryModal);
  cancelExportLibraryBtn.addEventListener('click', closeExportLibraryModal);
  exportLibraryBackdrop.addEventListener('click', closeExportLibraryModal);

  confirmExportLibraryBtn.addEventListener('click', async () => {
    const scope = getExportScope();
    confirmExportLibraryBtn.disabled = true;
    exportLibraryProgress.style.display = 'block';
    exportLibraryProgress.textContent = 'Building raw .zip archive on server...';

    try {
      const blob = await api.exportLibraryZip(scope === 'active' ? APP_STATE.profile : null);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateTag = new Date().toISOString().slice(0, 10);
      a.download = `resonance-soundboard-${scope}-${dateTag}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      closeExportLibraryModal();
      showToast(`Exported .zip (${formatByteSize(blob.size)})`, 'info');
    } catch (err) {
      showToast(`Export failed: ${err.message}`, 'error');
    } finally {
      confirmExportLibraryBtn.disabled = false;
      exportLibraryProgress.style.display = 'none';
    }
  });

  importDataInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    importDataInput.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      showToast('Please select a .zip soundboard archive', 'error');
      return;
    }

    stagedZipFile = file;
    closeDrawer();
    importLibrarySubtitle.textContent = `Ready to import "${file.name}" (${formatByteSize(file.size)}) into the server cache`;
    importLibrarySummary.innerHTML = `
      <div class="transfer-stat"><span>Archive</span><strong>${escapeHtml(file.name)}</strong></div>
      <div class="transfer-stat"><span>Size</span><strong>${formatByteSize(file.size)}</strong></div>
    `;
    const syncRow = document.getElementById('importSyncBotRow');
    if (syncRow) syncRow.style.display = 'none';
    importLibraryProgress.style.display = 'none';
    importLibraryModal.classList.add('active');
  });

  closeImportLibraryModalBtn.addEventListener('click', closeImportLibraryModal);
  cancelImportLibraryBtn.addEventListener('click', closeImportLibraryModal);
  importLibraryBackdrop.addEventListener('click', closeImportLibraryModal);

  confirmImportLibraryBtn.addEventListener('click', async () => {
    if (!stagedZipFile) return;
    confirmImportLibraryBtn.disabled = true;
    importLibraryProgress.style.display = 'block';
    importLibraryProgress.textContent = 'Uploading & unpacking raw audio files on server...';

    try {
      const res = await api.importLibraryZip(stagedZipFile);
      await loadSoundCatalog();
      closeImportLibraryModal();
      showToast(`Imported ${res.importedSounds} sound(s) & ${res.importedProfiles} profile(s)`, 'info');
    } catch (err) {
      showToast(`Import failed: ${err.message}`, 'error');
    } finally {
      confirmImportLibraryBtn.disabled = false;
      importLibraryProgress.style.display = 'none';
    }
  });
}
