export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'error' ? 'error' : ''}`;
  toast.innerHTML = `
    <span class="toast-dot"></span>
    <span>${escapeHtml(message)}</span>
  `;
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('show'));

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 260);
  }, 2500);
}

export function createTagChipController({
  boxEl,
  chipsEl,
  inputEl,
  emptyPlaceholder = 'Type tag and press comma...',
  nonEmptyPlaceholder = 'Add another tag...',
  updatePlaceholder = true
}) {
  let tags = [];

  function render() {
    chipsEl.innerHTML = '';
    tags.forEach((tag, idx) => {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';

      const label = document.createElement('span');
      label.textContent = tag;

      const removeBtn = document.createElement('span');
      removeBtn.className = 'tag-chip-remove';
      removeBtn.title = 'Remove tag';
      removeBtn.textContent = '\u00D7';
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        tags.splice(idx, 1);
        render();
      });

      chip.appendChild(label);
      chip.appendChild(removeBtn);
      chipsEl.appendChild(chip);
    });

    if (updatePlaceholder) {
      inputEl.placeholder = tags.length > 0 ? nonEmptyPlaceholder : emptyPlaceholder;
    }
  }

  function addFromInput(rawVal) {
    String(rawVal || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(part => {
        if (!tags.some(t => t.toLowerCase() === part.toLowerCase())) {
          tags.push(part);
        }
      });
    render();
  }

  function flushInput() {
    if (inputEl.value.trim()) {
      addFromInput(inputEl.value);
      inputEl.value = '';
    }
  }

  boxEl.addEventListener('click', () => inputEl.focus());

  inputEl.addEventListener('keydown', (e) => {
    if (e.key === ',' || e.key === 'Enter') {
      e.preventDefault();
      flushInput();
    } else if (e.key === 'Backspace' && inputEl.value === '' && tags.length > 0) {
      tags.pop();
      render();
    }
  });

  inputEl.addEventListener('input', () => {
    if (inputEl.value.includes(',')) {
      addFromInput(inputEl.value);
      inputEl.value = '';
    }
  });

  return {
    getTags: () => [...tags],
    setTags: (nextTags) => {
      tags = Array.isArray(nextTags) ? [...nextTags] : [];
      render();
    },
    clear: () => {
      tags = [];
      inputEl.value = '';
      render();
    },
    flushInput,
    render
  };
}

export function bindArmedAction(buttonEl, {
  armedText = 'Delete?',
  defaultHtml = null,
  defaultText = null,
  timeoutMs = 3000,
  disableOnConfirm = false,
  onConfirm
}) {
  const initialHtml = defaultHtml !== null ? defaultHtml : null;
  const initialText = defaultText !== null ? defaultText : buttonEl.textContent;
  let armed = false;
  let resetTimer = null;

  const reset = () => {
    armed = false;
    buttonEl.classList.remove('armed');
    if (initialHtml !== null) {
      buttonEl.innerHTML = initialHtml;
    } else {
      buttonEl.textContent = initialText;
    }
  };

  buttonEl.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!armed) {
      armed = true;
      buttonEl.classList.add('armed');
      buttonEl.textContent = armedText;
      resetTimer = setTimeout(reset, timeoutMs);
      return;
    }

    clearTimeout(resetTimer);
    if (disableOnConfirm) buttonEl.disabled = true;
    try {
      await onConfirm(e);
    } catch (err) {
      if (disableOnConfirm) buttonEl.disabled = false;
      reset();
      throw err;
    }
  });
}

export function formatByteSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizeArchiveSlug(str, fallback = 'sound') {
  return String(str || '').replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || fallback;
}
