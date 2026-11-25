"""Export the case that the game currently ships into a 《案例信息填写表》 .xlsx.

The web game's questions and answers are the reference version. This writes them
back into the hospital's sheet layout (same columns, colours and widths as the
original form) and fills the two parts the original form left as placeholders:
  * B3 手术通知单: one "项目：内容" per line;
  * 资料抽屉 in the first node's 页面展示信息 cell: 【病例】【麻醉】【检验】【用药】 blocks,
    "（异常）" after an item marks it red.

Dev tool, not used by the LAN server: needs openpyxl and Node.js.
  python server/tools/export_game_case.py <style-template.xlsx> <out.xlsx>
"""
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile

from openpyxl import load_workbook
from openpyxl.styles import Alignment, Font

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# 迁移前游戏里写死的病例数据快照（游戏现在改读发布出的病例文件）。
GAME = os.path.join(ROOT, 'server', 'tests', 'fixtures', 'legacy-game-data')
NODE = os.environ.get('NODE') or shutil.which('node') or \
    r'C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'

DUMP_JS = r"""
global.window = {};
const vm = require('vm'), fs = require('fs'), path = require('path');
for (const f of ['js/clinical-questions.js', 'js/case-lc.js', 'js/case-lc-preop.js'])
  vm.runInThisContext(fs.readFileSync(path.join(process.argv[2], f), 'utf8'));
const C = window.CASE_LC;
fs.writeFileSync(process.argv[3], JSON.stringify({
  bank: window.CLINICAL_QUESTIONS, info: C.info, surgery: C.surgery,
  stages: C.stages.map(s => ({id: s.id, name: s.name, history: s.history || '',
    questions: s.questions.map(q => ({number: q.number, context: q.context || '', tabs: q.tabs || [],
      event: q.event || '', time: q.time}))})),
  preop: C.preop.stages,
}));
"""

# Notice sheet shown on the start screen (index.html #startOverlay).
NOTICE = [
    ('性别 / 年龄', '男 / 56 岁'),
    ('身高 / 体重', '175 cm / 58 kg'),
    ('体质指数', '18.95'),
    ('拟行手术', '右半肝切除 + 肝内结石取出 + 胆肠吻合口切除重建术'),
    ('术前诊断', '肝内胆管结石伴胆管炎、胆汁性肝硬化。'),
    ('术前访视', '患者消瘦，神志清楚，能配合。既往有 4 次胆道手术史。吸烟 40 年，未戒烟。'),
]

# Scene descriptions written by the doctors (original sheet, column C), with the
# developer notes and review comments removed. Induction follows the current
# game: the patient is already intubated in that scene.
SCENES = {
    'visit': '病房床旁。患者男性，消瘦。',
    'prep': '手术室（无患者）。',
    'entry': '手术室。患者平卧于手术床，外科医生、麻醉医生、手术护士均已到场，监护仪已连接。',
    'induction': '手术室。麻醉医生经静脉推注诱导药物，气管插管成功后接麻醉机机械通气，护士在旁协助。',
    'surgery': '手术室：麻醉维持阶段。',
    'bloodloss': '手术进行中，右半肝离断阶段。监护显示血压进行性下降、心率增快（ABP 最低53/21mmHg、MAP 31mmHg，'
                 'HR 95次/分）；与台上台下共同评估出血量约2300ml；SpO₂ 100%。',
    'shock': '手术进行中，手术约6小时，右半肝已切除、胆肠吻合过半。肝创面弥漫渗血，外科多种止血方法无效，'
             '但无明确大血管出血灶；血压持续低、心率快，反复出现室上速与室速，循环难以维持。',
    'icu': 'ICU床旁。患者带气管导管，去甲肾上腺素泵入维持血压，腹腔留置填塞纱条与引流管；监护仪显示心率、血压、SpO₂；'
           '床旁可见输血记录与化验单。',
}

INSTRUCTIONS = (
    '请医生补充实际临床流程、教学重点、考题和交互要求。填写规则：① 每道题占一行，考题写成「考题N：题干」，答案写成「【问题N】答案」；'
    '② 同一节点的多道题逐行填写，节点名称每行重复填写；没有考题的节点（只看病程）考题、答案留空；'
    '③「页面展示信息」中带时间的 BP/ABP、HR、SpO₂（如「14:30 ABP 70/52mmHg、HR 132次/分、SpO₂ 100%」）会显示在监护仪上，没写的沿用上一条；'
    '④ 第一个节点的「页面展示信息」填写资料抽屉，用【病例】【麻醉】【检验】【用药】分段，每行「项目：内容」，异常项末尾加「（异常）」；'
    '⑤ 给开发的修改意见请写在「备注」列，不要写进考题、答案或资料里。'
)


def dump_game():
    with tempfile.TemporaryDirectory() as tmp:
        js, out = os.path.join(tmp, 'dump.js'), os.path.join(tmp, 'game.json')
        with open(js, 'w', encoding='utf-8') as f:
            f.write(DUMP_JS)
        subprocess.run([NODE, js, GAME, out], check=True)
        with open(out, encoding='utf-8') as f:
            return json.load(f)


def drawer_text(info):
    titles = {'case': '病例', 'anes': '麻醉', 'lab': '检验', 'drug': '用药'}
    lines = []
    for key, title in titles.items():
        heading = info[key]['sections'][0]['h'] if info[key]['sections'] else ''
        lines.append(f'【{title}】{heading}')
        for section in info[key]['sections']:
            for row in section['rows']:
                label, value = row[0], row[1]
                warn = len(row) > 2 and row[2] == 'warn'
                lines.append(f'{label}：{value}' + ('（异常）' if warn else ''))
    return '\n'.join(lines)


TAB_NAMES = {'case': '病例', 'anes': '麻醉', 'lab': '检验', 'drug': '用药'}


def notes_for_preop(stage):
    lines = [f'标题：{stage["name"]}', f'资料：{TAB_NAMES[stage["tab"]]}']
    for f in stage.get('fields', []):
        lines.append(f'交互：右侧下拉选择{f["label"]}（{"／".join(f["options"])}），正确为 {f["expected"]}；'
                     f'文本框填写{stage.get("answerLabel", "作答记录")}。')
    return '\n'.join(lines)


def notes_for_operative(q):
    """Only what the defaults would not produce (see server/publish_case.py)."""
    lines = []
    default_tabs = ['case'] if q['context'] else []
    if q['tabs'] != default_tabs:
        lines.append('资料：' + ('、'.join(TAB_NAMES[t] for t in q['tabs']) or '无'))
    if q.get('event'):
        lines.append(f'事件：{q["event"]}')
    if q.get('time', 100) != 100:
        lines.append(f'时限：{q["time"]}')
    return '\n'.join(lines)


def build_rows(game):
    bank = game['bank']
    stages = {s['id']: s for s in game['stages']}
    preop = {s['number']: s for s in game['preop']}

    def q(n):
        return f'考题{n}：{bank[str(n)]["text"]}', f'【问题{n}】\n{bank[str(n)]["reference"]}'

    rows = []
    rows.append(['术前', '病例浏览与床旁访视', SCENES['visit'], *q(1), drawer_text(game['info']), notes_for_preop(preop[1])])
    rows.append(['术前', '病例浏览与床旁访视', SCENES['visit'], *q(2), '', notes_for_preop(preop[2])])
    rows.append(['术前', '麻醉前准备', SCENES['prep'], *q(3), '', notes_for_preop(preop[3])])
    rows.append(['术前', '麻醉前准备', SCENES['prep'], *q(4), '', notes_for_preop(preop[4])])
    for sid in ('entry', 'induction', 'surgery', 'bloodloss', 'shock'):
        st = stages[sid]
        if not st['questions']:
            rows.append(['术中', st['name'], SCENES[sid], '', '', st['history'], ''])
        for item in st['questions']:
            rows.append(['术中', st['name'], SCENES[sid], *q(item['number']), item['context'], notes_for_operative(item)])
    rows.append(['术后', '术后随访与复盘', SCENES['icu'], *q(16), bank['16'].get('context', ''), ''])
    return rows


def row_height(values, widths):
    """Rough height in points so wrapped text is fully visible (CJK ≈ 2 width units)."""
    lines = 1
    for v, w in zip(values, widths):
        per_line = max(4, int(w / 2.05))
        n = sum(max(1, math.ceil(len(seg) / per_line)) for seg in str(v or '').split('\n'))
        lines = max(lines, n)
    return min(409, 14.5 * lines + 8)


def main(template, out):
    game = dump_game()
    wb = load_workbook(template)
    ws = wb.worksheets[0]
    widths = [ws.column_dimensions[c].width for c in 'ABCDEFG']

    ws['A2'] = INSTRUCTIONS
    ws.row_dimensions[2].height = row_height([INSTRUCTIONS], [sum(widths)])
    ws['A3'] = '手术通知单'
    notice = '\n'.join(f'{k}：{v}' for k, v in NOTICE)
    ws['B3'] = notice
    ws['B3'].font = Font(name=ws['B3'].font.name, size=10, color='FF111827')
    ws['B3'].alignment = Alignment(wrap_text=True, vertical='top', horizontal='left')
    ws.row_dimensions[3].height = row_height([notice], [sum(widths[1:])])

    rows = build_rows(game)
    first, last_old = 5, ws.max_row
    for i, values in enumerate(rows):
        r = first + i
        for c, v in enumerate(values, 1):
            cell = ws.cell(row=r, column=c)
            cell.value = v or None
            cell.alignment = Alignment(wrap_text=True, vertical='top')
        ws.row_dimensions[r].height = row_height(values, widths)
    # Clear anything left below (the original had 17 data rows and a footer).
    for r in range(first + len(rows), last_old + 1):
        for c in range(1, 8):
            cell = ws.cell(row=r, column=c)
            if cell.__class__.__name__ != 'MergedCell':
                cell.value = None
    wb.save(out)
    print(f'已写入 {out}：{len(rows)} 行')


if __name__ == '__main__':
    main(*sys.argv[1:3])
