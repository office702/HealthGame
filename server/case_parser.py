"""Read a 《麻醉科教学模拟游戏 案例信息填写表》 (.xlsx) into a case model and list what is missing.

The sheet is written by doctors for people to read, so the parser is tolerant:
  * columns are found by their header text, not by position;
  * 流程阶段 / 节点名称 carry down to the following blank rows (merged or not);
  * "考题1：" and "【问题1】" prefixes become question numbers;
  * notes meant for developers — "（下拉框挪到右侧操作栏）", "（缺本题）", review
    comments such as "demo中…是否考虑删去？", a bare "同上" — are taken out of the
    content and reported, so the admin can clean the sheet;
  * monitor readings (BP/ABP, HR, SpO₂) are pulled out of the free text.

Every problem is reported against the cell to fix, so the admin page can offer
an input box that writes the value straight back into that cell.

CLI:  python server/case_parser.py <case.xlsx> [--json out.json]
"""
from __future__ import annotations

import argparse
import datetime as _dt
import json
import os
import re
import sys
from dataclasses import dataclass, field, asdict

if __package__ in (None, ''):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from xlsx_io import read_workbook, num_to_col, Sheet  # type: ignore
else:
    from .xlsx_io import read_workbook, num_to_col, Sheet

PHASES = ('术前', '术中', '术后')

# Header text -> field. Exact match first, then "contains".
HEADERS = {
    'phase': ('流程阶段', '阶段'),
    'node': ('节点名称', '节点'),
    'scene': ('场景与状态信息', '场景'),
    'question': ('考题', '题目'),
    'answer': ('答案', '参考答案'),
    'display': ('当前节点页面需展示的信息', '页面需展示的信息', '展示的信息', '病例资料'),
    'note': ('备注',),
}
LABELS = {'phase': '流程阶段', 'node': '节点名称', 'scene': '场景与状态信息', 'question': '考题',
          'answer': '答案', 'display': '页面展示信息', 'note': '备注'}

Q_PREFIX = re.compile(r'^\s*(?:考题|题目|问题)\s*(\d+)\s*[：:.、．]\s*')
A_PREFIX = re.compile(r'^\s*【\s*(?:问题|考题|答案)\s*(\d+)\s*】\s*')
# Parenthesised notes addressed to the developers, not to students.
DEV_NOTE = re.compile(r'[（(][^（）()]*?(?:下拉框|挪到|操作栏|交互|缺本题|图片镜像|demo|删去|待补|待定)[^（）()]*?[）)]', re.I)
# A whole cell that is a review comment rather than case content.
REVIEW_COMMENT = re.compile(r'demo|是否考虑|删去|本文档?未提及|本文亦未提及|文档没有', re.I)
SAME_AS_ABOVE = re.compile(r'[，,。；;\s]*同上[，,。；;\s]*$')
DRAWER_LINE = re.compile(r'^\s*(病例|麻醉|检查检验|检验|检查|用药)\s*[：:]\s*(.*)$')
# "【病例】" or "【病例】术前基本情况" (text after the bracket = section heading)
DRAWER_HEAD = re.compile(r'^\s*[【\[]\s*(病例|麻醉|检查检验|检验|检查|用药)\s*[】\]]\s*(.{0,30})$')
DRAWER_CANON = {'病例': '病例', '麻醉': '麻醉', '检查检验': '检验', '检验': '检验', '检查': '检验', '用药': '用药'}
ITEM = re.compile(r'^\s*([^：:]{1,24})\s*[：:]\s*(.+)$')
ABNORMAL = re.compile(r'\s*[（(]\s*异常\s*[）)]\s*$')
DRAWER_PLACEHOLDER = re.compile(r'男/女|均显示|高亮显示|等）|等\)')
NOTICE_PLACEHOLDER = re.compile(r'学生进入考试模拟前需阅读|模[版板]|请填写')

TIME = re.compile(r'(?<![\d.])(\d{1,2}:\d{2})(?!\d)')
BP = re.compile(r'(?:ABP|NIBP|BP)\s*(?:最低|波动于|约|为)?\s*'
                r'(\d{2,3}\s*[～~\-]\s*\d{2,3}\s*/\s*\d{2,3}\s*[～~\-]\s*\d{2,3}'
                r'|\d{2,3}\s*/\s*\d{2,3}(?:\s*[～~]\s*\d{2,3}\s*/\s*\d{2,3})?)')
HR = re.compile(r'(?<![A-Za-z])HR\s*(\d{2,3}(?:\s*[～~]\s*\d{2,3})?)')
SPO2 = re.compile(r'SpO[₂2]\s*(?:仍|为)?\s*(\d{2,3})\s*%')

# Scene images that already exist in anesthesia-game/assets (scene art is not changing).
# Default picture per kind of scene, used when a case's own scene folders are empty
# (each case's pictures live in anesthesia-game/assets/scenes/<病例>/<阶段>/<节点>/<题号>/).
_LMX = 'assets/scenes/lmx-liver'
SCENE_IMAGES = {
    'ward': f'{_LMX}/1-术前/1-病例浏览与床旁访视/病房床旁.webp',
    'office': f'{_LMX}/1-术前/2-麻醉前准备/q03-麻醉方式选择/临时占位_麻醉科办公室.webp',
    'preparation': f'{_LMX}/1-术前/2-麻醉前准备/空手术室.webp',
    'entry': f'{_LMX}/2-术中/1-入室与三方核查/entry.png', 'induction': f'{_LMX}/2-术中/2-麻醉诱导/induction.png',
    'surgery': f'{_LMX}/2-术中/3-手术开始/surgery.png', 'bloodloss': f'{_LMX}/2-术中/4-第一次低血压/bloodloss.png',
    'shock': f'{_LMX}/2-术中/5-第二次低血压/shock.png', 'icu': f'{_LMX}/3-术后/1-术后随访与复盘/术后ICU.webp',
    # Only through the 备注 column (画面：讨论 / 画面：全景).
    'discussion': f'{_LMX}/1-术前/2-麻醉前准备/q03-麻醉方式选择/临时占位_麻醉科办公室.webp',
    'panorama': f'{_LMX}/2-术中/1-入室与三方核查/q05-三方核查/q05-timeout-wide.png',
}
SCENE_RULES = {
    '术前': [('office', '办公室'), ('preparation', '手术室|准备|转运'), ('ward', '病房|床旁')],
    '术中': [('entry', '入室|核查'), ('induction', '诱导|插管'), ('shock', '休克|DIC|渗血'),
            ('bloodloss', '失血|出血|低血压'), ('surgery', '手术开始|维持|手术进行')],
    '术后': [('icu', 'ICU|监护室|病房|随访|复盘')],
}
SCENE_DEFAULT = {'术前': 'ward', '术中': 'surgery', '术后': 'icu'}


@dataclass
class Issue:
    level: str                 # error: must fix before publishing / warning: can publish / info
    code: str
    message: str
    cell: str = ''             # e.g. "E21": the cell the admin should fill or clean
    field: str = ''
    value: str = ''            # current cell text (shortened)
    suggestion: str = ''       # proposed new cell value, when the fix is mechanical


@dataclass
class Question:
    number: int
    node: str
    phase: str
    text: str
    reference: str
    context: str
    record: dict | None
    record_from: str
    row: int
    cells: dict
    note: str = ''
    scene: str = ''            # this row's 场景与状态信息 (after 同上 / comments fall back to the row above)
    series: list | None = None # ≥2 time points with vitals in this row's 页面展示信息 → animated on the monitor


@dataclass
class Node:
    id: str
    phase: str
    name: str
    scene: str
    scene_key: str
    scene_image: str
    rows: list = field(default_factory=list)
    questions: list = field(default_factory=list)
    history: str = ''
    record: dict | None = None


def _short(s: str, n: int = 60) -> str:
    s = s.replace('\n', ' / ')
    return s if len(s) <= n else s[:n] + '…'


def _tidy(s: str) -> str:
    s = s.replace('\r\n', '\n').replace('\r', '\n')
    s = re.sub(r'、{2,}', '、', s)
    lines = [ln.rstrip() for ln in s.split('\n')]
    while lines and not lines[0].strip():
        lines.pop(0)
    while lines and not lines[-1].strip():
        lines.pop()
    return '\n'.join(lines)


def _segments(text: str):
    marks = list(TIME.finditer(text))
    bounds = [(None, 0)] + [(m.group(1), m.start()) for m in marks]
    for i, (t, start) in enumerate(bounds):
        end = bounds[i + 1][1] if i + 1 < len(bounds) else len(text)
        yield t, text[start:end]


def extract_series(text: str) -> list:
    """Every time point in the text that has BP or HR, in the order written."""
    out = []
    for t, seg in _segments(text or ''):
        rec = _record_from(t, seg)
        if rec:
            out.append(rec)
    return out


def extract_record(text: str) -> dict | None:
    """Monitor readings from the last time point in the text that has BP or HR."""
    series = extract_series(text)
    return series[-1] if series else None


def _record_from(t, seg) -> dict | None:
    bp, hr = BP.search(seg), HR.search(seg)
    if not (bp or hr):
        return None
    rec: dict = {}
    if t:
        # "10:40 入室：…" -> "10:40 入室"; longer phrases and 血气 stay as the bare time.
        lab = re.match(r'\s*([^\s：:；;，,、\d]{1,4})\s*[：:]', seg[len(t):])
        rec['at'] = f'{t} {lab.group(1)}' if lab and '血气' not in lab.group(1) else t
    if bp:
        rec['bp'] = re.sub(r'\s+', '', bp.group(1)).replace('~', '～').replace('-', '～')
    if hr:
        v = re.sub(r'\s+', '', hr.group(1)).replace('~', '～')
        rec['hr'] = int(v) if v.isdigit() else v
    sp = SPO2.search(seg)
    if sp:
        rec['spo2'] = int(sp.group(1))
    return rec


def pick_scene(phase: str, name: str, scene: str) -> str:
    # Node names can be neutral on purpose ("第二次低血压" must not give away the diagnosis),
    # so match the rules against the name and the scene description together.
    text = f'{name} {scene}'
    for key, pattern in SCENE_RULES.get(phase, []):
        if re.search(pattern, text, re.I):
            return key
    return SCENE_DEFAULT.get(phase, 'surgery')


def parse_drawer(text: str):
    """Resource-drawer content, or None if the cell is not drawer content.

    Accepted forms:
        【病例】术前基本情况        病例：一句话内容
        患者：男性，56 岁          麻醉：一句话内容
        心电图：窦缓（异常）
    Text after 【…】 is the section heading shown in the drawer (optional).
    "（异常）" at the end of an item marks it as abnormal (shown highlighted).
    Returns {category: [items]}; headings go in the special key "_headings".
    """
    lines = [ln for ln in text.split('\n') if ln.strip()]
    heads = [DRAWER_HEAD.match(ln) for ln in lines]
    if sum(1 for h in heads if h) >= 2:
        out, cur, headings = {}, None, {}
        for ln, h in zip(lines, heads):
            if h:
                cur = DRAWER_CANON[h.group(1)]
                out.setdefault(cur, [])
                if h.group(2).strip():
                    headings[cur] = h.group(2).strip()
                continue
            if cur is None:
                continue
            m = ITEM.match(ln)
            label, value = (m.group(1).strip(), m.group(2).strip()) if m else ('', ln.strip())
            out[cur].append({'label': label, 'value': ABNORMAL.sub('', value), 'warn': bool(ABNORMAL.search(value))})
        if headings:
            out['_headings'] = headings
        return out
    inline = [DRAWER_LINE.match(ln) for ln in lines]
    if sum(1 for m in inline if m) >= 2:
        return {DRAWER_CANON[m.group(1)]: [{'label': '', 'value': m.group(2).strip(), 'warn': False}]
                for m in inline if m}
    return None


def find_header(sheet: Sheet):
    for r in range(1, min(sheet.max_row, 30) + 1):
        cols = {}
        for c in range(1, sheet.max_col + 1):
            v = sheet.get(r, c).strip()
            if not v:
                continue
            for key, names in HEADERS.items():
                if key in cols:
                    continue
                if v in names or any(n in v for n in names if len(n) > 1):
                    cols[key] = c
                    break
        if 'question' in cols and 'answer' in cols:
            return r, cols
    return None, {}


def parse(path: str) -> dict:
    sheets = read_workbook(path)
    issues: list[Issue] = []

    def add(level, code, message, cell='', fld='', value='', suggestion=''):
        issues.append(Issue(level, code, message, cell, LABELS.get(fld, fld), _short(value) if value else '', suggestion))

    sheet = header_row = None
    cols: dict = {}
    for s in sheets:
        header_row, cols = find_header(s)
        if header_row:
            sheet = s
            break
    if not sheet:
        add('error', 'NO_HEADER', '找不到表头：表中需要有「考题」和「答案」两列（表头文字要一致）。')
        return _result(path, None, '', {}, {}, [], [], issues)

    def ref(row, key):
        return f'{num_to_col(cols[key])}{row}' if key in cols else ''

    title = sheet.get(1, 1).strip()

    # ---- 手术通知单 (a row above the header that mentions it) ----
    notice = {'text': '', 'cell': '', 'placeholder': True}
    for r in range(1, header_row):
        row_vals = [(c, sheet.merged_value(r, c).strip()) for c in range(1, sheet.max_col + 1)]
        label = next((c for c, v in row_vals if '手术通知单' in v), None)
        if label is None:
            continue
        content_col = next((c for c, v in row_vals if c > label and v), label + 1)
        text = sheet.merged_value(r, content_col).strip()
        items = [{'label': m.group(1).strip(), 'value': m.group(2).strip()}
                 for m in (ITEM.match(ln) for ln in text.split('\n')) if m]
        notice = {'text': text, 'cell': f'{num_to_col(content_col)}{r}', 'items': items,
                  'placeholder': (not text) or bool(NOTICE_PLACEHOLDER.search(text))}
        break
    if notice['placeholder']:
        add('warning', 'NOTICE_EMPTY',
            '手术通知单还没有填写真实内容（目前是模板说明）。学生进入前阅读的患者信息会缺失。',
            notice['cell'], '手术通知单', notice['text'])

    # ---- data rows ----
    nodes: list[Node] = []
    questions: list[Question] = []
    drawer: dict = {}
    drawer_headings: dict = {}
    phase = ''
    node: Node | None = None
    prev_scene = ''
    last_record: dict | None = None
    last_record_from = ''
    seen_phases: list[str] = []
    auto_number = 0

    def cell(row, key):
        return sheet.merged_value(row, cols[key]).strip() if key in cols else ''

    def clean(row, key, text):
        """Strip developer notes, report them, and tidy whitespace."""
        notes = DEV_NOTE.findall(text)
        if notes:
            text = DEV_NOTE.sub('', text)
            add('warning', 'DEV_NOTE', '内容里夹着给开发看的备注，导入时已去掉，建议从表格中删除：' + '、'.join(notes),
                ref(row, key), key, cell(row, key), _tidy(DEV_NOTE.sub('', cell(row, key))))
        if '、、' in text:
            add('info', 'DUP_PUNCT', '有重复的顿号「、、」，导入时已合并。', ref(row, key), key, text)
        return _tidy(text)

    for r in range(header_row + 1, sheet.max_row + 1):
        raw = {k: cell(r, k) for k in cols}
        if not any(raw.get(k) for k in ('phase', 'node', 'scene', 'question', 'answer', 'display')):
            continue
        # A footer note merged across the whole table, not a data row.
        if raw.get('phase') and not any(raw.get(k) for k in ('node', 'question', 'answer')) \
                and any(m.startswith(f'A{r}:') for m in sheet.merges):
            continue

        # 流程阶段
        if raw.get('phase'):
            p = raw['phase'].replace(' ', '')
            if p not in PHASES:
                add('error', 'BAD_PHASE', f'流程阶段「{raw["phase"]}」无法识别，只能填 术前 / 术中 / 术后。',
                    ref(r, 'phase'), 'phase', raw['phase'])
            else:
                if seen_phases and PHASES.index(p) < PHASES.index(seen_phases[-1]):
                    add('warning', 'PHASE_ORDER', f'流程阶段顺序倒退：「{seen_phases[-1]}」之后又出现「{p}」。',
                        ref(r, 'phase'), 'phase', p)
                if p not in seen_phases:
                    seen_phases.append(p)
                if p != phase:
                    node = None
                phase = p
        if not phase:
            add('error', 'NO_PHASE', '第一行数据没有填写流程阶段。', ref(r, 'phase'), 'phase')
            phase = '术中'
            seen_phases.append(phase)

        # 节点名称 (blank = same node as the row above)
        name = raw.get('node', '')
        if name and (node is None or name != node.name):
            node = None
        if node is None:
            if not name:
                add('error', 'NO_NODE_NAME', '这一行开始了新的阶段，但没有填写节点名称。', ref(r, 'node'), 'node')
                name = f'未命名节点{len(nodes) + 1}'
            node = Node(id=f'n{len(nodes) + 1}', phase=phase, name=name, scene='', scene_key='', scene_image='')
            nodes.append(node)
            prev_scene = ''
        node.rows.append(r)

        # 场景与状态信息 ("同上" / review comments fall back to the row above)
        scene = raw.get('scene', '')
        if scene:
            if REVIEW_COMMENT.search(scene):
                add('warning', 'REVIEW_COMMENT', '这一格像是修改意见，不是场景描述，导入时按「同上」处理。',
                    ref(r, 'scene'), 'scene', scene)
                scene = ''
            else:
                stripped = SAME_AS_ABOVE.sub('', scene)
                if stripped != scene and stripped:
                    add('info', 'SAME_AS_ABOVE_TAIL', '场景描述末尾的「同上」已去掉。', ref(r, 'scene'), 'scene', scene)
                scene = clean(r, 'scene', stripped)
        scene = scene or prev_scene
        prev_scene = scene
        if not node.scene and scene:
            node.scene = scene

        # 页面展示信息
        display = raw.get('display', '')
        if display:
            parsed = parse_drawer(display)
            if parsed is not None:
                drawer_headings.update(parsed.pop('_headings', {}))
                for k, v in parsed.items():
                    drawer.setdefault(k, []).extend(v)
                headed = any(DRAWER_HEAD.match(ln) for ln in display.split('\n'))
                if DRAWER_PLACEHOLDER.search(display) and not headed:
                    add('warning', 'DRAWER_PLACEHOLDER',
                        '这一格只写了资料抽屉要展示哪些类别（病例 / 麻醉 / 检验 / 用药），没有具体内容。'
                        '学生点开资料抽屉会看不到这些信息。', ref(r, 'display'), 'display', display)
                display = ''
            elif REVIEW_COMMENT.search(display) and len(display) < 80:
                add('warning', 'REVIEW_COMMENT', '这一格像是修改意见，不是病例资料，导入时按空白处理。',
                    ref(r, 'display'), 'display', display)
                display = ''
            else:
                display = clean(r, 'display', display)
        series = extract_series(display)
        rec = series[-1] if series else None
        if rec:
            last_record, last_record_from = rec, ref(r, 'display')

        # 考题 / 答案
        q_text, a_text = raw.get('question', ''), raw.get('answer', '')
        if not q_text and not a_text:
            if display:
                node.history = (node.history + '\n' + display).strip()
                if rec:
                    node.record = rec
            continue
        if q_text and not a_text:
            add('error', 'NO_ANSWER', '有考题但没有答案。', ref(r, 'answer'), 'answer')
        if a_text and not q_text:
            add('error', 'NO_QUESTION', '有答案但没有考题。', ref(r, 'question'), 'question')

        auto_number += 1
        m = Q_PREFIX.match(q_text)
        number = int(m.group(1)) if m else auto_number
        if q_text and not m:
            add('info', 'NO_Q_NUMBER', f'考题没有写「考题N：」题号，按顺序编为第 {number} 题。',
                ref(r, 'question'), 'question', q_text, f'考题{number}：{q_text}')
        q_body = clean(r, 'question', Q_PREFIX.sub('', q_text, count=1))
        am = A_PREFIX.match(a_text)
        if am and int(am.group(1)) != number:
            add('warning', 'ANSWER_NUMBER', f'答案标的是【问题{am.group(1)}】，但这一行是考题{number}，请核对是否错行。',
                ref(r, 'answer'), 'answer', a_text)
        a_body = clean(r, 'answer', A_PREFIX.sub('', a_text, count=1))
        if q_body and len(q_body) < 4:
            add('warning', 'SHORT_QUESTION', '考题内容过短，请确认是否完整。', ref(r, 'question'), 'question', q_text)
        if a_text and len(a_body) < 10:
            add('warning', 'SHORT_ANSWER', '答案过短，请确认是否完整。', ref(r, 'answer'), 'answer', a_text)

        record, record_from = (rec, ref(r, 'display')) if rec else (last_record, last_record_from)
        if phase != '术中':
            record, record_from = (rec, ref(r, 'display') if rec else '')
        q = Question(number=number, node=node.id, phase=phase, text=q_body, reference=a_body, context=display,
                     record=record, record_from=record_from, row=r, note=raw.get('note', ''),
                     scene=scene, series=series if phase == '术中' and len(series) > 1 else None,
                     cells={'question': ref(r, 'question'), 'answer': ref(r, 'answer'), 'display': ref(r, 'display')})
        questions.append(q)
        node.questions.append(number)

    # ---- whole-case checks ----
    if not questions:
        add('error', 'NO_QUESTIONS', '表中没有识别到任何考题。')
    nums = [q.number for q in questions]
    for n in sorted({n for n in nums if nums.count(n) > 1}):
        rows = [q.cells['question'] for q in questions if q.number == n]
        add('error', 'DUP_NUMBER', f'题号 {n} 重复出现（{"、".join(rows)}）。', rows[0], 'question')
    if nums:
        missing = sorted(set(range(1, max(nums) + 1)) - set(nums))
        if missing:
            add('warning', 'NUMBER_GAP', '题号不连续，缺少：' + '、'.join(map(str, missing)) + '。')
    for p in PHASES:
        if p not in seen_phases and questions:
            add('warning', 'MISSING_PHASE', f'表中没有「{p}」阶段，游戏会跳过这一部分。')
    for n in nodes:
        n.scene_key = pick_scene(n.phase, n.name, n.scene)
        n.scene_image = SCENE_IMAGES[n.scene_key]
        if n.phase == '术中':
            recs = [q.record for q in questions if q.node == n.id] + [n.record]
            if not any(recs):
                add('warning', 'NO_VITALS', f'术中节点「{n.name}」没有可用的监护读数（如 BP 120/70、HR 80次/分、SpO₂ 98%），'
                    '监护屏会显示「—」。', f'{num_to_col(cols["display"])}{n.rows[0]}' if 'display' in cols else '',
                    'display')
        if not n.questions and not n.history:
            add('warning', 'EMPTY_NODE', f'节点「{n.name}」既没有考题也没有病程资料。',
                f'{num_to_col(cols["node"])}{n.rows[0]}' if 'node' in cols else '', 'node', n.name)

    result = _result(path, sheet, title, notice, drawer, nodes, questions, issues)
    result['drawerHeadings'] = drawer_headings
    return result


def _result(path, sheet, title, notice, drawer, nodes, questions, issues):
    order = {'error': 0, 'warning': 1, 'info': 2}
    issues = sorted(issues, key=lambda i: order[i.level])
    return {
        'schema': 1,
        'source': {'file': os.path.basename(path), 'sheet': sheet.name if sheet else '',
                   'parsedAt': _dt.datetime.now().isoformat(timespec='seconds')},
        'title': title,
        'notice': notice,
        'drawerSpec': drawer,
        'drawerHeadings': {},
        'nodes': [asdict(n) for n in nodes],
        'questions': [asdict(q) for q in questions],
        'issues': [asdict(i) for i in issues],
        'summary': {lvl: sum(1 for i in issues if i.level == lvl) for lvl in ('error', 'warning', 'info')},
    }


def format_report(case: dict) -> str:
    out = []
    s = case['summary']
    out.append(f'《{case["title"] or case["source"]["file"]}》  工作表：{case["source"]["sheet"]}')
    out.append(f'识别到 {len(case["nodes"])} 个节点、{len(case["questions"])} 道考题；'
               f'必须修改 {s["error"]} 项，提醒 {s["warning"]} 项，自动处理 {s["info"]} 项。')
    notice = case['notice'] or {}
    out.append('手术通知单：' + ('未填写' if notice.get('placeholder', True)
                              else f'{len(notice.get("items", []))} 项（' + '、'.join(i['label'] for i in notice.get('items', [])) + '）'))
    drawer = case['drawerSpec'] or {}
    out.append('资料抽屉：' + ('未填写' if not drawer else '，'.join(
        f'{k} {len(v)} 项' + (f'（{sum(1 for i in v if i.get("warn"))} 项标红）' if any(i.get('warn') for i in v) else '')
        for k, v in drawer.items())))
    out.append('')
    out.append('节点：')
    for n in case['nodes']:
        qs = '、'.join(str(x) for x in n['questions']) or '无考题（病程阅读）'
        rec = ''
        if n['record']:
            rec = '  监护 ' + ' '.join(f'{k}={v}' for k, v in n['record'].items())
        out.append(f'  [{n["phase"]}] {n["name"]}  场景图 {n["scene_key"]}  考题 {qs}{rec}')
    out.append('')
    out.append('考题：')
    for q in case['questions']:
        rec = ''
        if q['record']:
            rec = '  监护 ' + ' '.join(f'{k}={v}' for k, v in q['record'].items()) + \
                  (f'（取自 {q["record_from"]}）' if q['record_from'] else '')
        out.append(f'  {q["number"]:>2}. {_short(q["text"], 40)}  答案 {len(q["reference"])} 字{rec}')
    names = {'error': '必须修改', 'warning': '提醒', 'info': '已自动处理'}
    for lvl in ('error', 'warning', 'info'):
        items = [i for i in case['issues'] if i['level'] == lvl]
        if not items:
            continue
        out.append('')
        out.append(f'{names[lvl]}（{len(items)}）：')
        for i in items:
            where = f'[{i["cell"]}{" " + i["field"] if i["field"] else ""}] ' if i['cell'] else ''
            out.append(f'  - {where}{i["message"]}')
            if i['value']:
                out.append(f'      当前内容：{i["value"]}')
    return '\n'.join(out)


def main(argv=None):
    ap = argparse.ArgumentParser(description='识别案例信息填写表并检查缺项')
    ap.add_argument('xlsx')
    ap.add_argument('--json', help='把识别结果写成 JSON 文件')
    args = ap.parse_args(argv)
    case = parse(args.xlsx)
    if args.json:
        with open(args.json, 'w', encoding='utf-8') as f:
            json.dump(case, f, ensure_ascii=False, indent=2)
    print(format_report(case))
    return 1 if case['summary']['error'] else 0


if __name__ == '__main__':
    sys.exit(main())
