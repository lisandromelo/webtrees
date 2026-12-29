'use strict';

window.familiaPanel = (app, wrap, viewport, initialId, chartUrl) => {
    const escapeHtml = (value) => String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');

    const treeIcon = '<svg class="fm-icon" viewBox="0 0 24 24" aria-hidden="true">' +
        '<rect x="9" y="2" width="6" height="6" rx="1.5"/><rect x="2" y="16" width="6" height="6" rx="1.5"/>' +
        '<rect x="16" y="16" width="6" height="6" rx="1.5"/><path d="M12 8v4M5 16v-4h14v4"/></svg>';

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
    const links = choice.querySelector('[data-actions]');
    const cancel = choice.querySelector('form[method="dialog"] button');
    choice.addEventListener('close', () => editRequest?.abort());
    choice.addEventListener('cancel', event => { if (cancel.disabled) event.preventDefault(); });

    const requestData = async (url, signal, body) => {
        const response = await fetch(url, {
            signal, cache: 'no-store', method: body ? 'POST' : 'GET', body,
            headers: body ? { 'X-CSRF-TOKEN': document.querySelector('meta[name="csrf"]').content } : {},
        });
        if (!response.ok) throw new Error('Não foi possível acessar o cadastro.');
        const data = await response.json();
        if (data.error) throw new Error(data.error);
        return data;
    };

    const saveForm = (person, url, signal, form, label) => {
        const status = document.createElement('div');
        status.setAttribute('role', 'alert');
        const save = document.createElement('button');
        save.type = 'submit';
        save.textContent = label;
        form.append(status, save);
        form.onsubmit = async event => {
            event.preventDefault();
            if (save.disabled) return;
            const body = new FormData(form);
            cancel.disabled = save.disabled = true;
            form.inert = true;
            status.textContent = 'Salvando…';
            try {
                const data = await requestData(url, signal, body);
                if (!data.saved) throw new Error('Não foi possível salvar.');
                choice.close();
                if (!panel.hidden && selectedId === person.id) showProfile(person.id);
                app.dispatchEvent(new CustomEvent('familia-saved', { detail: person.id }));
            } catch (error) {
                status.textContent = error.message;
            } finally {
                form.inert = false;
                cancel.disabled = save.disabled = false;
            }
        };
    };

    const quickEdit = async (person, signal) => {
        links.textContent = 'Carregando…';
        try {
            const url = person.actions.edit;
            const { fields, version } = await requestData(url, signal);
            if (signal.aborted) return;
            const form = document.createElement('form');
            form.className = 'fm-quick-edit';
            form.innerHTML = '<input type="hidden" name="version" value="' + escapeHtml(version) + '">';
            for (const [tag, title] of Object.entries({ NAME: 'Nome', BIRT: 'Nascimento', DEAT: 'Falecimento' })) {
                if (!fields[tag]) continue;
                const group = document.createElement('fieldset');
                group.innerHTML = '<legend>' + title + '</legend>';
                for (const [key, value] of Object.entries(fields[tag])) {
                    const label = document.createElement('label');
                    label.textContent = { GIVN: 'Nome próprio', SURN: 'Sobrenome', DATE: 'Data', PLAC: 'Local' }[key];
                    const input = document.createElement('input');
                    input.className = 'form-control';
                    input.name = tag + '_' + key;
                    input.value = value;
                    if (key === 'DATE') input.placeholder = 'DD/MM/AAAA ou ano';
                    label.append(input);
                    group.append(label);
                }
                form.append(group);
            }
            saveForm(person, url, signal, form, 'Salvar alterações');
            links.replaceChildren(form);
            form.querySelector('input:not([type=hidden])')?.focus();
        } catch (error) {
            if (!signal.aborted) links.textContent = error.message;
        }
    };

    const parentPicker = (person, slot, signal) => {
        const parent = person.actions.parents[slot];
        const search = document.createElement('input');
        search.type = 'search';
        search.className = 'form-control';
        search.placeholder = 'Nome ou sobrenome';
        const label = document.createElement('label');
        label.textContent = 'Vincular ' + parent.label + ' · buscar pessoa cadastrada';
        label.append(search);
        const results = document.createElement('div');
        results.className = 'fm-parent-results';
        results.setAttribute('aria-live', 'polite');
        const create = document.createElement('a');
        create.href = parent.create;
        create.textContent = slot.startsWith('HUSB') ? 'Cadastrar novo pai' : 'Cadastrar nova mãe';
        links.replaceChildren(label, results, create);
        search.focus();
        let timer, pendingSearch;
        signal.addEventListener('abort', () => { clearTimeout(timer); pendingSearch?.abort(); });
        search.oninput = () => {
            clearTimeout(timer);
            pendingSearch?.abort();
            results.replaceChildren();
            if (search.value.trim().length < 2) return;
            const controller = pendingSearch = new AbortController();
            timer = setTimeout(async () => {
                const url = new URL(person.actions.search, location.href);
                url.searchParams.set('query', search.value.trim());
                try {
                    const matches = await requestData(url, controller.signal);
                    if (controller.signal.aborted) return;
                    for (const match of matches) {
                        if (match.id === person.id) continue;
                        const item = document.createElement('button');
                        item.type = 'button';
                        item.textContent = match.name + ' · ' + match.id;
                        item.onclick = async () => {
                            const target = new URL(person.actions.edit, location.href);
                            target.searchParams.set('parent', match.id);
                            target.searchParams.set('slot', slot);
                            results.textContent = 'Conferindo família…';
                            try {
                                const { choices } = await requestData(target, controller.signal);
                                if (controller.signal.aborted) return;
                                const form = document.createElement('form');
                                form.className = 'fm-quick-edit';
                                const name = document.createElement('strong');
                                name.textContent = item.textContent;
                                form.append(name);
                                for (const [value, text] of Object.entries(choices)) {
                                    const option = document.createElement('label');
                                    const radio = document.createElement('input');
                                    radio.type = 'radio';
                                    radio.name = 'choice';
                                    radio.value = value;
                                    radio.required = true;
                                    radio.checked = Object.keys(choices).length === 1;
                                    option.append(radio, ' ' + text);
                                    form.append(option);
                                }
                                saveForm(person, target, signal, form, 'Confirmar vínculo');
                                results.replaceChildren(form);
                            } catch (error) {
                                if (!controller.signal.aborted) results.textContent = error.message;
                            }
                        };
                        results.append(item);
                    }
                    if (!results.childElementCount) results.textContent = 'Nenhuma pessoa encontrada.';
                } catch (error) {
                    if (!controller.signal.aborted) results.textContent = error.message;
                }
            }, 300);
        };
    };

    const showActions = (person, action) => {
        editRequest?.abort();
        editRequest = new AbortController();
        const { signal } = editRequest;
        links.replaceChildren();
        choice.querySelector('h2').textContent = person.name;
        choice.showModal();
        if (action === 'edit') return quickEdit(person, signal);
        const parents = person.actions.parents || {};
        if (parents[action]) return parentPicker(person, action, signal);
        for (const [slot, option] of Object.entries(parents)) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = option.label + ' · vincular ou cadastrar';
            button.onclick = () => parentPicker(person, slot, signal);
            links.append(button);
        }
        for (const [label, url] of Object.entries(person.actions.add || {})) {
            const link = document.createElement('a');
            link.textContent = label;
            link.href = url;
            links.append(link);
        }
    };

    // Keep the native webtrees widgets and validation in their own document.
    const openFact = (person, fact) => {
        const title = choice.querySelector('h2');
        title.textContent = (fact ? 'Editar · ' + fact.label : 'Adicionar fato') + ' · ' + person.name;
        links.replaceChildren();
        const load = url => {
            const frame = document.createElement('iframe');
            frame.className = 'fm-fact-frame';
            frame.title = title.textContent;
            frame.src = url;
            frame.onload = () => {
                cancel.disabled = false;
                const doc = frame.contentDocument;
                if (doc?.getElementById('fm-fact-saved')) {
                    const scroll = panel.scrollTop;
                    choice.close();
                    showProfile(person.id, scroll);
                    app.dispatchEvent(new CustomEvent('familia-saved', { detail: person.id }));
                    return;
                }
                const form = doc?.querySelector('form.wt-page-content');
                if (!form?.elements.url) {
                    links.textContent = doc?.querySelector('.alert')?.textContent || 'Não foi possível abrir o fato. Atualize a página e tente novamente.';
                    return;
                }
                doc.querySelectorAll('.fm-header,.fm-footer,.fm-sidebar,.fm-bottom-nav,.wt-page-title').forEach(el => el.remove());
                const layout = doc.querySelector('.fm-layout');
                if (layout) layout.style.margin = '0';
                form.elements.url.value = person.actions.factSaved;
                // Keep the tree's default for CHAN when submitting the native form.
                const changeOption = form.querySelector('[name="keep_chan"]')?.closest('.form-check');
                if (changeOption) changeOption.hidden = true;
                form.querySelector('a.btn-secondary')?.remove();
                form.querySelectorAll('a.btn-link').forEach(a => a.remove());
                form.addEventListener('submit', event => {
                    const values = new FormData(form).getAll('values[]');
                    if (values.length && !values.some(value => value.trim())) {
                        event.preventDefault();
                        frame.contentWindow.alert('Preencha pelo menos um campo do fato.');
                        return;
                    }
                    if (!event.defaultPrevented) cancel.disabled = true;
                });
            };
            links.replaceChildren(frame);
        };
        if (fact) load(fact.edit);
        else for (const [label, url] of Object.entries(person.actions.facts)) {
            const option = document.createElement('button');
            option.type = 'button';
            option.textContent = label;
            option.onclick = () => {
                title.textContent = label + ' · ' + person.name;
                load(url);
            };
            links.append(option);
        }
        choice.addEventListener('close', () => { if (!choice.open) links.replaceChildren(); }, { once: true });
        choice.showModal();
    };

    const showProfile = async (id, factScroll = null) => {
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
            const facts = person.facts.map((fact, index) => '<p><strong>' + escapeHtml(fact.label) + '</strong>' +
                (fact.edit && actions.factSaved ? ' <button type="button" data-fact="' + index + '" aria-label="Editar ' + escapeHtml(fact.label) + '">Editar</button>' : '') + '<br>' +
                escapeHtml([fact.date, fact.value, fact.place].filter(Boolean).join(' · ')) + '</p>').join('');
            const notes = person.notes.map((note) => '<p>' + escapeHtml(note) + '</p>').join('');
            const add = actions.add ? button('+ Adicionar', 'add') : '';
            const more = link('Adicionar foto', actions.OBJE) + (person.deleteButton || '');
            const treeUrl = chartUrl(id);
            content.innerHTML = '<header>' + avatar(person) + '<div><strong>' + escapeHtml(person.name) + '</strong><small>' +
                escapeHtml(person.relationship || '') + '</small><small>' +
                escapeHtml([person.birth || person.years, person.age, person.place].filter(Boolean).join(' · ')) + '</small></div></header>' +
                (treeUrl ? '<a class="fm-btn fm-panel-tree" href="' + escapeHtml(treeUrl) + '">' + treeIcon + 'Ver árvore</a>' : '') +
                '<div class="fm-panel-tools">' +
                link('Perfil', person.url) + (actions.edit ? button('Editar', 'edit') + button('Adicionar', 'add') : '') +
                (more ? '<details><summary>Mais</summary>' + more + '</details>' : '') + '</div>' +
                section('Fotos (' + person.photos.length + ')', photos ? '<div class="fm-photos" data-gallery data-album-person="' + escapeHtml(id) + '">' + photos + '</div>' : '', link('+ Adicionar', actions.OBJE), true) +
                section('Biografia', notes, link('+ Adicionar', actions.NOTE)) +
                section('Família imediata', family, add, true) + section('Fatos', facts, actions.facts ? '<button type="button" data-fact="">+ Adicionar</button>' : '', factScroll !== null);
            if (factScroll !== null) panel.scrollTop = factScroll;
            content.querySelectorAll('[data-fact]').forEach(item => {
                item.onclick = () => openFact(person, person.facts[item.dataset.fact]);
            });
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
    const page = new URL(location.href);
    const album = page.searchParams.get('fm_album');
    if (album) {
        page.searchParams.delete('fm_album');
        history.replaceState(history.state, '', page);
        showProfile(album);
    }
    return { showActions, showProfile, closeProfile, select: id => { selectedId = id; } };
};
