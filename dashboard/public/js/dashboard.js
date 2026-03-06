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

// ── "select-all" style: Ctrl+Click to deselect all in multi-selects ──────
document.querySelectorAll('select[multiple]').forEach(sel => {
    sel.title = 'Hold Ctrl / Cmd to select multiple items';
});
