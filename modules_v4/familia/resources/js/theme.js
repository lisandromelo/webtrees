'use strict';

(function () {
    const input = document.querySelector('input[list="fm-suggestions"]');
    if (input) {
        let timer, request;
        input.addEventListener('input', () => {
            clearTimeout(timer);
            request?.abort();
            input.list.replaceChildren();
            const query = input.value.trim();
            if (query.length < 3) return;
            timer = setTimeout(async () => {
                const url = new URL(input.form.action);
                url.search = new URLSearchParams(new FormData(input.form));
                url.searchParams.set('suggest', '1');
                const controller = request = new AbortController();
                try {
                    const result = await fetch(url, { signal: controller.signal });
                    if (!result.ok) return;
                    const names = await result.json();
                    if (!controller.signal.aborted) input.list.replaceChildren(...names.map(name => new Option(name, name)));
                } catch {
                    // The regular search form remains available offline or on failure.
                }
            }, 350);
        });
        input.form.addEventListener('submit', () => {
            clearTimeout(timer);
            request?.abort();
        });
    }

    const upload = document.querySelector('.fm-add-photo form');
    if (upload) {
        const preview = upload.querySelector('[data-preview]');
        const input = upload.elements.file;
        const status = upload.querySelector('[data-paste-status]');
        input.onchange = () => {
            status.textContent = '';
            if (preview.src) URL.revokeObjectURL(preview.src);
            preview.hidden = !input.files.length;
            if (!preview.hidden) preview.src = URL.createObjectURL(input.files[0]);
        };
        document.addEventListener('paste', event => {
            const image = [...(event.clipboardData?.items || [])].find(item =>
                item.kind === 'file' && item.type.startsWith('image/'));
            if (!image) return;
            event.preventDefault();
            const file = image.getAsFile();
            if (!file || !input.accept.split(',').includes(file.type)) {
                status.textContent = 'Cole uma imagem em JPG, PNG, WebP ou GIF.';
                return;
            }
            const transfer = new DataTransfer();
            transfer.items.add(file);
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            status.textContent = 'Imagem colada. Confira a prévia antes de salvar.';
        });
        upload.onsubmit = () => { upload.querySelector('[type=submit]').disabled = true; };
    }
    const personForm = document.querySelector('.fm-new-person form');
    if (personForm) {
        const cards = [...personForm.querySelectorAll(':scope > .card')];
        const name = personForm.querySelector('input[id$="-INDI-NAME"]');
        const given = personForm.querySelector('input[id$="-INDI-NAME-GIVN"]');
        const surname = personForm.querySelector('input[id$="-INDI-NAME-SURN"]');
        if (name && given && surname) {
            const fields = [given, surname, ...personForm.querySelectorAll('[id$="-INDI-BIRT-DATE"], [id$="-INDI-BIRT-PLAC"]')];
            const sex = cards.find(card => card.querySelector('input[value="SEX"][name$="tags[]"]'));
            sex?.classList.add('fm-basic');
            sex?.querySelector('.row')?.classList.add('fm-basic');
            for (const field of fields) {
                field.closest('.row')?.classList.add('fm-basic');
                field.closest('.card')?.classList.add('fm-basic');
            }
            const details = document.createElement('button');
            details.type = 'button';
            details.className = 'fm-person-details';
            details.textContent = 'Mais detalhes';
            details.setAttribute('aria-expanded', 'false');
            const expand = open => {
                personForm.classList.toggle('fm-compact-person', !open);
                details.setAttribute('aria-expanded', String(open));
                details.textContent = open ? 'Menos detalhes' : 'Mais detalhes';
            };
            details.onclick = () => expand(personForm.classList.contains('fm-compact-person'));
            cards.at(-1).after(details);
            expand(false);
            personForm.addEventListener('invalid', () => expand(true), true);
            personForm.addEventListener('submit', () => {
                if (!personForm.classList.contains('fm-compact-person')) return;
                const part = tag => personForm.querySelector('input[id$="-INDI-NAME-' + tag + '"]')?.value || '';
                name.value = window.webtrees.buildNameFromParts(part('NPFX'), given.value, part('SPFX'), surname.value, part('NSFX'), 'U');
            });
        }
    }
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
