import {
  APP_STATE,
  getSoundCategory,
  getSoundTags,
  isSoundOnProfile,
  getSoundVolume
} from './core.js';
import { audio } from './audio.js';
import { escapeHtml, showToast } from './ui_helpers.js';
import { triggerSoundPlayback, dispatchExternalStop } from './playback.js';
import { api } from './api_client.js';

const soundGrid = document.getElementById('soundGrid');
const emptyState = document.getElementById('emptyState');
const emptyStateTitle = document.getElementById('emptyStateTitle');
const emptyStateDesc = document.getElementById('emptyStateDesc');
const categoryContainer = document.getElementById('categoryContainer');
const soundCountSummary = document.getElementById('soundCountSummary');
const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
const stackModeToggle = document.getElementById('stackModeToggle');
const stackStatusText = document.getElementById('stackStatusText');
const panicStopBtn = document.getElementById('panicStopBtn');
const masterVolSlider = document.getElementById('masterVolSlider');
const masterVolLabel = document.getElementById('masterVolLabel');

const toggleTagTrayBtn = document.getElementById('toggleTagTrayBtn');
const activeTagsBadge = document.getElementById('activeTagsBadge');
const tagFilterTray = document.getElementById('tagFilterTray');
const tagTraySearchInput = document.getElementById('tagTraySearchInput');
const tagFacetCloud = document.getElementById('tagFacetCloud');
const clearTrayTagsBtn = document.getElementById('clearTrayTagsBtn');
const closeTagTrayBtn = document.getElementById('closeTagTrayBtn');
const activeFiltersStrip = document.getElementById('activeFiltersStrip');
const activeFilterChipsContainer = document.getElementById('activeFilterChipsContainer');
const resetAllFiltersBtn = document.getElementById('resetAllFiltersBtn');

let editSoundCallback = () => {};
let removeSoundCallback = () => {};

export function refreshSoundboardView() {
  renderCategories();
  renderTagFacetCloud();
  renderSoundGrid();
}

export function renderCategories() {
  const currentProfileSounds = APP_STATE.sounds.filter(item => isSoundOnProfile(item, APP_STATE.profile));

  const categories = new Set(['all']);
  currentProfileSounds.forEach(s => {
    categories.add(getSoundCategory(s).toLowerCase());
  });

  if (!categories.has(APP_STATE.activeCategory)) {
    APP_STATE.activeCategory = 'all';
  }

  categoryContainer.innerHTML = '';
  categories.forEach(cat => {
    const isCurrent = APP_STATE.activeCategory === cat;
    const btn = document.createElement('button');
    btn.className = `category-pill ${isCurrent ? 'active' : ''}`;
    btn.textContent = cat;
    btn.onclick = () => {
      APP_STATE.activeCategory = cat;
      refreshSoundboardView();
    };
    categoryContainer.appendChild(btn);
  });
}

export function renderTagFacetCloud() {
  const scopedSounds = APP_STATE.sounds.filter(item => {
    if (!isSoundOnProfile(item, APP_STATE.profile)) return false;
    if (APP_STATE.activeCategory === 'all') return true;
    return getSoundCategory(item).toLowerCase() === APP_STATE.activeCategory;
  });

  const tagCounts = new Map();
  scopedSounds.forEach(sound => {
    getSoundTags(sound).forEach(tag => {
      const lower = tag.toLowerCase();
      tagCounts.set(lower, (tagCounts.get(lower) || 0) + 1);
    });
  });

  const activeCount = APP_STATE.selectedTags.size;
  activeTagsBadge.textContent = activeCount;
  toggleTagTrayBtn.classList.toggle('active-filters', activeCount > 0);

  const query = APP_STATE.tagTraySearchQuery.toLowerCase().trim();
  tagFacetCloud.innerHTML = '';

  const sortedTags = Array.from(tagCounts.keys()).sort();
  const filteredTags = sortedTags.filter(t => !query || t.includes(query));

  if (filteredTags.length === 0) {
    tagFacetCloud.innerHTML = `
      <div style="font-size: 11px; color: var(--text-dim); padding: 6px 0; font-family: var(--font-mono);">
        ${query ? 'No matching tags found' : 'No tags in this category'}
      </div>
    `;
  } else {
    filteredTags.forEach(tagLower => {
      const count = tagCounts.get(tagLower);
      const isSelected = APP_STATE.selectedTags.has(tagLower);

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `facet-tag-chip ${isSelected ? 'selected' : ''}`;
      chip.innerHTML = `
        <span>${escapeHtml(tagLower)}</span>
        <span class="facet-count">(${count})</span>
      `;

      chip.onclick = () => {
        if (APP_STATE.selectedTags.has(tagLower)) {
          APP_STATE.selectedTags.delete(tagLower);
        } else {
          APP_STATE.selectedTags.add(tagLower);
        }
        renderTagFacetCloud();
        renderActiveFilterChips();
        renderSoundGrid();
      };

      tagFacetCloud.appendChild(chip);
    });
  }

  renderActiveFilterChips();
}

export function renderActiveFilterChips() {
  activeFilterChipsContainer.innerHTML = '';

  if (APP_STATE.selectedTags.size === 0) {
    activeFiltersStrip.classList.remove('visible');
    return;
  }

  activeFiltersStrip.classList.add('visible');

  APP_STATE.selectedTags.forEach(tagLower => {
    const chip = document.createElement('span');
    chip.className = 'active-filter-chip';
    chip.innerHTML = `
      <span>${escapeHtml(tagLower)}</span>
      <span class="active-filter-chip-remove" title="Remove filter">&times;</span>
    `;
    chip.querySelector('.active-filter-chip-remove').onclick = () => {
      APP_STATE.selectedTags.delete(tagLower);
      renderTagFacetCloud();
      renderSoundGrid();
    };
    activeFilterChipsContainer.appendChild(chip);
  });
}

export function renderSoundGrid() {
  const currentProfileObj = APP_STATE.profiles.find(p => p.id === APP_STATE.profile) || { name: 'Soundboard' };
  document.getElementById('currentProfileBadge').textContent = currentProfileObj.name;

  const profileMatched = APP_STATE.sounds.filter(item => isSoundOnProfile(item, APP_STATE.profile));

  const query = APP_STATE.searchQuery.toLowerCase().trim();
  const activeCat = APP_STATE.activeCategory.toLowerCase();
  const selectedTagsArray = Array.from(APP_STATE.selectedTags);

  const filtered = profileMatched.filter(item => {
    const itemCat = getSoundCategory(item).toLowerCase();
    const itemTags = getSoundTags(item).map(t => t.toLowerCase());

    const matchesCategory = activeCat === 'all' || itemCat === activeCat;
    if (!matchesCategory) return false;

    if (selectedTagsArray.length > 0) {
      const hasAllTags = selectedTagsArray.every(reqTag => itemTags.includes(reqTag));
      if (!hasAllTags) return false;
    }

    if (query) {
      const matchesSearch =
        item.title.toLowerCase().includes(query) ||
        (item.desc && item.desc.toLowerCase().includes(query)) ||
        (item.mnemonic && item.mnemonic.toLowerCase() === query) ||
        itemCat.includes(query) ||
        itemTags.some(t => t.includes(query));
      if (!matchesSearch) return false;
    }

    return true;
  });

  soundGrid.innerHTML = '';

  if (filtered.length === 0) {
    soundGrid.style.display = 'none';
    emptyState.style.display = 'flex';
    if (profileMatched.length === 0) {
      emptyStateTitle.textContent = `Profile "${currentProfileObj.name}" is empty`;
      emptyStateDesc.textContent = 'This profile is a fresh sheet. Add existing sounds from your library or upload a new audio file.';
    } else {
      emptyStateTitle.textContent = 'No matching sounds found';
      emptyStateDesc.textContent = 'Try adjusting your tag filters, search term, or select "All" categories.';
    }
    soundCountSummary.textContent = `0 of ${profileMatched.length} sounds`;
    return;
  }

  soundGrid.style.display = 'grid';
  emptyState.style.display = 'none';
  soundCountSummary.textContent = `Showing ${filtered.length} of ${profileMatched.length} sounds`;

  filtered.forEach(sound => {
    const colorClass = `color-${sound.color || 'emerald'}`;
    const cat = getSoundCategory(sound);
    const tags = getSoundTags(sound);
    const soundVol = getSoundVolume(sound);
    const hasCustomVol = Math.abs(soundVol - 1.0) > 0.01;

    const btn = document.createElement('div');
    btn.className = `sound-btn ${colorClass}`;
    btn.setAttribute('data-id', sound.id);

    const safeTitle = escapeHtml(sound.title);
    const safeDesc = sound.desc ? escapeHtml(sound.desc) : '';
    const safeMnemonic = sound.mnemonic ? escapeHtml(sound.mnemonic) : '';
    const safeCat = escapeHtml(cat);

    btn.innerHTML = `
      <div class="pad-speaker-icon" aria-hidden="true" title="Audio Pad">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
        </svg>
      </div>

      <div class="wave-indicator" aria-hidden="true">
        <span class="wave-bar"></span>
        <span class="wave-bar"></span>
        <span class="wave-bar"></span>
        <span class="wave-bar"></span>
      </div>

      <div class="btn-body">
        <div class="btn-title">${safeTitle}</div>
        ${safeDesc ? `<div class="btn-desc">${safeDesc}</div>` : ''}
      </div>

      <div class="pad-progressive-layer">
        <div class="btn-meta-left">
          ${safeMnemonic ? `<span class="mnemonic-pill">${safeMnemonic}</span>` : ''}
          <span class="category-badge">${safeCat}</span>
          ${tags.slice(0, 1).map(t => `<span class="tag-badge">${escapeHtml(t)}</span>`).join('')}
          ${tags.length > 1 ? `<span class="tag-badge">+${tags.length - 1}</span>` : ''}
          ${hasCustomVol ? `<span class="vol-badge">${Math.round(soundVol * 100)}%</span>` : ''}
        </div>
        <div class="btn-card-actions">
          <button class="btn-edit-sound" title="Edit sound metadata & volume">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
            </svg>
          </button>
          <button class="btn-remove-sound" title="Remove or Delete sound">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
          </button>
        </div>
      </div>

      <span class="pad-corner-slash" title="Category: ${safeCat}"></span>
    `;

    btn.addEventListener('click', (e) => {
      if (e.target.closest('.btn-remove-sound') || e.target.closest('.btn-edit-sound')) return;
      triggerSoundPlayback(sound, btn);
    });

    btn.querySelector('.btn-edit-sound').addEventListener('click', (e) => {
      e.stopPropagation();
      editSoundCallback(sound);
    });

    btn.querySelector('.btn-remove-sound').addEventListener('click', (e) => {
      e.stopPropagation();
      removeSoundCallback(sound);
    });

    soundGrid.appendChild(btn);
  });
}

export function closeTagTray() {
  APP_STATE.isTagTrayOpen = false;
  tagFilterTray.classList.remove('open');
}

export function focusSearchInput() {
  searchInput.focus();
}

export function initGridAndFilters({ onEditSound, onRemoveSound }) {
  editSoundCallback = onEditSound;
  removeSoundCallback = onRemoveSound;

  toggleTagTrayBtn.addEventListener('click', () => {
    APP_STATE.isTagTrayOpen = !APP_STATE.isTagTrayOpen;
    tagFilterTray.classList.toggle('open', APP_STATE.isTagTrayOpen);
    if (APP_STATE.isTagTrayOpen) {
      renderTagFacetCloud();
      tagTraySearchInput.focus();
    }
  });

  closeTagTrayBtn.addEventListener('click', closeTagTray);

  clearTrayTagsBtn.addEventListener('click', () => {
    APP_STATE.selectedTags.clear();
    renderTagFacetCloud();
    renderSoundGrid();
  });

  resetAllFiltersBtn.addEventListener('click', () => {
    APP_STATE.selectedTags.clear();
    APP_STATE.activeCategory = 'all';
    refreshSoundboardView();
  });

  tagTraySearchInput.addEventListener('input', (e) => {
    APP_STATE.tagTraySearchQuery = e.target.value;
    renderTagFacetCloud();
  });

  searchInput.addEventListener('input', (e) => {
    APP_STATE.searchQuery = e.target.value;
    clearSearchBtn.style.display = e.target.value ? 'block' : 'none';
    renderSoundGrid();
  });

  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    APP_STATE.searchQuery = '';
    clearSearchBtn.style.display = 'none';
    renderSoundGrid();
    searchInput.focus();
  });

  stackModeToggle.addEventListener('click', () => {
    APP_STATE.stackMode = !APP_STATE.stackMode;
    stackModeToggle.classList.toggle('stack-active', APP_STATE.stackMode);
    stackStatusText.textContent = APP_STATE.stackMode ? 'STACK' : 'CUT';
    api.updatePlaybackState({ stackMode: APP_STATE.stackMode }).catch(() => {});
    showToast(APP_STATE.stackMode ? 'Stack Mode ON (Overlapping)' : 'Cut Mode ON (Exclusive)', 'info');
  });

  panicStopBtn.addEventListener('click', () => {
    audio.stopAll();
    if (APP_STATE.outputMode === 'external' || APP_STATE.outputMode === 'both') {
      dispatchExternalStop();
    }
    if (window.parent && window.parent !== window) {
      try {
        if (window.parent.orchestrator) {
          window.parent.orchestrator.stopAllAudio();
        } else {
          window.parent.postMessage({ type: 'RESONANCE_STOP_ALL' }, '*');
        }
      } catch (e) {}
    }
    showToast('All audio playback stopped', 'info');
  });

  masterVolSlider.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    APP_STATE.masterVolume = val;
    audio.setMasterVolume(val);
    masterVolLabel.textContent = `${Math.round(val * 100)}%`;
    api.updatePlaybackState({ masterVolume: val }).catch(() => {});
  });
}
