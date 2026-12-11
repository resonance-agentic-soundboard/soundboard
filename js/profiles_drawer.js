import {
  APP_STATE,
  DEFAULT_PROFILES,
  DEFAULT_PRESET_SOUNDS,
  saveProfilesToStorage,
  getSoundProfiles
} from './core.js';
import { storage } from './storage.js';
import { escapeHtml, bindArmedAction, showToast } from './ui_helpers.js';
import { refreshSoundboardView } from './grid_view.js';
import { syncSoundboardProfileToBot } from './bot_relay.js';

const hamburgerBtn = document.getElementById('hamburgerBtn');
const drawerBackdrop = document.getElementById('drawerBackdrop');
const drawerMenu = document.getElementById('drawerMenu');
const closeDrawerBtn = document.getElementById('closeDrawerBtn');
const profileList = document.getElementById('profileList');
const showNewProfileBtn = document.getElementById('showNewProfileBtn');
const newProfileForm = document.getElementById('newProfileForm');
const newProfileNameInput = document.getElementById('newProfileNameInput');
const createProfileSubmitBtn = document.getElementById('createProfileSubmitBtn');
const cancelProfileSubmitBtn = document.getElementById('cancelProfileSubmitBtn');

export function openDrawer() {
  drawerBackdrop.classList.add('active');
  drawerMenu.classList.add('active');
  renderProfiles();
}

export function closeDrawer() {
  drawerBackdrop.classList.remove('active');
  drawerMenu.classList.remove('active');
  newProfileForm.style.display = 'none';
}

export function isDrawerOpen() {
  return drawerMenu.classList.contains('active');
}

export function renderProfiles() {
  profileList.innerHTML = '';
  APP_STATE.profiles.forEach(p => {
    const isCurrent = APP_STATE.profile === p.id;
    const row = document.createElement('div');
    row.className = 'profile-item-row';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `profile-btn ${isCurrent ? 'active' : ''}`;
    btn.innerHTML = `
      <span class="profile-btn-name">${escapeHtml(p.name)}</span>
      ${isCurrent ? '<span style="font-size: 10px; color: var(--brand); flex-shrink: 0;">ACTIVE</span>' : ''}
    `;
    btn.onclick = () => {
      APP_STATE.profile = p.id;
      APP_STATE.selectedTags.clear();
      APP_STATE.activeCategory = 'all';
      saveProfilesToStorage();
      renderProfiles();
      refreshSoundboardView();
      syncSoundboardProfileToBot();
      showToast(`Switched to "${p.name}"`, 'info');
    };
    row.appendChild(btn);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-profile-del';
    delBtn.title = `Delete profile "${p.name}"`;
    const defaultIconHtml = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
      </svg>
    `;
    delBtn.innerHTML = defaultIconHtml;

    bindArmedAction(delBtn, {
      armedText: 'Delete?',
      defaultHtml: defaultIconHtml,
      disableOnConfirm: true,
      onConfirm: async () => {
        const savePromises = [];
        APP_STATE.sounds.forEach(s => {
          const profs = getSoundProfiles(s);
          if (profs.includes(p.id)) {
            s.profiles = profs.filter(id => id !== p.id);
            if (!s.isBuiltin) savePromises.push(storage.saveSound(s));
          }
        });
        await Promise.all(savePromises);

        APP_STATE.profiles = APP_STATE.profiles.filter(item => item.id !== p.id);

        if (APP_STATE.profiles.length === 0) {
          const freshId = 'prof_' + Date.now().toString(36);
          APP_STATE.profiles = [{ id: freshId, name: 'Default Profile' }];
          APP_STATE.profile = freshId;
        } else if (APP_STATE.profile === p.id) {
          APP_STATE.profile = APP_STATE.profiles[0].id;
        }

        APP_STATE.selectedTags.clear();
        APP_STATE.activeCategory = 'all';
        saveProfilesToStorage();
        renderProfiles();
        refreshSoundboardView();
        syncSoundboardProfileToBot();
        showToast(`Deleted profile sheet "${p.name}"`, 'info');
      }
    });

    row.appendChild(delBtn);
    profileList.appendChild(row);
  });
}

export function initProfilesDrawer() {
  hamburgerBtn.addEventListener('click', openDrawer);
  closeDrawerBtn.addEventListener('click', closeDrawer);
  drawerBackdrop.addEventListener('click', closeDrawer);

  showNewProfileBtn.addEventListener('click', () => {
    newProfileForm.style.display = 'block';
    newProfileNameInput.value = '';
    newProfileNameInput.focus();
  });

  cancelProfileSubmitBtn.addEventListener('click', () => {
    newProfileForm.style.display = 'none';
  });

  createProfileSubmitBtn.addEventListener('click', () => {
    const name = newProfileNameInput.value.trim();
    if (!name) return;
    const newId = 'prof_' + Date.now().toString(36);
    APP_STATE.profiles.push({ id: newId, name });
    APP_STATE.profile = newId;
    APP_STATE.selectedTags.clear();
    APP_STATE.activeCategory = 'all';
    saveProfilesToStorage();
    newProfileForm.style.display = 'none';
    renderProfiles();
    refreshSoundboardView();
    syncSoundboardProfileToBot();
    showToast(`Created & switched to fresh profile "${name}"`, 'info');
  });

  document.getElementById('resetDemoBtn').addEventListener('click', async () => {
    if (confirm('Reset to factory preset sounds? All custom uploaded audio will be cleared.')) {
      await storage.clearAll();
      APP_STATE.sounds = [...DEFAULT_PRESET_SOUNDS];
      APP_STATE.profiles = [...DEFAULT_PROFILES];
      APP_STATE.profile = 'default';
      APP_STATE.selectedTags.clear();
      APP_STATE.activeCategory = 'all';
      saveProfilesToStorage();
      renderProfiles();
      refreshSoundboardView();
      syncSoundboardProfileToBot();
      showToast('Reset to default factory sounds', 'info');
      closeDrawer();
    }
  });
}
