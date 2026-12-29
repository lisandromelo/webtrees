'use strict';

(function () {
    const app = document.getElementById('fm-tree-app');
    if (!app) {
        return;
    }

    const TREE_CARD_W = 166;
    const TREE_CARD_H = 78;
    const TREE_X_STEP = 186;
    const TREE_Y_STEP = 122;
    const TREE_LIMIT = 1500;
    const TREE_ZOOM_MIN = 0.25;
    const TREE_ZOOM_MAX = 2.5;

    const mobile = window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1024px)');
    const state = {
        branches: new Map(),
        branch: '',
        root: app.dataset.root,
        mode: app.dataset.mode || 'both',
        spouses: app.dataset.spouses === '1',
        zoom: mobile.matches ? 1.3 : 1,
        people: [],
        truncated: false,
        expanded: false,
        generations: Number(document.getElementById('fm-generations').value),
    };

    const labels = {
        both: app.dataset.mode === 'both',
        legendBoth: 'Ascendentes acima · Descendentes abaixo. ',
        legend: 'Deslize para explorar. ',
        legendSpouses: 'Dourado: uniões; verde: descendência.',
        spouse: 'Cônjuge',
        coparent: 'Outro genitor',
        truncated: 'Limite de visualização',
        fullscreen: 'Tela cheia',
        exitFullscreen: 'Sair',
        reference: 'Referência',
        hourglass: 'Ampulheta · Referência',
    };

    const viewport = document.getElementById('tree-viewport');
    const wrap = document.getElementById('tree-wrap');
    const legend = document.getElementById('tree-legend');
    const referenceName = document.getElementById('tree-reference-name');
    const spousesToggle = document.getElementById('tree-spouses');
    const personSelect = document.getElementById('xref');
    const toolsToggle = wrap.querySelector('.fm-tree-tools-toggle');
    const toggleTools = open => {
        if (!open) {
            wrap.querySelector('.fm-options').open = false;
            personSelect.tomselect?.close();
        }
        toolsToggle.setAttribute('aria-expanded', String(open));
        wrap.classList.toggle('fm-tools-open', open);
        toolsToggle.textContent = open ? 'Recolher' : 'Ferramentas';
    };
    toolsToggle.addEventListener('click', () => toggleTools(!wrap.classList.contains('fm-tools-open')));
    viewport.addEventListener('click', () => {
        if (wrap.classList.contains('fm-tools-open')) toggleTools(false);
    });

    const sizeTree = () => {
        const bottom = document.querySelector('.fm-simple-nav, .fm-bottom-nav');
        const reserved = bottom && getComputedStyle(bottom).position === 'fixed' ? bottom.offsetHeight : 0;
        const available = window.innerHeight - wrap.getBoundingClientRect().top - window.scrollY;
        wrap.style.setProperty('--tree-height', Math.max(320, available - reserved - 8) + 'px');
    };
    const resize = new ResizeObserver(sizeTree);
    resize.observe(wrap.querySelector('.tree-toolbar'));
    window.addEventListener('resize', sizeTree);
    sizeTree();

    const parsePayload = (raw) => {
        try {
            return JSON.parse(raw);
        } catch (error) {
            return { root: state.root, people: [], truncated: false };
        }
    };

    const applyPayload = (payload) => {
        state.root = payload.root;
        state.branch = payload.branch || '';
        state.people = payload.people || [];
        state.truncated = Boolean(payload.truncated);
    };

    const get = (id) => state.people.find((person) => person.id === id) || null;
    const spousesOf = (person) => (person?.spouses || []).filter((id) => get(id));

    const treeLayoutSimple = (rootId, mode, showSpouses, options = {}) => {
        const omitRootPartners = Boolean(options.omitRootPartners);
        const limit = options.limit || TREE_LIMIT;
        const byId = new Map(state.people.map((person) => [person.id, person]));
        const childIds = new Map();
        for (const person of state.people) {
            for (const parent of person.parents || []) {
                if (!childIds.has(parent)) {
                    childIds.set(parent, []);
                }
                childIds.get(parent).push(person.id);
            }
        }

        const primary = [];
        const nodes = [];
        const edges = [];
        const couples = [];
        let truncated = false;
        let maxDepth = 0;

        const walk = (id, depth, path = [], coParents = []) => {
            if (path.includes(id) || !byId.has(id)) {
                return null;
            }
            if (primary.length >= limit || depth > 35) {
                truncated = true;
                return null;
            }
            const node = { p: byId.get(id), depth, x: 0, y: 0, partner: false, partners: [], kids: [], coParents };
            primary.push(node);
            maxDepth = Math.max(maxDepth, depth);
            const direct = mode === 'desc' ? (childIds.get(id) || []) : (node.p.parents || []);
            const next = depth + 1 >= state.generations ? [] : [...new Set(direct)].filter((pid) => byId.has(pid));
            node.kids = next.map((pid) => walk(pid, depth + 1, [...path, id], mode === 'asc' ? next.filter((other) => other !== pid) : [])).filter(Boolean);
            if (mode === 'asc' && node.p.actions.parents && depth + 1 < state.generations && primary.length + 2 <= limit) {
                for (const [role, option] of Object.entries(node.p.actions.parents)) {
                    const slot = {
                        p: { name: role.startsWith('HUSB') ? 'Adicionar pai' : 'Adicionar mãe', url: option.create, child: id, role },
                        slot: true, depth: depth + 1, kids: [], partners: [], coParents: [],
                    };
                    node.kids.push(slot);
                    primary.push(slot);
                    maxDepth = Math.max(maxDepth, slot.depth);
                }
            }
            return node;
        };

        const top = walk(rootId, 0);
        if (!top) {
            return { nodes, edges, couples, width: TREE_X_STEP, height: TREE_Y_STEP, truncated, primaryCount: 0 };
        }

        nodes.push(...primary);
        if (showSpouses) {
            for (const node of primary) {
                if (omitRootPartners && node === top) {
                    continue;
                }
                for (const id of [...new Set(spousesOf(node.p))]) {
                    if (id === node.p.id || !byId.has(id) || node.coParents.includes(id) || (mode === 'asc' && primary.some(item => item.p.id === id && item.depth === node.depth))) {
                        continue;
                    }
                    if (nodes.length >= limit) {
                        truncated = true;
                        break;
                    }
                    const partner = { p: byId.get(id), depth: node.depth, x: 0, y: 0, partner: true, of: node.p.id, rootPartner: node === top };
                    node.partners.push(partner);
                    nodes.push(partner);
                }
            }
        }

        const measure = (node) => {
            node.siblings = [];
            if (mode === 'asc' && !options.directAncestors && node.kids.length && !node.kids[0].slot) {
                const ids = new Set(node.kids.flatMap((parent) => childIds.get(parent.p.id) || []));
                ids.delete(node.p.id);
                for (const id of ids) {
                    if (nodes.length >= limit) {
                        truncated = true;
                        break;
                    }
                    const sibling = { p: byId.get(id), depth: node.depth, sibling: true };
                    node.siblings.push(sibling);
                    nodes.push(sibling);
                }
            }
            node.groupWidth = (1 + node.partners.length + node.siblings.length) * TREE_X_STEP;
            const childrenWidth = node.kids.reduce((sum, kid) => sum + measure(kid), 0);
            node.width = Math.max(node.groupWidth, childrenWidth);
            node.childrenWidth = childrenWidth;
            return node.width;
        };

        const place = (node, left) => {
            const groupStart = left + (node.width - node.groupWidth) / 2;
            node.x = groupStart + (node.siblings.length + 0.5) * TREE_X_STEP;
            node.y = (mode === 'desc' ? node.depth : maxDepth - node.depth) * TREE_Y_STEP + 16;
            node.partners.forEach((spouse, index) => {
                spouse.x = node.x + (index + 1) * TREE_X_STEP;
                spouse.y = node.y;
            });
            node.siblings.forEach((sibling, index) => {
                sibling.x = groupStart + (index + 0.5) * TREE_X_STEP;
                sibling.y = node.y;
                for (const parent of node.kids) {
                    if (sibling.p.parents.includes(parent.p.id)) {
                        edges.push([parent, sibling]);
                    }
                }
            });
            if (node.partners.length) {
                couples.push([node, ...node.partners]);
            }
            let childLeft = left + (node.width - node.childrenWidth) / 2;
            for (const kid of node.kids) {
                place(kid, childLeft);
                childLeft += kid.width;
                edges.push([node, kid]);
                if (mode === 'desc') {
                    for (const spouse of node.partners) {
                        if ((kid.p.parents || []).includes(spouse.p.id)) {
                            edges.push([spouse, kid]);
                        }
                    }
                }
            }
        };

        measure(top);
        place(top, 0);
        return { nodes, edges, couples, width: top.width, height: (maxDepth + 1) * TREE_Y_STEP - 16, truncated, primaryCount: primary.length };
    };

    const descendantFamilyLayout = (rootId, limit = TREE_LIMIT) => {
        const byId = new Map(state.people.map((person) => [person.id, person]));
        const childrenOf = new Map();
        for (const person of state.people) {
            for (const id of person.parents || []) {
                if (!childrenOf.has(id)) {
                    childrenOf.set(id, []);
                }
                childrenOf.get(id).push(person.id);
            }
        }

        const nodes = [];
        const edges = [];
        const couples = [];
        const familyLinks = [];
        const unionPaths = [];
        const familyGap = 32;
        let maxDepth = 0;
        let primaryCount = 0;
        let truncated = false;

        const unitsFor = (person) => {
            const direct = new Set(childrenOf.get(person.id) || []);
            if (state.branch && person.id === rootId) {
                const allowed = new Set(person.familyUnits.flatMap(unit => unit.children));
                for (const id of direct) if (!allowed.has(id)) direct.delete(id);
            }
            const units = [];
            if (Array.isArray(person.familyUnits)) {
                for (const family of person.familyUnits) {
                    const partners = [...new Set(family.partners || [])].filter((id) => id !== person.id && byId.has(id));
                    const kids = [...new Set(family.children || [])].filter((id) => direct.has(id) && byId.has(id) && partners.every((partner) => (byId.get(id).parents || []).includes(partner)));
                    if (partners.length || kids.length) {
                        units.push({ partners, kids });
                    }
                }
            }
            const assigned = new Set(units.flatMap((group) => group.kids));
            const remaining = [...direct].filter((id) => byId.has(id) && !assigned.has(id));
            if (remaining.length) {
                units.push({ partners: [], kids: remaining });
            }
            return units.length ? units : [{ partners: [], kids: [] }];
        };

        const walk = (id, depth, path = []) => {
            if (path.includes(id) || !byId.has(id)) {
                return null;
            }
            if (depth > 35 || nodes.length >= limit) {
                truncated = true;
                return null;
            }
            const person = byId.get(id);
            const main = { p: person, depth, x: 0, y: 0, partner: false };
            const node = { p: person, depth, main, groups: [], width: 0 };
            nodes.push(main);
            primaryCount += 1;
            maxDepth = Math.max(maxDepth, depth);
            const units = unitsFor(person);
            if (depth + 1 >= state.generations) {
                units.forEach(unit => { unit.kids = []; });
            }
            const soloKids = [...new Set(units.filter((unit) => !unit.partners.length).flatMap((unit) => unit.kids))];
            const partnered = units.filter((unit) => unit.partners.length);
            if (soloKids.length || !partnered.length) {
                node.groups.push({ cards: [main], partners: [], kidIds: soloKids, kids: [], width: 0 });
            }
            for (const unit of partnered) {
                if (nodes.length + unit.partners.length > limit) {
                    truncated = true;
                    break;
                }
                const partners = unit.partners.map((pid) => ({
                    p: byId.get(pid),
                    depth,
                    x: 0,
                    y: 0,
                    partner: true,
                    of: person.id,
                    rootPartner: depth === 0,
                    coParent: !spousesOf(person).includes(pid),
                }));
                node.groups.push({ cards: [main, ...partners], partners, kidIds: unit.kids, kids: [], width: 0 });
                nodes.push(...partners);
            }
            if (!node.groups.length) {
                node.groups.push({ cards: [main], partners: [], kidIds: [], kids: [], width: 0 });
            }
            for (const group of node.groups) {
                group.kids = group.kidIds.map((kid) => walk(kid, depth + 1, [...path, id])).filter(Boolean);
            }
            return node;
        };

        const top = walk(rootId, 0);
        if (!top) {
            return { nodes, edges, couples, familyLinks, unionPaths, width: TREE_X_STEP, height: TREE_Y_STEP, truncated, primaryCount: 0 };
        }

        const measure = (node) => {
            node.compact = node.groups.length === 1;
            node.hasSolo = node.groups.some((group) => !group.partners.length);
            node.leadGroup = node.groups.findIndex((group) => group.partners.length);
            for (const [index, group] of node.groups.entries()) {
                const lead = !node.hasSolo && index === node.leadGroup;
                group.visibleCards = node.compact || lead ? group.cards : (group.partners.length ? group.partners : [node.main]);
                group.groupWidth = group.visibleCards.length * TREE_X_STEP;
                group.childrenWidth = group.kids.reduce((sum, kid) => sum + measure(kid), 0);
                group.width = Math.max(group.groupWidth, group.childrenWidth);
            }
            node.width = node.groups.reduce((sum, group) => sum + group.width, 0) + familyGap * (node.groups.length - 1);
            return node.width;
        };

        const place = (node, left) => {
            let groupLeft = left;
            const y = node.depth * TREE_Y_STEP + 16;
            const taps = [];
            for (const [index, group] of node.groups.entries()) {
                const lead = !node.hasSolo && index === node.leadGroup;
                const rowStart = groupLeft + (group.width - group.groupWidth) / 2;
                group.visibleCards.forEach((card, cardIndex) => {
                    card.x = rowStart + TREE_X_STEP / 2 + cardIndex * TREE_X_STEP;
                    card.y = y;
                });
                let anchors;
                if (group.partners.length) {
                    couples.push(group.cards);
                    if ((node.compact || lead) && group.partners.length === 1) {
                        const spouse = group.partners[0];
                        const midY = y + TREE_CARD_H / 2;
                        anchors = [{ x: (node.main.x + spouse.x) / 2, y: midY, junction: true }];
                        unionPaths.push('M' + (node.main.x + TREE_CARD_W / 2) + ' ' + midY + 'H' + (spouse.x - TREE_CARD_W / 2));
                    } else {
                        anchors = group.partners.map((spouse) => ({ x: spouse.x - TREE_X_STEP / 2, y: y + TREE_CARD_H / 2, junction: true }));
                        for (const anchor of anchors) {
                            taps.push({ anchor, sp: group.partners[anchors.indexOf(anchor)] });
                        }
                    }
                } else {
                    anchors = [{ x: node.main.x, y: y + TREE_CARD_H, junction: false }];
                }
                let childLeft = groupLeft + (group.width - group.childrenWidth) / 2;
                for (const child of group.kids) {
                    place(child, childLeft);
                    childLeft += child.width;
                    for (const parent of group.cards) {
                        if ((child.p.parents || []).includes(parent.p.id)) {
                            edges.push([parent, child.main]);
                        }
                    }
                }
                if (group.kids.length) {
                    familyLinks.push({
                        parents: group.cards,
                        children: group.kids.map((kid) => kid.main),
                        anchors,
                        left: groupLeft,
                        right: groupLeft + group.width,
                    });
                }
                groupLeft += group.width + familyGap;
            }
            if (taps.length) {
                const startX = node.main.x + TREE_CARD_W / 2 - 18;
                const railY = y - 10;
                unionPaths.push(
                    'M' + startX + ' ' + y + 'V' + railY + 'H' + Math.max(...taps.map((tap) => tap.anchor.x)) +
                    taps.map(({ anchor, sp }) => 'M' + anchor.x + ' ' + railY + 'V' + anchor.y + 'H' + (sp.x - TREE_CARD_W / 2)).join('')
                );
            }
        };

        measure(top);
        place(top, 0);
        return { nodes, edges, couples, familyLinks, unionPaths, width: top.width, height: (maxDepth + 1) * TREE_Y_STEP - 16, truncated, primaryCount };
    };

    const hourglassLayout = (rootId, showSpouses) => {
        const upperLayout = (limit) => treeLayoutSimple(rootId, 'asc', showSpouses, { omitRootPartners: true, limit });
        const lowerLayout = (limit) => (showSpouses ? descendantFamilyLayout(rootId, limit) : treeLayoutSimple(rootId, 'desc', false, { limit }));
        let upper = upperLayout(Math.ceil(TREE_LIMIT / 2));
        const lowerLimit = TREE_LIMIT - upper.nodes.length + 1;
        const lower = lowerLayout(lowerLimit);
        if (upper.truncated && lower.nodes.length < lowerLimit) {
            upper = upperLayout(TREE_LIMIT - lower.nodes.length + 1);
        }
        const above = upper.nodes.find((node) => !node.partner && node.depth === 0);
        const reference = lower.nodes.find((node) => !node.partner && node.depth === 0);
        if (!above || !reference) {
            return lower;
        }
        const centerX = Math.max(above.x, reference.x);
        const upperX = centerX - above.x;
        const lowerX = centerX - reference.x;
        const lowerY = above.y - reference.y;
        for (const node of upper.nodes) {
            node.x += upperX;
        }
        for (const node of lower.nodes) {
            node.x += lowerX;
            node.y += lowerY;
        }
        for (const family of lower.familyLinks || []) {
            family.left += lowerX;
            family.right += lowerX;
            for (const anchor of family.anchors) {
                anchor.x += lowerX;
                anchor.y += lowerY;
            }
        }
        const upperEdges = upper.edges.map((edge) => edge.map((node) => (node === above ? reference : node)));
        return {
            nodes: [...upper.nodes.filter((node) => node !== above), ...lower.nodes],
            edges: [...upperEdges, ...lower.edges],
            couples: [...upper.couples, ...lower.couples],
            simpleEdges: [...upperEdges, ...(lower.familyLinks ? [] : lower.edges)],
            simpleCouples: [...upper.couples, ...(lower.unionPaths ? [] : lower.couples)],
            familyLinks: lower.familyLinks || [],
            unionPaths: lower.unionPaths || [],
            unionOffset: { x: lowerX, y: lowerY },
            width: Math.max(upper.width + upperX, lower.width + lowerX),
            height: Math.max(upper.height, lower.height + lowerY),
            truncated: upper.truncated || lower.truncated,
            primaryCount: upper.primaryCount + lower.primaryCount - 1,
        };
    };

    const familyBranchLayout = (rootId, mode) => {
        const lower = descendantFamilyLayout(rootId);
        const roots = lower.nodes.filter(node => node.depth === 0);
        if (mode === 'asc') {
            lower.nodes = roots;
            lower.familyLinks = [];
            lower.edges = [];
            lower.couples = lower.couples.filter(group => group.every(node => roots.includes(node)));
            lower.height = TREE_CARD_H;
        }
        const upper = [];
        let width = 0;
        let height = 0;
        let remaining = TREE_LIMIT - lower.nodes.length;
        for (const target of roots) {
            if (remaining < 1) {
                lower.truncated = true;
                break;
            }
            const graph = treeLayoutSimple(target.p.id, 'asc', false, { directAncestors: true, limit: remaining + 1 });
            const origin = graph.nodes.find(node => !node.partner && node.depth === 0);
            const nodes = graph.nodes.filter(node => node !== origin && node.depth !== 0);
            if (!nodes.length) continue;
            upper.push({ graph, target, origin, nodes, offset: width });
            width += graph.width;
            height = Math.max(height, origin.y - 16);
            remaining -= nodes.length;
        }
        if (!upper.length) return lower;
        // Keep the parents of each partner directly above their own card.
        const pair = roots.length === 2;
        const midpoint = pair ? (roots[0].x + roots[1].x) / 2 : 0;
        const leftWidth = upper.find(item => item.target === roots[0])?.graph.width ?? 0;
        const rightWidth = upper.find(item => item.target === roots[1])?.graph.width ?? 0;
        const shift = pair ? Math.max(0, leftWidth - midpoint) : Math.max(0, (width - lower.width) / 2);
        for (const node of lower.nodes) {
            node.x += shift;
            node.y += height;
        }
        for (const family of lower.familyLinks) {
            family.left += shift;
            family.right += shift;
            for (const anchor of family.anchors) {
                anchor.x += shift;
                anchor.y += height;
            }
        }
        lower.unionOffset = { x: shift, y: height };
        lower.simpleEdges = [];
        lower.simpleCouples = [];
        for (const { graph, target, origin, nodes, offset } of upper) {
            const side = target === roots[0] ? -1 : 1;
            const start = pair ? midpoint + shift - (side < 0 ? graph.width : 0) : offset;
            const parents = origin.kids;
            for (const node of nodes) {
                node.x += start;
                node.y += height + 16 - origin.y;
            }
            if (pair && parents.length <= 2) {
                parents.forEach((parent, index) => {
                    parent.x = midpoint + shift + side * (parents.length === 1 ? .5 : 1) * TREE_X_STEP
                        + (index - (parents.length - 1) / 2) * TREE_X_STEP;
                });
            }
            const included = new Set([...nodes, origin]);
            for (const edge of graph.edges) {
                if (edge.every(node => included.has(node))) {
                    lower.simpleEdges.push(edge.map(node => node === origin ? target : node));
                }
            }
            lower.simpleCouples.push(...graph.couples.filter(group => group.every(node => nodes.includes(node))));
            lower.nodes.push(...nodes);
            lower.truncated ||= graph.truncated;
        }
        lower.width = Math.max(lower.width + shift, pair ? midpoint + shift + rightWidth : width);
        lower.height += height;
        return lower;
    };

    const treeLayout = (rootId, mode, showSpouses) => {
        if (state.branch && showSpouses && mode !== 'desc') {
            return familyBranchLayout(rootId, mode);
        }
        if (mode === 'both') {
            return hourglassLayout(rootId, showSpouses);
        }
        if (mode === 'desc' && showSpouses) {
            return descendantFamilyLayout(rootId);
        }
        return treeLayoutSimple(rootId, mode, showSpouses);
    };

    const familyConnectionPaths = (family) => {
        const children = family.children;
        const anchors = family.anchors;
        const middleY = (family.parents[0].y + TREE_CARD_H + children[0].y) / 2;
        const xs = [...anchors.map((anchor) => anchor.x), ...children.map((child) => child.x)];
        let d = anchors.map((anchor) => 'M' + anchor.x + ' ' + anchor.y + 'V' + middleY).join('');
        d += 'M' + Math.min(...xs) + ' ' + middleY + 'H' + Math.max(...xs);
        d += children.map((child) => 'M' + child.x + ' ' + middleY + 'V' + child.y).join('');
        return '<path class="tree-family-line" d="' + d + '"/>' + anchors.filter((anchor) => anchor.junction).map((anchor) => '<circle class="tree-family-junction" cx="' + anchor.x + '" cy="' + anchor.y + '" r="3"/>').join('');
    };

    const treeVisualGroups = (layout) => {
        const counts = new Map();
        const solo = new Set();
        for (const group of layout.couples) {
            counts.set(group[0], (counts.get(group[0]) || 0) + 1);
        }
        for (const family of layout.familyLinks || []) {
            if (family.parents.length === 1) {
                solo.add(family.parents[0]);
            }
        }
        return layout.couples.filter((group) => group.length === 2 && !solo.has(group[0]) && group[0].y === group[1].y && Math.abs(group[1].x - group[0].x) === TREE_X_STEP && (counts.get(group[0]) === 1 || group[0].x < group[1].x));
    };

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

    const addBranches = (layout) => {
        const extra = [];
        const edges = layout.simpleEdges ?? layout.edges;
        const couples = layout.simpleCouples ?? layout.couples;
        const shown = new Set(layout.nodes.map(node => node.p.id));
        for (const [id, people] of state.branches) {
            const origin = layout.nodes.find(node => node.sibling && node.p.id === id);
            if (!origin) continue;
            const byId = new Map(people.map(person => [person.id, person]));
            const units = origin.p.familyUnits;
            let x = layout.width + TREE_X_STEP / 2;
            origin.x = x;
            origin.branch = true;
            const partnersSeen = new Set();
            for (const unit of units) {
                const partners = state.spouses ? unit.partners.filter(pid => byId.has(pid) && !partnersSeen.has(pid)) : [];
                const children = unit.children.filter(pid => byId.has(pid) && !shown.has(pid));
                if (!partners.length && !children.length) continue;
                const width = Math.max(1 + partners.length, children.length) * TREE_X_STEP;
                const group = [origin];
                for (const pid of partners) {
                    partnersSeen.add(pid);
                    const partner = { p: byId.get(pid), x: x + group.length * TREE_X_STEP, y: origin.y, partner: true };
                    extra.push(partner);
                    group.push(partner);
                }
                if (group.length > 1) couples.push(group);
                children.forEach((pid, i) => {
                    const child = { p: byId.get(pid), x: x + i * TREE_X_STEP, y: origin.y + TREE_Y_STEP, depth: origin.depth + 1 };
                    extra.push(child);
                    shown.add(pid);
                    edges.push([origin, child]);
                    for (const partner of group.slice(1)) edges.push([partner, child]);
                });
                x += width + TREE_X_STEP;
                layout.height = Math.max(layout.height, origin.y + 2 * TREE_Y_STEP);
            }
            layout.width = Math.max(x, origin.x + TREE_X_STEP);
        }
        layout.nodes.push(...extra);
    };

    const toggleBranch = async (person, card) => {
        const id = person.id;
        if (state.branches.has(id)) {
            state.branches.delete(id);
            render(id);
            return;
        }
        const url = new URL(app.dataset.dataUrl, location.href);
        url.searchParams.set('xref', id);
        url.searchParams.set('mode', 'desc');
        url.searchParams.set('spouses', '1');
        url.searchParams.set('generations', '2');
        const root = state.root;
        const button = card.querySelector('.fm-branch');
        button.disabled = true;
        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error('branch');
            const payload = await response.json();
            if (root !== state.root || !card.isConnected) return;
            state.branches.set(id, payload.people);
            render(id);
        } catch (error) {
            button.disabled = false;
            legend.textContent = 'Não foi possível carregar o ramo.';
        }
    };

    const render = (branchId = null, anchor = null) => {
        const root = get(state.root) || state.people[0];
        if (!root) {
            viewport.innerHTML = '<p class="p-3">Não há pessoas visíveis nesta árvore.</p>';
            return;
        }

        const layout = treeLayout(root.id, state.mode, state.spouses);
        addBranches(layout);
        const groups = treeVisualGroups(layout);
        const joined = new Set(groups.flat());
        const blocks = groups.map(([a, b]) => '<rect class="tree-family-block" x="' + (Math.min(a.x, b.x) - TREE_CARD_W / 2) + '" y="' + a.y + '" width="' + (Math.abs(b.x - a.x) + TREE_CARD_W) + '" height="' + TREE_CARD_H + '" rx="15"/>').join('');
        const directLines = (layout.familyLinks || []).map(familyConnectionPaths).join('') + (layout.simpleEdges ?? (layout.familyLinks ? [] : layout.edges)).map(([a, b]) => {
            const top = a.y < b.y ? a : b;
            const bottom = a.y < b.y ? b : a;
            const mid = (top.y + TREE_CARD_H + bottom.y) / 2;
            return '<path d="M' + top.x + ' ' + (top.y + TREE_CARD_H) + 'V' + mid + 'H' + bottom.x + 'V' + bottom.y + '" class="tree-family-line"/>';
        }).join('');
        const unionLines = (layout.unionPaths || []).map((d) => '<path class="spouse-line" d="' + d + '"/>').join('');
        const spouseLines = (layout.unionOffset ? '<g transform="translate(' + layout.unionOffset.x + ' ' + layout.unionOffset.y + ')">' + unionLines + '</g>' : unionLines) + (layout.simpleCouples ?? (layout.unionPaths ? [] : layout.couples)).map((group) => {
            const main = group[0];
            const last = group.at(-1);
            if (group.length === 2) {
                return '<path class="spouse-line" d="M' + (main.x + TREE_CARD_W / 2) + ' ' + (main.y + TREE_CARD_H / 2) + 'H' + (last.x - TREE_CARD_W / 2) + '"/>';
            }
            const y = main.y - 8;
            return '<path class="spouse-line" d="M' + main.x + ' ' + main.y + 'V' + y + 'H' + last.x + group.slice(1).map((spouse) => 'M' + spouse.x + ' ' + y + 'V' + spouse.y).join('') + '"/>';
        }).join('');

        const shown = new Set(layout.nodes.map((node) => node.p.id));
        const cards = layout.nodes.map((node) => {
            const focused = !node.branch && !node.partner && node.p.id === root.id && node.depth === 0;
            const inGroup = joined.has(node);
            const subtitle = node.partner && !inGroup ? (node.coParent ? labels.coparent : labels.spouse) : (node.p.years || '');
            const classes = 'tree-node' + (node.partner ? ' tree-partner' : '') + (focused ? ' focus' : '') + (inGroup ? ' tree-joined' : '') + (node.p.url ? '' : ' tree-private');
            const attrs = ' class="' + classes + '" style="left:' + (node.x - TREE_CARD_W / 2) + 'px;top:' + node.y + 'px"' + (focused ? ' id="tree-focus"' : '') + (node.rootPartner ? ' data-root-partner="true"' : '') + (node.branch ? ' data-branch="true"' : '');
            const body = avatar(node.p) + '<strong>' + escapeHtml(node.p.name) + '</strong>' + (subtitle ? '<small>' + escapeHtml(subtitle) + '</small>' : '');
            const person = node.p;
            if (node.slot) {
                return '<a' + attrs + ' data-child="' + escapeHtml(person.child) + '" data-role="' + escapeHtml(person.role) + '" href="' + escapeHtml(person.url) + '"><strong>+ ' + escapeHtml(person.name) + '</strong></a>';
            }
            if (!person.url) {
                return '<span' + attrs + '>' + body + '</span>';
            }
            const more = [...person.parents, ...person.children, ...person.spouses].some((id) => !shown.has(id));
            const tree = chartUrl(person.id, 'both', state.spouses);
            const expandable = (node.branch || node.sibling) && (person.children.length || (state.spouses && person.spouses.length));
            const expanded = state.branches.has(person.id);
            const shortcut = (label, symbol, action) => '<button type="button" class="fm-shortcut" data-action="' + action + '" title="' + label + '" aria-label="' + label + '">' + symbol + '</button>';
            return '<div' + attrs + ' data-sex="' + escapeHtml(person.sex) + '" data-person="' + escapeHtml(person.id) + '"><a class="fm-card-link" href="' + escapeHtml(person.url) + '">' + body + '</a>' +
                (expandable ? '<button type="button" class="fm-branch" aria-expanded="' + expanded + '" title="' + (expanded ? 'Recolher ramo' : 'Expandir ramo') + '" aria-label="' + (expanded ? 'Recolher ramo' : 'Expandir ramo') + '">' + (expanded ? '−' : '↗') + '</button>' :
                more ? '<a class="fm-branch" href="' + escapeHtml(tree) + '" title="Explorar outro ramo" aria-label="Explorar outro ramo">↗</a>' : '') +
                (person.actions.edit ? shortcut('Editar pessoa', '✎', 'edit') + shortcut('Adicionar parentes', '+', 'add') : '') +
                '</div>';
        }).join('');

        viewport.innerHTML = '<div class="tree-canvas" data-width="' + layout.width + '" data-height="' + layout.height + '" data-scale="' + state.zoom + '" style="width:' + Math.ceil(layout.width * state.zoom) + 'px;height:' + Math.ceil(layout.height * state.zoom) + 'px"><div class="tree-stage" style="width:' + layout.width + 'px;height:' + layout.height + 'px;transform:scale(' + state.zoom + ')"><svg class="tree-lines" width="' + layout.width + '" height="' + layout.height + '" aria-hidden="true">' + blocks + spouseLines + directLines + '</svg>' + cards + '</div></div>';

        if (referenceName) {
            referenceName.textContent = root.name;
            referenceName.dataset.xref = root.id;
        }
        const mine = document.getElementById('fm-my-tree');
        if (mine) mine.hidden = mine.dataset.id === root.id;
        const direction = app.querySelector('button[data-mode="' + state.mode + '"]');
        const generations = document.getElementById('fm-generations');
        document.getElementById('fm-options-label').textContent = direction.textContent.trim() + ' · ' + generations.selectedOptions[0].textContent;
        shown.delete(undefined);
        wrap.querySelector('.fm-tree-count').textContent = shown.size + ' de ' + app.dataset.total + ' pessoas';
        if (legend) {
            legend.textContent = '↗ Explorar outro ramo · ' + (state.mode === 'both' ? labels.legendBoth : '') + labels.legend + (layout.truncated || state.truncated ? ' ' + labels.truncated : '');
        }

        updateToolbar();
        requestAnimationFrame(() => {
            if (document.getElementById('tree-viewport') === viewport) {
                if (anchor) {
                    const card = cardsFor(anchor.id)[anchor.index] || cardsFor(anchor.id)[0];
                    if (card) {
                        const box = card.getBoundingClientRect();
                        viewport.scrollLeft += box.left - anchor.left;
                        viewport.scrollTop += box.top - anchor.top;
                        card.classList.add('fm-selected');
                    }
                } else if (branchId !== null) {
                    const cards = [...viewport.querySelectorAll('[data-person]')].filter(card => card.dataset.person === branchId);
                    const target = cards.find(card => card.hasAttribute('data-branch')) || cards[0];
                    if (target) {
                        const box = target.getBoundingClientRect();
                        const area = viewport.getBoundingClientRect();
                        viewport.scrollLeft += box.left - area.left - area.width / 3;
                        viewport.scrollTop += box.top - area.top - area.height / 3;
                    }
                } else {
                    showNearbyGenerations();
                }
            }
        });
    };

    const treeFitScale = () => {
        const canvas = viewport.querySelector('.tree-canvas');
        const width = Number(canvas?.dataset.width);
        const height = Number(canvas?.dataset.height);
        if (!(width > 0 && height > 0 && viewport.clientWidth > 0 && viewport.clientHeight > 0)) {
            return null;
        }
        const style = getComputedStyle(viewport);
        const pad = (key) => parseFloat(style[key]) || 0;
        const w = viewport.clientWidth - pad('paddingLeft') - pad('paddingRight');
        const h = viewport.clientHeight - pad('paddingTop') - pad('paddingBottom');
        return w > 0 && h > 0 ? Math.min(1, w / width, h / height) : null;
    };

    const treeMinZoom = () => Math.min(TREE_ZOOM_MIN, treeFitScale() ?? TREE_ZOOM_MIN);
    const clampZoom = (value) => Math.max(treeMinZoom(), Math.min(TREE_ZOOM_MAX, value));

    const updateToolbar = () => {
        const readout = wrap.querySelector('.tree-zoom-value');
        if (readout) {
            readout.textContent = Math.round(state.zoom * 100) + '%';
        }
    };

    const zoomTree = (value, anchor) => {
        const canvas = viewport.querySelector('.tree-canvas');
        const stage = canvas?.querySelector('.tree-stage');
        if (!canvas || !stage) {
            return;
        }
        const oldScale = Number(canvas.dataset.scale);
        const scale = clampZoom(value);
        const width = Number(canvas.dataset.width);
        const height = Number(canvas.dataset.height);
        if (!(oldScale > 0 && width > 0 && height > 0)) {
            return;
        }
        if (!anchor) {
            const box = viewport.getBoundingClientRect();
            anchor = { x: box.left + viewport.clientWidth / 2, y: box.top + viewport.clientHeight / 2 };
        }
        const before = canvas.getBoundingClientRect();
        const worldX = (anchor.x - before.left) / oldScale;
        const worldY = (anchor.y - before.top) / oldScale;
        canvas.style.width = Math.ceil(width * scale) + 'px';
        canvas.style.height = Math.ceil(height * scale) + 'px';
        stage.style.transform = 'scale(' + scale + ')';
        canvas.dataset.scale = String(scale);
        state.zoom = scale;
        const after = canvas.getBoundingClientRect();
        viewport.scrollLeft += after.left + worldX * scale - anchor.x;
        viewport.scrollTop += after.top + worldY * scale - anchor.y;
        updateToolbar();
    };

    const centerTree = () => {
        const node = document.getElementById('tree-focus');
        if (!node) {
            return;
        }
        const a = node.getBoundingClientRect();
        const b = viewport.getBoundingClientRect();
        const partners = [...viewport.querySelectorAll('[data-root-partner]')]
            .map((el) => el.getBoundingClientRect())
            .filter((rect) => rect.left >= a.left - 8 && rect.left - a.right <= TREE_X_STEP);
        const right = Math.max(a.right, ...partners.map((rect) => rect.right));
        const left = a.left;
        const target = right - left <= b.width - 24 ? (left + right) / 2 : left + (b.width - 24) / 2;
        viewport.scrollLeft += target - b.left - b.width / 2;
        if (state.mode === 'both') {
            viewport.scrollTop += (a.top + a.bottom - b.top - b.bottom) / 2;
        } else if (state.mode === 'asc') {
            viewport.scrollTop = viewport.scrollHeight;
        } else {
            viewport.scrollTop = 0;
        }
    };

    const showNearbyGenerations = () => {
        if (mobile.matches) {
            centerTree();
            return;
        }
        const canvas = viewport.querySelector('.tree-canvas');
        const focus = document.getElementById('tree-focus');
        if (!canvas || !focus) {
            centerTree();
            return;
        }

        const nearby = [...viewport.querySelectorAll('.tree-node')].filter((node) => {
            const top = Number.parseFloat(node.style.top);
            const focusTop = Number.parseFloat(focus.style.top);
            const left = Number.parseFloat(node.style.left);
            const focusLeft = Number.parseFloat(focus.style.left);
            return Math.abs(top - focusTop) <= TREE_Y_STEP + 8 && Math.abs(left - focusLeft) <= TREE_X_STEP * 4;
        });
        if (!nearby.length) {
            centerTree();
            return;
        }

        const left = Math.min(...nearby.map((node) => Number.parseFloat(node.style.left)));
        const right = Math.max(...nearby.map((node) => Number.parseFloat(node.style.left) + TREE_CARD_W));
        const width = right - left + 48;
        const available = viewport.clientWidth - 24;
        if (width > available && available > 0) {
            zoomTree(Math.max(0.55, Math.min(1, available / width)));
        }
        centerTree();
    };

    const fitTree = () => {
        const fit = treeFitScale();
        if (fit !== null) {
            zoomTree(fit);
            viewport.scrollLeft = 0;
            viewport.scrollTop = 0;
        }
    };

    const setExpanded = (expanded) => {
        state.expanded = expanded;
        wrap.classList.toggle('is-expanded', expanded);
        document.body.classList.toggle('fm-tree-expanded', expanded);
        const button = wrap.querySelector('[data-action="expand"]');
        if (button) {
            const label = button.querySelector('span');
            if (label) {
                label.textContent = expanded ? labels.exitFullscreen : labels.fullscreen;
            }
            button.setAttribute('aria-pressed', expanded ? 'true' : 'false');
            button.setAttribute('aria-label', expanded ? labels.exitFullscreen : labels.fullscreen);
        }
        centerTree();
    };

    const chartUrl = (xref, mode, spouses) => {
        const url = new URL(app.dataset.chartUrl, window.location.origin);
        url.searchParams.set('xref', xref);
        url.searchParams.set('mode', mode);
        url.searchParams.set('spouses', spouses ? '1' : '0');
        if (state.branch && xref === state.root) url.searchParams.set('branch', state.branch);
        return url.toString();
    };

    const loadTree = async (xref, mode, spouses) => {
        const url = new URL(app.dataset.dataUrl, window.location.origin);
        url.searchParams.set('xref', xref);
        url.searchParams.set('mode', mode);
        url.searchParams.set('spouses', spouses ? '1' : '0');
        url.searchParams.set('generations', state.generations);
        if (state.branch && xref === state.root) url.searchParams.set('branch', state.branch);
        const response = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
        if (!response.ok) {
            throw new Error('tree-data');
        }
        const previousRoot = state.root;
        applyPayload(await response.json());
        state.branches.clear();
        if (previousRoot !== state.root) {
            closeProfile();
            profile.select(state.root);
        }
        state.mode = mode;
        state.spouses = spouses;
        history.replaceState({}, '', chartUrl(state.root, mode, spouses));
        document.querySelectorAll('.tree-controls .pill').forEach((pill) => {
            pill.classList.toggle('active', pill.dataset.mode === mode);
        });
        render();
    };

    const cardsFor = id => [...viewport.querySelectorAll('[data-person]')].filter(card => card.dataset.person === id);
    let lastCard;
    app.addEventListener('familia-saved', async ({ detail: id }) => {
        const root = state.root;
        const fetchTree = async (xref, branch) => {
            const url = new URL(app.dataset.dataUrl, location.href);
            url.searchParams.set('xref', xref);
            url.searchParams.set('mode', branch ? 'desc' : state.mode);
            url.searchParams.set('spouses', branch || state.spouses ? '1' : '0');
            url.searchParams.set('generations', branch ? 2 : state.generations);
            if (!branch && state.branch) url.searchParams.set('branch', state.branch);
            const response = await fetch(url, { cache: 'no-store' });
            if (!response.ok) throw new Error();
            return response.json();
        };
        try {
            const branches = [...state.branches.keys()];
            const [payload, ...updates] = await Promise.all([fetchTree(root, false), ...branches.map(key => fetchTree(key, true))]);
            if (state.root !== root) return;
            const cards = cardsFor(id);
            const index = Math.max(0, cards.indexOf(lastCard));
            const box = cards[index]?.getBoundingClientRect() || viewport.getBoundingClientRect();
            applyPayload(payload);
            branches.forEach((key, index) => {
                if (state.branches.has(key)) state.branches.set(key, updates[index].people);
            });
            render(null, { id, index, left: box.left, top: box.top });
        } catch {
            window.alert('Dados salvos. Recarregue a página para atualizar a árvore.');
        }
    });

    applyPayload(parsePayload(app.dataset.payload || '{}'));
    render();
    setupGestures();

    const profile = window.familiaPanel(app, wrap, viewport, state.root, id => chartUrl(id, 'both', state.spouses));
    const { showActions, showProfile, closeProfile } = profile;
    const panel = wrap.querySelector('.fm-panel');
    const choice = wrap.querySelector('.fm-person-choice');
    viewport.addEventListener('click', (event) => {
        const slot = event.target.closest('[data-child]');
        if (slot && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
            event.preventDefault();
            showActions(get(slot.dataset.child), slot.dataset.role);
            return;
        }
        const card = event.target.closest('[data-person]');
        if (!card || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
            return;
        }
        lastCard = card;
        const person = get(card.dataset.person) || [...state.branches.values()].flat().find(item => item.id === card.dataset.person);
        if (!person?.url) {
            return;
        }
        if (event.target.closest('button.fm-branch')) {
            toggleBranch(person, card);
            return;
        }
        if (event.target.closest('.fm-branch')) {
            return;
        }
        event.preventDefault();
        const action = event.target.closest('button')?.dataset.action;
        if (action) showActions(person, action);
        else showProfile(person.id);
    });

    wrap.querySelectorAll('[data-zoom]').forEach((button) => {
        button.addEventListener('click', () => zoomTree(state.zoom + Number(button.dataset.zoom)));
    });
    wrap.querySelector('[data-action="fit"]')?.addEventListener('click', fitTree);
    wrap.querySelector('[data-action="center"]')?.addEventListener('click', () => {
        zoomTree(mobile.matches ? 1.3 : 1);
        centerTree();
    });
    wrap.querySelector('[data-action="expand"]')?.addEventListener('click', () => setExpanded(!state.expanded));
    document.querySelectorAll('.tree-controls button.pill').forEach((pill) => {
        pill.addEventListener('click', () => loadTree(state.root, pill.dataset.mode, state.spouses));
    });
    spousesToggle?.addEventListener('change', () => loadTree(state.root, state.mode, spousesToggle.checked));
    document.getElementById('fm-generations').addEventListener('change', event => {
        state.generations = Number(event.target.value);
        loadTree(state.root, state.mode, state.spouses);
    });
    document.getElementById('fm-chart-type').addEventListener('change', event => {
        if (event.target.value) location.assign(event.target.value);
    });
    personSelect?.addEventListener('change', () => {
        if (personSelect.value) {
            toggleTools(false);
            const id = personSelect.value;
            loadTree(id, state.mode, state.spouses);
            if (personSelect.tomselect) {
                personSelect.tomselect.clear(true);
            } else {
                personSelect.value = '';
            }
        }
    });
    document.addEventListener('keydown', (event) => {
        const options = app.querySelector('.fm-options');
        if (event.key === 'Escape' && options.open) {
            options.open = false;
            options.querySelector('summary').focus();
            return;
        }
        if (event.key === 'Escape' && !panel.hidden && !choice.open) {
            closeProfile();
        } else if (event.key === 'Escape' && state.expanded && !choice.open) {
            setExpanded(false);
        }
    });

    function setupGestures() {
        const points = new Map();
        let moving = false;
        let suppressClick = false;
        const pointerDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        const capture = (id) => {
            try {
                viewport.setPointerCapture(id);
            } catch (error) {
                // Some browsers reject capture after the pointer has already ended.
            }
        };
        const markMoving = () => {
            moving = true;
            suppressClick = true;
            viewport.classList.add('is-panning');
        };
        viewport.addEventListener('pointerdown', (event) => {
            if (!points.size) {
                moving = false;
                suppressClick = false;
            }
            if (!['touch', 'pen'].includes(event.pointerType) || event.button !== 0 || points.size >= 2) {
                return;
            }
            points.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (points.size === 2) {
                markMoving();
                for (const id of points.keys()) {
                    capture(id);
                }
                event.preventDefault();
            }
        });
        viewport.addEventListener('pointermove', (event) => {
            const old = points.get(event.pointerId);
            if (!old) {
                return;
            }
            const next = { x: event.clientX, y: event.clientY };
            if (points.size === 2) {
                const before = [...points.values()];
                points.set(event.pointerId, next);
                const after = [...points.values()];
                const distance = pointerDistance(...before);
                if (distance > 0) {
                    const oldCenter = midpoint(...before);
                    const newCenter = midpoint(...after);
                    zoomTree(state.zoom * pointerDistance(...after) / distance, oldCenter);
                    viewport.scrollLeft -= newCenter.x - oldCenter.x;
                    viewport.scrollTop -= newCenter.y - oldCenter.y;
                }
                event.preventDefault();
                return;
            }
            if (!moving && Math.hypot(next.x - old.x, next.y - old.y) < 5) {
                return;
            }
            if (!moving) {
                markMoving();
                capture(event.pointerId);
            }
            points.set(event.pointerId, next);
            viewport.scrollLeft -= next.x - old.x;
            viewport.scrollTop -= next.y - old.y;
            event.preventDefault();
        });
        const end = (event) => {
            if (!points.has(event.pointerId)) {
                return;
            }
            points.delete(event.pointerId);
            if (!points.size) {
                moving = false;
                viewport.classList.remove('is-panning');
            }
        };
        viewport.addEventListener('pointerup', end);
        viewport.addEventListener('pointercancel', end);
        viewport.addEventListener('lostpointercapture', (event) => {
            if (event.target === viewport) {
                end(event);
            }
        });
        viewport.addEventListener('click', (event) => {
            if (suppressClick && event.detail !== 0) {
                event.preventDefault();
                event.stopImmediatePropagation();
                suppressClick = false;
            }
        }, true);
        viewport.addEventListener('wheel', (event) => {
            if (!event.deltaY || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
                return;
            }
            event.preventDefault();
            const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : event.deltaMode === 2 ? 0.6 : 0.002));
            zoomTree(state.zoom * factor, { x: event.clientX, y: event.clientY });
        }, { passive: false });

        let dragging = false;
        let last = null;
        viewport.addEventListener('mousedown', (event) => {
            if (event.button !== 0 || event.target.closest('.tree-node')) {
                return;
            }
            dragging = true;
            last = { x: event.clientX, y: event.clientY };
        });
        window.addEventListener('mousemove', (event) => {
            if (!dragging || !last) {
                return;
            }
            viewport.scrollLeft -= event.clientX - last.x;
            viewport.scrollTop -= event.clientY - last.y;
            last = { x: event.clientX, y: event.clientY };
        });
        window.addEventListener('mouseup', () => {
            dragging = false;
            last = null;
        });
    }
})();
