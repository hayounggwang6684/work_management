// 계측지 편집기 — 공통 정보 + 인쇄될 표지(서비스레포트처럼 종이 모양 그대로) + 계측 항목별 입력 격자.
// 표지의 엔진/선박명은 그 자리에서 바로 고치고, 표지 INDEX(1. 2. 3. …)에서 마우스 오른쪽 버튼으로 계측 항목을 추가·이동·삭제한다.
// 같은 엔진의 1호기·2호기처럼 같은 양식이 여러 장이면 한 항목(INDEX 한 줄) 안에 호기 탭으로 붙이고, 호기마다 구분 라벨(예: NO.1 G/E, PORT)을 쓴다.
// 데이터는 header.forms 평평한 배열 그대로이고(호기마다 인쇄 1쪽), 앞 장에 붙은 탭은 join:true 로 표시한다 (MmLogic.itemsOf).
// 양식 구조는 서버의 항목 정의(pdm_measurement_templates)로 그려지므로 정의에 양식을 추가하면 추가 메뉴에 나타난다.
// 편집 중인 값은 이 화면의 작업 복사본(header)에 쌓이고, [저장] 때 서버가 검증·정규화해 저장한다.
// 의존: dom.js(h, showChoice, showContextMenu), mm_logic.js(MmLogic), mm_print.js(MmPrint — 표지 틀), print_layout.js(PDM_LAYOUT), editor_bar.js(EditorBar), eel
const MmEditor = (() => {
    const HEADER_FIELDS = [        // 표지의 엔진/선박명은 아래 표지 그림에서 직접 고친다
        ['WORK NO', 'workNo'], ['INSP. DATE', 'inspDate', 'date'], ['OWNER', 'owner'], ['SHIP NAME', 'shipName'],
        ['INSP. BY', 'inspBy'], ['APPR. BY', 'apprBy'], ['MAKER/TYPE (엔진)', 'makerType'],
    ];
    const PHASES = [['', '선택 안 함'], ['before', 'BEFORE'], ['after', 'AFTER']];
    const INPUT = 'w-full text-center border border-slate-300 rounded px-1 py-0.5 text-sm bg-white';

    const lines = s => String(s).replace(/\n/g, ' ');
    const hasData = inst => !!(inst.gaugeNo || inst.remarks || [].concat(...Object.values(inst.tables || {}), inst.cells || []).some(r => r.some(Boolean)));

    const LABEL_SUGGESTIONS = ['NO.1 G/E', 'NO.2 G/E', 'NO.3 G/E', 'PORT', 'STBD', '1호기', '2호기'];
    let radioSeq = 0;             // 장마다 BEFORE/AFTER 라디오 그룹 이름이 겹치지 않게
    const standardNotes = new WeakMap();      // 장(inst) → 표준값 적용 결과 안내 (화면을 다시 그려도 유지)

    // 서버 응답(matched/notes) → 안내 문구
    const standardMessage = (matched, notes, engine) => {
        if (!engine) return '엔진 정보(MAKER/TYPE)가 없어 표준값을 넣지 못했습니다.';
        if (!matched) return `"${engine}" 에 맞는 계측 표준값이 없습니다 (📐 계측 표준값에서 등록할 수 있습니다).`;
        return `표준값 적용: ${matched}` + (notes.length ? ` · 칸에 못 넣은 값 → ${notes.join(' / ')}` : '');
    };
    const STANDARD_FIELDS = ['original', 'std', 'limit', 'torque'];

    // ── 입력 격자 ────────────────────────────────────────────────────────────
    // grid 모델(2차원 문자열 배열)을 input 격자로. Enter/↑↓ 이동, 엑셀 붙여넣기 지원. get/set 으로 모델과 연결.
    function inputGrid({ get, set, rowHeads, colHeads, cornerLabel, editableRowHeads }) {
        const inputs = [];
        const sync = () => get().forEach((row, r) => row.forEach((v, c) => { inputs[r][c].value = v; }));
        const focusCell = (r, c) => { const el = inputs[r]?.[c]; if (el) { el.focus(); el.select(); } };

        const body = get().map((row, r) => {
            inputs[r] = [];
            const cells = row.map((v, c) => {
                const input = h('input', { class: INPUT, value: v, 'data-r': r, 'data-c': c, maxlength: 12, inputmode: 'decimal' });
                input.addEventListener('input', () => { const g = get(); g[r][c] = input.value.trim(); });
                input.addEventListener('keydown', e => {
                    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); focusCell(r + 1, c); }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); focusCell(r - 1, c); }
                });
                input.addEventListener('paste', e => {
                    const text = e.clipboardData?.getData('text') || '';
                    if (!/[\t\n]/.test(text.trim())) return;       // 한 칸 값은 기본 붙여넣기
                    e.preventDefault();
                    set(MmLogic.applyPaste(get(), r, c, text));
                    sync();
                });
                inputs[r][c] = input;
                return h('td', { class: 'p-0.5' }, input);
            });
            return h('tr', {}, ...rowHeads(r), ...cells);
        });
        const head = h('tr', {}, h('th', { class: 'text-xs font-normal text-slate-500 px-1 text-left whitespace-pre', colspan: rowHeads(0).length }, cornerLabel),
            ...colHeads.map(t => h('th', { class: 'text-xs font-normal text-slate-500' }, t)));
        return { el: h('table', { class: 'w-full table-fixed border-collapse' }, h('thead', {}, head), h('tbody', {}, ...body)), sync };
    }

    const labelCell = text => h('td', { class: 'w-10 text-center text-sm text-slate-600 bg-slate-50 border' }, text);

    // ── 양식 카드 ────────────────────────────────────────────────────────────
    const field = (label, value, onInput, { cls = '', ...attrs } = {}) => h('label', { class: 'text-xs text-slate-500 ' + cls },
        label, (() => { const i = h('input', { class: INPUT + ' text-sm', value, ...attrs }); i.addEventListener('input', () => onInput(i.value.trim())); return i; })());

    function commonRow(inst) {
        const group = `phase-${++radioSeq}`;
        return h('div', { class: 'flex flex-wrap items-end gap-4' },
            h('div', { class: 'text-sm' }, '구분: ', ...PHASES.map(([val, text]) => h('label', { class: 'mr-3' },
                (() => { const r = h('input', { type: 'radio', name: group, checked: inst.phase === val }); r.addEventListener('change', () => { inst.phase = val; }); return r; })(),
                ' ' + text))),
            field('계측기기 No.', inst.gaugeNo, v => { inst.gaugeNo = v; }, { cls: 'w-48' }));
    }

    const opOf = (inst, table) => inst.unitOp?.[table?.id] || table?.unit?.op;

    function journalBody(form, inst) {
        const parts = [];
        if (form.spec.length) parts.push(h('div', { class: 'grid grid-cols-[auto_1fr_1fr] items-center gap-x-3 gap-y-1 w-96 text-sm' },
            h('span', {}), h('span', { class: 'text-xs text-slate-500 text-center' }, 'STANDARD'), h('span', { class: 'text-xs text-slate-500 text-center' }, 'LIMIT'),
            ...form.spec.flatMap(sp => [h('span', { class: 'text-xs' }, lines(sp.label)),
                field('', inst.spec[sp.id].standard, v => { inst.spec[sp.id].standard = v; }),
                field('', inst.spec[sp.id].limit, v => { inst.spec[sp.id].limit = v; })])));
        for (const table of form.tables) {
            const rows = table.rows;
            const grid = inputGrid({
                get: () => inst.tables[table.id], set: g => { inst.tables[table.id] = g; },
                rowHeads: r => (rows[r].length === 2
                    ? [...(table.split ? [labelCell(rows[r][0])] : r % (table.groupSize || 2) === 0 ? [Object.assign(labelCell(rows[r][0]), { rowSpan: table.groupSize || 2 })] : []), labelCell(rows[r][1])]
                    : [labelCell(rows[r][0])]),
                colHeads: Array.from({ length: table.cols }, (_, i) => String(i + 1)), cornerLabel: lines(table.colLabel),
            });
            // 클리어런스 표: 같은 양식에 외경(outer)·안지름(inner) 표가 있어야 자동 계산할 수 있다
            const ids = MmLogic.roleIds(form);
            const calcable = table.role === 'clearance' && ids.outer && ids.inner;
            const clearanceBtn = table.role === 'clearance' ? [h('button', {
                class: 'ml-3 px-2 py-0.5 text-xs rounded bg-amber-100 hover:bg-amber-200 border border-amber-300 disabled:opacity-40',
                disabled: !calcable,
                title: calcable
                    ? '(안지름 기준 + C/100) − (외경 기준 − C/100) 를 TB/PS 방향별로 구해 큰 값을 채웁니다. 외경·안지름 기준값이 모두 있어야 계산됩니다.'
                    : '이 양식에는 외경/안지름 표가 없어 자동 계산할 수 없습니다.',
                onclick: () => {
                    const ops = Object.fromEntries(['outer', 'inner'].map(role => [role, opOf(inst, form.tables.find(t => t.id === ids[role]))]));
                    const calc = MmLogic.calcClearance(inst.tables, inst.unitBase, ids, table.rows.length === 4, ops);   // 4행(F/A × TB/PS)이면 행마다 계산
                    inst.tables[table.id] = calc.map(row => Array.from({ length: table.cols }, (_, c) => row[c] ?? ''));
                    grid.sync();
                },
            }, '자동 계산')] : [];
            parts.push(h('div', {},
                h('div', { class: 'flex items-center gap-3 mb-1' }, h('span', { class: 'font-bold text-sm' }, '■ ' + table.title),
                    ...(table.unit ? [h('span', { class: 'text-xs text-slate-500 flex items-center gap-1' }, 'Unit : (',
                        (() => { const i = h('input', { class: INPUT + ' !w-20', value: inst.unitBase[table.id], placeholder: '기준값' }); i.addEventListener('input', () => { inst.unitBase[table.id] = i.value.trim(); }); return i; })(),
                        ') ', (() => {
                            const s = h('select', { class: 'border border-slate-300 rounded text-sm bg-white', title: '부호 선택 (인쇄·엑셀에 같이 적용)' },
                                ...['+', '-', '±'].map(op => h('option', { value: op }, op)));
                            s.value = opOf(inst, table);
                            s.addEventListener('change', () => { inst.unitOp = { ...inst.unitOp, [table.id]: s.value }; });
                            return s;
                        })(), ' C/100 mm')] : []), ...clearanceBtn),
                grid.el));
        }
        parts.push(h('label', { class: 'block text-sm font-bold' }, '■ Remarks',
            (() => { const t = h('textarea', { class: 'w-full border border-slate-300 rounded p-2 text-sm font-normal', rows: 2, maxlength: 2000 }, inst.remarks); t.addEventListener('input', () => { inst.remarks = t.value; }); return t; })()));
        return parts;
    }

    function conrodBody(form, inst) {
        const grid = inputGrid({
            get: () => inst.cells, set: g => { inst.cells = g; },
            rowHeads: r => [h('td', { class: 'w-14 p-0.5' }, (() => { const i = h('input', { class: INPUT, value: inst.rowLabels[r], maxlength: 12, title: '실린더 번호 (수정 가능)' }); i.addEventListener('input', () => { inst.rowLabels[r] = i.value.trim(); }); return i; })())],
            colHeads: form.positions.flatMap(p => form.subColumns.map(s => `${p} ${s}`)), cornerLabel: 'Cyl. no  \\  Position',
        });
        return [
            h('div', { class: 'flex flex-wrap items-end gap-4' },
                field('체결 Torque (kg-m)', inst.torque, v => { inst.torque = v; }, { cls: 'w-40' }),
                field('Original', inst.original, v => { inst.original = v; }, { cls: 'w-28' }),
                field('STD', inst.std, v => { inst.std = v; }, { cls: 'w-28' }),
                field('Limit', inst.limit, v => { inst.limit = v; }, { cls: 'w-28' })),
            grid.el,
            h('p', { class: 'text-xs text-slate-400' }, '엑셀에서 복사한 범위를 첫 칸에 붙여넣으면 한 번에 채워집니다. Enter/↑↓ 로 같은 열 위아래 이동.'),
        ];
    }

    const tabText = (inst, k) => inst.label || `장 ${k + 1}`;

    // 항목 카드 하나 = 표지 INDEX 한 줄. 같은 양식의 호기(엔진)는 이 카드 안의 탭으로 붙는다.
    //   group = 이 항목의 장들, at = 그 첫 장의 forms 인덱스, index = 표지 INDEX 번호 - 1
    //   ctx: {active(group), pick(inst), isFull(formId), addTab(index), removeTab(at), splitTab(at), applyStandard(inst), renderIndex()}
    function itemCard(form, group, at, index, ctx) {
        const inst = ctx.active(group), k = group.indexOf(inst);
        const tabBtns = group.map((g, j) => h('button', {
            class: 'px-3 py-1 text-sm rounded-t border border-b-0 ' + (g === inst ? 'bg-sky-50 font-bold border-sky-400 text-sky-800' : 'bg-slate-100 text-slate-500 hover:bg-slate-200 border-slate-200'),
            title: g === inst ? '' : '이 호기 입력으로 전환', onclick: () => ctx.pick(g),
        }, tabText(g, j)));
        const full = ctx.isFull(form.id);
        const addBtn = h('button', {
            class: 'px-2 py-1 text-sm rounded border border-dashed border-slate-400 text-slate-600 hover:bg-slate-100 disabled:opacity-40',
            disabled: full, title: full ? `같은 양식은 최대 ${MmLogic.MAX_PER_FORM}장까지 넣을 수 있습니다` : '같은 양식의 다른 호기(엔진)를 이 항목에 탭으로 붙입니다',
            onclick: () => ctx.addTab(index),
        }, '+ 호기 추가');

        const label = h('input', {
            class: INPUT + ' !w-44 !text-left', value: inst.label || '', maxlength: 20, list: 'pdmLabelSuggest',
            placeholder: '호기 구분 (예: NO.1 G/E, PORT)', title: '탭 이름, 표지 목차, MAKER/TYPE 에 표시됩니다',
        });
        label.addEventListener('input', () => { inst.label = label.value.trim(); tabBtns[k].textContent = tabText(inst, k); ctx.renderIndex(); });
        const small = (text, title, onclick, cls) => h('button', { class: 'px-2 py-0.5 text-xs rounded border ' + cls, title, onclick }, text);
        return h('section', { class: 'bg-white rounded-lg shadow p-4 space-y-2 scroll-mt-4', 'data-idx': index },
            h('h3', { class: 'font-bold' }, `${index + 1}. ${form.indexTitle}`),
            h('div', { class: 'flex flex-wrap items-end gap-1 border-b border-sky-400' }, ...tabBtns, addBtn),
            h('div', { class: 'space-y-3 pt-1' },
                h('div', { class: 'flex flex-wrap items-center gap-3' }, label,
                    ...(form.custom ? [] : [small('표준값 적용', '엔진 모델에 맞는 표준값(규격 STANDARD/LIMIT, Unit 기준값 등)을 다시 넣습니다. 입력한 측정값은 그대로 둡니다.',
                        () => ctx.applyStandard(inst), 'bg-sky-100 hover:bg-sky-200 border-sky-300')]),
                    ...(k > 0 ? [small('별도 항목으로 분리', '이 호기(와 뒤의 호기들)를 표지 INDEX 의 따로 된 줄로 뗍니다', () => ctx.splitTab(at + k), 'bg-slate-100 hover:bg-slate-200 border-slate-300')] : []),
                    ...(group.length > 1 ? [small('이 호기 삭제', '이 호기 탭만 지웁니다', () => ctx.removeTab(at + k), 'bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-700')] : [])),
                ...(standardNotes.get(inst) ? [h('p', { class: 'text-xs text-sky-700 bg-sky-50 rounded px-2 py-1' }, standardNotes.get(inst))] : []),
                commonRow(inst),
                ...(form.layout === 'conrodGrid' ? conrodBody(form, inst) : journalBody(form, inst))));
    }

    // ── 화면 ────────────────────────────────────────────────────────────────
    const INDEX_BOX = { x: 44, y: MmLogic.INDEX_TOP - 2, w: 126, h: 76 };      // 표지에서 INDEX 줄이 들어가는 영역(mm) — 로고(241mm) 위까지

    // 저장한 계측지에 표준값 DB 에 없는 기준값이 있으면 등록 요청을 제안한다 (관리자가 승인해야 DB 에 들어간다)
    const declinedRequests = new Set();       // "요청 안 함" 한 내용은 이번 실행 동안 다시 묻지 않는다
    async function offerStandardRequest(docId) {
        const r = await eel.pdm_standard_proposal(docId)();
        if (!r.success || !r.proposal) return;
        const p = r.proposal, key = JSON.stringify([p.maker, p.model, p.data]);
        if (declinedRequests.has(key)) return;
        const yes = await showChoice('표준값 등록 요청', `${p.maker} ${p.model} 의 표준값에 없는 항목입니다.\n\n${p.lines.join('\n')}\n\n관리자에게 등록을 요청할까요?`,
            [{ label: '요청', value: true, primary: true }, { label: '요청 안 함', value: false }]);
        if (yes !== true) { declinedRequests.add(key); return; }
        const sent = await eel.pdm_request_standard(docId)();
        alert(sent.success ? '등록을 요청했습니다. 관리자가 승인하면 표준값에 저장됩니다.' : sent.message);
    }

    async function render(container, docId, onBack) {
        const [res, tpl] = await Promise.all([eel.pdm_get_document(docId)(), eel.pdm_measurement_templates()()]);
        if (!res.success || !tpl.success) { container.replaceChildren(h('p', { class: 'text-red-600' }, res.message || tpl.message)); return; }
        const templates = tpl.forms, byId = Object.fromEntries(templates.map(t => [t.id, t]));
        const header = structuredClone(res.document.header);        // 편집 작업 복사본 (저장 전까지 서버와 분리)
        const bar = EditorBar.create({ doc: res.document, onBack, getHeader: () => header, maxWidthClass: 'max-w-5xl', onReload: () => render(container, docId, onBack), onSaved: () => offerStandardRequest(docId) });
        const formsEl = h('div', { class: 'space-y-4' });
        const indexEl = MmPrint.abs(MmPrint.mmStyle(INDEX_BOX.x, INDEX_BOX.y, INDEX_BOX.w, INDEX_BOX.h));

        const engineOf = () => (header.makerType || header.coverEngine || '').trim();
        const goTo = i => formsEl.children[i]?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });

        // ── 표지 INDEX: 1. 2. 3. … 줄 사이를 비우지 않고 이어 쓴다. 클릭 = 입력 카드로 이동, 우클릭 = 항목 추가/이동/삭제
        function renderIndex() {
            const texts = MmLogic.indexLines(header.forms, templates);
            const gap = MmLogic.indexSpacing(texts.length);
            indexEl.replaceChildren(...(texts.length
                ? texts.map((text, i) => h('div', {
                    class: 'absolute left-0 right-0 cursor-pointer rounded hover:bg-sky-100', 'data-index-line': i,
                    style: `top:${2 + i * gap}mm;height:${gap}mm;${MmPrint.INDEX_FONT}`,
                    title: '클릭: 이 항목 입력 카드로 이동 · 마우스 오른쪽 버튼: 항목 추가 / 위·아래 이동 / 삭제',
                    onclick: () => goTo(i), oncontextmenu: e => openMenu(e, i),
                }, text))
                : [h('div', { class: 'absolute left-0 top-2 text-slate-400 italic', style: 'font-size:11pt' }, '이 영역에서 마우스 오른쪽 버튼 → 계측 항목 추가')]));
        }

        const isFull = formId => MmLogic.countOf(header.forms, formId) >= MmLogic.MAX_PER_FORM;
        const fullTitle = `같은 양식은 최대 ${MmLogic.MAX_PER_FORM}장까지 넣을 수 있습니다`;
        const shown = new Set();        // 항목마다 지금 보이는 호기 탭 (비어 있으면 첫 호기)
        const activeOf = group => group.find(g => shown.has(g)) || group[0];
        function showOnly(inst) {       // inst 가 속한 항목에서 이 호기만 보이게 (다른 항목의 선택은 그대로)
            const at = header.forms.indexOf(inst), { start, end } = MmLogic.itemsOf(header.forms).find(it => at >= it.start && at < it.end);
            header.forms.slice(start, end).forEach(g => shown.delete(g));
            shown.add(inst);
        }

        function openMenu(e, i) {       // i = 눌린 INDEX 줄(항목 번호 - 1). 영역의 빈 곳이면 -1 → 맨 끝에 추가
            e.preventDefault(); e.stopPropagation();
            const count = MmLogic.itemsOf(header.forms).length;
            const add = {
                label: i < 0 ? '계측 항목 추가' : '계측 항목 추가 (이 항목 아래)',
                children: templates.map(t => ({ label: t.label, disabled: isFull(t.id), title: isFull(t.id) ? fullTitle : '', onClick: () => addForm(t, i) })),
            };
            const formId = i < 0 ? '' : header.forms[MmLogic.itemsOf(header.forms)[i].start].formId;
            showContextMenu(e.clientX, e.clientY, i < 0 ? [add] : [add,
                { label: '호기 탭 추가 (같은 양식)', disabled: isFull(formId), title: isFull(formId) ? fullTitle : '', onClick: () => addTab(i) },
                { separator: true },
                { label: '위로 이동', disabled: i === 0, onClick: () => { header.forms = MmLogic.moveItem(header.forms, i, -1); renderAll(); } },
                { label: '아래로 이동', disabled: i === count - 1, onClick: () => { header.forms = MmLogic.moveItem(header.forms, i, 1); renderAll(); } },
                { label: '아래 항목과 묶기 (같은 양식)', disabled: !MmLogic.canMergeNext(header.forms, i), title: '바로 아래 항목이 같은 양식일 때, 그 장들을 이 항목의 호기 탭으로 합칩니다', onClick: () => { header.forms = MmLogic.mergeNext(header.forms, i); renderAll(); } },
                { separator: true }, { label: '이 항목 삭제', onClick: () => removeItem(i) }]);
        }

        // i = 이 항목 아래에 새 항목을 넣는다 (-1 이면 맨 끝). 서버가 기본 입력 구조 + 엔진 표준값을 만들어 준다
        async function addForm(form, i) {
            const r = await eel.pdm_new_measurement_form(form.id, '', engineOf())();
            if (!r.success) { alert(r.message); return; }
            header.forms = MmLogic.addItem(header.forms, i, r.form);
            const item = i < 0 ? MmLogic.itemsOf(header.forms).length - 1 : i + 1;
            if (engineOf()) standardNotes.set(header.forms[MmLogic.itemsOf(header.forms)[item].start], standardMessage(r.matched, r.notes, engineOf()));      // 엔진 정보가 없으면 조용히 빈 양식
            renderAll();
            goTo(item);
        }

        // i 번째 항목에 같은 양식의 호기 탭을 하나 더 붙인다 (라벨은 마지막 호기 번호 + 1 로 추천)
        async function addTab(i) {
            const { start, end } = MmLogic.itemsOf(header.forms)[i];
            const last = header.forms[end - 1];
            const r = await eel.pdm_new_measurement_form(last.formId, MmLogic.nextLabel(last.label), engineOf())();
            if (!r.success) { alert(r.message); return; }
            header.forms = MmLogic.addTab(header.forms, i, MmLogic.copyStandards(header.forms[start], r.form));
            const inst = header.forms[end];
            standardNotes.set(inst, '1번 탭의 기준값을 가져왔습니다.');
            showOnly(inst);
            renderAll();
            goTo(i);
        }

        async function removeItem(i) {
            const { start, end } = MmLogic.itemsOf(header.forms)[i], group = header.forms.slice(start, end);
            const name = `${i + 1}. ${byId[group[0].formId].indexTitle}`;
            if (group.some(hasData) && await showChoice('항목 삭제', `${name}${group.length > 1 ? ` (호기 ${group.length}개)` : ''} 에 입력한 값이 사라집니다. 삭제할까요?`,
                [{ label: '삭제', value: true, primary: true }, { label: '취소', value: false }]) !== true) return;
            header.forms = MmLogic.removeItem(header.forms, i);
            renderAll();
        }

        async function removeTab(at) {
            const inst = header.forms[at];
            if (hasData(inst) && await showChoice('호기 삭제', `${inst.label || '이 호기'} 에 입력한 값이 사라집니다. 삭제할까요?`,
                [{ label: '삭제', value: true, primary: true }, { label: '취소', value: false }]) !== true) return;
            header.forms = MmLogic.removeTab(header.forms, at);
            renderAll();
        }

        // 이미 있는 장에 표준값을 다시 넣는다 (규격/기준값/콘로드 값만 — 측정값은 그대로)
        async function applyStandard(inst) {
            const engine = engineOf();
            const r = await eel.pdm_apply_standard(inst.formId, engine)();
            if (!r.success) { standardNotes.set(inst, r.message); renderForms(); return; }
            if (r.patch) {
                for (const [sid, vals] of Object.entries(r.patch.spec)) Object.assign(inst.spec[sid], vals);
                Object.assign(inst.unitBase, r.patch.unitBase);
                for (const f of STANDARD_FIELDS) if (f in r.patch) inst[f] = r.patch[f];
            }
            standardNotes.set(inst, standardMessage(r.matched, r.patch ? r.patch.notes : [], engine));
            renderForms();
        }

        const ctx = {
            active: activeOf, isFull, addTab, removeTab, applyStandard, renderIndex,
            pick: inst => { showOnly(inst); renderForms(); },
            splitTab: at => { header.forms = MmLogic.splitTab(header.forms, at); renderAll(); },
        };
        function renderForms() {
            const items = MmLogic.itemsOf(header.forms);
            formsEl.replaceChildren(...(items.length
                ? items.map(({ start, end }, n) => itemCard(byId[header.forms[start].formId], header.forms.slice(start, end), start, n, ctx))
                : [h('p', { class: 'text-sm text-slate-500 text-center py-8' }, '위 표지의 INDEX 에서 마우스 오른쪽 버튼을 눌러 계측 항목을 추가하세요.')]));
        }
        const renderAll = () => { renderIndex(); renderForms(); };

        // ── 표지 그림: 인쇄 모양 그대로(MmPrint.coverStatic) + 엔진/선박명 입력 + INDEX
        const coverInput = (key, style, placeholder) => {
            const input = h('input', { class: 'bg-transparent hover:bg-white/70 focus:bg-white outline-none text-center font-bold', value: header[key] || '', maxlength: 100, placeholder,
                style: `border:1px dashed #94a3b8;font-family:${MmPrint.SERIF};${style}` });
            input.addEventListener('input', () => { header[key] = input.value.trim(); });
            return input;
        };
        const paper = h('div', { class: 'relative bg-white shadow mx-auto', style: `width:210mm;height:297mm;overflow:hidden;color:#000;font-family:${MmPrint.SERIF}` },
            ...MmPrint.coverStatic(PDM_LAYOUT),
            MmPrint.abs(`${MmPrint.mmStyle(45.3, 93.5, 119.5, 11)}`, coverInput('coverEngine', 'width:100%;height:100%;font-size:18pt', '엔진 (예: No.1,2,3 Generator engine)')),
            MmPrint.abs(`${MmPrint.mmStyle(45.3, 106.5, 119.5, 15)}display:flex;align-items:center;justify-content:center;gap:2mm;font-size:26pt;font-family:'Batang','바탕',${MmPrint.SERIF}`,
                '"', coverInput('coverShip', 'width:90mm;height:100%;font-size:26pt', '선박명'), '"'),
            indexEl);
        paper.addEventListener('contextmenu', e => { if (e.target.closest('[data-index-line]')) return; if (indexEl.contains(e.target)) openMenu(e, -1); });

        const headerGrid = h('div', { class: 'grid grid-cols-3 gap-3' }, ...HEADER_FIELDS.map(([label, key, type]) =>
            field(label, header[key] || '', v => { header[key] = v; }, type ? { type } : {})));

        container.replaceChildren(bar.el, h('div', { class: 'max-w-5xl mx-auto space-y-4' },
            h('div', { class: 'bg-white rounded-lg shadow p-4 space-y-3' },
                h('h2', { class: 'font-bold' }, '계측지 공통 정보 (작업현황에서 자동 입력)'), headerGrid),
            h('div', { class: 'bg-slate-200 rounded-lg shadow p-4 space-y-2' },
                h('h2', { class: 'font-bold' }, '표지 (인쇄되는 모양 그대로)'),
                h('p', { class: 'text-xs text-slate-600' }, '점선 칸은 바로 고칠 수 있습니다. INDEX 줄 위에서 마우스 오른쪽 버튼 → 계측 항목 추가 · 위/아래 이동 · 삭제. 줄을 클릭하면 그 항목의 입력 카드로 이동합니다. 같은 엔진이 여러 대(1·2·3호기)면 줄 하나를 두고 우클릭 → 호기 탭 추가 (또는 카드 위의 [+ 호기 추가])를 쓰세요. INDEX 에는 한 줄로 합쳐서 표시됩니다.'),
                h('div', { class: 'overflow-x-auto' }, paper)),
            formsEl,
            h('datalist', { id: 'pdmLabelSuggest' }, ...LABEL_SUGGESTIONS.map(v => h('option', { value: v })))));
        renderAll();
    }

    return { render };
})();
