"""Publishing the LMX sheet must give the game the same case it used to hard-code."""
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'server'))

from publish_case import publish  # noqa: E402


class PublishLmx(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        _, cls.game, _ = publish(os.path.join(ROOT, 'cases', 'lmx-liver'), check_only=True)
        cls.stages = {s['name']: s for s in cls.game['stages']}

    def test_header(self):
        g = self.game
        self.assertEqual(g['surgery'], '右半肝切除 + 肝内结石取出 + 胆肠吻合口切除重建术')
        self.assertEqual(g['totalQuestions'], 16)
        self.assertEqual([f['numbers'] for f in g['flow']], [[1, 2, 3, 4], list(range(5, 16)), [16]])

    def test_preop_screens(self):
        p = self.game['preop']['stages']
        self.assertEqual([s['name'] for s in p], ['麻醉前访视', 'ASA 分级', '麻醉方式选择', '麻醉管理要点'])
        self.assertEqual([s['tab'] for s in p], ['case', 'anes', 'anes', 'anes'])
        self.assertEqual([s['scene'] for s in p], ['ward', 'ward', 'preparation', 'preparation'])
        asa = p[1]
        self.assertEqual(asa['fields'][0]['options'], ['Ⅰ 级', 'Ⅱ 级', 'Ⅲ 级', 'Ⅳ 级'])
        self.assertEqual(asa['fields'][0]['expected'], 'Ⅲ 级')
        self.assertEqual(asa['answerLabel'], '分级依据')
        self.assertEqual(p[0]['text'], '麻醉前访视的重点是什么？')

    def test_operative_timeline(self):
        self.assertEqual([(s['name'], s['clock'] // 60) for s in self.game['stages']],
                         [('入室与三方核查', 0), ('麻醉诱导', 14), ('手术开始', 45), ('第一次低血压', 200), ('第二次低血压', 440)])
        self.assertEqual([s['intubated'] for s in self.game['stages']], [False, False, True, True, True])
        self.assertNotIn('image', self.stages['麻醉诱导'])
        self.assertEqual(self.stages['麻醉诱导']['imageDirs'], ['assets/scenes/lmx-liver/2-术中/2-麻醉诱导'])
        self.assertEqual(self.stages['入室与三方核查']['gesture'], 'entry')

    def test_events_and_drawer_hints(self):
        qs = {q['number']: q for s in self.game['stages'] for q in s['questions']}
        self.assertEqual({n: q['event'] for n, q in qs.items() if q.get('event')},
                         {8: '第一次低血压', 11: '第二次低血压', 13: '心律失常'})
        self.assertEqual(qs[5]['tabs'], ['anes', 'lab'])
        self.assertEqual(qs[6]['tabs'], [])
        self.assertEqual(qs[12]['tabs'], ['case'])
        self.assertTrue(all(q['time'] == 100 for q in qs.values()))

    def test_scene_text_and_monitor_replay(self):
        qs = {q['number']: q for s in self.game['stages'] for q in s['questions']}
        self.assertIn('尚未连接监护仪', qs[5]['scene'])
        self.assertIn('监护仪已连接', qs[6]['scene'])
        self.assertIn('循环难以维持', qs[11]['scene'])
        self.assertEqual([(p['at'], p['bp'], p['hr']) for p in qs[8]['series']], [('14:00', '92/56', 79), ('14:30', '70/52', 132)])
        self.assertNotIn('series', qs[9])
        self.assertEqual(qs[5].get('monitor'), False)
        self.assertEqual(qs[5]['imageDirs'], ['assets/scenes/lmx-liver/2-术中/1-入室与三方核查/q05-三方核查'])

    def test_review(self):
        self.assertEqual(self.game['review']['number'], 16)
        self.assertTrue(self.game['review']['context'].startswith('21:48 实验室'))

    def test_drawers(self):
        info = self.game['info']
        self.assertEqual(info['case']['sections'][0]['h'], '术前基本情况')
        self.assertIn(['心电图', '窦性心动过缓，54～60 次/分', 'warn'], info['lab']['sections'][0]['rows'])


class SceneFoldersForNewCase(unittest.TestCase):
    def test_scene_index_ignores_macos_metadata(self):
        import tempfile
        from pathlib import Path
        from unittest.mock import patch
        from publish_case import SceneFolders

        with tempfile.TemporaryDirectory() as tmp, patch('publish_case.SCENES_ROOT', tmp):
            question = Path(tmp, 'new-case', 'node', 'q05')
            question.mkdir(parents=True)
            for name in ('new.png', 'other.webp', '._new.png', '.DS_Store', '提示词.md'):
                (question / name).touch()
            self.assertEqual(SceneFolders('new-case', False).index(),
                             {'assets/scenes/new-case/node/q05': ['new.png', 'other.webp']})

    def test_creates_stage_node_question_folders_with_prompts(self):
        import tempfile, shutil, publish_case
        from case_parser import parse
        tmp = tempfile.mkdtemp()
        saved = publish_case.SCENES_ROOT
        publish_case.SCENES_ROOT = tmp
        try:
            case = parse(os.path.join(ROOT, 'cases', 'lmx-liver', '案例信息填写表_右半肝切除.xlsx'))
            game = publish_case.build(case, 'new-case', create_folders=True)
            base = os.path.join(tmp, 'new-case')
            self.assertTrue(os.path.isfile(os.path.join(base, '2-术中', '4-第一次低血压', '提示词.md')))
            q08 = [n for n in os.listdir(os.path.join(base, '2-术中', '4-第一次低血压')) if n.startswith('q08-')]
            self.assertEqual(len(q08), 1)
            with open(os.path.join(base, '2-术中', '4-第一次低血压', q08[0], '提示词.md'), encoding='utf-8') as f:
                self.assertIn('术中低血压的常见原因', f.read())
            self.assertEqual(game['sceneIndex'], {})          # no pictures yet
            publish_case.build(case, 'new-case', create_folders=True)   # second run reuses the same folders
            self.assertEqual(len([n for n in os.listdir(os.path.join(base, '2-术中', '4-第一次低血压')) if n.startswith('q08')]), 1)
        finally:
            publish_case.SCENES_ROOT = saved
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    unittest.main()
