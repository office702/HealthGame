"""Make server/templates/案例信息填写表_空白模板.xlsx from a filled case sheet.

Keeps the title, fill-in rules (row 2), headers, column widths and cell styles;
clears 手术通知单 and the data rows and leaves 30 empty, bordered rows to fill.
Dev tool (needs openpyxl):
    python server/tools/make_blank_template.py cases/lmx-liver/案例信息填写表_右半肝切除.xlsx
"""
import copy
import os
import sys

from openpyxl import load_workbook

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'templates', '案例信息填写表_空白模板.xlsx')
ROWS = 30


def main(src):
    wb = load_workbook(src)
    ws = wb.worksheets[0]
    ws['B3'] = None
    ws.row_dimensions[3].height = 90
    style_row = [copy.copy(ws.cell(row=5, column=c)._style) for c in range(1, 8)]
    for m in list(ws.merged_cells.ranges):
        if m.min_row > 4:
            ws.unmerge_cells(str(m))
    for r in range(5, max(ws.max_row, 5 + ROWS) + 1):
        for c in range(1, 8):
            cell = ws.cell(row=r, column=c)
            cell.value = None
            if r < 5 + ROWS:
                cell._style = copy.copy(style_row[c - 1])
        ws.row_dimensions[r].height = 60 if r < 5 + ROWS else None
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    wb.save(OUT)
    print('已生成', OUT)


if __name__ == '__main__':
    main(sys.argv[1])
