'use strict';

window.familiaPanel = (app, wrap, viewport, initialId, chartUrl) => {
    const escapeHtml = (value) => String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');

    const avatar = (person) => {
        const sex = person.sex === 'F' ? ' f' : '';
        const photo = person.photo ? '<img src="' + escapeHtml(person.photo) + '" alt="">' : escapeHtml(person.initials || '?');
        return '<span class="avatar' + sex + '">' + photo + '</span>';
    };

    const choice = wrap.querySelector('.fm-person-choice');
    const panel = wrap.querySelector('.fm-panel');
    const toggle = wrap.querySelector('.fm-toggle-profile');
    let selectedId = initialId;
    const setPanelOpen = (open) => {
        panel.hidden = !open;
        if (!toggle) return;
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Recolher perfil' : 'Expandir perfil');
        toggle.textContent = open ? '‹' : '›';
    };
    const content = panel.querySelector('.fm-panel-body');
    let pending;
    const closeProfile = () => {
        pending?.abort();
        setPanelOpen(false);
        viewport.querySelector('.fm-selected')?.classList.remove('fm-selected');
    };
    panel.querySelector('.fm-close').addEventListener('click', closeProfile);
    toggle?.addEventListener('click', () => {
        if (panel.hidden) showProfile(selectedId);
        else closeProfile();
    });

    let editRequest;
    choice.addEventListener('close', () => editRequest?.abort());
    const quickEdit = async (url, label, links) => {
        editRequest?.abort();
        editRequest = new AbortController();
        const { signal } = editRequest;
        links.textContent = 'Carregando…';
        try {
            const response = await fetch(url, { signal, cache: 'no-store' });
            const page = new DOMParser().parseFromString(await response.text(), 'text/html');
            const source = page.querySelector('form.wt-page-content');
            if (!response.ok || !source || signal.aborted) throw new Error();
            const form = document.importNode(source, true);
            const tag = form.querySelector('input[name="tags[]"]')?.value;
            if (!['NAME', 'BIRT', 'DEAT'].includes(tag)) throw new Error();
            const fields = tag === 'NAME' ? ['GIVN', 'SURN'] : ['DATE', 'PLAC'];
            const inputs = fields.map(key => form.querySelector('input[id$="-INDI-' + tag + '-' + key + '"]'));
            if (inputs.some(input => !input)) throw new Error();
            form.className = 'fm-quick-edit';
            form.elements.url.value = location.href;
            for (const input of inputs) {
                input.closest('.row').classList.add('fm-quick-field');
            }
            const save = form.querySelector('button[type="submit"]');
            save.closest('.row').remove();
            save.textContent = 'Salvar';
            form.append(save);
            const heading = document.createElement('strong');
            heading.textContent = label;
            form.prepend(heading);
            form.addEventListener('submit', event => {
                if (!inputs.some(input => input.value.trim())) {
                    event.preventDefault();
                    inputs[0].setCustomValidity('Preencha pelo menos um campo.');
                    inputs[0].reportValidity();
                    return;
                }
                if (tag === 'NAME') {
                    const part = key => form.querySelector('input[id$="-INDI-NAME-' + key + '"]')?.value || '';
                    form.querySelector('input[id$="-INDI-NAME"]').value = window.webtrees.buildNameFromParts(
                        part('NPFX'), part('GIVN'), part('SPFX'), part('SURN'), part('NSFX'), 'U');
                }
                save.disabled = true;
            });
            for (const input of inputs) input.addEventListener('input', () => inputs[0].setCustomValidity(''));
            links.replaceChildren(form);
            inputs[0].focus();
        } catch {
            if (!signal.aborted) links.textContent = 'Não foi possível abrir a edição. Feche e tente novamente.';
        }
    };

    const showActions = (person, action) => {
        const links = choice.querySelector('[data-actions]');
        links.replaceChildren();
        for (const [label, url] of Object.entries(person.actions[action] || {})) {
            const link = document.createElement('a');
            link.textContent = label;
            link.href = url;
            if (action === 'edit') {
                link.onclick = event => {
                    event.preventDefault();
                    quickEdit(url, label, links);
                };
            }
            links.append(link);
        }
        choice.querySelector('h2').textContent = person.name;
        choice.showModal();
    };

    const showProfile = async (id) => {
        pending?.abort();
        pending = new AbortController();
        const signal = pending.signal;
        selectedId = id;
        setPanelOpen(true);
        panel.scrollTop = 0;
        content.textContent = 'Carregando perfil…';
        viewport.querySelectorAll('[data-person]').forEach((card) => {
            card.classList.toggle('fm-selected', card.dataset.person === id);
        });
        const url = new URL(app.dataset.profileUrl, location.href);
        url.searchParams.set('xref', id);
        try {
            const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
            if (!response.ok) throw new Error('profile');
            const person = await response.json();
            if (signal.aborted) return;
            const actions = person.actions;
            const link = (label, href) => href ? '<a href="' + escapeHtml(href) + '">' + label + '</a>' : '';
            const button = (label, action) => '<button type="button" data-panel-action="' + action + '">' + label + '</button>';
            const section = (title, body, add = '', open = false) =>
                '<details' + (open ? ' open' : '') + '><summary>' + title + '</summary>' + add +
                (body || '<small>Sem informações cadastradas</small>') + '</details>';
            const photos = person.photos.map((photo) => link(
                '<img loading="lazy" alt="Ver foto" src="' + escapeHtml(photo.src) + '">', photo.url)).join('');
            const family = Object.values(person.family).map((relative) =>
                '<button type="button" class="fm-relative" data-relative="' + escapeHtml(relative.id) + '">' +
                avatar(relative) + '<span>' + escapeHtml(relative.name) + '<small>' + escapeHtml(relative.role + ' · ' + relative.years) + '</small></span></button>').join('');
            const facts = person.facts.map((fact) => '<p><strong>' + escapeHtml(fact.label) + '</strong><br>' +
                escapeHtml([fact.date, fact.value, fact.place].filter(Boolean).join(' · ')) + '</p>').join('');
            const notes = person.notes.map((note) => '<p>' + escapeHtml(note) + '</p>').join('');
            const add = actions.add ? button('+ Adicionar', 'add') : '';
            content.innerHTML = '<header>' + avatar(person) + '<div><strong>' + escapeHtml(person.name) + '</strong><small>' +
                escapeHtml(person.relationship || '') + '</small><small>' +
                escapeHtml([person.birth || person.years, person.age, person.place].filter(Boolean).join(' · ')) + '</small></div></header><div class="fm-panel-tools">' +
                link('Perfil', person.url) + (actions.edit ? button('Editar', 'edit') + button('Adicionar', 'add') : '') +
                '<details><summary>Mais</summary>' + link('Ver árvore', chartUrl(id)) +
                link('Adicionar foto', actions.OBJE) + (person.deleteButton || '') + '</details></div>' +
                section('Fotos (' + person.photos.length + ')', photos ? '<div class="fm-photos" data-gallery>' + photos + '</div>' : '', link('+ Adicionar', actions.OBJE), true) +
                section('Biografia', notes, link('+ Adicionar', actions.NOTE)) +
                section('Família imediata', family, add, true) + section('Fatos', facts, link('+ Adicionar', actions.EVEN));
            content.querySelectorAll('[data-panel-action]').forEach((item) => {
                item.addEventListener('click', () => showActions(person, item.dataset.panelAction));
            });
        } catch (error) {
            if (!signal.aborted) content.textContent = 'Não foi possível carregar o perfil.';
        }
    };
    content.addEventListener('click', (event) => {
        const relative = event.target.closest('[data-relative]');
        if (relative) showProfile(relative.dataset.relative);
    });
    return { showActions, showProfile, closeProfile, select: id => { selectedId = id; } };
};
