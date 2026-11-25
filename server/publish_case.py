"""Turn a case sheet into the file the game loads, and list it in the case index.

    python server/publish_case.py cases/<病例目录>            # 发布（表格有错误时拒绝）
    python server/publish_case.py cases/<病例目录> --check    # 只检查，不写文件

A case directory holds exactly one .xlsx at its top level (source material can
sit in a sub-folder). Publishing writes
    anesthesia-game/cases/<病例目录>/case.js   window.CASE_DATA = {...}
    anesthesia-game/cases/index.js             window.CASE_INDEX = [...]

Presentation details the sheet's columns cannot express come from the 备注
column, one per line (all optional; sensible defaults otherwise):
    标题：麻醉前访视            short title of a 术前 question
    资料：检验、用药            drawers to point at for this question
    事件：心律失常              alarm banner when the question opens
    时限：100                  answer time in seconds
    交互：右侧下拉选择ASA 分级（Ⅰ 级／Ⅱ 级／Ⅲ 级／Ⅳ 级），正确为 Ⅲ 级；文本框填写分级依据。
    画面：讨论                 this question shows another picture (讨论 / 全景 / 病房 / 办公室 / …)
    监护：未连接               术中题目：隐藏麻醉机和监护屏（尚未连接监护）
    示意图：人体               画面中间显示人体循环示意图
"""
from __future__ import annotations

import argparse
import glob
import hashlib
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from case_parser import parse, format_report, SCENE_IMAGES  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAME_CASES = os.environ.get('GAME_CASES_DIR') or os.path.join(ROOT, 'anesthesia-game', 'cases')

TAB_KEYS = {'病例': 'case', '麻醉': 'anes', '检验': 'lab', '用药': 'drug'}
DRAWER_DEFAULT_HEADING = {'case': '基本情况', 'anes': '麻醉评估', 'lab': '检查检验', 'drug': '用药记录'}
GESTURES = {'entry': 'entry', 'induction': 'induction', 'bloodloss': 'decision', 'shock': 'decision'}
EVENT_SCENES = {'bloodloss', 'shock'}       # the first question there opens with an alarm banner
PREOP_LOCATIONS = {'ward': '病房床旁', 'preparation': '手术室 · 麻醉前准备',
                   'office': '麻醉科办公室', 'transport': '转运途中'}
DEFAULT_TIME = 100
# 备注「画面：…」可选的画面（名称 → 场景图键）；图片路径见 case_parser.SCENE_IMAGES。
SCENE_NAMES = {'病房': 'ward', '床旁': 'ward', '办公室': 'office', '准备': 'preparation', '转运': 'transport',
               '讨论': 'discussion', '全景': 'panorama', '远景': 'panorama', '入室': 'entry', '诱导': 'induction',
               '手术': 'surgery', '出血': 'bloodloss', '休克': 'shock', 'ICU': 'icu', '监护室': 'icu'}
SCENE_LOCATIONS = {'discussion': '麻醉科 · 术前讨论', 'panorama': '手术室'}
# 备注「示意图：…」可选的示意图。
DIAGRAMS = {'人体': 'assets/diagrams/body-circulation.svg', '循环': 'assets/diagrams/body-circulation.svg'}
TIME = re.compile(r'(?<![\d.])(\d{1,2}):(\d{2})(?!\d)')
DIRECTIVE = re.compile(r'^\s*(标题|资料|事件|时限|交互|画面|监护|示意图)\s*[：:]\s*(.*?)\s*$')
DROPDOWN = re.compile(r'下拉选择\s*(.+?)\s*[（(](.+?)[）)]\s*[，,]?\s*正确为\s*(.+?)\s*(?:[；;。]|$)')
TEXT_LABEL = re.compile(r'文本框填写\s*(.+?)\s*(?:[；;。]|$)')


class PublishError(Exception):
    pass


def directives(note: str) -> dict:
    out = {}
    for line in (note or '').split('\n'):
        m = DIRECTIVE.match(line)
        if m:
            out[m.group(1)] = m.group(2)
    return out


def scene_override(q: dict, d: dict):
    """(scene key, image path) from 「画面：…」, or (None, None)."""
    value = d.get('画面', '')
    if not value:
        return None, None
    key = next((k for name, k in SCENE_NAMES.items() if name in value), None)
    if not key:
        raise PublishError(f'考题 {q["number"]} 的备注「画面：{value}」无法识别，可选：' + '、'.join(SCENE_NAMES) + '。')
    return key, SCENE_IMAGES[key]


def diagram_for(q: dict, d: dict):
    value = d.get('示意图', '')
    if not value:
        return None
    path = next((p for name, p in DIAGRAMS.items() if name in value), None)
    if not path:
        raise PublishError(f'考题 {q["number"]} 的备注「示意图：{value}」无法识别，可选：' + '、'.join(DIAGRAMS) + '。')
    return path


def monitor_off(d: dict) -> bool:
    return bool(re.search(r'未连接|未上|无|关闭|不显示', d.get('监护', '')))


def tabs_for(q: dict, d: dict) -> list:
    if '资料' in d:
        names = [n.strip() for n in re.split(r'[、,，/／\s]+', d['资料']) if n.strip()]
        return [TAB_KEYS[n] for n in names if n in TAB_KEYS]
    return ['case'] if q['context'] else []


def minutes(text: str):
    m = TIME.search(text or '')
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


def short_title(text: str) -> str:
    """Fallback 术前 title from the question text, e.g. 该患者的麻醉方式如何选择？ -> 麻醉方式."""
    t = re.sub(r'^该患者(的)?', '', text)
    t = re.sub(r'[（(].*?[）)]', '', t)
    t = re.sub(r'(如何选择|是什么|包括哪些内容|有哪些|如何处理|及其?依据|的重点)?[？?。！!]*$', '', t)
    return t[:10] or text[:10]


# ---------------------------------------------------------------- scene picture folders
# anesthesia-game/assets/scenes/<病例>/<阶段>/<节点>/<题号>/  —  pictures for each node and question.
# A question uses its own folder's pictures, otherwise the node folder's; with several pictures one is
# picked at random for each run. Folders are matched by node name and by question number (q05…), so
# renaming a question in the sheet keeps its folder. Each folder holds a 提示词.md for generating pictures.
SCENES_ROOT = os.environ.get('SCENES_DIR') or os.path.join(ROOT, 'anesthesia-game', 'assets', 'scenes')
IMAGE_EXT = ('.png', '.jpg', '.jpeg', '.webp')
PHASE_DIRS = {'术前': '1-术前', '术中': '2-术中', '术后': '3-术后'}
PROMPT_MD = '提示词.md'


def folder_name(text: str, limit: int = 14) -> str:
    return re.sub(r'[\\/:*?"<>|\s，,。；;？?！!（）()、]+', '', text or '')[:limit] or '未命名'


class SceneFolders:
    def __init__(self, case_id: str, create: bool):
        self.case_id, self.create = case_id, create
        self.base = os.path.join(SCENES_ROOT, case_id)

    def _child(self, parent: str, match, new_name: str) -> str:
        if os.path.isdir(parent):
            for name in sorted(os.listdir(parent)):
                if os.path.isdir(os.path.join(parent, name)) and match(name):
                    return name
        if self.create:
            os.makedirs(os.path.join(parent, new_name), exist_ok=True)
        return new_name

    def node(self, phase: str, index: int, name: str) -> str:
        parent = os.path.join(self.base, PHASE_DIRS[phase])
        want = folder_name(name)
        found = self._child(parent, lambda n: n.split('-', 1)[-1] == want, f'{index}-{want}')
        return f'{PHASE_DIRS[phase]}/{found}'

    def question(self, node_rel: str, number: int, title: str) -> str:
        parent = os.path.join(self.base, *node_rel.split('/'))
        prefix = f'q{number:02d}'
        found = self._child(parent, lambda n: n == prefix or n.startswith(prefix + '-'), f'{prefix}-{folder_name(title, 10)}')
        return f'{node_rel}/{found}'

    def url(self, rel: str) -> str:
        return f'assets/scenes/{self.case_id}/{rel}'

    def prompt_md(self, rel: str, heading: str, lines: list):
        path = os.path.join(self.base, *rel.split('/'), PROMPT_MD)
        if not self.create or os.path.exists(path):
            return
        body = [f'# {heading}', '', *lines, '',
                '## 图片规则', '',
                '- 把生成好的图片（.png / .jpg / .webp，横向 16:9，约 1672×941）直接放进本文件夹，刷新游戏即可，不需要重新发布。',
                '- 本文件夹有多张图片时，每次考核随机选一张；题号文件夹没有图片时，使用上一级节点文件夹的图片。',
                '- 风格与通用要求见本病例文件夹的「通用提示词.md」。', '',
                '## 本画面提示词', '',
                '> （请补充：在通用提示词后接上本画面要表现的人物、动作和视角。）', '']
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            f.write('\n'.join(body))

    def index(self) -> dict:
        """{'assets/scenes/<病例>/…/<文件夹>': [图片文件名…]} for every folder that has pictures."""
        out = {}
        for root, _, files in os.walk(self.base):
            pics = sorted(f for f in files if f.lower().endswith(IMAGE_EXT))
            if pics:
                rel = os.path.relpath(root, self.base).replace(os.sep, '/')
                out[self.url(rel)] = pics
        return out


def build(case: dict, case_id: str, create_folders: bool = False) -> dict:
    nodes, questions = case['nodes'], case['questions']
    by_node = {}
    for q in questions:
        by_node.setdefault(q['node'], []).append(q)
    folders = SceneFolders(case_id, create_folders)
    node_dir, phase_count = {}, {}
    for n in nodes:
        phase_count[n['phase']] = phase_count.get(n['phase'], 0) + 1
        node_dir[n['id']] = folders.node(n['phase'], phase_count[n['phase']], n['name'])
        folders.prompt_md(node_dir[n['id']], f'{n["phase"]} · {n["name"]}（节点画面）', [
            f'用途：节点「{n["name"]}」的默认画面；本节点下的题号文件夹没有图片时使用。',
            f'场景与状态信息：{n["scene"] or "（未填写）"}'])

    def q_dir(q, title):
        rel = folders.question(node_dir[q['node']], q['number'], title)
        folders.prompt_md(rel, f'考题 {q["number"]} · {title}', [
            f'题目：{q["text"]}',
            f'现场情况：{q.get("scene") or "（未填写）"}'])
        return folders.url(rel)

    # ---- resource drawers ----
    info = {}
    headings = case.get('drawerHeadings', {})
    for name, key in TAB_KEYS.items():
        rows = [[i['label'], i['value']] + (['warn'] if i.get('warn') else [])
                for i in case['drawerSpec'].get(name, [])]
        sections = [{'h': headings.get(name, DRAWER_DEFAULT_HEADING[key]), 'rows': rows}] if rows else []
        info[key] = {'title': name, 'sections': sections}

    # ---- 术前: one screen per question ----
    preop = []
    for n in (n for n in nodes if n['phase'] == '术前'):
        for q in by_node.get(n['id'], []):
            d = directives(q['note'])
            title = d.get('标题') or short_title(q['text'])
            stage = {'id': f'q{q["number"]}', 'number': q['number'], 'name': title, 'short': title,
                     'scene': n['scene_key'], 'tab': (tabs_for(q, d) or ['case'])[0] if '资料' in d else 'case',
                     'location': PREOP_LOCATIONS.get(n['scene_key'], n['name']),
                     'question': f'考题 {q["number"]} · {q["text"]}', 'text': q['text'],
                     'reference': q['reference']}
            inter = d.get('交互', '')
            dd = DROPDOWN.search(inter)
            if dd:
                options = [o.strip() for o in re.split(r'[／/、]', dd.group(2)) if o.strip()]
                stage['fields'] = [{'id': f'f{q["number"]}', 'label': dd.group(1).strip(),
                                    'options': options, 'expected': dd.group(3).strip()}]
            tl = TEXT_LABEL.search(inter)
            if tl:
                stage['answerLabel'] = tl.group(1).strip()
            # Picture: question folder → 画面 note → node folder → default for the scene kind.
            stage['imageDirs'] = [q_dir(q, title)]
            key, image = scene_override(q, d)
            if key:
                stage['image'] = image
                stage['location'] = SCENE_LOCATIONS.get(key) or PREOP_LOCATIONS.get(key, stage['location'])
            else:
                stage['imageDirs'].append(folders.url(node_dir[n['id']]))
                stage['image'] = SCENE_IMAGES.get(n['scene_key'], '')
            diagram = diagram_for(q, d)
            if diagram:
                stage['diagram'] = diagram
            preop.append(stage)

    # ---- 术中: one node per stage on the timeline ----
    stages = []
    base = None
    last_clock = -10
    for n in (n for n in nodes if n['phase'] == '术中'):
        qs = by_node.get(n['id'], [])
        texts = [q['context'] for q in qs] + [n['history']]
        t = next((m for m in (minutes(x) for x in texts) if m is not None), None)
        if t is not None and base is None:
            base = t
        clock = (t - base) % (24 * 60) if t is not None else last_clock + 10
        clock = max(clock, last_clock + 1)
        last_clock = clock
        game_qs = []
        for i, q in enumerate(qs):
            d = directives(q['note'])
            item = {'text': q['text'], 'reference': q['reference'], 'context': q['context'],
                    'type': 'written', 'number': q['number'],
                    'time': int(re.sub(r'\D', '', d['时限']) or DEFAULT_TIME) if '时限' in d else DEFAULT_TIME,
                    'options': [], 'record': q['record'], 'tabs': tabs_for(q, d)}
            event = d.get('事件') or (n['name'] if i == 0 and n['scene_key'] in EVENT_SCENES else '')
            if event:
                item['event'] = event
            if q.get('scene'):
                item['scene'] = q['scene']     # 现场情况 shown above the question
            if q.get('series'):
                item['series'] = q['series']   # monitor plays from the first to the last time point
            item['imageDirs'] = [q_dir(q, d.get('标题') or short_title(q['text']))]
            key, image = scene_override(q, d)
            if image:
                item['image'] = image          # 画面 note (used when the question folder is empty)
            if monitor_off(d):
                item['monitor'] = False        # anesthesia machine and monitor hidden (not connected yet)
            game_qs.append(item)
        first_tabs = next((q['tabs'] for q in game_qs if q['tabs']), None)
        nav = first_tabs[0] if first_tabs else ('lab' if '血气' in n['history'] else 'case')
        stage = {'id': f'{n["scene_key"]}-{n["id"]}', 'name': n['name'], 'clock': clock * 60,
                 'scene': n['name'], 'intro': n['scene'], 'image': n['scene_image'], 'navHint': nav,
                 'imageDirs': [folders.url(node_dir[n['id']])], 'questions': game_qs}
        if n['scene_key'] in GESTURES:
            stage['gesture'] = GESTURES[n['scene_key']]
        if n['history']:
            stage['history'] = n['history']
            stage['record'] = n['record']
        stages.append(stage)

    # Airway state: every node after the induction node is anesthetized and intubated.
    keys = [s['id'].split('-')[0] for s in stages]
    if 'induction' in keys:
        k = keys.index('induction')
    else:
        k = next((i - 1 for i, key in enumerate(keys) if key in ('surgery', 'bloodloss', 'shock')), len(keys))
    for i, s in enumerate(stages):
        s['anesthetized'] = s['intubated'] = i > k

    post = [q for q in questions if q['phase'] == '术后']
    review = None
    if post:
        q = post[0]
        review = {'number': q['number'], 'text': q['text'], 'reference': q['reference'], 'context': q['context'],
                  'imageDirs': [q_dir(q, short_title(q['text'])), folders.url(node_dir[q['node']])],
                  'image': SCENE_IMAGES['icu']}

    notice_items = [[i['label'], i['value']] for i in (case['notice'] or {}).get('items', [])]
    surgery = next((v for k, v in notice_items if '手术' in k), '') or case['title']
    return {
        'id': case_id, 'system': '临床镜像', 'surgery': surgery,
        'notice': notice_items, 'info': info,
        'preop': {'stages': preop}, 'stages': stages, 'review': review,
        'totalQuestions': len(questions),
        'flow': [
            {'phase': p, 'numbers': [q['number'] for q in questions if q['phase'] == p]}
            for p in ('术前', '术中', '术后')
        ],
        # Pictures found in the scene folders at publish time; the server's /api/scene-index gives the live list.
        'sceneIndex': folders.index(),
        'source': case['source'],
    }


def find_sheet(case_dir: str) -> str:
    sheets = [p for p in glob.glob(os.path.join(case_dir, '*.xlsx')) if not os.path.basename(p).startswith('~$')]
    if len(sheets) != 1:
        raise PublishError(f'{case_dir} 顶层应有且只有一个 .xlsx 表格，现在有 {len(sheets)} 个。')
    return sheets[0]


def write_index():
    entries = []
    for path in sorted(glob.glob(os.path.join(GAME_CASES, '*', 'case.js'))):
        case_id = os.path.basename(os.path.dirname(path))
        with open(path, 'rb') as f:
            raw = f.read()
        data = json.loads(raw.decode('utf-8').split('=', 1)[1].rstrip().rstrip(';'))
        entries.append({'id': case_id, 'surgery': data['surgery'], 'questions': data['totalQuestions'],
                        'version': hashlib.sha256(raw).hexdigest()[:12]})
    with open(os.path.join(GAME_CASES, 'index.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* 已发布的病例，由 server/publish_case.py 生成。 */\n')
        f.write('window.CASE_INDEX = ' + json.dumps(entries, ensure_ascii=False, indent=1) + ';\n')
    return entries


def publish(case_dir: str, check_only: bool = False):
    case_dir = os.path.abspath(case_dir)
    case_id = os.path.basename(case_dir.rstrip('\\/'))
    if not re.fullmatch(r'[A-Za-z0-9_-]+', case_id):
        raise PublishError(f'病例目录名「{case_id}」只能用英文字母、数字、- 和 _（会出现在网址里）。')
    case = parse(find_sheet(case_dir))
    if case['summary']['error']:
        raise PublishError('表格还有必须修改的问题，未发布：\n' + format_report(case))
    game = build(case, case_id, create_folders=not check_only)
    if check_only:
        return case, game, None
    out_dir = os.path.join(GAME_CASES, case_id)
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, 'case.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* 由 server/publish_case.py 从《案例信息填写表》生成，请勿手改；改表格后重新发布。 */\n')
        f.write('window.CASE_DATA = ' + json.dumps(game, ensure_ascii=False, indent=1) + ';\n')
    return case, game, write_index()


def main(argv=None):
    ap = argparse.ArgumentParser(description='把案例信息填写表发布为游戏病例')
    ap.add_argument('case_dir')
    ap.add_argument('--check', action='store_true', help='只检查，不写文件')
    args = ap.parse_args(argv)
    try:
        case, game, index = publish(args.case_dir, args.check)
    except PublishError as e:
        print(e)
        return 1
    print(format_report(case))
    print()
    if index is None:
        print('检查通过（未写文件）。')
    else:
        print(f'已发布：anesthesia-game/cases/{game["id"]}/case.js；病例列表共 {len(index)} 个。')
    return 0


if __name__ == '__main__':
    sys.exit(main())
