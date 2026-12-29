'use strict';

(() => {
    const batch = document.querySelector('.fm-batch');
    const form = batch.querySelector('form');
    const input = form.querySelector('input[type=file]');
    const progress = form.querySelector('[data-progress]');
    const errors = form.querySelector('[data-errors]');
    const gallery = batch.querySelector('[data-batch]');
    const review = batch.querySelector('[data-review]');
    const submit = form.querySelector('[type=submit]');
    let files = [];
    let start = gallery.firstElementChild;
    review.onclick = () => start?.click();
    input.onchange = () => {
        files = [...input.files].map(file => ({
            file, id: [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join(''),
        }));
        errors.replaceChildren();
        submit.textContent = 'Importar fotos';
        progress.textContent = '';
    };
    form.onsubmit = async event => {
        event.preventDefault();
        if (files.length > 50) {
            progress.textContent = 'Escolha até 50 fotos por envio.';
            return;
        }
        input.disabled = submit.disabled = review.disabled = true;
        errors.replaceChildren();
        const failed = [];
        const imported = document.createDocumentFragment();
        const total = files.length;
        for (const [index, item] of files.entries()) {
            progress.textContent = 'Enviando ' + (index + 1) + ' de ' + total + '…';
            const data = new FormData(form);
            data.set('id', item.id);
            data.set('file', item.file);
            try {
                const response = await fetch(form.action, { method: 'POST', body: data });
                if (!response.ok) throw new Error();
                const photo = await response.json();
                if (photo.error) throw new Error(photo.error);
                const link = document.createElement('a');
                link.href = photo.url;
                link.dataset.photo = '';
                const image = document.createElement('img');
                image.src = photo.src;
                image.alt = '';
                const title = document.createElement('span');
                title.textContent = photo.title;
                link.append(image, title);
                imported.append(link);
            } catch (error) {
                failed.push(item);
                const line = document.createElement('li');
                line.textContent = item.file.name + ' · ' + (error.message || 'Falha no envio.');
                errors.append(line);
            }
        }
        if (imported.firstElementChild) start = imported.firstElementChild;
        gallery.prepend(imported);
        files = failed;
        progress.textContent = (total - failed.length) + ' de ' + total + ' fotos importadas.';
        if (!failed.length) input.value = '';
        submit.textContent = failed.length ? 'Repetir envios com falha' : 'Importar fotos';
        review.hidden = !start;
        input.disabled = submit.disabled = review.disabled = false;
    };
})();
