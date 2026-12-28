'use strict';

(function () {
    const memory = document.querySelector('[data-memory]');
    const refresh = memory?.querySelector('[data-refresh-memory]');
    if (refresh) refresh.onclick = async () => {
        refresh.disabled = true;
        const url = new URL(refresh.dataset.refreshMemory, location.href);
        url.searchParams.set('other_memory', memory.dataset.memory);
        try {
            const response = await fetch(url, { cache: 'no-store' });
            const page = new DOMParser().parseFromString(await response.text(), 'text/html');
            const next = page.querySelector('[data-memory]');
            if (!response.ok || !next || next.dataset.memory === memory.dataset.memory) throw new Error();
            const photo = document.importNode(next.querySelector('[data-photo]'), true);
            await photo.querySelector('img').decode();
            memory.querySelector('[data-photo]').replaceWith(photo);
            memory.querySelector('[data-memory-info]').replaceChildren(...next.querySelector('[data-memory-info]').childNodes);
            memory.dataset.memory = next.dataset.memory;
            refresh.title = 'Mostrar outra foto aleatória';
        } catch {
            refresh.title = 'Não foi possível trocar a foto. Tente novamente.';
        } finally {
            refresh.disabled = false;
        }
    };
    document.querySelectorAll('.fm-simple form.wt-page-options').forEach(form => {
        if (!Array.from(form.classList).some(name => name.endsWith('-chart'))) return;
        const rows = Array.from(form.querySelectorAll(':scope > .row'));
        const actions = rows.find(row => row.querySelector('button[type="submit"], input[type="submit"]'));
        if (!actions) return;
        const options = rows.filter(row => row !== actions && row.querySelector('input[type="radio"], input[type="checkbox"]'));
        form.classList.add('fm-chart-form');
        actions.classList.add('fm-chart-actions');
        if (!options.length) return;
        const details = document.createElement('details');
        details.className = 'fm-chart-options';
        const summary = document.createElement('summary');
        summary.textContent = 'Opções';
        details.append(summary);
        actions.before(details);
        options.forEach(row => details.append(row));
        const update = () => {
            const selected = Array.from(details.querySelectorAll('input:checked')).map(input => input.labels?.[0]?.textContent.trim()).filter(Boolean);
            summary.title = selected.join(' · ');
        };
        details.addEventListener('change', update);
        update();
        form.addEventListener('invalid', event => {
            if (details.contains(event.target)) details.open = true;
        }, true);
    });

    const menus = document.querySelectorAll('.fm-account, .fm-options');
    document.addEventListener('click', event => {
        menus.forEach(menu => {
            if (!menu.contains(event.target)) menu.open = false;
        });
    });
    document.addEventListener('keydown', event => {
        const account = document.querySelector('.fm-account[open]');
        if (event.key === 'Escape' && account && !account.querySelector('.dropdown-menu.show')) {
            account.open = false;
            account.querySelector('summary').focus();
        }
    });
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
