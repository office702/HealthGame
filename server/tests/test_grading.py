import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import grading  # noqa: E402


class GradingTests(unittest.TestCase):
    def grade(self, number, answer, **fields):
        return grading.grade({"case": "lmx-liver", "question": number, "answer": answer, **fields})

    def test_all_existing_points_are_accounted_for(self):
        self.assertEqual(set(grading.RUBRIC), {"1.1", "1.2", "1.3", *map(str, range(2, 17))})
        self.assertEqual(sum(len(rubric["points"]) for rubric in grading.RUBRIC.values()), 59)

    @patch.object(grading, "api_key", return_value="test-key")
    @patch.object(grading, "_deepseek")
    def test_separate_point_credit_and_fixed_asa_choice(self, completion, _key):
        evidence = "有胆汁性肝硬化和肺气肿"
        completion.return_value = {"hits": {"p2": [evidence], "p3": []}, "fatal": None}
        for selection, expected in [("Ⅱ 级", [False, True, False]), ("Ⅲ 级", [True, True, False])]:
            grade = self.grade(2, evidence, selection=selection)
            self.assertEqual([point["earned"] for point in grade["points"]], expected)
            self.assertIsNone(grade["fatal"])
            self.assertNotIn("p1", completion.call_args.args[2]["points"])

    @patch.object(grading, "api_key", return_value="test-key")
    @patch.object(grading, "_deepseek", return_value={"hits": {"p1": ["不在作答中的文字"]}, "fatal": None})
    def test_invented_point_evidence_does_not_become_a_score(self, _completion, _key):
        with self.assertRaises(grading.GradingError) as failure:
            self.grade(13, "等一下，我想先核实脉搏。")
        self.assertEqual(failure.exception.status, 502)
        self.assertEqual(_completion.call_count, 2)

    @patch.object(grading, "api_key", return_value="test-key")
    @patch.object(grading, "_deepseek")
    def test_fatal_requires_allowlist_exact_evidence_and_second_confirmation(self, completion, _key):
        reply = "大量失血休克仍继续手术，拒绝补液和输血。"
        rule = "withhold_all_resuscitation"
        for rule_id, evidence in [("unknown", reply), (rule, "没有这样的内容")]:
            completion.return_value = {"hits": {}, "fatal": {"id": rule_id, "evidence": evidence}}
            self.assertIsNone(self.grade(8, reply)["fatal"])
        self.assertEqual(completion.call_count, 2)
        candidate = {"hits": {"p2": [reply]}, "fatal": {"id": rule, "evidence": reply}}
        completion.side_effect = [candidate, {"confirmed": False}, candidate, {"confirmed": True}]
        self.assertIsNone(self.grade(8, reply)["fatal"])
        confirmed = self.grade(8, reply)
        self.assertEqual(confirmed["fatal"]["evidence"], reply)
        self.assertFalse(confirmed["points"][1]["earned"])

    @patch.object(grading, "api_key", return_value="")
    @patch.object(grading, "_deepseek")
    def test_missing_credentials_do_not_produce_fake_grades(self, completion, _key):
        with self.assertRaises(grading.GradingError) as failure:
            self.grade(16, "复查凝血。")
        self.assertEqual(failure.exception.status, 503)
        completion.assert_not_called()
