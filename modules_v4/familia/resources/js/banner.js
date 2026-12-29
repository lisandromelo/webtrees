(() => {
    'use strict';
    const dialog = document.querySelector('#fm-banner');
    const form = dialog.querySelector('form');
    const family = form.elements.family;
    const submit = form.querySelector('[type=submit]');
    const print = form.querySelector('[data-print]');
    const frame = dialog.querySelector('iframe');
    const status = form.querySelector('output');
    const clear = () => {
        frame.hidden = print.hidden = true;
        frame.contentDocument.body.replaceChildren();
        status.textContent = '';
    };
    form.addEventListener('input', clear);
    const opener = document.querySelector('#fm-banner-open');
    let busy = false;
    dialog.addEventListener('close', () => {
        clear();
        form.reset();
        opener.disabled = busy;
    });
    form.querySelector('[data-close]').onclick = () => dialog.close();
    print.onclick = () => frame.contentWindow.print();

    opener.onclick = async event => {
        busy = true;
        event.currentTarget.closest('details').open = false;
        const root = document.querySelector('#tree-reference-name').dataset.xref;
        const url = new URL(document.querySelector('#fm-tree-app').dataset.dataUrl, location.href);
        for (const [key, value] of Object.entries({xref: root, mode: 'desc', spouses: 1, generations: 1})) {
            url.searchParams.set(key, value);
        }
        clear();
        form.reset();
        family.replaceChildren();
        submit.disabled = true;
        dialog.showModal();
        status.textContent = 'Consultando uniões…';
        try {
            const data = await (await fetch(url)).json();
            const people = new Map(data.people.map(p => [p.id, p.name]));
            for (const unit of data.people.find(p => p.id === root).familyUnits) {
                const partner = people.get(unit.partners[0]);
                if (partner) family.add(new Option(people.get(root) + ' e ' + partner + ' · ' + unit.id, unit.id));
            }
            if (family.length > 1) {
                family.add(new Option('Escolha o casal', ''), 0);
                family.selectedIndex = 0;
            }
            submit.disabled = !family.length;
            status.textContent = family.length ? '' : 'Selecione na árvore uma pessoa com cônjuge cadastrado.';
        } catch {
            status.textContent = 'Não foi possível consultar as uniões. Reabra a árvore e tente novamente.';
        } finally {
            busy = opener.disabled = false;
        }
    };

    const colors = ['#245c50', '#90472f', '#375a79', '#78536b', '#556428', '#86591e'];
    const green = colors[0], gold = '#ac8340', paper = '#fffaf0';
    const children = p => p.groups.flatMap(group => group.nodes);
    function outline(person, depth = 0, rows = []) {
        const index = rows.length;
        rows.push({person, depth});
        for (const group of person.groups) {
            if (group.partner) rows.push({person: group.partner, depth, partner: true});
            const parent = group.partner ? rows.length - 1 : index;
            for (const child of group.nodes) {
                const next = rows.length;
                outline(child, depth + 1, rows);
                rows[next].parent = parent;
            }
        }
        return rows;
    }

    // Keep each grandchild's subtree together. A partner occupies the adjoining card.
    function subtree(person, depth = 0, rows = []) {
        const start = rows.length;
        const row = {person, depth};
        rows.push(row);
        for (const group of person.groups) {
            let parent = start;
            if (group.partner) {
                if (!row.partner && rows.length === start + 1) row.partner = group.partner;
                else {
                    parent = rows.length;
                    rows.push({partner: group.partner, depth, union: start});
                }
            }
            for (const child of group.nodes) {
                const next = rows.length;
                subtree(child, depth + 1, rows);
                rows[next].parent = parent;
            }
        }
        return rows;
    }

    function planCards(data, roots, mosaic) {
        const blocks = data.branches.map((person, index) => {
            const groups = children(person).map(p => subtree(p));
            const partners = person.groups.map(g => g.partner).filter(Boolean);
            return {person, partners, index, groups, lanes: [], count: groups.reduce((n, g) => n + g.length, 0)};
        });
        const depth = Math.max(0, ...blocks.flatMap(b => b.groups.flat().map(r => r.depth)));
        const laneWidth = 456 + 15 * depth;
        function arrange(block, n) {
            const lanes = Array.from({length: n}, () => []);
            for (const group of block.groups) {
                const lane = lanes.reduce((a, b) => a.length <= b.length ? a : b);
                const offset = lane.length;
                group.forEach(row => lane.push({...row, offset}));
            }
            const header = (mosaic ? 93 : 130) + Math.max(0, block.partners.length - 1) * 62;
            return {...block, lanes, header, w: n * laneWidth,
                h: header + Math.max(...lanes.map(l => l.length)) * 65 + 10};
        }
        const originWidth = roots.reduce((w, root) => w + root.span * 218, 0);
        const sideOrigins = mosaic && roots.every(r => r.span <= 4);
        const generations = Math.max(...roots.map(r => r.depth - 1));
        const originY = sideOrigins ? Math.max(161, generations * 86 + 25) : 200 + generations * 86;
        const placed = [];
        let width, height, qrY;
        if (mosaic) {
            const cols = Math.max(1, Math.min(3, blocks.length));
            width = Math.max(3000, originWidth + 80, cols * (2 * laneWidth + 18) + 60);
            const ends = Array(cols).fill(originY + 95);
            for (const b of blocks.map(item => arrange(item, 2)).sort((a, b) => b.h - a.h)) {
                const i = ends.indexOf(Math.min(...ends));
                placed.push({...b, x: (i + .5) * width / cols - b.w / 2, y: ends[i]});
                ends[i] += b.h + 20;
            }
            qrY = Math.max(...ends) + 80;
            height = qrY + 115;
        } else {
            const sorted = [...blocks].sort((a, b) => b.count - a.count);
            const upper = sorted.splice(0, 2).map(b => arrange(b, 2));
            const laneCount = Math.max(6, sorted.length);
            width = Math.max(3000, originWidth + 4 * laneWidth + 190, laneCount * laneWidth + 110);

            upper.forEach((b, i) => placed.push({...b, upper: true, x: i ? width - b.w - 38 : 38, y: 38}));
            const split = Math.max(originY + 393, ...upper.map(b => b.h + 90));
            const lower = sorted.map(b => arrange(b, 1));
            // Give spare lanes to the tallest remaining branches.
            for (let n = lower.length; n < laneCount && lower.length; n++) {
                const candidates = lower.filter(b => b.groups.length > b.lanes.length);
                if (!candidates.length) break;
                const tallest = candidates.reduce((a, b) => a.h >= b.h ? a : b);
                lower[lower.indexOf(tallest)] = arrange(tallest, tallest.lanes.length + 1);
            }
            lower.sort((a, b) => a.index - b.index);
            const gap = (width - lower.reduce((sum, b) => sum + b.w, 0)) / (lower.length + 1);
            let x = gap;
            for (const b of lower) {
                placed.push({...b, x, y: split});
                x += b.w + gap;
            }
            height = split + Math.max(0, ...lower.map(b => b.h)) + 145;
        }
        // Use one scale for the entire 3 m x 1.5 m sheet, including every branch.
        const extra = Math.max(0, height * 2 - width);
        width += extra;
        const slack = width / 2 - height;
        for (const b of placed) {
            b.x += extra / 2;
            b.y += slack * .55;
        }
        return {placed, sideOrigins, width, height: width / 2, originY: originY + slack * .3,
            qrY: mosaic ? qrY + slack * .85 : width / 2 - 76, laneWidth};
    }
    async function render(data, labels) {
        const columns = data.branches.map(p => outline(p));
        const roots = data.couple.map(p => outlineAncestors(p));
        function outlineAncestors(person) {
            const parents = children(person).map(outlineAncestors);
            return {person, parents, span: Math.max(1, parents.reduce((sum, p) => sum + p.span, 0)),
                depth: 1 + Math.max(0, ...parents.map(p => p.depth))};
        }
        const layout = form.elements.layout.value;
        const mosaic = layout === 'mosaic', dark = layout === 'dark';
        const plan = layout === 'list' ? null : planCards(data, roots, mosaic);
        const width = plan?.width ?? Math.max(3000, columns.length * 460 + 100, 100 + Math.max(...roots.map(p => p.span)) * 640);
        const center = width / 2;
        const middle = 216 + (Math.max(...roots.map(p => p.depth)) - 1) * 90;
        const top = middle + 150;
        const count = Math.max(1, ...columns.map(c => c.length));
        const height = plan?.height ?? Math.max(1500, top + count * 23 + 210);

        const mmWidth = plan ? 3000 : width, mmHeight = plan ? 1500 : height;
        const doc = frame.contentDocument;
        doc.head.replaceChildren();
        const style = doc.createElement('style');
        style.textContent = `@page{size:${mmWidth}mm ${mmHeight}mm;margin:0}
            body{margin:0}svg{display:block;width:100%}
            @media print{svg{width:${mmWidth}mm;height:${mmHeight}mm}}`;
        doc.head.append(style);
        frame.style.aspectRatio = width + '/' + height;
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
        doc.body.replaceChildren(svg);
        const add = (tag, attrs) => {
            const node = doc.createElementNS(svg.namespaceURI, tag);
            for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
            svg.append(node);
            return node;
        };
        const rect = (x, y, w, h, fill, stroke = 'none', rx = 0) =>
            add('rect', {x, y, width: w, height: h, fill, stroke, rx});
        const line = (d, stroke = gold, weight = 2) =>
            add('path', {d, stroke, 'stroke-width': weight, fill: 'none'});
        const context = document.createElement('canvas').getContext('2d');
        let smallest = 99;
        function text(value, x, y, size, max, fill = green, anchor = 'middle', face = 'Arial', weight = 500) {
            context.font = weight + ' ' + size + 'px ' + face;
            size *= Math.min(1, max / Math.max(1, context.measureText(value).width));
            smallest = Math.min(size, smallest);
            const node = add('text', {x, y: y + size * .34, fill, 'font-family': face, 'font-weight': weight,
                'font-size': size, 'text-anchor': anchor});
            node.textContent = value;
            return node;
        }
        const images = [];
        function portrait(p, x, y, size, color) {
            if (p.photo) {
                images.push([add('image', {x, y: y - size / 2, width: size, height: size,
                    preserveAspectRatio: 'xMidYMid slice', style: plan && !mosaic ? 'clip-path:circle(50%)' : ''}), p.photo]);
            } else {
                add('circle', {cx: x + size / 2, cy: y, r: size * .46, fill: color});
                text(p.name[0], x + size / 2, y, size * .52, size, paper, 'middle', 'Georgia');
            }
        }
        function drawCards() {
            const {originY, placed, laneWidth, qrY} = plan;
            const ink = dark ? '#fff9ec' : '#143f35';
            const accents = dark ? ['#7ddab8', '#ffad84', '#90c9f7', '#eba7c4', '#c8d985', '#f3c872'] : colors;
            const background = dark ? '#103732' : 'white';
            const trim = dark ? '#edcc8a' : '#946421';
            rect(0, 0, width, height, background);
            rect(14, 14, width - 28, height - 28, 'none', gold, 14);
            function sprig(x, y, degrees) {
                const transform = `translate(${x} ${y}) rotate(${degrees})`;
                add('path', {d: 'M0 0 Q-12 -58 0 -115', fill: 'none', stroke: trim, transform});
                for (let i = 0; i < 9; i++) {
                    add('path', {d: 'M0 0 Q-3 -21 26 -26 Q23 -7 0 0', fill: i % 3 ? trim : ink,
                        opacity: .65, transform: transform + ` translate(-4 ${-12 * i}) scale(${i % 2 ? -1 : 1} 1)`});
                }
            }
            const card = (person, x, y, color, partner = false) => {
                rect(x, y, 204, 53, partner ? '#fff1d8' : 'white', color, mosaic ? 5 : 16);
                portrait(person, x + 4, y + 26.5, 45, color);
                const words = person.name.trim().split(/\s+/);
                context.font = '700 13px Arial';
                let lines = [person.name];
                if (context.measureText(person.name).width > 145 && words.length > 1) {
                    let best = Infinity;
                    for (let i = 1; i < words.length; i++) {
                        const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
                        const length = Math.max(...pair.map(s => context.measureText(s).width));
                        if (length < best) {
                            best = length;
                            lines = pair;
                        }
                    }
                }
                lines.forEach((s, i) => text(s, x + 54, y + 18 + (i - (lines.length - 1) / 2) * 14,
                    13, 145, color, 'start', 'Arial', 700));
                text(person.years, x + 54, y + 41, 10.5, 145, '#514838', 'start');
            };
            const coupleY = originY + (mosaic ? 26 : 95);
            if (!mosaic) {
                for (const b of placed) {
                    const x = b.x + b.w / 2;
                    const left = x < center;
                    const gutter = left ? 2 * laneWidth + 54 + b.x : b.x - 16;
                    const path = b.upper
                        ? `M${center} ${coupleY} H${gutter} V${b.y + 54} H${x}`
                        : `M${center} ${coupleY} V${b.y - 44} C${center} ${b.y - 12} ${x} ${b.y - 50} ${x} ${b.y}`;
                    line(path, accents[b.index % colors.length], 2.5);
                }
                for (const sign of [-1, 1]) {
                    sprig(center + sign * 375, 152, sign * 23);
                    sprig(center + sign * 455, originY + 270, sign * 16);
                }
            }
            text('Família Melo', center, 72, 84, 650, ink, 'middle', 'Georgia', 700)
                .setAttribute('font-style', mosaic ? 'normal' : 'italic');
            text('N O S S A S   R A Í Z E S    •    N O S S A   H I S T Ó R I A', center, 139, 17, 660, trim);
            function ancestors(node, x, y, left, featured = false) {
                for (const parent of node.parents) {
                    const px = left + parent.span * 109;
                    line(`M${x} ${y} v-16 H${px} V${y - 33}`, trim);
                    ancestors(parent, px, y - 86, left);
                    left += parent.span * 218;
                }
                if (!featured) return card(node.person, x - 102, y, green);

                const person = node.person;
                add('circle', {cx: x, cy: coupleY, r: 95, fill: background, stroke: trim, 'stroke-width': 3});
                portrait(person, x - 88, coupleY, 176, green);
                const words = person.name.trim().split(/\s+/);
                let split = 1;
                for (let i = 2; i < words.length; i++) {
                    if (Math.abs(words.slice(0, i).join(' ').length - person.name.length / 2)
                        < Math.abs(words.slice(0, split).join(' ').length - person.name.length / 2)) split = i;
                }
                const names = [words.slice(0, split).join(' '), words.slice(split).join(' ')].filter(Boolean);
                names.forEach((name, i) => text(name, x, y + 226 + 36 * i, 34, 366, ink, 'middle', 'Georgia', 700));
                text(person.years, x, y + 300, 22, 355, ink);

            }
            const start = center - (roots[0].span + roots[1].span) * 109;
            line(`M${center - 20} ${coupleY} h40`, trim);
            const left = plan.sideOrigins ? 55 : start;
            const right = plan.sideOrigins ? width - 55 - roots[1].span * 218 : start + roots[0].span * 218;
            const offset = mosaic ? 113 : 211;
            ancestors(roots[0], center - offset, originY, left, !mosaic);
            ancestors(roots[1], center + offset, originY, right, !mosaic);
            if (!mosaic) {
                rect(center - 37, coupleY - 29, 74, 58, background);
                text('&', center, coupleY, 50, 65, trim, 'middle', 'Georgia', 700);
                if (data.marriage) {
                    rect(center - 245, originY + 318, 490, 36, background);
                    text('Casamento · ' + data.marriage, center, originY + 336, 23, 480, ink, 'middle', 'Georgia');
                }
            }
            else {
                for (const [x, fill, label] of [[65, 'white', 'Descendente'], [width - 370, '#fff1d8', 'Cônjuge']]) {
                    rect(x, qrY - 20, 65, 40, fill, green, 6);
                    text(label, x + 82, qrY, 23, 210, green, 'start');
                }
            }
            if (mosaic && data.marriage) text('Casamento · ' + data.marriage, center, originY + 74, 19, 530, ink, 'middle', 'Georgia');
            for (const b of placed) {
                const color = colors[b.index % colors.length], accent = accents[b.index % colors.length];
                const cx = b.x + b.w / 2;
                if (mosaic) rect(b.x, b.y, b.w, b.h, '#f7f5ef', '#d5c7ae', 12);
                const top = b.y + b.header;
                for (const [i, rows] of b.lanes.entries()) {
                    const x = b.x + i * laneWidth + 23;
                    if (!rows.length) continue;
                    const step = Math.min(92, (b.h - b.header - 10) / rows.length);
                    const yAt = index => top + index * step;
                    line(`M${cx} ${top - 40} V${top - 17} H${x - 12} V${top + 26}`, accent);
                    rows.forEach((row, j) => {
                        const a = x + 15 * row.depth, y = yAt(j);
                        if (row.union !== undefined) {
                            line(`M${a + 211} ${yAt(row.union + row.offset) + 26} V${y + 26} h7`, accent);
                        } else if (row.parent !== undefined) {
                            const py = yAt(row.parent + row.offset);
                            line(`M${a - 8} ${py + 53} V${y + 26} h8`, accent);
                        } else {
                            line(`M${a - 12} ${top} V${y + 26} h12`, accent);
                        }
                        if (row.person) card(row.person, a, y, color);
                        if (row.partner) {
                            if (row.person) line(`M${a + 204} ${y + 26} h14`, accent);
                            card(row.partner, a + 218, y, color, true);
                        }
                    });
                }
                if (mosaic) {
                    rect(b.x, b.y, b.w, b.header - 18, color, accent, 10);
                    text(b.person.name, b.x + 26, b.y + 36, 25, b.w - 510, 'white', 'start', 'Georgia', 700);
                } else {
                    rect(cx - 226, b.y, 452, b.header - 31, background, accent, 27);
                    text(b.person.name, cx, b.y + 20, 24, 420, accent, 'middle', 'Georgia', 700);
                }
                const pair = mosaic ? b.x + b.w - 231 : cx;
                const y = b.y + (mosaic ? 11 : 37);
                card(b.person, pair - (b.partners.length ? 212 : 102), y, color);
                b.partners.forEach((partner, index) => {
                    line(`M${pair - 8} ${y + 26} h8 v${62 * index} h8`, mosaic ? 'white' : accent);
                    card(partner, pair + 8, y + 62 * index, color, true);
                });
            }
        }
        if (plan) drawCards();
        else drawList();
        function drawList() {
            rect(0, 0, width, height, paper);
            rect(19, 19, width - 38, height - 38, 'none', green);
            rect(25, 25, width - 50, height - 50, 'none', gold);
            text('Família Melo', center, 67, 65, width - 150, green, 'middle', 'Georgia', 700);
            text('N O S S A S   R A Í Z E S    •    N O S S A   H I S T Ó R I A', center, 123, 17, width - 150, '#805924');
            function ancestor(node, left, w, y, main) {
                const x = left + w / 2;
                let offset = left;
                for (const parent of node.parents) {
                    const part = w * parent.span / node.span;
                    const py = y - (main ? 110 : 90);
                    line(`M${x} ${y} V${py + 42} H${offset + part / 2} V${py}`);
                    ancestor(parent, offset, part, py, false);
                    offset += part;
                }
                const cw = Math.min(w - 20, main ? 850 : 550), h = main ? 112 : 64;
                const start = x - cw / 2;
                const ink = main ? paper : green;
                rect(start, y - h / 2, cw, h, main ? green : '#f6eedc', gold, 10);
                portrait(node.person, start + 6, y, h - 12, green);
                text(node.person.name, x + h / 2, y - h * .1, main ? 38 : 22, cw - h - 14, ink, 'middle', 'Georgia', 700);
                text(node.person.years, x + h / 2, y + h * .24, main ? 20 : 14, cw - h - 14, ink);
            }
            line(`M${center / 2} ${middle} H${center * 1.5}`);
            roots.forEach((root, i) => ancestor(root, 50 + i * (center - 50), center - 50, middle, true));
            text('♥', center, middle - 24, 30, 90, gold);
            if (data.marriage) text('Casamento · ' + data.marriage, center, middle - 58, 19, 460);
            const col = (width - 100) / Math.max(1, columns.length);
            if (columns.length) line(`M${center} ${middle} V${top - 30} M${50 + col / 2} ${top - 30} H${width - 50 - col / 2}`);
            columns.forEach((rows, i) => {
                const step = Math.min(55, (height - top - 206) / rows.length);
                const left = 50 + i * col, color = colors[i % colors.length];
                line(`M${left + col / 2} ${top - 30} V${top}`, color);
                const indent = Math.min(17, col * .24 / Math.max(1, ...rows.map(r => r.depth)));
                rows.forEach(({depth, parent}, j) => {
                    if (parent === undefined) return;
                    const x = left + 6 + depth * indent;
                    line(`M${x - indent / 2} ${top + (parent + 1) * step - 2} V${top + (j + .5) * step} H${x}`, color, 1.5);
                });
                rows.forEach(({person, depth, partner}, j) => {
                    const x = left + 6 + depth * indent, y = top + (j + .5) * step;
                    const w = col - depth * indent - 12, h = step - 3;
                    rect(x, y - h / 2, w, h, !j ? color : partner ? '#f4ecda' : '#ffffff', color, 5);
                    portrait(person, x + 3, y, h - 5, color);
                    const ink = j ? color : 'white';
                    text((partner ? '♥  ' : '') + person.name, x + h + 5, y, Math.min(19, h * .68),
                        w - h - 99, ink, 'start', 'Arial', partner ? 400 : 700);
                    text(person.years, x + w - 6, y, 13, 79, ink, 'end');
                });
            });
        }
        const bottom = plan?.qrY ?? height - 105;
        const ramos = plan && !mosaic;
        const qrSize = ramos ? 84 : 138;
        const gutter = ramos ? 34 : 55;
        data.codes.forEach((grid, i) => {
            const x = center + (i ? gutter : -gutter - qrSize), y = bottom - qrSize / 2;
            const unit = qrSize / (grid.length + 8);
            rect(x, y, qrSize, qrSize, 'white', gold);
            let d = '';
            grid.forEach((row, r) => [...row].forEach((bit, c) => {
                if (bit === '1') d += `M${c} ${r}h1v1h-1z`;
            }));
            add('path', {d, fill: 'black', transform: `translate(${x + 4 * unit} ${y + 4 * unit}) scale(${unit})`});
            if (ramos) text(labels[i], center + (i ? 150 : -150), bottom, 23, center - 225,
                dark ? paper : green, i ? 'start' : 'end', 'Georgia', 700);
            else text(labels[i], center + (i ? 230 : -230), bottom, 31, center - (mosaic ? 650 : 300), green, i ? 'start' : 'end', 'Georgia', 700);
        });
        let missing = 0;
        async function loadPhotos() {
            while (images.length) {
                const [image, url] = images.shift();
                try {
                    const result = await fetch(url);
                    if (!result.ok) throw new Error();
                    const blob = await result.blob();
                    const reader = new FileReader();
                    const source = await new Promise((resolve, reject) => {
                        reader.onload = () => resolve(reader.result);
                        reader.onerror = reject;
                        reader.readAsDataURL(blob);
                    });
                    const probe = new Image();
                    probe.src = source;
                    await probe.decode();
                    image.setAttribute('href', source);
                } catch { missing++; }
            }
        }
        await Promise.all(Array.from({length: 6}, loadPhotos));
        return `${mmWidth / 10} × ${mmHeight / 10} cm · ${columns.length} ramos · ${columns.flat().filter(r => !r.partner).length} descendentes.`
            + (missing ? ` Atenção: ${missing} foto(s) não carregada(s).` : '')
            + (smallest * mmWidth / width < 7 ? ' Há textos pequenos. Confira a legibilidade antes de imprimir.' : '');
    }

    form.onsubmit = async event => {
        event.preventDefault();
        clear();
        const body = new FormData(form);
        try {
            for (const key of ['site', 'app']) body.set(key, new URL(body.get(key)).href);
        } catch {
            status.textContent = 'Confira os dois endereços.';
            return;
        }
        const labels = ['siteLabel', 'appLabel'].map(key => body.get(key).trim());
        const fields = form.querySelectorAll('input,select,button[type=submit]');
        busy = true;
        fields.forEach(field => field.disabled = true);
        status.textContent = 'Montando os ramos e carregando as fotos…';
        try {
            const data = await (await fetch(form.action, {method: 'POST', body})).json();
            if (data.error) return void (status.textContent = data.error);
            status.textContent = await render(data, labels);
            if (!dialog.open) return clear();
            frame.hidden = print.hidden = false;
            frame.scrollIntoView({block: 'nearest'});
        } catch {
            status.textContent = 'Falha ao gerar o banner. Confira os links e sua sessão.';
        } finally {
            busy = opener.disabled = false;
            fields.forEach(field => field.disabled = false);
        }
    };
})();
