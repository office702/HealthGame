"""Writing cells back must change only those cells and keep the workbook readable."""
import os
import re
import shutil
import sys
import tempfile
import unittest
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'server'))

from xlsx_io import read_workbook, write_cells, FileLocked  # noqa: E402
from case_parser import parse  # noqa: E402

RAW = os.path.join(ROOT, 'cases', 'lmx-liver', '原始资料', '院方原表.xlsx')      # WPS file, shared strings
GAME = os.path.join(ROOT, 'cases', 'lmx-liver', '案例信息填写表_右半肝切除.xlsx')  # inline strings


class WriteCells(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def copy(self, src, name='t.xlsx'):
        dst = os.path.join(self.tmp, name)
        shutil.copy(src, dst)
        return dst

    def members(self, path):
        with zipfile.ZipFile(path) as z:
            return {n: z.read(n) for n in z.namelist()}

    def test_replace_shared_string_cell_and_fix_issue(self):
        path = self.copy(RAW)
        before = self.members(path)
        sheet = read_workbook(path)[0]
        write_cells(path, {'D21': '考题16：该患者的诊断与处理是否正确、合理？（复盘）', 'F14': ''})
        after = self.members(path)
        changed = [n for n in before if before[n] != after[n]]
        self.assertEqual(changed, [sheet.path])
        s = read_workbook(path)[0]
        self.assertEqual(s.get(21, 4), '考题16：该患者的诊断与处理是否正确、合理？（复盘）')
        self.assertEqual(s.get(14, 6), '')
        self.assertEqual(s.get(5, 4), '考题1：麻醉前访视的重点是什么？')   # untouched neighbours
        codes = {(i['code'], i['cell']) for i in parse(path)['issues']}
        self.assertNotIn(('DEV_NOTE', 'D21'), codes)
        self.assertNotIn(('REVIEW_COMMENT', 'F14'), codes)

    def test_keeps_style_and_namespaces(self):
        path = self.copy(RAW)
        with zipfile.ZipFile(path) as z:
            xml0 = z.read('xl/worksheets/sheet1.xml').decode()
        style = re.search(r'<c r="E21"[^>]*\bs="(\d+)"', xml0).group(1)
        write_cells(path, {'E21': '新的答案\n第二行 <含尖括号> & 符号'})
        with zipfile.ZipFile(path) as z:
            xml1 = z.read('xl/worksheets/sheet1.xml').decode()
        self.assertIn(f'<c r="E21" s="{style}" t="inlineStr">', xml1)
        self.assertEqual(xml0[:xml0.index('<sheetData')], xml1[:xml1.index('<sheetData')])
        self.assertEqual(read_workbook(path)[0].get(21, 5), '新的答案\n第二行 <含尖括号> & 符号')

    def test_insert_new_cell_new_row(self):
        path = self.copy(GAME)
        write_cells(path, {'G9': '事件：测试', 'B30': '新节点'})
        s = read_workbook(path)[0]
        self.assertEqual(s.get(9, 7), '事件：测试')
        self.assertEqual(s.get(30, 2), '新节点')
        self.assertEqual(s.get(9, 6)[:5], '10:40')
        with zipfile.ZipFile(path) as z:
            xml = z.read('xl/worksheets/sheet1.xml').decode()
        cols = re.findall(r'<c r="([A-Z]+)9"', xml)
        self.assertEqual(cols, sorted(cols))      # cells stay in column order

    def test_refuses_when_open_in_excel(self):
        path = self.copy(GAME)
        open(os.path.join(self.tmp, '~$t.xlsx'), 'w').close()
        with self.assertRaises(FileLocked):
            write_cells(path, {'A1': 'x'})


if __name__ == '__main__':
    unittest.main()
