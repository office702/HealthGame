"""A deliberately broken sheet: every kind of missing item must be reported at its cell."""
import os
import sys
import tempfile
import unittest
import zipfile
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'server'))

from case_parser import parse  # noqa: E402
from xlsx_io import num_to_col  # noqa: E402


def make_xlsx(path, rows):
    """Write a one-sheet workbook with inline strings. rows: list of lists (None = empty)."""
    sheet_rows = []
    for r, values in enumerate(rows, 1):
        cells = ''.join(
            f'<c r="{num_to_col(c)}{r}" t="inlineStr"><is><t xml:space="preserve">{escape(v)}</t></is></c>'
            for c, v in enumerate(values, 1) if v)
        sheet_rows.append(f'<row r="{r}">{cells}</row>')
    files = {
        '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
        '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
            '<sheet name="测试" sheetId="1" r:id="rId1"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        'xl/worksheets/sheet1.xml': '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'<sheetData>{"".join(sheet_rows)}</sheetData></worksheet>',
    }
    with zipfile.ZipFile(path, 'w') as z:
        for name, data in files.items():
            z.writestr(name, data)


HEAD = ['流程阶段', '节点名称', '场景与状态信息', '考题', '答案', '当前节点页面需展示的信息', '备注']


class BadSheet(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rows = [
            ['某病例 案例信息填写表'],
            [],
            ['手术通知单内容模版', ''],
            HEAD,
            ['术前', '床旁访视', '病房床旁', '考题1：访视重点？', '【问题1】气道、心肺、凝血等全面评估。'],
            [None, None, None, '考题2：ASA 分级？', None],                     # answer missing
            ['术中', None, '手术室', '考题3：诱导用药？', '【问题4】丙泊酚、舒芬太尼、罗库溴铵。'],  # node name missing, tag mismatch
            [None, None, None, '考题3：监护项目？', '常规监测加有创动脉压。'],          # duplicate number
            ['术后期', '复盘', 'ICU', '复盘总结', '诊断及时，处理合理，有改进空间。'],     # bad phase, no number
        ]
        cls.tmp = tempfile.TemporaryDirectory()
        path = os.path.join(cls.tmp.name, 'bad.xlsx')
        make_xlsx(path, rows)
        cls.case = parse(path)
        cls.found = {(i['code'], i['cell']) for i in cls.case['issues']}

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def assertReported(self, code, cell):
        self.assertIn((code, cell), self.found, sorted(self.found))

    def test_missing_answer(self):
        self.assertReported('NO_ANSWER', 'E6')

    def test_missing_node_name(self):
        self.assertReported('NO_NODE_NAME', 'B7')

    def test_answer_tag_mismatch(self):
        self.assertReported('ANSWER_NUMBER', 'E7')

    def test_duplicate_number(self):
        self.assertReported('DUP_NUMBER', 'D7')

    def test_bad_phase(self):
        self.assertReported('BAD_PHASE', 'A9')

    def test_unnumbered_question_gets_next_number(self):
        self.assertReported('NO_Q_NUMBER', 'D9')

    def test_notice_and_vitals(self):
        self.assertReported('NOTICE_EMPTY', 'B3')
        self.assertIn('NO_VITALS', {code for code, _ in self.found})

    def test_errors_block_publishing(self):
        self.assertGreaterEqual(self.case['summary']['error'], 4)


if __name__ == '__main__':
    unittest.main()
