// 계측지 순수 로직 (DOM 없음 — node 로 테스트: node --test PDM/tests/mm_logic.test.js)
const MmLogic = (() => {
    // 숫자 문자열 → number. 비었거나 숫자가 아니면 null (쉼표 소수점 허용)
    function parseNum(s) {
        const t = String(s ?? '').trim().replace(',', '.');
        if (t === '') return null;
        const n = Number(t);
        return Number.isFinite(n) ? n : null;
    }

    // 표 행 순서: [F TB, F PS, A TB, A PS]. 실제 치수 = 기준 ∓ C/100  (외경: 기준 − C/100, 안지름: 기준 + C/100)
    // 클리어런스 = 안지름 − 외경.
    //   perRow=false(기본): 반환 [[F 열별 값], [A 열별 값]] — TB/PS 방향별로 구해 그 중 큰 값 (가정 — 규칙이 다르면 이 함수만 고치면 된다)
    //   perRow=true      : 클리어런스 표가 외경/안지름 표와 같은 행 구성(F/A × TB/PS)일 때 — 행마다 그대로 계산
    // 문자열(계산 불가는 ''). ids: 외경/안지름 표의 id (양식 정의의 role 이 outer/inner 인 표). 내장 양식은 outDia/innerDia.
    // ops: 화면에서 고른 부호 {outer, inner} — '-' 는 기준 − C/100, '+' 와 '±'(값에 부호를 같이 적음)는 기준 + C/100
    function calcClearance(tables, unitBase, ids = { outer: 'outDia', inner: 'innerDia' }, perRow = false, ops = {}) {
        const outSign = (ops.outer || '-') === '-' ? -1 : 1, innerSign = (ops.inner || '+') === '-' ? -1 : 1;
        const out = tables[ids.outer], inner = tables[ids.inner];
        const outBase = parseNum(unitBase[ids.outer]), innerBase = parseNum(unitBase[ids.inner]);
        const cols = out[0].length;
        const one = (r, c) => {
            const o = parseNum(out[r][c]), i = parseNum(inner[r][c]);
            return o === null || i === null ? null : (innerBase + innerSign * i / 100) - (outBase + outSign * o / 100);
        };
        const blank = () => Array(cols).fill('');
        if (outBase === null || innerBase === null) return perRow ? out.map(blank) : [blank(), blank()];
        if (perRow) return out.map((_, r) => Array.from({ length: cols }, (_, c) => { const v = one(r, c); return v === null ? '' : v.toFixed(2); }));
        const result = [blank(), blank()];
        [[0, 1], [2, 3]].forEach((rows, g) => {
            for (let c = 0; c < cols; c++) {
                const values = rows.map(r => one(r, c)).filter(v => v !== null);
                if (values.length) result[g][c] = Math.max(...values).toFixed(2);
            }
        });
        return result;
    }

    // 양식 정의에서 역할별 표 id 찾기 → {outer, inner, clearance} (없으면 undefined)
    const roleIds = form => Object.fromEntries(['outer', 'inner', 'clearance'].map(role => [role, (form.tables || []).find(t => t.role === role)?.id]));

    // 엑셀에서 복사한 탭/줄바꿈 텍스트를 (r0,c0) 부터 채운 새 격자. 범위를 넘는 값은 버리고 원본은 바꾸지 않는다.
    function applyPaste(grid, r0, c0, text) {
        const lines = String(text).replace(/\r/g, '').replace(/\n+$/, '').split('\n');
        const out = grid.map(row => row.slice());
        lines.forEach((line, i) => line.split('\t').forEach((cell, j) => {
            if (out[r0 + i] && c0 + j < out[r0 + i].length) out[r0 + i][c0 + j] = cell.trim();
        }));
        return out;
    }

    // ── 항목(INDEX 한 줄) = 첫 장 + 그 뒤에 join 으로 붙은 같은 양식의 장들(1호기·2호기·3호기 탭) ──
    // forms 배열은 그대로 평평하다(장마다 인쇄 1쪽). join 은 "앞 장의 탭이다"라는 표시일 뿐이라 예전 문서는 전부 별도 항목으로 열린다.
    // 서버 PDM/backend/measurement.py 의 item_groups / merge_labels 와 같은 규칙 — 고치면 같이 고칠 것.
    const isTab = (forms, i) => i > 0 && !!forms[i].join && forms[i - 1].formId === forms[i].formId;
    function itemsOf(forms) {      // [{start, end}] (end 는 포함하지 않는 끝)
        const items = [];
        forms.forEach((_, i) => { if (isTab(forms, i)) items[items.length - 1].end = i + 1; else items.push({ start: i, end: i + 1 }); });
        return items;
    }

    // 장 구분 라벨들을 한 줄로: 번호만 다르면 "NO.1,2,3 G/E", 그 밖에는 "PORT, STBD"
    function mergeLabels(labels) {
        const ls = labels.filter(Boolean);
        if (ls.length < 2) return ls[0] || '';
        const parts = ls.map(l => /^(.*?)(\d+)(\D*)$/.exec(l));
        if (parts.every(p => p && p[1] === parts[0][1] && p[3] === parts[0][3])) return parts[0][1] + parts.map(p => p[2]).join(',') + parts[0][3];
        return ls.join(', ');
    }
    // 새 호기 탭의 라벨 추천: 마지막 라벨의 번호 +1 ("NO.2 G/E" → "NO.3 G/E"), 번호가 없으면 빈칸
    const nextLabel = label => (/\d/.test(label || '') ? String(label).replace(/(\d+)(\D*)$/, (_, d, rest) => (Number(d) + 1) + rest) : '');

    // 표지 INDEX 줄: "1. RECORD OF CRANK PIN BEARING(NO.1,2,3 G/E)" — 장 구분 라벨이 없으면 괄호 생략
    function indexLines(forms, templates) {
        const byId = Object.fromEntries(templates.map(t => [t.id, t]));
        return itemsOf(forms).map(({ start, end }, n) => {
            const label = mergeLabels(forms.slice(start, end).map(f => f.label));
            return `${n + 1}. ${byId[forms[start].formId].indexTitle}${label ? `(${label})` : ''}`;
        });
    }

    // 표지 INDEX 줄 간격(mm). 9줄까지는 원본 양식 간격 그대로, 그보다 많으면 로고 위(약 75mm 구간)에 다 들어가게 줄인다.
    const INDEX_TOP = 163, INDEX_ROOM = 75;
    const indexSpacing = n => (n <= 9 ? 7.97 : Math.floor(INDEX_ROOM / n * 100) / 100);      // 내림 — 반올림하면 영역을 살짝 넘는다

    // 표지 INDEX 에서 항목을 직접 넣고 빼고 옮기는 순수 함수들 (모두 새 배열 반환, 원본 불변)
    const MAX_PER_FORM = 6;      // 같은 양식을 넣을 수 있는 최대 장 수 — 서버 measurement.MAX_PER_FORM 과 같게
    const countOf = (forms, formId) => forms.filter(f => f.formId === formId).length;
    const insertAt = (forms, at, inst) => [...forms.slice(0, at), inst, ...forms.slice(at)];
    const addItem = (forms, item, inst) => insertAt(forms, item < 0 ? forms.length : itemsOf(forms)[item].end, { ...inst, join: false });      // 새 항목 (item 번째 항목 아래, -1 이면 맨 끝)
    const addTab = (forms, item, inst) => insertAt(forms, itemsOf(forms)[item].end, { ...inst, join: true });                                   // item 항목에 호기 탭 추가
    const removeItem = (forms, item) => { const { start, end } = itemsOf(forms)[item]; return forms.filter((_, i) => i < start || i >= end); };
    function removeTab(forms, at) {                // 장 하나 삭제. 항목의 첫 장을 지우면 다음 탭이 첫 장이 되고, 앞 항목에 딸려 들어가지 않게 join 을 푼다
        const wasFirst = !isTab(forms, at), nextIsTab = at + 1 < forms.length && isTab(forms, at + 1);
        const out = forms.filter((_, i) => i !== at);
        if (wasFirst && nextIsTab) out[at] = { ...out[at], join: false };
        return out;
    }
    const splitTab = (forms, at) => (isTab(forms, at) ? forms.map((f, i) => (i === at ? { ...f, join: false } : f)) : forms);       // 탭을 앞 항목에서 떼어 별도 항목으로 (뒤 탭들은 따라간다)
    function canMergeNext(forms, item) {
        const items = itemsOf(forms);
        return item + 1 < items.length && forms[items[item].start].formId === forms[items[item + 1].start].formId;
    }
    const mergeNext = (forms, item) => {           // 다음 항목(같은 양식)을 이 항목의 탭으로 합친다. 장 수는 그대로
        if (!canMergeNext(forms, item)) return forms;
        const at = itemsOf(forms)[item + 1].start;
        return forms.map((f, i) => (i === at ? { ...f, join: true } : f));
    };
    function moveItem(forms, item, delta) {        // 항목째 위(-1)/아래(+1)로. 범위를 벗어나면 그대로
        const items = itemsOf(forms), to = item + delta;
        if (to < 0 || to >= items.length || item < 0 || item >= items.length) return forms;
        const blocks = items.map(({ start, end }) => forms.slice(start, end));
        [blocks[item], blocks[to]] = [blocks[to], blocks[item]];
        return blocks.flat();
    }

    const makerTypeFor = (header, label) => [header.makerType, label].filter(Boolean).join(' ');

    // 새 호기 탭에 1번 탭의 기준값(STANDARD/LIMIT, Unit 기준값·부호, 콘로드 Original 등)을 옮긴 새 장. 측정값은 옮기지 않고, 1번 탭의 빈 칸은 덮지 않는다.
    function copyStandards(from, to) {
        const filled = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== ''));
        const out = { ...to };
        for (const f of ['original', 'std', 'limit', 'torque']) if (from[f]) out[f] = from[f];
        if (to.spec) out.spec = Object.fromEntries(Object.entries(to.spec).map(([id, v]) => [id, { ...v, ...filled(from.spec?.[id]) }]));
        if (to.unitBase) out.unitBase = { ...to.unitBase, ...filled(from.unitBase) };
        if (from.unitOp) out.unitOp = { ...from.unitOp };
        return out;
    }

    // "Unit : ( 89.91 ) - C/100 mm" (기준값이 비면 직접 쓸 빈칸)
    const formatUnit = (base, op) => `Unit : ( ${base || '        '} ) ${op} C/100 mm`;

    return {
        parseNum, calcClearance, roleIds, applyPaste, indexLines, INDEX_TOP, indexSpacing, MAX_PER_FORM, countOf,
        isTab, itemsOf, mergeLabels, nextLabel, addItem, addTab, removeItem, removeTab, splitTab, canMergeNext, mergeNext, moveItem,
        makerTypeFor, formatUnit, copyStandards,
    };
})();

if (typeof module !== 'undefined') module.exports = MmLogic;
