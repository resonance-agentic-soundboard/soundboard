import { APP_STATE, getSoundProfiles } from './core.js';
import { api } from './api_client.js';
import { escapeHtml, bindArmedAction, showToast } from './ui_helpers.js';
import { refreshSoundboardView } from './grid_view.js';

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
    btn.onclick = async () => {
      try {
        await api.updatePlaybackState({ activeProfileId: p.id });
        APP_STATE.profile = p.id;
        APP_STATE.selectedTags.clear();
        APP_STATE.activeCategory = 'all';
        renderProfiles();
        refreshSoundboardView();
        showToast(`Switched to "${p.name}"`, 'info');
      } catch (err) {
        showToast(`Failed to switch profile: ${err.message}`, 'error');
      }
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
        try {
          await api.deleteProfile(p.id);
          const unlinkUpdates = APP_STATE.sounds
            .filter(s => getSoundProfiles(s).includes(p.id))
            .map(s => {
              const nextProfs = getSoundProfiles(s).filter(id => id !== p.id);
              s.profiles = nextProfs;
              return api.updateSound(s.id, { profiles: nextProfs });
            });
          await Promise.all(unlinkUpdates);

          APP_STATE.profiles = APP_STATE.profiles.filter(item => item.id !== p.id);
          if (APP_STATE.profile === p.id && APP_STATE.profiles.length > 0) {
            APP_STATE.profile = APP_STATE.profiles[0].id;
          }
          APP_STATE.selectedTags.clear();
          APP_STATE.activeCategory = 'all';
          renderProfiles();
          refreshSoundboardView();
          showToast(`Deleted profile sheet "${p.name}"`, 'info');
        } catch (err) {
          showToast(`Cannot delete profile: ${err.message}`, 'error');
        }
      },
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

  createProfileSubmitBtn.addEventListener('click', async () => {
    const name = newProfileNameInput.value.trim();
    if (!name) return;
    try {
      const created = await api.createProfile(name);
      await api.updatePlaybackState({ activeProfileId: created.id });
      APP_STATE.profiles.push(created);
      APP_STATE.profile = created.id;
      APP_STATE.selectedTags.clear();
      APP_STATE.activeCategory = 'all';
      newProfileForm.style.display = 'none';
      renderProfiles();
      refreshSoundboardView();
      showToast(`Created & switched to "${name}"`, 'info');
    } catch (err) {
      showToast(`Failed to create profile: ${err.message}`, 'error');
    }
  });

  const resetBtn = document.getElementById('resetDemoBtn');
  if (resetBtn) {
    resetBtn.style.display = 'none';
  }
}
