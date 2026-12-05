"""LAN server: the game at /, the case admin at /admin/, its JSON API at /api/.

Started by lan_server.py. Standard library only.

Login is OFF by default: anyone who can reach the server can manage cases.
Set ADMIN_REQUIRE_LOGIN=1 before starting to require an admin login again
(accounts: python server/set_admin_password.py). Every POST must carry the
header  X-Requested-With: case-admin  so other websites cannot submit to it.

API:
    GET  /api/status                       是否已设置管理员账号、当前登录用户
    POST /api/login   {username,password}
    POST /api/logout
    GET  /api/cases                        病例列表
    POST /api/cases/new?id=<病例ID>         新建病例（请求体为 .xlsx 文件内容）
    GET  /api/cases/<id>                   识别结果、缺项（含格子当前内容）、发布状态、历史版本
    POST /api/cases/<id>/upload            上传新版本表格（旧版本自动存入历史版本）
    POST /api/cases/<id>/cells {cells:{"E21":"…"}}   写回表格
    POST /api/cases/<id>/publish | /unpublish
    GET  /api/cases/<id>/download          当前表格
    GET  /api/cases/<id>/history/<文件名>    历史版本
    GET  /api/template                     空白填写表
"""
from __future__ import annotations

import datetime as _dt
import glob
import http.server
import json
import os
import re
import shutil
import threading
import urllib.parse
import zipfile

import auth
import case_parser
import grading
import publish_case
from xlsx_io import read_workbook, write_cells, FileLocked, split_ref

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
GAME_DIR = os.path.join(ROOT, 'anesthesia-game')
CASES_DIR = os.environ.get('CASES_DIR') or os.path.join(ROOT, 'cases')
ADMIN_UI = os.path.join(HERE, 'admin_ui')
TEMPLATE = os.path.join(HERE, 'templates', '案例信息填写表_空白模板.xlsx')
HISTORY = '历史版本'
COOKIE = 'case_admin'
MAX_UPLOAD = 10 * 1024 * 1024
CASE_ID = re.compile(r'^[A-Za-z0-9_-]{1,40}$')

SESSIONS = auth.Sessions()
CASE_LOCK = threading.Lock()
# 后台默认免密码进入（按使用方要求：同一局域网内任何设备都能直接管理病例）。
# 需要重新启用登录时，启动前设置环境变量 ADMIN_REQUIRE_LOGIN=1，
# 并用 python server/set_admin_password.py 设置账号。
REQUIRE_LOGIN = os.environ.get('ADMIN_REQUIRE_LOGIN', '') == '1'
OPEN_USER = '管理员'


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


# ---------------------------------------------------------------- cases on disk
def case_dir(case_id: str) -> str:
    if not CASE_ID.match(case_id or ''):
        raise ApiError(400, '病例 ID 只能用英文字母、数字、- 和 _（不超过 40 个字符）。')
    return os.path.join(CASES_DIR, case_id)


def existing_case(case_id: str) -> str:
    d = case_dir(case_id)
    if not os.path.isdir(d):
        raise ApiError(404, f'没有病例「{case_id}」。')
    return d


def sheet_of(d: str) -> str:
    try:
        return publish_case.find_sheet(d)
    except publish_case.PublishError as e:
        raise ApiError(409, str(e))


def published_file(case_id: str) -> str:
    return os.path.join(publish_case.GAME_CASES, case_id, 'case.js')


def stamp() -> str:
    return _dt.datetime.now().strftime('%Y%m%d-%H%M%S')


def backup(path: str) -> str:
    hist = os.path.join(os.path.dirname(path), HISTORY)
    os.makedirs(hist, exist_ok=True)
    base = f'{stamp()}_{os.path.basename(path)}'
    dst, n = os.path.join(hist, base), 1
    while os.path.exists(dst):      # two saves within one second must not overwrite each other
        n += 1
        dst = os.path.join(hist, base.replace('_', f'-{n}_', 1))
    shutil.copy2(path, dst)
    return dst


def safe_filename(name: str) -> str:
    name = os.path.basename(urllib.parse.unquote(name or '')).strip()
    name = re.sub(r'[\\/:*?"<>|\x00-\x1f]', '_', name)
    if not name.lower().endswith('.xlsx') or name.startswith('~$') or len(name) > 120:
        name = '案例信息填写表.xlsx'
    return name


def check_xlsx(data: bytes) -> None:
    if len(data) > MAX_UPLOAD:
        raise ApiError(413, '文件超过 10 MB。')
    import io
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            if 'xl/workbook.xml' not in z.namelist():
                raise zipfile.BadZipFile
    except zipfile.BadZipFile:
        raise ApiError(400, '这不是 .xlsx 表格文件（请在 Excel / WPS 中另存为 .xlsx 后再上传）。')


def summary(case_id: str) -> dict:
    d = os.path.join(CASES_DIR, case_id)
    item = {'id': case_id, 'sheet': '', 'surgery': '', 'questions': 0, 'error': 0, 'warning': 0,
            'published': False, 'stale': False, 'modified': ''}
    try:
        sheet = publish_case.find_sheet(d)
    except publish_case.PublishError as e:
        item['problem'] = str(e)
        return item
    case = case_parser.parse(sheet)
    item.update(sheet=os.path.basename(sheet), questions=len(case['questions']),
                error=case['summary']['error'], warning=case['summary']['warning'],
                modified=_dt.datetime.fromtimestamp(os.path.getmtime(sheet)).strftime('%Y-%m-%d %H:%M'))
    items = (case['notice'] or {}).get('items', [])
    item['surgery'] = next((i['value'] for i in items if '手术' in i['label']), '') or case['title']
    pub = published_file(case_id)
    if os.path.exists(pub):
        item['published'] = True
        item['stale'] = os.path.getmtime(sheet) > os.path.getmtime(pub)
    return item


def detail(case_id: str) -> dict:
    d = existing_case(case_id)
    sheet = sheet_of(d)
    case = case_parser.parse(sheet)
    sheets = read_workbook(sheet)
    ws = next((s for s in sheets if s.name == case['source']['sheet']), sheets[0])
    for issue in case['issues']:
        if issue['cell']:
            r, c = split_ref(issue['cell'])
            issue['current'] = ws.merged_value(r, c)
    hist = sorted(glob.glob(os.path.join(d, HISTORY, '*.xlsx')), reverse=True)
    return {
        **summary(case_id),
        'case': case,
        'report': case_parser.format_report(case),
        'history': [{'name': os.path.basename(p),
                     'size': os.path.getsize(p)} for p in hist[:30]],
    }


# ---------------------------------------------------------------- HTTP handler
class Handler(http.server.SimpleHTTPRequestHandler):
    server_version = 'CaseServer/1.0'

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=GAME_DIR, **kwargs)

    def end_headers(self):
        # The teaching app is updated in place. Revalidate cached files on each visit.
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def log_message(self, fmt, *args):
        if not self.path.startswith('/api/'):
            return  # keep the console readable; static hits are noise
        super().log_message(fmt, *args)

    # ---- helpers
    def token(self) -> str | None:
        for part in (self.headers.get('Cookie') or '').split(';'):
            k, _, v = part.strip().partition('=')
            if k == COOKIE:
                return v
        return None

    def send_json(self, status: int, data, cookie: str | None = None):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        if cookie is not None:
            self.send_header('Set-Cookie', cookie)
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, path: str, name: str):
        with open(path, 'rb') as f:
            data = f.read()
        self.send_response(200)
        self.send_header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        self.send_header('Content-Disposition', "attachment; filename*=UTF-8''" + urllib.parse.quote(name))
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def body(self) -> bytes:
        n = int(self.headers.get('Content-Length') or 0)
        if n > MAX_UPLOAD:
            raise ApiError(413, '文件超过 10 MB。')
        return self.rfile.read(n) if n else b''

    def json_body(self) -> dict:
        try:
            return json.loads(self.body() or b'{}')
        except ValueError:
            raise ApiError(400, '请求格式不正确。')

    def require_user(self) -> str:
        if not REQUIRE_LOGIN:
            return OPEN_USER
        user = SESSIONS.user(self.token())
        if not user:
            raise ApiError(401, '请先登录。')
        return user

    # ---- routing
    def do_GET(self):
        path = urllib.parse.urlsplit(self.path).path
        if path in ('/admin', '/admin/'):
            return self.serve_admin('index.html')
        if path.startswith('/admin/'):
            return self.serve_admin(path[len('/admin/'):])
        if path.startswith('/api/'):
            return self.api('GET', path)
        return super().do_GET()

    def do_HEAD(self):
        path = urllib.parse.urlsplit(self.path).path
        if path.startswith('/api/') or path.startswith('/admin'):
            self.send_error(405)
            return
        return super().do_HEAD()

    def do_POST(self):
        path = urllib.parse.urlsplit(self.path).path
        if path == grading.API_PATH:
            return grading.handle_grade_request(self)
        if not path.startswith('/api/'):
            self.send_error(405)
            return
        if self.headers.get('X-Requested-With') != 'case-admin':
            return self.send_json(403, {'error': '请求来源不正确。'})
        return self.api('POST', path)

    def serve_admin(self, rel: str):
        rel = urllib.parse.unquote(rel)
        full = os.path.realpath(os.path.join(ADMIN_UI, rel))
        if not full.startswith(os.path.realpath(ADMIN_UI) + os.sep) or not os.path.isfile(full):
            self.send_error(404)
            return
        ctype = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
                 '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml'}.get(os.path.splitext(full)[1], 'application/octet-stream')
        with open(full, 'rb') as f:
            data = f.read()
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def api(self, method: str, path: str):
        try:
            self.route(method, path)
        except ApiError as e:
            self.send_json(e.status, {'error': str(e)})
        except FileLocked as e:
            self.send_json(423, {'error': str(e)})
        except publish_case.PublishError as e:
            self.send_json(409, {'error': str(e)})
        except Exception as e:  # keep the server alive and tell the admin
            self.log_error('API error: %r', e)
            self.send_json(500, {'error': f'服务器出错：{e}'})

    def route(self, method: str, path: str):
        parts = [urllib.parse.unquote(p) for p in path.strip('/').split('/')][1:]   # drop "api"
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)

        if parts == ['status'] and method == 'GET':
            if not REQUIRE_LOGIN:
                return self.send_json(200, {'setup': True, 'user': OPEN_USER, 'open': True})
            return self.send_json(200, {'setup': auth.has_users(), 'user': SESSIONS.user(self.token())})
        if parts == ['login'] and method == 'POST':
            data = self.json_body()
            addr = self.client_address[0]
            wait = SESSIONS.locked_for(addr)
            if wait:
                raise ApiError(429, f'密码错误次数过多，请 {wait} 秒后再试。')
            token = SESSIONS.login(addr, str(data.get('username', '')).strip(), str(data.get('password', '')))
            if not token:
                raise ApiError(401, '账号或密码不正确。')
            cookie = f'{COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={auth.SESSION_HOURS * 3600}'
            return self.send_json(200, {'user': SESSIONS.user(token)}, cookie)
        if parts == ['scene-index'] and method == 'GET':
            # Live list of pictures in the case's scene folders (the game picks one at random per folder).
            case_id = (query.get('case') or [''])[0]
            if not CASE_ID.match(case_id):
                raise ApiError(400, '病例 ID 不正确。')
            return self.send_json(200, publish_case.SceneFolders(case_id, False).index())
        if parts == ['logout'] and method == 'POST':
            SESSIONS.logout(self.token())
            return self.send_json(200, {'ok': True}, f'{COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')

        self.require_user()

        if parts == ['template'] and method == 'GET':
            if not os.path.exists(TEMPLATE):
                raise ApiError(404, '空白模板不存在。')
            return self.send_file(TEMPLATE, os.path.basename(TEMPLATE))
        if parts == ['cases'] and method == 'GET':
            os.makedirs(CASES_DIR, exist_ok=True)
            ids = sorted(n for n in os.listdir(CASES_DIR) if os.path.isdir(os.path.join(CASES_DIR, n)) and CASE_ID.match(n))
            return self.send_json(200, {'cases': [summary(i) for i in ids]})
        if parts == ['cases', 'new'] and method == 'POST':
            case_id = (query.get('id') or [''])[0].strip()
            d = case_dir(case_id)
            data = self.body()
            check_xlsx(data)
            with CASE_LOCK:
                if os.path.exists(d):
                    raise ApiError(409, f'病例「{case_id}」已存在，请到该病例页面上传新版本。')
                os.makedirs(d)
                with open(os.path.join(d, safe_filename(self.headers.get('X-Filename'))), 'wb') as f:
                    f.write(data)
            return self.send_json(200, detail(case_id))

        if len(parts) >= 2 and parts[0] == 'cases':
            case_id = parts[1]
            action = parts[2] if len(parts) > 2 else ''
            if method == 'GET' and action == '':
                return self.send_json(200, detail(case_id))
            if method == 'GET' and action == 'download':
                sheet = sheet_of(existing_case(case_id))
                return self.send_file(sheet, os.path.basename(sheet))
            if method == 'GET' and action == 'history' and len(parts) == 4:
                d = existing_case(case_id)
                name = os.path.basename(parts[3])
                path = os.path.join(d, HISTORY, name)
                if not name.endswith('.xlsx') or not os.path.isfile(path):
                    raise ApiError(404, '没有这个历史版本。')
                return self.send_file(path, name)
            if method == 'POST' and action == 'upload':
                d = existing_case(case_id)
                data = self.body()
                check_xlsx(data)
                with CASE_LOCK:
                    try:
                        old = publish_case.find_sheet(d)
                    except publish_case.PublishError:
                        old = None
                    if old:
                        backup(old)
                        os.remove(old)
                    with open(os.path.join(d, safe_filename(self.headers.get('X-Filename'))), 'wb') as f:
                        f.write(data)
                return self.send_json(200, detail(case_id))
            if method == 'POST' and action == 'cells':
                cells = self.json_body().get('cells') or {}
                if not isinstance(cells, dict) or not cells:
                    raise ApiError(400, '没有要写入的内容。')
                clean = {}
                for ref, text in cells.items():
                    split_ref(str(ref))
                    clean[str(ref)] = str(text)[:20000]
                with CASE_LOCK:
                    sheet = sheet_of(existing_case(case_id))
                    case = case_parser.parse(sheet)
                    from xlsx_io import check_writable
                    check_writable(sheet)
                    backup(sheet)
                    write_cells(sheet, clean, case['source']['sheet'] or None)
                return self.send_json(200, detail(case_id))
            if method == 'POST' and action == 'publish':
                with CASE_LOCK:
                    publish_case.publish(existing_case(case_id))
                return self.send_json(200, detail(case_id))
            if method == 'POST' and action == 'unpublish':
                with CASE_LOCK:
                    existing_case(case_id)
                    out = os.path.join(publish_case.GAME_CASES, case_id)
                    if os.path.isdir(out):
                        shutil.rmtree(out)
                    publish_case.write_index()
                return self.send_json(200, detail(case_id))
        raise ApiError(404, '没有这个接口。')
