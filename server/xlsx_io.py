"""Minimal .xlsx cell reader built on the standard library (zip + XML).

No third-party packages, so the LAN server runs on a plain Python install.
Writing cells back (step 3 of the import feature) will live here too and edit
only the touched <c> elements, leaving styles, widths and merges untouched.
"""
from __future__ import annotations

import os
import posixpath
import re
import zipfile
import xml.etree.ElementTree as ET

NS = {
    'm': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
    'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    'pr': 'http://schemas.openxmlformats.org/package/2006/relationships',
}
_REF = re.compile(r'^([A-Z]+)(\d+)$')


def col_to_num(col: str) -> int:
    n = 0
    for ch in col:
        n = n * 26 + ord(ch) - 64
    return n


def num_to_col(n: int) -> str:
    s = ''
    while n:
        n, rem = divmod(n - 1, 26)
        s = chr(65 + rem) + s
    return s


def split_ref(ref: str) -> tuple[int, int]:
    m = _REF.match(ref)
    if not m:
        raise ValueError(f'bad cell reference: {ref}')
    return int(m.group(2)), col_to_num(m.group(1))


def _text(el) -> str:
    """Concatenate all <t> runs (plain and rich text) under an element."""
    return ''.join(t.text or '' for t in el.iter(f'{{{NS["m"]}}}t'))


class Sheet:
    def __init__(self, name: str, path: str, cells: dict[tuple[int, int], str], merges: list[str]):
        self.name = name
        self.path = path              # zip member, e.g. xl/worksheets/sheet1.xml
        self.cells = cells            # (row, col) -> text, only non-empty cells
        self.merges = merges          # e.g. ['A1:G1']

    @property
    def max_row(self) -> int:
        return max((r for r, _ in self.cells), default=0)

    @property
    def max_col(self) -> int:
        return max((c for _, c in self.cells), default=0)

    def get(self, row: int, col: int) -> str:
        return self.cells.get((row, col), '')

    def merged_value(self, row: int, col: int) -> str:
        """Value of the cell, or of the top-left cell of the merge that covers it."""
        if (row, col) in self.cells:
            return self.cells[(row, col)]
        for rng in self.merges:
            a, b = rng.split(':')
            r0, c0 = split_ref(a)
            r1, c1 = split_ref(b)
            if r0 <= row <= r1 and c0 <= col <= c1:
                return self.cells.get((r0, c0), '')
        return ''


class FileLocked(Exception):
    """The workbook is open in Excel / WPS (or otherwise not writable)."""


def _xml_text(s: str) -> str:
    s = s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    # Characters XML 1.0 does not allow would make the file unreadable.
    return re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', s)


def _cell_xml(ref: str, style: str | None, text: str) -> str:
    s = f' s="{style}"' if style else ''
    if text == '':
        return f'<c r="{ref}"{s}/>'
    return f'<c r="{ref}"{s} t="inlineStr"><is><t xml:space="preserve">{_xml_text(text)}</t></is></c>'


_CELL = r'<c\b[^>]*\br="{ref}"[^>]*?(?:/>|>.*?</c>)'
_STYLE = re.compile(r'\bs="(\d+)"')


def _set_cell(xml: str, ref: str, text: str) -> str:
    """Replace or insert one cell in worksheet XML, touching nothing else."""
    row, col = split_ref(ref)
    m = re.search(_CELL.format(ref=ref), xml, re.S)
    if m:
        st = _STYLE.search(xml[m.start():xml.index('>', m.start())])
        return xml[:m.start()] + _cell_xml(ref, st.group(1) if st else None, text) + xml[m.end():]
    # New cell: borrow the style of the nearest cell above in the same column.
    style = None
    for r in range(row - 1, 0, -1):
        above = re.search(_CELL.format(ref=f'{num_to_col(col)}{r}'), xml, re.S)
        if above:
            st = _STYLE.search(xml[above.start():xml.index('>', above.start())])
            style = st.group(1) if st else None
            break
    new = _cell_xml(ref, style, text)
    rm = re.search(rf'<row\b[^>]*\br="{row}"[^>]*?(/>|>(.*?)</row>)', xml, re.S)
    if rm:
        if rm.group(1) == '/>':
            open_tag = xml[rm.start():rm.end() - 2] + '>'
            return xml[:rm.start()] + open_tag + new + '</row>' + xml[rm.end():]
        body_start = rm.start(2)
        for cm in re.finditer(r'<c\b[^>]*\br="([A-Z]+)\d+"', rm.group(2)):
            if col_to_num(cm.group(1)) > col:
                pos = body_start + cm.start()
                return xml[:pos] + new + xml[pos:]
        pos = rm.end(2)
        return xml[:pos] + new + xml[pos:]
    # New row: insert before the first row with a larger number.
    for r2 in re.finditer(r'<row\b[^>]*\br="(\d+)"', xml):
        if int(r2.group(1)) > row:
            return xml[:r2.start()] + f'<row r="{row}">{new}</row>' + xml[r2.start():]
    if '<sheetData/>' in xml:
        return xml.replace('<sheetData/>', f'<sheetData><row r="{row}">{new}</row></sheetData>', 1)
    pos = xml.index('</sheetData>')
    return xml[:pos] + f'<row r="{row}">{new}</row>' + xml[pos:]


def check_writable(path: str) -> None:
    lock = os.path.join(os.path.dirname(path), '~$' + os.path.basename(path)[2:]) if len(os.path.basename(path)) > 2 else ''
    owner = os.path.join(os.path.dirname(path), '~$' + os.path.basename(path))
    if os.path.exists(owner) or (lock and os.path.exists(lock)):
        raise FileLocked('表格正在 Excel / WPS 中打开，请先关闭后再保存。')
    try:
        with open(path, 'r+b'):
            pass
    except PermissionError:
        raise FileLocked('表格正在被其他程序占用（可能在 Excel / WPS 中打开），请先关闭后再保存。')


def write_cells(path: str, values: dict[str, str], sheet_name: str | None = None) -> None:
    """Write text into cells (e.g. {'E21': '…'}) of one sheet; '' clears the value but keeps the style.

    Only the worksheet XML of that sheet changes; every other part of the
    package is copied byte for byte. The new file replaces the old one in a
    single rename, so a failed write never leaves a half-written workbook.
    """
    check_writable(path)
    target = next((s for s in read_workbook(path) if sheet_name in (None, s.name)), None)
    if target is None:
        raise ValueError(f'找不到工作表：{sheet_name}')
    tmp = path + '.tmp'
    with zipfile.ZipFile(path) as src, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename == target.path:
                xml = data.decode('utf-8')
                for ref, text in values.items():
                    split_ref(ref)  # validates the reference
                    xml = _set_cell(xml, ref, text.replace('\r\n', '\n'))
                data = xml.encode('utf-8')
            dst.writestr(item, data)
    try:
        os.replace(tmp, path)
    except PermissionError:
        os.remove(tmp)
        raise FileLocked('表格正在被其他程序占用（可能在 Excel / WPS 中打开），请先关闭后再保存。')


def read_workbook(path: str) -> list[Sheet]:
    with zipfile.ZipFile(path) as z:
        names = set(z.namelist())
        shared: list[str] = []
        if 'xl/sharedStrings.xml' in names:
            root = ET.fromstring(z.read('xl/sharedStrings.xml'))
            shared = [_text(si) for si in root.findall('m:si', NS)]

        rels = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
        targets = {r.get('Id'): r.get('Target') for r in rels.findall('pr:Relationship', NS)}
        wb = ET.fromstring(z.read('xl/workbook.xml'))

        sheets = []
        for s in wb.findall('m:sheets/m:sheet', NS):
            target = targets[s.get(f'{{{NS["r"]}}}id')]
            member = target.lstrip('/') if target.startswith('/') else posixpath.normpath(posixpath.join('xl', target))
            root = ET.fromstring(z.read(member))
            cells: dict[tuple[int, int], str] = {}
            for c in root.iter(f'{{{NS["m"]}}}c'):
                t = c.get('t')
                if t == 'inlineStr':
                    val = _text(c)
                else:
                    v = c.find('m:v', NS)
                    if v is None or v.text is None:
                        continue
                    val = shared[int(v.text)] if t == 's' else v.text
                if val is None or val.strip() == '':
                    continue
                cells[split_ref(c.get('r'))] = val
            merges = [m.get('ref') for m in root.findall('m:mergeCells/m:mergeCell', NS)]
            sheets.append(Sheet(s.get('name'), member, cells, merges))
        return sheets
