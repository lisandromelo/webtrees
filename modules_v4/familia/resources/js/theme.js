'use strict';

(function () {
    const sheet = document.getElementById('fm-more-sheet');
    const toggle = document.querySelector('[data-fm-more]');
    if (!sheet || !toggle) {
        return;
    }

    const setOpen = (open) => {
        sheet.hidden = !open;
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        document.body.classList.toggle('fm-more-open', open);
        if (open) {
            sheet.querySelector('[data-fm-more-close]')?.focus();
        } else {
            toggle.focus();
        }
    };

    toggle.addEventListener('click', () => setOpen(sheet.hidden));
    sheet.addEventListener('click', (event) => {
        if (event.target === sheet || event.target.closest('[data-fm-more-close]')) {
            setOpen(false);
        }
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !sheet.hidden) {
            setOpen(false);
        }
    });
})();
