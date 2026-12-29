'use strict';

(() => {
    const viewer = document.createElement('dialog');
    viewer.className = 'fm-viewer';
    viewer.setAttribute('aria-label', 'Fotografia');
    viewer.innerHTML = '<div class="fm-photo-nav"><button data-step="-1">Anterior</button><button data-step="1">Próxima</button><button data-close>Fechar ×</button></div><div class="fm-photo-content"></div>';
    document.body.append(viewer);
    const content = viewer.querySelector('.fm-photo-content');
    let links = [];
    let albumUrl;
    let batch = false;
    let index = 0;
    let request;

    function setup(photo) {
        photo.addEventListener('click', event => {
            const menu = photo.querySelector('.fm-person-options[open]');
            if (menu && !event.target.closest('.fm-person-options summary')) menu.open = false;
        });
        const editor = photo.querySelector('.fm-caption');
        if (editor) {
            const edit = photo.querySelector('[data-edit-caption]');
            const status = photo.querySelector('[data-caption-status]');
            const field = editor.elements.caption;
            const close = () => {
                editor.hidden = true;
                edit.hidden = false;
                edit.focus();
            };
            edit.onclick = () => {
                status.textContent = '';
                edit.hidden = true;
                editor.hidden = false;
                field.value = field.defaultValue;
                field.select();
            };
            editor.querySelector('[data-cancel-caption]').onclick = close;
            editor.onsubmit = async event => {
                event.preventDefault();
                const submit = editor.querySelector('[type=submit]');
                if (submit.disabled) return;
                submit.disabled = true;
                try {
                    const response = await fetch(editor.action, { method: 'POST', body: new FormData(editor) });
                    if (!response.ok) throw new Error();
                    const data = await response.json();
                    if (data.error) {
                        status.textContent = data.error;
                        return;
                    }
                    photo.querySelector('h2').textContent = data.caption;
                    editor.elements.fact_id.value = data.fact_id;
                    const faceForm = photo.querySelector('.fm-face-form');
                    if (faceForm) faceForm.elements.fact_id.value = data.fact_id;
                    field.defaultValue = data.caption;
                    status.textContent = data.pending ? 'Enviado para aprovação.' : 'Legenda salva.';
                    close();
                } catch {
                    status.textContent = 'Não foi possível salvar a legenda.';
                } finally {
                    submit.disabled = false;
                }
            };
        }
        const stage = photo.querySelector('.fm-photo-stage');
        const image = stage.querySelector('img');
        let drawFaces;
        let scale = 1;
        let x = 0;
        let y = 0;
        let drag = null;
        const pointers = new Map();
        const distance = () => {
            const [a, b] = pointers.values();
            return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        };
        function update(value) {
            scale = Math.min(6, Math.max(1, value));
            const limitX = image.clientWidth * (scale - 1) / 2;
            const limitY = image.clientHeight * (scale - 1) / 2;
            x = Math.max(-limitX, Math.min(limitX, x));
            y = Math.max(-limitY, Math.min(limitY, y));
            image.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
            stage.querySelector('[data-zoom="0"]').textContent = Math.round(scale * 100) + '%';
            drawFaces?.();
        }
        drawFaces = window.familiaFaces(photo, () => update(1));
        stage.addEventListener('wheel', event => {
            event.preventDefault();
            if (stage.classList.contains('fm-marking')) return;
            update(scale * Math.exp(-event.deltaY * 0.002));
        }, { passive: false });
        stage.addEventListener('pointerdown', event => {
            if (stage.classList.contains('fm-marking') || event.target.closest('button') || pointers.size >= 2) return;
            pointers.set(event.pointerId, event);
            drag = [event.clientX - x, event.clientY - y];
            stage.setPointerCapture(event.pointerId);
        });
        stage.addEventListener('pointermove', event => {
            if (!pointers.has(event.pointerId)) return;
            if (pointers.size === 2) {
                const before = distance();
                pointers.set(event.pointerId, event);
                if (before > 0) update(scale * distance() / before);
                return;
            }
            pointers.set(event.pointerId, event);
            if (!drag) return;
            x = event.clientX - drag[0];
            y = event.clientY - drag[1];
            update(scale);
        });
        stage.addEventListener('lostpointercapture', event => {
            pointers.delete(event.pointerId);
            const remaining = pointers.values().next().value;
            drag = remaining ? [remaining.clientX - x, remaining.clientY - y] : null;
        });
        image.draggable = false;
        stage.querySelectorAll('[data-zoom]').forEach(button => {
            button.onclick = () => update(Number(button.dataset.zoom) ? scale + Number(button.dataset.zoom) * .25 : 1);
        });
        stage.querySelector('[data-info]').onclick = () => photo.classList.toggle('fm-hide-info');
        const full = stage.querySelector('[data-full]');
        const target = viewer.open ? document.documentElement : photo;
        const syncFull = () => {
            const expanded = document.fullscreenElement === target || photo.classList.contains('fm-photo-expanded');
            full.textContent = expanded ? 'Sair da tela cheia' : 'Tela cheia';
            full.setAttribute('aria-pressed', String(expanded));
        };
        const leaveFull = () => {
            photo.classList.remove('fm-photo-expanded');
            if (document.fullscreenElement === target) document.exitFullscreen().catch(syncFull);
            syncFull();
        };
        if (viewer.open) {
            document.onfullscreenchange = () => {
                if (photo.isConnected) syncFull();
            };
        } else {
            target.addEventListener('fullscreenchange', syncFull);
        }
        full.onclick = async () => {
            if (document.fullscreenElement === target || photo.classList.contains('fm-photo-expanded')) {
                leaveFull();
                return;
            }
            try {
                await target.requestFullscreen();
            } catch {
                photo.classList.add('fm-photo-expanded');
            }
            syncFull();
        };
        photo.addEventListener('keydown', event => {
            if (event.key === 'Escape' && photo.classList.contains('fm-photo-expanded')) {
                event.preventDefault();
                leaveFull();
            }
        });
    }

    async function open(position) {
        if (!links[position]) return;
        index = position;
        request?.abort();
        request = new AbortController();
        const signal = request.signal;
        content.textContent = 'Carregando foto…';
        if (!viewer.open) viewer.showModal();
        viewer.querySelector('[data-step="1"]').textContent = batch ? 'Próxima foto' : 'Próxima';
        viewer.querySelector('[data-step="-1"]').textContent = batch ? 'Anterior · ' + (index + 1) + ' de ' + links.length : 'Anterior';
        viewer.querySelector('[data-close]').textContent = batch ? 'Voltar ao lote' : 'Fechar ×';
        viewer.querySelectorAll('[data-step]').forEach(button => {
            button.disabled = !links[index + Number(button.dataset.step)];
        });
        try {
            const result = await fetch(links[index].href, { signal });
            const page = new DOMParser().parseFromString(await result.text(), 'text/html');
            if (signal.aborted) return;
            const photo = page.querySelector('.fm-photo-view');
            if (!photo) throw new Error('photo');
            const remove = photo.querySelector('.fm-delete-photo');
            if (remove && albumUrl) remove.dataset.wtReloadUrl = albumUrl;
            content.replaceChildren(photo);
            if (batch) photo.dataset.batch = '1';
            setup(photo);
            if (batch) photo.querySelector('[data-detect]')?.click();
        } catch (error) {
            if (!signal.aborted) {
                content.textContent = 'Foto indisponível. ';
                const link = document.createElement('a');
                link.href = links[index].href;
                link.textContent = 'Abrir ficha';
                content.append(link);
            }
        }
    }
    document.addEventListener('click', event => {
        const link = event.target.closest('[data-gallery] a');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const group = link.closest('[data-gallery]');
        batch = group.hasAttribute('data-batch');
        albumUrl = batch ? location.href : group.dataset.albumUrl;
        if (group.dataset.albumPerson) {
            const page = new URL(location.href);
            page.searchParams.set('fm_album', group.dataset.albumPerson);
            albumUrl = page.href;
        }
        links = [...group.querySelectorAll('a[data-photo], a:has(img)')];
        if (!links.includes(link)) return;
        event.preventDefault();
        open(links.indexOf(link));
    });
    viewer.querySelector('[data-close]').onclick = () => viewer.close();
    viewer.querySelectorAll('[data-step]').forEach(button => {
        button.onclick = () => open(index + Number(button.dataset.step));
    });
    viewer.addEventListener('keydown', event => {
        if (event.target.closest('form')) return;
        if (document.fullscreenElement || content.querySelector('.fm-photo-expanded')) return;
        if (event.key === 'ArrowLeft') open(index - 1);
        if (event.key === 'ArrowRight') open(index + 1);
    });
    viewer.addEventListener('click', event => {
        const button = event.target.closest('[data-wt-href]');
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        const trigger = button.cloneNode(true);
        trigger.hidden = true;
        document.body.append(trigger);
        viewer.close();
        trigger.click();
        trigger.remove();
    });
    viewer.addEventListener('close', () => {
        if (document.fullscreenElement === document.documentElement) document.exitFullscreen().catch(() => {});
        request?.abort();
        content.replaceChildren();
    });
    document.querySelectorAll('.fm-photo-view').forEach(setup);
})();
