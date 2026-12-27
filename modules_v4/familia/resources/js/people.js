'use strict';

(() => {
    const app = document.getElementById('fm-people');
    const rows = JSON.parse(document.getElementById('fm-people-data').textContent);
    const byId = new Map(rows.map(row => [row.id, row]));
    const body = app.querySelector('tbody');
    const search = app.querySelector('#fm-search-person');
    const sort = app.querySelector('#fm-sort-person');
    const size = app.querySelector('#fm-size');
    const filters = app.querySelector('#fm-initials');
    const toggle = app.querySelector('#fm-filter-toggle');
    const previous = app.querySelector('#fm-prev');
    const next = app.querySelector('#fm-next');
    const panel = window.familiaPanel(app, app, body, '', id => byId.get(id)?.tree || app.dataset.chartUrl + '&xref=' + encodeURIComponent(id));
    const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
    let page = 1;
    let initial = '';
    const cell = (text, detail) => {
        const td = document.createElement('td');
        td.textContent = text;
        const small = document.createElement('small');
        small.textContent = detail;
        td.append(small);
        return td;
    };
    const render = () => {
        const query = normalize(search.value.trim());
        const key = sort.value;
        const filtered = rows.filter(row => {
            const surname = normalize(row.surname.trim());
            const letters = surname.split(/\s+/).map(word => word.charAt(0));
            const group = !surname || surname.startsWith('@') ? 'Desconhecido' : /[A-Z]/.test(letters[0]) ? letters[0] : 'Outro';
            return (!initial || group === initial || (initial.length === 1 && letters.at(-1) === initial)) && normalize(row.name).includes(query);
        });
        filtered.sort((a, b) => {
            if (key === 'relation') {
                return a.distance - b.distance || collator.compare(a.name, b.name);
            }
            const left = a[key];
            const right = b[key];
            const order = !left && right ? 1 : left && !right ? -1 :
                typeof left === 'number' ? left - right : collator.compare(left, right);
            return order || collator.compare(a.name, b.name);
        });
        const count = filtered.length;
        const limit = Number(size.value);
        const pages = Math.max(1, Math.ceil(count / limit));
        page = Math.min(page, pages);
        const start = (page - 1) * limit;
        app.querySelector('#fm-list-count').textContent = count
            ? (start + 1) + '–' + Math.min(start + limit, count) + ' de ' + count + ' pessoas'
            : 'Nenhuma pessoa encontrada';
        app.querySelector('#fm-page').textContent = page + ' de ' + pages;
        previous.disabled = page === 1;
        next.disabled = page === pages;
        body.replaceChildren();
        for (const person of filtered.slice(start, start + limit)) {
            const tr = document.createElement('tr');
            tr.dataset.person = person.id;
            const name = document.createElement('th');
            name.scope = 'row';
            const link = document.createElement('a');
            link.href = person.url;
            if (person.photo) {
                const image = document.createElement('img');
                image.src = person.photo;
                image.alt = '';
                image.loading = 'lazy';
                link.append(image);
            }
            const text = document.createElement('span');
            text.textContent = person.name;
            const relation = document.createElement('small');
            relation.textContent = person.relation;
            text.append(relation);
            link.append(text);
            name.append(link);
            const tree = document.createElement('a');
            tree.href = person.tree;
            tree.textContent = 'Ver árvore';
            const action = document.createElement('td');
            action.append(tree);
            tr.append(name, cell(person.birth, person.birthPlace), cell(person.death, person.deathPlace), action);
            body.append(tr);
        }
    };
    const reset = () => {
        page = 1;
        panel.closeProfile();
        render();
    };
    toggle.onclick = () => {
        filters.hidden = !filters.hidden;
        toggle.setAttribute('aria-expanded', String(!filters.hidden));
    };
    filters.onclick = event => {
        const button = event.target.closest('button');
        if (!button) return;
        const label = button.textContent;
        if (label === 'Limpar filtros') search.value = '';
        initial = label === initial || label === 'Limpar filtros' ? '' : label;
        filters.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item.textContent === initial)));
        reset();
    };
    search.addEventListener('input', reset);
    sort.addEventListener('change', reset);
    size.addEventListener('change', reset);
    previous.onclick = () => { page--; render(); };
    next.onclick = () => { page++; render(); };
    body.onclick = event => {
        const row = event.target.closest('tr');
        if (!row || event.target.closest('td a') || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        panel.showProfile(row.dataset.person);
    };
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !app.querySelector('dialog').open) panel.closeProfile();
    });
    render();
})();
