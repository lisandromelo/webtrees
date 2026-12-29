'use strict';

window.familiaFaces = (photo, resetZoom) => {
    const stage = photo.querySelector('.fm-photo-stage');
    const image = stage.querySelector('img');
    const layer = stage.querySelector('.fm-face-layer');
    const form = photo.querySelector('.fm-face-form');
    const marks = JSON.parse(photo.dataset.marks);
    const scale = 10000;
    let selection = null;
    let profilePerson = '';
    let start = null;
    let search;
    let detected = [];
    const batch = photo.dataset.batch === '1';
    const candidates = new Map();
    let scan = 0;
    let generation = 0;
    const config = photo.querySelector('[data-face-models]');
    const detector = config ? window.familiaDetector(config, image) : null;
    const draw = () => {
        if (!image.naturalWidth) return;
        const bounds = image.getBoundingClientRect();
        const frame = stage.getBoundingClientRect();
        const ratio = Math.min(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight);
        const width = image.naturalWidth * ratio;
        const height = image.naturalHeight * ratio;
        Object.assign(layer.style, {
            width: width + 'px', height: height + 'px',
            left: bounds.left - frame.left + (bounds.width - width) / 2 + 'px',
            top: bounds.top - frame.top + (bounds.height - height) / 2 + 'px',
        });
        layer.replaceChildren();
        const box = (rect, name, active) => {
            const item = document.createElement('span');
            item.className = active ? 'fm-face-box fm-face-active' : 'fm-face-box';
            const [x, y, w, h] = rect.map(n => n / 100 + '%');
            Object.assign(item.style, { left: x, top: y, width: w, height: h });
            item.textContent = name;
            layer.append(item);
        };
        marks.forEach(mark => {
            if (!selection || mark.id !== form?.elements.person.value) box(mark.rect, mark.name, false);
        });
        if (form && !form.hidden) {
            detected.forEach((rect, index) => box(rect, batch ? String(index + 1) : '', false));
        }
        if (selection) box(selection, '', true);
        if (form) {
            const button = form.querySelector('[type=submit]');
            const mark = marks.find(item => item.id === form.elements.person.value);
            const changed = selection && mark && selection.some((value, i) => value !== mark.rect[i]);
            button.hidden = !selection || (!mark && !profilePerson) || (!changed && mark && form.elements.portrait.checked === mark.portrait);
            button.textContent = changed ? 'Atualizar recorte' : 'Atualizar foto de perfil';
        }
    };
    image.addEventListener('load', draw);
    const observer = new ResizeObserver(draw);
    observer.observe(stage);
    draw();
    if (!form) return draw;
    const person = form.elements.person;
    form.elements.portrait.onchange = draw;
    const options = form.querySelector('[data-face-options]');
    const status = photo.querySelector('[data-face-status]');
    const remove = form.querySelector('[data-remove-face]');
    let busy = false;

    const available = id => !marks.some(mark => mark.id === id);
    const resetOptions = () => options.replaceChildren(...initialOptions.filter(option => available(option.value)));
    remove.onclick = () => {
        if (confirm('Excluir a marcação? A pessoa continuará vinculada à foto.')) save(true);
    };
    const initialOptions = [...options.options];
    const suggestions = form.querySelector('[data-suggestions]');
    const queue = document.createElement('div');
    queue.className = 'fm-review-faces';
    if (batch) suggestions.before(queue);
    const picker = document.createElement('div');
    picker.className = 'fm-face-picker';
    picker.hidden = true;
    picker.setAttribute('role', 'group');
    picker.setAttribute('aria-label', 'Escolher pessoa para o rosto marcado');
    const names = document.createElement('div');
    const searchBox = document.createElement('input');
    searchBox.type = 'search';
    searchBox.placeholder = 'Encontrar pessoa';
    searchBox.setAttribute('aria-label', 'Pesquisar pessoa para a marcação');
    const portrait = form.elements.portrait;
    const portraitLabel = portrait.closest('label');
    form.id = 'fm-face-editor';
    portrait.setAttribute('form', form.id);
    picker.append(searchBox, names, portraitLabel);
    stage.append(picker);
    const showPicker = () => {
        const box = layer.querySelector('.fm-face-active');
        if (!box) return;
        searchBox.hidden = Boolean(person.value);
        picker.hidden = false;
        const frame = stage.getBoundingClientRect();
        const area = box.getBoundingClientRect();
        const gap = 8;
        const right = area.right - frame.left + gap;
        const left = area.left - frame.left - picker.offsetWidth - gap;
        const x = right + picker.offsetWidth <= frame.width ? right : Math.max(gap, left);
        const y = Math.max(gap, Math.min(area.top - frame.top, frame.height - picker.offsetHeight - 64));
        picker.style.left = x + 'px';
        picker.style.top = y + 'px';
        names.replaceChildren();
        const existing = marks.find(mark => mark.id === person.value);
        if (existing) {
            names.append(existing.name, remove.cloneNode(true));
            names.lastChild.onclick = remove.onclick;
        } else if (person.value) {
            names.textContent = [...options.options].find(option => option.value === person.value).textContent;
        }
        for (const option of options.options) {
            if (person.value) break;
            if (!option.value) continue;
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = option.textContent;
            button.onclick = () => {
                person.value = option.value;
                picker.hidden = true;
                form.requestSubmit();
            };
            names.append(button);
        }
        if (!names.childElementCount) names.textContent = 'Pesquise pelo nome ou sobrenome.';
        picker.style.top = Math.max(gap, Math.min(y, frame.height - picker.offsetHeight - 64)) + 'px';
    };
    picker.addEventListener('keyup', event => event.stopPropagation());
    picker.addEventListener('keypress', event => event.stopPropagation());
    picker.addEventListener('pointerdown', event => event.stopPropagation());
    picker.addEventListener('wheel', event => event.stopPropagation());
    picker.addEventListener('keydown', event => {
        event.stopPropagation();
        if (event.key === 'Escape') {
            event.preventDefault();
            picker.hidden = true;
        }
    });
    const detect = async () => {
        const current = generation;
        const job = ++scan;
        status.textContent = 'Procurando rostos…';
        try {
            const results = await detector.detect();
            if (current !== generation) return;
            detected = results.filter(rect => !marks.some(mark =>
                rect[0] + rect[2] / 2 >= mark.rect[0] && rect[0] + rect[2] / 2 <= mark.rect[0] + mark.rect[2] &&
                rect[1] + rect[3] / 2 >= mark.rect[1] && rect[1] + rect[3] / 2 <= mark.rect[1] + mark.rect[3]));
            status.textContent = detected.length ? 'Clique em um dos rostos destacados.' : results.length
                ? 'Os rostos detectados já estão marcados. Clique em um deles para editar.' : 'Nenhum rosto detectado. Arraste para marcar.';
            draw();
            if (batch && detected.length) await reviewFaces(job);
        } catch {
            if (current === generation) status.textContent = 'Detecção indisponível. Arraste para marcar.';
        }
    };
    const reviewFaces = async job => {
        queue.replaceChildren();
        for (const [index, rect] of detected.entries()) {
            if (job !== scan || !photo.isConnected || form.hidden) return;
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'Rosto ' + (index + 1) + ' · Analisando…';
            button.disabled = true;
            queue.append(button);
            let matches = [];
            try {
                matches = await detector.suggest(rect);
            } catch {
                // Manual selection remains available when the recognition models fail.
            }
            if (job !== scan || !photo.isConnected || form.hidden) return;
            candidates.set(rect, matches);
            const possible = matches.find(item => available(item.id));
            button.disabled = false;
            const label = possible ? (possible.uncertain ? 'Possível: ' : '') + possible.name : 'Escolher pessoa';
            button.textContent = 'Rosto ' + (index + 1) + ' · ' + label;
            button.onclick = () => {
                if (busy) return;
                generation++;
                search?.abort();
                selection = rect;
                person.value = '';
                searchBox.value = '';
                resetOptions();
                portrait.checked = false;
                draw();
                showPicker();
                suggest();
            };
            if (!selection) status.textContent = 'Revise cada rosto. A marcação só é salva ao confirmar o nome.';
        }
    };
    const suggest = async () => {
        const current = generation;
        const rect = selection;
        suggestions.replaceChildren();
        status.textContent = 'Comparando com as marcações aprovadas…';
        try {
            const results = (candidates.get(rect) ?? await detector.suggest(rect)).filter(item => available(item.id));
            if (current !== generation || selection !== rect) return;
            status.textContent = results.length ? 'Possíveis correspondências. Confirme a pessoa.' : 'Sem correspondência. Escolha uma pessoa da foto ou pesquise pelo nome.';
            for (const item of results) {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = 'Confirmar ' + item.name + (item.uncertain ? ' · baixa confiança' : '');
                button.onclick = () => {
                    if (![...options.options].some(option => option.value === item.id)) options.append(new Option(item.name, item.id));
                    person.value = item.id;
                    suggestions.replaceChildren();
                    form.requestSubmit();
                };
                suggestions.append(button);
            }
        } catch {
            if (current === generation && selection === rect) status.textContent = 'Comparação indisponível. Escolha a pessoa manualmente.';
        }
    };
    const choose = () => {
        const mark = marks.find(item => item.id === person.value);
        remove.hidden = !mark;
        form.elements.portrait.checked = Boolean(mark?.portrait);
        if (mark) selection = [...mark.rect];
        draw();
    };
    const close = () => {
        picker.hidden = true;
        search?.abort();
        generation++;
        scan++;
        candidates.clear();
        queue.replaceChildren();
        detected = [];
        suggestions.replaceChildren();
        selection = null;
        start = null;
        form.hidden = true;
        stage.classList.remove('fm-marking');
        draw();
    };
    form.querySelector('[data-cancel-face]').onclick = close;
    photo.querySelector('[data-detect]').onclick = () => {
        photo.querySelector('[data-mark]').click();
        detect();
    };
    photo.querySelectorAll('[data-mark]').forEach(button => {
        button.onclick = () => {
            profilePerson = '';
            picker.hidden = true;
            generation++;
            suggestions.replaceChildren();
            resetZoom();
            form.hidden = false;
            status.textContent = '';
            searchBox.value = '';
            resetOptions();
            selection = null;
            if (button.dataset.mark && !available(button.dataset.mark)) {
                options.append(new Option(marks.find(mark => mark.id === button.dataset.mark).name, button.dataset.mark));
            }
            person.value = button.dataset.mark;
            stage.classList.add('fm-marking');
            choose();
            if (selection) showPicker();
            form.scrollIntoView({ block: 'nearest' });
        };
    });
    searchBox.oninput = async () => {
        search?.abort();
        const query = searchBox.value.trim();
        if (query.length < 2) {
            resetOptions();
            if (!picker.hidden) showPicker();
            status.textContent = '';
            return;
        }
        search = new AbortController();
        const url = new URL(form.dataset.search, location.href);
        url.searchParams.set('query', query);
        try {
            const response = await fetch(url, { signal: search.signal });
            const results = await response.json();
            options.replaceChildren(new Option('Selecione uma pessoa', ''));
            results.filter(item => available(item.id)).forEach(item => options.append(new Option(item.name, item.id)));
            if (!picker.hidden) showPicker();
            status.textContent = options.options.length > 1 ? '' : 'Nenhuma pessoa encontrada.';
        } catch (error) {
            if (error.name !== 'AbortError') status.textContent = 'Não foi possível consultar pessoas.';
        }
    };
    const point = event => {
        const rect = layer.getBoundingClientRect();
        return [Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
            Math.max(0, Math.min(rect.height, event.clientY - rect.top))];
    };
    layer.onpointerdown = event => {
        if (busy || form.hidden || event.button !== 0) return;
        event.stopPropagation();
        layer.setPointerCapture(event.pointerId);
        start = point(event);
        picker.hidden = true;
        suggestions.replaceChildren();
        selection = null;
    };
    layer.onpointermove = event => {
        if (!start) return;
        event.stopPropagation();
        const [x, y] = point(event);
        const [sx, sy] = start;
        const { width, height } = layer.getBoundingClientRect();
        const side = Math.min(Math.max(Math.abs(x - sx), Math.abs(y - sy)), width, height);
        const left = Math.max(0, Math.min(width - side, x < sx ? sx - side : sx));
        const top = Math.max(0, Math.min(height - side, y < sy ? sy - side : sy));
        selection = [left / width, top / height, side / width, side / height].map(n => Math.floor(n * scale));
        draw();
    };
    layer.onpointerup = async event => {
        if (!start) return;
        const [x, y] = point(event);
        const click = Math.hypot(x - start[0], y - start[1]) < 5;
        start = null;
        if (!click) {
            showPicker();
            return;
        }
        remove.hidden = true;
        search?.abort();
        searchBox.value = '';
        resetOptions();
        person.value = profilePerson;
        form.elements.portrait.checked = Boolean(profilePerson);
        const current = ++generation;
        const { width, height } = layer.getBoundingClientRect();
        const px = x / width * scale;
        const py = y / height * scale;
        const contains = ([left, top, w, h]) => px >= left && px <= left + w && py >= top && py <= top + h;
        const existing = marks.find(mark => contains(mark.rect));
        if (existing && profilePerson && existing.id !== profilePerson) {
            status.textContent = 'Este rosto já está marcado como ' + existing.name + '. Escolha outro rosto.';
            draw();
            return;
        }
        if (existing) {
            if (![...options.options].some(option => option.value === existing.id)) {
                options.append(new Option(existing.name, existing.id));
            }
            person.value = existing.id;
            choose();
            if (profilePerson) portrait.checked = true;
            draw();
            showPicker();

            status.textContent = 'Marcação de ' + existing.name + '.';
            return;
        }
        if (!detected.length) await detect();
        if (generation !== current) return;
        let match = detected.find(contains);
        if (!match) {
            status.textContent = 'Verificando a área selecionada…';
            try {
                match = await detector.near(x / width, y / height);
            } catch {
                match = null;
            }
            if (generation !== current) return;
        }
        const side = Math.min(width, height) * .22;
        selection = match || [
            Math.max(0, Math.min(width - side, x - side / 2)) / width,
            Math.max(0, Math.min(height - side, y - side / 2)) / height,
            side / width, side / height,
        ].map(n => Math.floor(n * scale));
        draw();
        showPicker();
        if (profilePerson) status.textContent = 'Confira o recorte e clique em Atualizar foto de perfil.';
        else if (match && !person.value) suggest();
        else if (match) status.textContent = 'Confira o recorte e a pessoa selecionada.';
        else if (!match) status.textContent = 'Recorte aproximado. Arraste para ajustar.';
    };
    layer.onlostpointercapture = () => { start = null; };
    form.onsubmit = async event => {
        event.preventDefault();
        save(false);
    };
    const save = async deleting => {
        if (busy || !person.value) return;
        if (!deleting && (!selection || Math.min(selection[2], selection[3]) < 100)) {
            status.textContent = 'Arraste sobre o rosto para marcar uma área maior.';
            return;
        }
        form.elements.rectangle.value = selection?.join(' ') || '';
        const data = new FormData(form);
        if (deleting) data.set('remove', '1');
        busy = true;
        form.inert = picker.inert = true;
        generation++;
        search?.abort();
        status.textContent = 'Salvando…';
        try {
            const response = await fetch(form.action, { method: 'POST', body: data });
            if (!response.ok) throw new Error();
            const result = await response.json();
            if (result.error) {
                status.textContent = result.error;
                return;
            }
            const index = marks.findIndex(mark => mark.id === person.value);
            const mark = { id: person.value, rect: selection, name: result.name, portrait: form.elements.portrait.checked };
            if (deleting) marks.splice(index, 1);
            else if (index < 0) marks.push(mark);
            else marks[index] = mark;
            if (!initialOptions.some(option => option.value === mark.id)) {
                initialOptions.push(new Option(mark.name, mark.id));
            }
            let row = [...photo.querySelectorAll('[data-face-person]')].find(item => item.dataset.facePerson === mark.id);
            if (!row && !deleting && result.url) {
                row = document.createElement('a');
                row.className = 'fm-relative';
                row.dataset.facePerson = mark.id;
                row.href = result.url;
                row.textContent = mark.name;
                const count = photo.querySelector('[data-photo-count]');
                count.after(row);
                count.textContent = 'Na foto (' + photo.querySelectorAll('[data-face-person]').length + ')';
            }
            if (row && result.portrait) {
                let image = row.querySelector('img');
                if (!image) {
                    image = document.createElement('img');
                    image.width = image.height = 40;
                    image.alt = '';
                    row.prepend(image);
                }
                image.src = result.portrait;
            }
            const edit = [...photo.querySelectorAll('[data-mark]')].find(button => button.dataset.mark === mark.id);
            if (edit) edit.textContent = deleting ? 'Marcar rosto' : 'Editar marcação';
            status.textContent = deleting ? (result.pending ? 'Exclusão enviada para aprovação.' : 'Marcação excluída.') : result.pending
                ? (mark.portrait ? 'Foto de perfil pendente de aprovação. Você já pode ver a prévia.' : 'Marcação enviada para aprovação.')
                : (mark.portrait ? 'Foto de perfil atualizada.' : 'Marcação salva.');
            profilePerson = '';
            if (deleting) close();
            else {
                picker.hidden = true;
                selection = null;
                detected = detected.filter(rect => rect !== mark.rect);
                detector?.refresh();
                if (batch) {
                    candidates.clear();
                    scan++;
                }
                suggestions.replaceChildren();
                searchBox.value = '';
                resetOptions();
                person.value = '';
                choose();
                if (batch) reviewFaces(scan);
            }
        } catch {
            status.textContent = 'Não foi possível salvar a marcação.';
        } finally {
            busy = false;
            form.inert = picker.inert = false;
        }
    };
    const target = new URL(location.href).searchParams.get('profile_person');
    const edit = [...photo.querySelectorAll('[data-mark]')].find(button => target && button.dataset.mark === target);
    if (edit) {
        edit.click();
        profilePerson = target;
        portrait.checked = true;
        draw();
        if (selection) {
            showPicker();
            if (!image.naturalWidth) image.addEventListener('load', showPicker, { once: true });
        } else {
            status.textContent = 'Clique no rosto de ' + [...options.options].find(option => option.value === person.value).textContent + ' ou arraste para ajustar o recorte.';
        }
    }
    return draw;
};
