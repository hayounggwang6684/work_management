"""계측지 항목 정의 / 입력 정규화 / 헤더 구성 테스트"""
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

import pytest

from PDM.backend import measurement as M

INFO = {'contractNumber': 'SH-2026-179-T', 'company': '선진엔텍', 'shipName': '선진호',
        'engineModel': 'M/E FUSSO 91A', 'location': '부산', 'startDate': '2026-09-10', 'endDate': '2026-09-16'}


def test_templates_define_the_forms_without_fixed_sides():
    forms = M.load_templates()
    assert [f['id'] for f in forms] == ['crankpin', 'mainjournal', 'conrod', 'linerpiston', 'pistonpin', 'camshaft', 'cylblock']
    assert all('sides' not in f for f in forms)           # PORT/STBD 고정 구분은 없다 — 장 수와 라벨을 사용자가 정한다


def test_new_forms_have_the_shape_of_the_new_excel_forms():
    liner, pin, cam = (M.default_instance(i) for i in ('linerpiston', 'pistonpin', 'camshaft'))
    assert set(liner['spec']) == {'liner', 'piston'} and [len(liner['tables'][t]) for t in ('linerDia', 'pistonDia')] == [6, 6]
    assert all(len(r) == 12 for rows in liner['tables'].values() for r in rows)
    assert pin['spec'] == {} and [len(pin['tables'][t]) for t in ('pinDia', 'bossBush')] == [8, 8]
    assert [len(cam['tables'][t]) for t in ('innerDia', 'outDia', 'clearance')] == [4, 4, 4]
    assert all(len(r) == 11 for rows in cam['tables'].values() for r in rows)
    assert pin['unitBase'] == {'pinDia': '', 'bossBush': ''}


def test_new_forms_survive_normalization_and_resize_to_the_definition():
    header = {'forms': [{**M.default_instance(i), 'tables': {}} for i in ('linerpiston', 'pistonpin', 'camshaft')]}
    forms = M.normalize_header(header)['forms']
    assert [len(f['tables']) for f in forms] == [2, 2, 3]
    assert all(len(r) == 12 for r in forms[0]['tables']['linerDia'])


def test_default_journal_instance_matches_template_dimensions():
    inst = M.default_instance('crankpin')
    assert (inst['formId'], inst['label'], inst['phase'], inst['gaugeNo']) == ('crankpin', '', '', '')
    assert 'side' not in inst
    assert inst['spec']['primary'] == {'standard': '89.91', 'limit': '0.05'}
    assert inst['unitBase'] == {'outDia': '89.91', 'innerDia': ''}
    assert [len(inst['tables'][t]) for t in ('outDia', 'innerDia', 'clearance')] == [4, 4, 2]
    assert all(len(r) == 8 for rows in inst['tables'].values() for r in rows)
    assert inst['remarks'] == ''


def test_default_conrod_instance():
    inst = M.default_instance('conrod', '2호기')
    assert inst['label'] == '2호기'
    assert inst['rowLabels'][:4] == ['L1', 'L2', 'L3', 'L4'] and len(inst['rowLabels']) == 12
    assert len(inst['cells']) == 12 and all(len(r) == 8 for r in inst['cells'])
    assert (inst['torque'], inst['original'], inst['std'], inst['limit']) == ('', '95', '', '')


def test_default_instance_rejects_unknown_form():
    with pytest.raises(ValueError):
        M.default_instance('nope')


def test_build_header_maps_work_info():
    h = M.build_header(INFO, '허종회', date(2026, 9, 16))
    assert h['workNo'] == 'SH-2026-179-T' and h['inspDate'] == '2026-09-16'
    assert (h['owner'], h['shipName'], h['inspBy'], h['makerType']) == ('선진엔텍', '선진호', '허종회', 'M/E FUSSO 91A')
    assert h['apprBy'] == '' and h['forms'] == []
    assert h['coverEngine'] == 'M/E FUSSO 91A' and h['coverShip'] == '선진호'


def test_normalize_pads_trims_and_cleans_cells():
    header = M.build_header(INFO, 'u', date(2026, 9, 16))
    inst = M.default_instance('crankpin')
    inst['tables']['outDia'] = [['2', ' 3 ', 4, None]]            # 짧은 행/표, 숫자·None 섞임
    inst['tables']['innerDia'][0][0] = 'x' * 50                    # 너무 긴 값
    header['forms'] = [inst]
    out = M.normalize_header(header)
    t = out['forms'][0]['tables']
    assert t['outDia'][0] == ['2', '3', '4', '', '', '', '', '']
    assert len(t['outDia']) == 4 and all(len(r) == 8 for r in t['outDia'])
    assert len(t['innerDia'][0][0]) == M.MAX_CELL_LEN


def test_normalize_rejects_unknown_form():
    header = M.build_header(INFO, 'u', date(2026, 9, 16))
    header['forms'] = [{'formId': 'nope'}]
    with pytest.raises(ValueError):
        M.normalize_header(header)
    header['forms'] = ['not a dict']
    with pytest.raises(ValueError):
        M.normalize_header(header)


def test_same_form_can_appear_on_several_pages_with_own_data():
    """1호기·2호기처럼 같은 양식을 여러 장 넣는 경우 — 장마다 입력값과 라벨이 독립이다."""
    header = M.build_header(INFO, 'u', date(2026, 9, 16))
    a, b = M.default_instance('crankpin', '1호기'), M.default_instance('crankpin', '2호기')
    a['tables']['outDia'][0][0] = '2'
    b['tables']['outDia'][0][0] = '9'
    header['forms'] = [a, b]
    out = M.normalize_header(header)['forms']
    assert [f['label'] for f in out] == ['1호기', '2호기']
    assert [f['tables']['outDia'][0][0] for f in out] == ['2', '9']


def test_join_marks_a_tab_of_the_previous_same_form_and_is_dropped_otherwise():
    """1호기·2호기·3호기 탭: join 은 같은 양식의 앞 장에 붙을 때만 남는다 (맨 앞/다른 양식이면 별도 항목)."""
    header = M.build_header(INFO, 'u', date(2026, 9, 16))
    tab = lambda fid, label: {**M.default_instance(fid, label), 'join': True}
    header['forms'] = [tab('crankpin', 'a'), M.default_instance('crankpin', 'NO.1'), tab('crankpin', 'NO.2'), tab('conrod', 'x'),
                       {**M.default_instance('crankpin', 'y'), 'join': 'yes'}]
    out = M.normalize_header(header)['forms']
    assert [bool(f.get('join')) for f in out] == [False, False, True, False, False]
    assert all('join' not in f or f['join'] is True for f in out)
    assert 'join' not in M.normalize_header({**header, 'forms': [M.default_instance('crankpin')]})['forms'][0]      # 예전 문서 모양 그대로


def test_item_groups_and_merge_labels_match_the_screen_rules():
    forms = [{'formId': 'a', 'label': 'NO.1 G/E'}, {'formId': 'a', 'label': 'NO.2 G/E', 'join': True},
             {'formId': 'a', 'label': 'NO.3 G/E', 'join': True}, {'formId': 'b', 'label': '', 'join': True}, {'formId': 'a', 'label': ''}]
    assert [len(g) for g in M.item_groups(forms)] == [3, 1, 1]
    assert M.item_groups([]) == []
    assert M.merge_labels(['NO.1 G/E', 'NO.2 G/E', 'NO.3 G/E']) == 'NO.1,2,3 G/E'
    assert M.merge_labels(['1호기', '2호기']) == '1,2호기'
    assert M.merge_labels(['PORT', 'STBD']) == 'PORT, STBD'
    assert M.merge_labels(['NO.1 G/E', 'PORT']) == 'NO.1 G/E, PORT'
    assert M.merge_labels(['', 'NO.2 G/E']) == 'NO.2 G/E' and M.merge_labels(['', '']) == '' and M.merge_labels([]) == ''


def test_page_count_limits():
    header = M.build_header(INFO, 'u', date(2026, 9, 16))
    header['forms'] = [M.default_instance('crankpin') for _ in range(M.MAX_PER_FORM + 1)]
    with pytest.raises(ValueError):
        M.normalize_header(header)
    header['forms'] = [M.default_instance(fid) for fid in ('crankpin', 'mainjournal', 'conrod') for _ in range(M.MAX_PER_FORM)]
    assert len(M.normalize_header(header)['forms']) == 3 * M.MAX_PER_FORM


def test_legacy_side_is_read_as_label_and_label_is_capped():
    header = M.build_header(INFO, 'u', date(2026, 9, 16))
    header['forms'] = [{'formId': 'crankpin', 'side': 'PORT'}, {'formId': 'crankpin', 'label': 'x' * 100}]
    out = M.normalize_header(header)['forms']
    assert out[0]['label'] == 'PORT' and 'side' not in out[0]
    assert len(out[1]['label']) == M.MAX_LABEL_LEN


def test_normalize_fills_missing_parts_from_defaults_and_fixes_phase():
    header = M.build_header(INFO, 'u', date(2026, 9, 16))
    header['forms'] = [{'formId': 'conrod', 'phase': 'bogus', 'torque': 12}]
    out = M.normalize_header(header)['forms'][0]
    assert out['phase'] == '' and out['torque'] == '12'
    assert out['original'] == '95' and len(out['cells']) == 12


def test_normalize_keeps_order_and_limits_common_text():
    header = M.build_header(INFO, 'u', date(2026, 9, 16))
    header['owner'] = 'o' * 500
    header['forms'] = [M.default_instance('conrod', '2호기'), M.default_instance('crankpin', '1호기')]
    out = M.normalize_header(header)
    assert [(f['formId'], f['label']) for f in out['forms']] == [('conrod', '2호기'), ('crankpin', '1호기')]
    assert len(out['owner']) == M.MAX_TEXT_LEN


def test_cylinder_block_form_has_three_row_groups_and_no_spec():
    inst = M.default_instance('cylblock')
    assert inst['spec'] == {} and [len(r) for r in inst['tables']['bore']] == [11] * 6
    form = {f['id']: f for f in M.load_templates()}['cylblock']
    assert form['tables'][0]['groupSize'] == 3 and form['code'] == "SJ-101 (1/'21.01.28)"


def test_builtin_forms_are_reloaded_when_the_definition_file_changes(tmp_path, monkeypatch):
    import json, os
    path = tmp_path / 'forms.json'
    path.write_text(json.dumps({'forms': [{'id': 'a', 'label': 'A', 'layout': 'journalGrid', 'spec': [], 'tables': []}]}), encoding='utf-8')
    monkeypatch.setattr(M, 'TEMPLATE_PATH', path)
    assert [f['id'] for f in M.load_templates()] == ['a']
    path.write_text(json.dumps({'forms': [{'id': 'a', 'label': 'A', 'layout': 'journalGrid', 'spec': [], 'tables': []},
                                          {'id': 'b', 'label': 'B', 'layout': 'journalGrid', 'spec': [], 'tables': []}]}), encoding='utf-8')
    os.utime(path, ns=(10**18, 10**18 + 1))                                        # 수정 시각이 달라진 것으로
    assert [f['id'] for f in M.load_templates()] == ['a', 'b']


def test_normalize_header_loads_the_form_list_only_once(monkeypatch):
    calls = []
    real = M._forms_by_id
    monkeypatch.setattr(M, '_forms_by_id', lambda: calls.append(1) or real())
    header = M.build_header(INFO, 'u', __import__('datetime').date.today())
    header['forms'] = [M.default_instance(i) for i in ('crankpin', 'conrod', 'camshaft', 'cylblock')]
    calls.clear()
    out = M.normalize_header(header)
    assert len(out['forms']) == 4 and len(calls) == 1
    with pytest.raises(ValueError):
        M.normalize_header({'forms': [{'formId': 'nope'}]})


def test_unit_sign_choice_is_saved_only_for_known_signs_and_unit_tables():
    from PDM.backend import measurement
    out = measurement.normalize_header({'forms': [{'formId': 'crankpin', 'unitOp': {'outDia': '±', 'innerDia': 'x', 'clearance': '+'}}]})
    assert out['forms'][0]['unitOp'] == {'outDia': '±'}
    assert 'unitOp' not in measurement.normalize_header({'forms': [{'formId': 'crankpin'}]})['forms'][0]
