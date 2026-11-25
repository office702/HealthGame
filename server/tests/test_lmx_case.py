"""The parser must reproduce what the game currently ships for the LMX liver case.

Two sheets are checked:
  * 院方原表.xlsx — the hospital's original form, with notes and review comments
    mixed in; the parser must still recover the game's questions and readings
    and point at each problem cell;
  * 案例信息填写表_右半肝切除.xlsx — exported from the game (the reference version,
    see server/tools/export_game_case.py); it must import cleanly with nothing to fix.

Run:  python -m unittest discover -s server/tests
"""
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'server'))

from case_parser import parse, extract_record, pick_scene  # noqa: E402

CASE_DIR = os.path.join(ROOT, 'cases', 'lmx-liver')
RAW_XLSX = os.path.join(CASE_DIR, '原始资料', '院方原表.xlsx')
GAME_XLSX = os.path.join(CASE_DIR, '案例信息填写表_右半肝切除.xlsx')
BANK_JS = os.path.join(ROOT, 'server', 'tests', 'fixtures', 'legacy-game-data', 'js', 'clinical-questions.js')
# case-lc.js appends this line to question 8's notes.
LOWEST = '右半肝离断阶段，血压最低记录为 53/21 mmHg，MAP 31 mmHg，HR 95 次/分。'


def norm(s):
    return re.sub(r'\s+', '', s or '')


def load_bank():
    with open(BANK_JS, encoding='utf-8') as f:
        text = f.read()
    bank = json.loads(text[text.index('{'):text.rindex('}') + 1])
    # case-lc.js shows question 8's notes with the doubled 「、、」 collapsed.
    bank['8']['context'] = bank['8']['context'].replace('、、', '、')
    return bank


# Monitor records used by case-lc.js for questions 5–15.
ADMISSION = {'bp': '138/76', 'hr': 60, 'spo2': 100}
FIRST_LOW = {'bp': '70/52', 'hr': 132, 'spo2': 100}
SECOND_LOW = {'bp': '72/52', 'hr': 128, 'spo2': 100}
RHYTHM = {'hr': 167}
GAME_RECORDS = {
    5: ADMISSION, 6: ADMISSION, 7: ADMISSION,
    8: FIRST_LOW, 9: FIRST_LOW, 10: {'bp': '58/37～111/69', 'hr': '100～135', 'spo2': 100},
    11: SECOND_LOW, 12: SECOND_LOW, 13: RHYTHM, 14: RHYTHM,
    15: {'bp': '62/45～147/87', 'hr': '100～157'},
}
NODE_LAYOUT = [
    ('术前', 'ward', [1, 2]), ('术前', 'preparation', [3, 4]),
    ('术中', 'entry', [5, 6]), ('术中', 'induction', [7]), ('术中', 'surgery', []),
    ('术中', 'bloodloss', [8, 9, 10]), ('术中', 'shock', [11, 12, 13, 14, 15]),
    ('术后', 'icu', [16]),
]


class SameAsGame:
    """Checks shared by both sheets."""
    xlsx = None
    q8_extra = ''

    @classmethod
    def setUpClass(cls):
        cls.case = parse(cls.xlsx)
        cls.q = {q['number']: q for q in cls.case['questions']}
        cls.bank = load_bank()

    def test_no_blocking_errors(self):
        self.assertEqual(self.case['summary']['error'], 0,
                         [i['message'] for i in self.case['issues'] if i['level'] == 'error'])

    def test_all_16_questions_in_order(self):
        self.assertEqual([q['number'] for q in self.case['questions']], list(range(1, 17)))

    def test_question_text_matches_game(self):
        for n, ref in self.bank.items():
            with self.subTest(question=n):
                self.assertEqual(norm(self.q[int(n)]['text']), norm(ref['text']))

    def test_answers_match_game(self):
        for n, ref in self.bank.items():
            with self.subTest(question=n):
                self.assertEqual(norm(self.q[int(n)]['reference']), norm(ref['reference']))

    def test_case_notes_match_game(self):
        for n, ref in self.bank.items():
            expected = ref.get('context', '')
            if n == '8' and self.q8_extra:
                expected += self.q8_extra
            with self.subTest(question=n):
                self.assertEqual(norm(self.q[int(n)]['context']), norm(expected))

    def test_monitor_records_match_game(self):
        for n, expected in GAME_RECORDS.items():
            with self.subTest(question=n):
                got = {k: v for k, v in (self.q[n]['record'] or {}).items() if k != 'at'}
                self.assertEqual(got, expected)

    def test_nodes_and_scene_images(self):
        got = [(n['phase'], n['scene_key'], n['questions']) for n in self.case['nodes']]
        self.assertEqual(got, NODE_LAYOUT)
        surgery = self.case['nodes'][4]
        self.assertTrue(surgery['history'].startswith('11:25 手术开始'))
        self.assertEqual(surgery['record']['bp'], '105～127/57～77')


class RawHospitalSheet(SameAsGame, unittest.TestCase):
    xlsx = RAW_XLSX

    def test_known_sheet_problems_are_reported(self):
        cells = {(i['code'], i['cell']) for i in self.case['issues']}
        for expected in [('NOTICE_EMPTY', 'B3'), ('DEV_NOTE', 'E6'), ('DEV_NOTE', 'D21'),
                         ('REVIEW_COMMENT', 'F14'), ('REVIEW_COMMENT', 'F19'), ('DRAWER_PLACEHOLDER', 'F5')]:
            self.assertIn(expected, cells)


class GameExportSheet(SameAsGame, unittest.TestCase):
    xlsx = GAME_XLSX
    q8_extra = '\n' + LOWEST

    def test_nothing_to_fix(self):
        self.assertEqual(self.case['summary'], {'error': 0, 'warning': 0, 'info': 0},
                         [i['message'] for i in self.case['issues']])

    def test_neutral_node_names_from_game(self):
        names = [n['name'] for n in self.case['nodes'] if n['phase'] == '术中']
        self.assertEqual(names, ['入室与三方核查', '麻醉诱导', '手术开始', '第一次低血压', '第二次低血压'])

    def test_notice_items(self):
        notice = self.case['notice']
        self.assertFalse(notice['placeholder'])
        self.assertEqual([i['label'] for i in notice['items']],
                         ['性别 / 年龄', '身高 / 体重', '体质指数', '拟行手术', '术前诊断', '术前访视'])

    def test_resource_drawers(self):
        d = self.case['drawerSpec']
        self.assertEqual({k: len(v) for k, v in d.items()}, {'病例': 9, '麻醉': 4, '检验': 6, '用药': 2})
        self.assertEqual([i['label'] for i in d['检验'] if i['warn']], ['心电图', '肺部检查', '肝功能'])
        self.assertEqual(d['病例'][0], {'label': '患者', 'value': '男性，56 岁', 'warn': False})

    def test_asa_interaction_kept_as_note(self):
        self.assertIn('Ⅲ 级', self.q[2]['note'])


class Pieces(unittest.TestCase):
    def test_record_takes_last_time_point_with_vitals(self):
        rec = extract_record('14:00 ABP 92/56mmHg、HR 79次/分；14:30 监护记录 ABP 70/52mmHg、HR 132次/分；SpO₂仍100%。')
        self.assertEqual(rec, {'at': '14:30', 'bp': '70/52', 'hr': 132, 'spo2': 100})

    def test_record_ignores_blood_gas_only_text(self):
        self.assertIsNone(extract_record('20:17 血气：pH 7.11、PaO₂ 515、PaCO₂ 44、K⁺6.4、HCT 25'))

    def test_scene_pick(self):
        self.assertEqual(pick_scene('术中', '第二次低血压（感染性休克＋DIC）', ''), 'shock')
        self.assertEqual(pick_scene('术中', '第一次低血压（失血为主）', ''), 'bloodloss')
        self.assertEqual(pick_scene('术中', '第二次低血压', '肝创面弥漫渗血'), 'shock')
        self.assertEqual(pick_scene('术前', '麻醉前准备', '手术室（无患者）'), 'preparation')


if __name__ == '__main__':
    unittest.main()
