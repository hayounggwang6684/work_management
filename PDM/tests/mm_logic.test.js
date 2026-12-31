// 계측지 순수 로직 테스트 — node --test PDM/tests/mm_logic.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../web/mm_logic.js');

const blank = (r, c) => Array.from({ length: r }, () => Array(c).fill(''));

test('parseNum: 부호/소수/쉼표/공백, 비어 있거나 숫자가 아니면 null', () => {
    assert.equal(L.parseNum('2'), 2);
    assert.equal(L.parseNum(' -1 '), -1);
    assert.equal(L.parseNum('0,5'), 0.5);
    assert.equal(L.parseNum(''), null);
    assert.equal(L.parseNum('abc'), null);
});

test('calcClearance: (안지름 기준 + c/100) − (외경 기준 − c/100), TB/PS 중 큰 값', () => {
    const out = blank(4, 8), inner = blank(4, 8);
    // 1번 열 F: 외경 TB=2, PS=3 → 89.91-0.02=89.89 / 89.88 ; 안지름 기준 90.00, TB=5, PS=4 → 90.05 / 90.04
    out[0][0] = '2'; out[1][0] = '3'; inner[0][0] = '5'; inner[1][0] = '4';
    const r = L.calcClearance({ outDia: out, innerDia: inner }, { outDia: '89.91', innerDia: '90.00' });
    // TB: 90.05-89.89=0.16, PS: 90.04-89.88=0.16 → 0.16
    assert.equal(r[0][0], '0.16');
    assert.equal(r[0][1], '');            // 값이 없는 열은 빈칸
    assert.equal(r[1][0], '');            // A 행은 입력이 없으면 빈칸
});

test('calcClearance: 한 방향만 있어도 계산, 큰 쪽 선택', () => {
    const out = blank(4, 8), inner = blank(4, 8);
    out[2][3] = '1'; inner[2][3] = '10';          // A, TB
    out[3][3] = '1'; inner[3][3] = '20';          // A, PS (더 큼)
    const r = L.calcClearance({ outDia: out, innerDia: inner }, { outDia: '100', innerDia: '100' });
    assert.equal(r[1][3], '0.21');                // (100+0.20) − (100−0.01) = 0.21
});

test('calcClearance: 기준값이 비었거나 숫자가 아니면 전부 빈칸', () => {
    const out = blank(4, 8), inner = blank(4, 8);
    out[0][0] = '2'; inner[0][0] = '5';
    const r = L.calcClearance({ outDia: out, innerDia: inner }, { outDia: '89.91', innerDia: '' });
    assert.deepEqual(r, blank(2, 8));
});

test('applyPaste: 엑셀(TSV) 붙여넣기 — 시작 칸부터 채우고 범위를 넘으면 버림', () => {
    const g = blank(3, 3);
    const out = L.applyPaste(g, 1, 1, '1\t2\t3\n4\t5\t6\n7\t8\t9\n');
    assert.deepEqual(out, [['', '', ''], ['', '1', '2'], ['', '4', '5']]);
    assert.deepEqual(g, blank(3, 3));              // 원본은 변경하지 않음 (불변)
});

test('applyPaste: 한 칸 값, 끝의 빈 줄/CRLF, 앞뒤 공백', () => {
    assert.deepEqual(L.applyPaste(blank(2, 2), 0, 0, ' 7 \r\n'), [['7', ''], ['', '']]);
});

test('indexLines: 양식 순서대로 번호를 붙이고, 장 구분 라벨이 있으면 (라벨) 표기', () => {
    const forms = [{ formId: 'crankpin', label: '1호기' }, { formId: 'crankpin', label: '2호기' }, { formId: 'conrod', label: '' }];
    const tpl = [{ id: 'crankpin', indexTitle: 'RECORD OF CRANK PIN BEARING' }, { id: 'conrod', indexTitle: 'RECORD OF CON ROD BIG END HOUSING' }];
    assert.deepEqual(L.indexLines(forms, tpl), [
        '1. RECORD OF CRANK PIN BEARING(1호기)', '2. RECORD OF CRANK PIN BEARING(2호기)', '3. RECORD OF CON ROD BIG END HOUSING']);
});

test('makerTypeFor: 엔진 모델 + 구분', () => {
    assert.equal(L.makerTypeFor({ makerType: 'M/E FUSSO 91A' }, 'PORT'), 'M/E FUSSO 91A PORT');
    assert.equal(L.makerTypeFor({ makerType: '' }, 'PORT'), 'PORT');
});

test('formatUnit: 기준값 표기 ( 기준 ) ± C/100 mm', () => {
    assert.equal(L.formatUnit('89.91', '-'), 'Unit : ( 89.91 ) - C/100 mm');
    assert.equal(L.formatUnit('', '+'), 'Unit : (          ) + C/100 mm');
});

test('calcClearance: 사용자 정의 표 id(t1/t2)도 ids 로 지정해 계산', () => {
    const t1 = blank(4, 6), t2 = blank(4, 6);
    t1[0][0] = '2'; t2[0][0] = '5';
    const r = L.calcClearance({ t1, t2 }, { t1: '89.91', t2: '90.00' }, { outer: 't1', inner: 't2' });
    assert.equal(r[0][0], '0.16');
    assert.equal(r[0].length, 6);
});

test('roleIds: 양식 정의에서 역할별 표 id', () => {
    const form = { tables: [{ id: 'outDia', role: 'outer' }, { id: 'innerDia', role: 'inner' }, { id: 'clearance', role: 'clearance' }] };
    assert.deepEqual(L.roleIds(form), { outer: 'outDia', inner: 'innerDia', clearance: 'clearance' });
    assert.deepEqual(L.roleIds({ tables: [{ id: 't1', role: 'plain' }] }), { outer: undefined, inner: undefined, clearance: undefined });
});

const inst = (formId, label = '') => ({ formId, label });
const labels = forms => forms.map(f => f.label);

test('countOf: 양식별 장 수', () => {
    assert.equal(L.countOf([inst('crankpin'), inst('crankpin'), inst('conrod')], 'crankpin'), 2);
    assert.equal(L.countOf([], 'crankpin'), 0);
});

// join:true = 앞 장의 호기 탭. 장 배열은 평평하고, 항목(INDEX 한 줄) = 첫 장 + 이어지는 join 장들
const tab = (formId, label = '') => ({ formId, label, join: true });

test('itemsOf: join 장은 같은 양식의 앞 장에만 붙는다 (예전 문서·다른 양식이면 별도 항목)', () => {
    assert.deepEqual(L.itemsOf([inst('a'), tab('a'), tab('a'), inst('b'), tab('a')]), [{ start: 0, end: 3 }, { start: 3, end: 4 }, { start: 4, end: 5 }]);
    assert.deepEqual(L.itemsOf([inst('a'), inst('a')]), [{ start: 0, end: 1 }, { start: 1, end: 2 }]);      // join 없음 = 예전 문서
    assert.deepEqual(L.itemsOf([tab('a')]), [{ start: 0, end: 1 }]);          // 맨 앞의 join 은 무시
    assert.deepEqual(L.itemsOf([]), []);
});

test('mergeLabels: 번호만 다르면 NO.1,2,3 G/E, 아니면 쉼표로 이어 붙인다', () => {
    assert.equal(L.mergeLabels(['NO.1 G/E', 'NO.2 G/E', 'NO.3 G/E']), 'NO.1,2,3 G/E');
    assert.equal(L.mergeLabels(['1호기', '2호기']), '1,2호기');
    assert.equal(L.mergeLabels(['PORT', 'STBD']), 'PORT, STBD');
    assert.equal(L.mergeLabels(['NO.1 G/E', 'PORT']), 'NO.1 G/E, PORT');
    assert.equal(L.mergeLabels(['NO.10 G/E', 'NO.11 G/E']), 'NO.10,11 G/E');
    assert.equal(L.mergeLabels(['', 'NO.2 G/E']), 'NO.2 G/E');            // 빈 라벨은 건너뜀
    assert.equal(L.mergeLabels(['', '']), '');
});

test('nextLabel: 마지막 호기 번호 + 1, 번호가 없으면 빈칸', () => {
    assert.equal(L.nextLabel('NO.2 G/E'), 'NO.3 G/E');
    assert.equal(L.nextLabel('9호기'), '10호기');
    assert.equal(L.nextLabel('PORT'), '');
    assert.equal(L.nextLabel(''), '');
});

test('indexLines: 한 항목의 호기 탭은 INDEX 한 줄로 합쳐 표기한다', () => {
    const tpl = [{ id: 'crankpin', indexTitle: 'RECORD OF CRANK PIN BEARING' }, { id: 'conrod', indexTitle: 'RECORD OF CON ROD BIG END HOUSING' }];
    const forms = [inst('crankpin', 'NO.1 G/E'), tab('crankpin', 'NO.2 G/E'), tab('crankpin', 'NO.3 G/E'), inst('conrod', 'NO.1 G/E')];
    assert.deepEqual(L.indexLines(forms, tpl), ['1. RECORD OF CRANK PIN BEARING(NO.1,2,3 G/E)', '2. RECORD OF CON ROD BIG END HOUSING(NO.1 G/E)']);
});

test('addItem / addTab: 새 항목은 이 항목 아래(-1 이면 맨 끝), 호기 탭은 항목의 끝에 join 으로 붙는다', () => {
    const base = [inst('a', '1'), tab('a', '2'), inst('b', '3')];
    const withItem = L.addItem(base, 0, inst('x', 'N'));
    assert.deepEqual(labels(withItem), ['1', '2', 'N', '3']);
    assert.equal(withItem[2].join, false);
    assert.deepEqual(labels(L.addItem(base, -1, inst('x', 'N'))), ['1', '2', '3', 'N']);
    const withTab = L.addTab(base, 0, inst('a', '9'));
    assert.deepEqual(labels(withTab), ['1', '2', '9', '3']);
    assert.equal(withTab[2].join, true);
    assert.equal(base.length, 3);                                           // 원본 불변
});

test('removeItem: 항목의 모든 호기를 함께 지운다', () => {
    const base = [inst('a', '1'), tab('a', '2'), inst('b', '3')];
    assert.deepEqual(labels(L.removeItem(base, 0)), ['3']);
    assert.deepEqual(labels(L.removeItem(base, 1)), ['1', '2']);
});

test('removeTab: 첫 호기를 지우면 다음 호기가 첫 장이 되고, 앞 항목에 딸려 들어가지 않는다', () => {
    const base = [inst('a', '1'), inst('a', '2'), tab('a', '3')];           // 항목 [1] [2,3]
    const out = L.removeTab(base, 1);                                       // 2 삭제 → 3 은 [2,3] 의 첫 장이어야 함
    assert.deepEqual(labels(out), ['1', '3']);
    assert.deepEqual(L.itemsOf(out).length, 2);                             // 1 과 3 은 별도 항목 그대로
    assert.deepEqual(labels(L.removeTab([inst('a', '1'), tab('a', '2')], 1)), ['1']);      // 탭만 지움
});

test('splitTab / mergeNext / canMergeNext: 탭 분리와 같은 양식 항목 묶기', () => {
    const grouped = [inst('a', '1'), tab('a', '2'), tab('a', '3')];
    const split = L.splitTab(grouped, 1);
    assert.deepEqual(L.itemsOf(split), [{ start: 0, end: 1 }, { start: 1, end: 3 }]);      // 뒤의 탭은 따라간다
    assert.equal(L.splitTab(grouped, 0), grouped);                                          // 첫 장은 그대로
    const separate = [inst('a', '1'), inst('a', '2'), inst('b', '3')];
    assert.equal(L.canMergeNext(separate, 0), true);
    assert.equal(L.canMergeNext(separate, 1), false);                       // 다음 항목이 다른 양식
    assert.equal(L.canMergeNext(separate, 2), false);                       // 마지막 항목
    assert.deepEqual(L.itemsOf(L.mergeNext(separate, 0)), [{ start: 0, end: 2 }, { start: 2, end: 3 }]);
    assert.equal(L.mergeNext(separate, 1), separate);
});

test('moveItem: 항목째 위/아래로 이동 (호기 탭은 함께), 범위를 벗어나면 그대로', () => {
    const base = [inst('a', '1'), tab('a', '2'), inst('b', '3'), inst('c', '4')];
    assert.deepEqual(labels(L.moveItem(base, 1, -1)), ['3', '1', '2', '4']);
    assert.deepEqual(labels(L.moveItem(base, 0, 1)), ['3', '1', '2', '4']);
    assert.deepEqual(labels(L.moveItem(base, 0, -1)), ['1', '2', '3', '4']);
    assert.deepEqual(labels(L.moveItem(base, 2, 1)), ['1', '2', '3', '4']);
    assert.deepEqual(labels(base), ['1', '2', '3', '4']);                    // 원본 불변
    const same = L.moveItem([inst('a', '1'), inst('a', '2')], 0, 1);        // 같은 양식끼리 옮겨도 합쳐지지 않는다
    assert.equal(L.itemsOf(same).length, 2);
});

test('indexSpacing: 9줄까지는 원본 간격(7.97mm), 많아지면 로고 위 75mm 안에 다 들어가게 줄인다', () => {
    assert.equal(L.indexSpacing(0), 7.97);
    assert.equal(L.indexSpacing(9), 7.97);
    assert.equal(L.indexSpacing(10), 7.5);
    assert.equal(L.indexSpacing(11), 6.81);
    for (const n of [10, 11, 12, 20]) assert.ok(L.INDEX_TOP + L.indexSpacing(n) * n <= 238, `n=${n}`);
});

test('calcClearance perRow: 클리어런스 표가 4행(F/A × TB/PS)이면 행마다 계산한다', () => {
    const out = blank(4, 3), inner = blank(4, 3);
    out[0][0] = '2'; inner[0][0] = '5';          // F TB: (90.00+0.05) − (89.91−0.02) = 0.16
    out[3][2] = '1'; inner[3][2] = '10';         // A PS: (90.00+0.10) − (89.91−0.01) = 0.20
    out[1][1] = '4';                             // 안지름이 비어 있으면 그 칸만 빈칸
    const r = L.calcClearance({ outDia: out, innerDia: inner }, { outDia: '89.91', innerDia: '90.00' }, undefined, true);
    assert.equal(r.length, 4);
    assert.equal(r[0][0], '0.16');
    assert.equal(r[3][2], '0.20');
    assert.equal(r[1][1], '');
});

test('calcClearance perRow: 기준값이 없으면 4행 모두 빈칸', () => {
    const out = blank(4, 3), inner = blank(4, 3);
    out[0][0] = '2'; inner[0][0] = '5';
    assert.deepEqual(L.calcClearance({ outDia: out, innerDia: inner }, { outDia: '', innerDia: '90' }, undefined, true), blank(4, 3));
});

test('새 호기 탭: 1번 탭의 기준값만 가져오고 측정값은 비운다', () => {
    const from = { spec: { p: { standard: '96.95', limit: '' } }, unitBase: { outDia: '96.95', innerDia: '' }, unitOp: { outDia: '±' }, tables: { outDia: [['1']] } };
    const to = { label: 'NO.2', spec: { p: { standard: '', limit: '0.05' } }, unitBase: { outDia: '', innerDia: '103' }, tables: { outDia: [['']] } };
    const out = L.copyStandards(from, to);
    assert.deepEqual(out.spec, { p: { standard: '96.95', limit: '0.05' } });
    assert.deepEqual(out.unitBase, { outDia: '96.95', innerDia: '103' });
    assert.deepEqual(out.unitOp, { outDia: '±' });
    assert.deepEqual(out.tables, { outDia: [['']] });
});
