/**
 * Dashboard – Client-side JavaScript
 * Handles live preview, colour pickers, and form helpers.
 */

// ── Auto-dismiss alerts after 4 s ─────────────────────────────────────────
document.querySelectorAll('.alert').forEach(el => {
    setTimeout(() => {
        const bsAlert = bootstrap.Alert.getOrCreateInstance(el);
        if (bsAlert) bsAlert.close();
    }, 4000);
});

// ── Colour picker ↔ text sync (outside panel-edit which has its own) ────────
document.querySelectorAll('input[type=color]').forEach(colorInput => {
    const textInput = colorInput.closest('.input-group')?.querySelector('input[readonly]');
    if (!textInput) return;

    const sync = () => { textInput.value = colorInput.value; };
    colorInput.addEventListener('input', sync);
    sync();
});

// ── Confirm if user tries to leave with unsaved form changes ───────────────
(function () {
    let dirty = false;
    const form = document.querySelector('form:not([data-no-dirty])');
    if (!form) return;

    form.addEventListener('change', () => { dirty = true; });
    form.addEventListener('submit', () => { dirty = false; }); // allow submit

    window.addEventListener('beforeunload', (e) => {
        if (dirty) {
            e.preventDefault();
            e.returnValue = '';
        }
    });
})();

// ── Emoji preview in category editor ─────────────────────────────────────
const emojiInput = document.querySelector('input[name=emoji]');
if (emojiInput) {
    emojiInput.addEventListener('input', () => {
        document.querySelectorAll('.category-emoji').forEach(el => {
            el.textContent = emojiInput.value || '🎫';
        });
    });
}
// ── MultiSelect component ─────────────────────────────────────────────────
class MultiSelect {
    constructor(select) {
        this.select = select;
        this.placeholder = select.dataset.placeholder || 'Select...';

        // Wrapper
        this.wrap = document.createElement('div');
        this.wrap.className = 'ms-wrap';
        select.parentNode.insertBefore(this.wrap, select);
        this.wrap.appendChild(select);
        select._msInstance = this;

        // Input row
        this.inputEl = document.createElement('div');
        this.inputEl.className = 'ms-input';
        this.inputEl.tabIndex = 0;

        this.tagsEl = document.createElement('div');
        this.tagsEl.className = 'ms-tags';

        this.phEl = document.createElement('span');
        this.phEl.className = 'ms-placeholder';
        this.phEl.textContent = this.placeholder;

        this.clearEl = document.createElement('span');
        this.clearEl.className = 'ms-clear';
        this.clearEl.innerHTML = '&times;';
        this.clearEl.title = 'Clear all';

        // Placeholder lives inside the tags container so it stays left-aligned
        this.tagsEl.appendChild(this.phEl);
        this.inputEl.appendChild(this.tagsEl);
        this.inputEl.appendChild(this.clearEl);

        // Dropdown
        this.dropEl = document.createElement('div');
        this.dropEl.className = 'ms-dropdown';

        const searchWrap = document.createElement('div');
        searchWrap.className = 'ms-search-wrap';
        this.searchEl = document.createElement('input');
        this.searchEl.className = 'ms-search';
        this.searchEl.placeholder = 'Search...';
        searchWrap.appendChild(this.searchEl);

        this.listEl = document.createElement('div');
        this.listEl.className = 'ms-list';

        this.dropEl.appendChild(searchWrap);
        this.dropEl.appendChild(this.listEl);

        this.wrap.appendChild(this.inputEl);
        this.wrap.appendChild(this.dropEl);

        this._bind();
        this.refresh();
    }

    _bind() {
        this.inputEl.addEventListener('click', e => {
            if (e.target === this.clearEl || this.clearEl.contains(e.target)) {
                Array.from(this.select.options).forEach(o => o.selected = false);
                this.refresh();
                return;
            }
            this.toggle();
        });

        this.searchEl.addEventListener('input', () => this._renderList(this.searchEl.value));
        this.searchEl.addEventListener('click', e => e.stopPropagation());

        document.addEventListener('click', e => {
            if (!this.wrap.contains(e.target)) this.close();
        });

        // Keyboard close on Escape
        this.inputEl.addEventListener('keydown', e => {
            if (e.key === 'Escape') this.close();
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.toggle(); }
        });
    }

    _renderList(filter = '') {
        this.listEl.innerHTML = '';
        const f = filter.toLowerCase();
        const opts = Array.from(this.select.options)
            .filter(o => !f || o.text.toLowerCase().includes(f));

        if (!opts.length) {
            this.listEl.innerHTML = '<div class="ms-empty">No results</div>';
            return;
        }

        opts.forEach(opt => {
            const item = document.createElement('div');
            item.className = 'ms-item' + (opt.selected ? ' ms-selected' : '');

            const dot = document.createElement('span');
            dot.className = 'ms-dot';
            const col = opt.dataset.color;
            if (col && col !== '#000000') dot.style.background = col;

            const label = document.createElement('span');
            label.textContent = opt.text;
            label.style.flex = '1';

            const check = document.createElement('i');
            check.className = 'bi bi-check2 ms-check';

            item.appendChild(dot);
            item.appendChild(label);
            item.appendChild(check);

            item.addEventListener('click', e => {
                e.stopPropagation();
                opt.selected = !opt.selected;
                item.classList.toggle('ms-selected', opt.selected);
                check.style.opacity = opt.selected ? '1' : '0';
                this.refresh();
                this._renderList(this.searchEl.value);
            });

            this.listEl.appendChild(item);
        });
    }

    toggle() {
        const opening = !this.wrap.classList.contains('ms-open');
        // Close any other open instances first
        document.querySelectorAll('.ms-wrap.ms-open').forEach(w => {
            if (w !== this.wrap) w.classList.remove('ms-open');
        });
        this.wrap.classList.toggle('ms-open', opening);
        if (opening) {
            this.searchEl.value = '';
            this._renderList();
            setTimeout(() => this.searchEl.focus(), 40);
        }
    }

    close() { this.wrap.classList.remove('ms-open'); }

    refresh() {
        // Remove tag elements but keep the placeholder
        Array.from(this.tagsEl.children).forEach(c => {
            if (!c.classList.contains('ms-placeholder')) c.remove();
        });
        const selected = Array.from(this.select.selectedOptions);

        selected.forEach(opt => {
            const tag = document.createElement('span');
            tag.className = 'ms-tag';
            const col = opt.dataset.color;
            if (col && col !== '#000000') {
                tag.style.background = col + '30';
                tag.style.borderColor = col + '60';
                tag.style.color = col;
            }

            const text = document.createElement('span');
            text.textContent = opt.text;
            text.style.overflow = 'hidden';
            text.style.textOverflow = 'ellipsis';

            const rm = document.createElement('span');
            rm.className = 'ms-tag-remove';
            rm.innerHTML = '&times;';
            rm.addEventListener('click', e => {
                e.stopPropagation();
                opt.selected = false;
                this.refresh();
            });

            tag.appendChild(text);
            tag.appendChild(rm);
            this.tagsEl.insertBefore(tag, this.phEl);
        });

        this.phEl.style.display = selected.length ? 'none' : '';
        this.clearEl.style.display = selected.length ? '' : 'none';
    }

    // Public: set selected values and refresh UI
    setValues(values) {
        Array.from(this.select.options).forEach(o => { o.selected = values.includes(o.value); });
        this.refresh();
    }
}

// Auto-init all ms-select elements
document.querySelectorAll('select.ms-select').forEach(el => new MultiSelect(el));
// ── "select-all" style: Ctrl+Click to deselect all in multi-selects ──────
document.querySelectorAll('select[multiple]').forEach(sel => {
    sel.title = 'Hold Ctrl / Cmd to select multiple items';
});
