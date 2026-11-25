"""End-to-end test of the admin API on a throwaway server (temp case and game folders)."""
import http.client
import json
import os
import secrets
import shutil
import sys
import tempfile
import threading
import unittest
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'server'))

import app  # noqa: E402
import auth  # noqa: E402
import publish_case  # noqa: E402
from http.server import ThreadingHTTPServer  # noqa: E402

RAW = os.path.join(ROOT, 'cases', 'lmx-liver', '原始资料', '院方原表.xlsx')


class AdminApi(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        cls.saved = (app.CASES_DIR, publish_case.GAME_CASES, os.environ.get('ADMIN_USERS_FILE'))
        cls.saved_scenes = publish_case.SCENES_ROOT
        publish_case.SCENES_ROOT = os.path.join(cls.tmp, 'scenes')   # never touch the real picture folders
        app.CASES_DIR = os.path.join(cls.tmp, 'cases')
        publish_case.GAME_CASES = os.path.join(cls.tmp, 'game-cases')
        os.makedirs(app.CASES_DIR)
        os.makedirs(publish_case.GAME_CASES)
        os.environ['ADMIN_USERS_FILE'] = os.path.join(cls.tmp, 'users.json')
        app.SESSIONS = auth.Sessions()
        cls.saved_login = app.REQUIRE_LOGIN
        app.REQUIRE_LOGIN = True     # these tests cover the optional login mode (ADMIN_REQUIRE_LOGIN=1)
        cls.password = secrets.token_urlsafe(12)      # throwaway, never printed
        cls.httpd = ThreadingHTTPServer(('127.0.0.1', 0), app.Handler)
        cls.port = cls.httpd.server_address[1]
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.cookie = None

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        app.CASES_DIR, publish_case.GAME_CASES, users = cls.saved
        publish_case.SCENES_ROOT = cls.saved_scenes
        app.REQUIRE_LOGIN = cls.saved_login
        if users is None:
            os.environ.pop('ADMIN_USERS_FILE', None)
        else:
            os.environ['ADMIN_USERS_FILE'] = users
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def call(self, method, path, body=None, raw=None, headers=None, csrf=True):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=20)
        h = dict(headers or {})
        if csrf and method == 'POST':
            h['X-Requested-With'] = 'case-admin'
        if self.cookie:
            h['Cookie'] = self.cookie
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        conn.request(method, path, body=data, headers=h)
        res = conn.getresponse()
        payload = res.read()
        cookie = res.getheader('Set-Cookie')
        conn.close()
        try:
            parsed = json.loads(payload)
        except ValueError:
            parsed = payload
        return res.status, parsed, cookie

    def login(self):
        status, data, cookie = self.call('POST', '/api/login', {'username': 'admin', 'password': self.password})
        self.assertEqual(status, 200, data)
        self.assertIn('HttpOnly', cookie)
        self.assertIn('SameSite=Strict', cookie)
        self.cookie = cookie.split(';')[0]

    def upload(self, path, case_id, new=True):
        with open(path, 'rb') as f:
            raw = f.read()
        url = '/api/cases/new?id=' + case_id if new else f'/api/cases/{case_id}/upload'
        return self.call('POST', url, raw=raw, headers={'X-Filename': urllib.parse.quote('院方原表.xlsx')})

    def test_1_setup_and_login(self):
        status, data, _ = self.call('GET', '/api/status')
        self.assertEqual((status, data['setup']), (200, False))
        auth.set_password('admin', self.password)
        with open(os.environ['ADMIN_USERS_FILE'], encoding='utf-8') as f:
            self.assertNotIn(self.password, f.read())       # only the hash is stored
        self.assertEqual(self.call('GET', '/api/cases')[0], 401)
        self.assertEqual(self.call('POST', '/api/login', {'username': 'admin', 'password': 'wrong'})[0], 401)
        self.login()
        self.assertEqual(self.call('GET', '/api/status')[1]['user'], 'admin')

    def test_2_requests_without_marker_are_refused(self):
        self.login()
        self.assertEqual(self.call('POST', '/api/cases/new?id=x', raw=b'', csrf=False)[0], 403)

    def test_3_full_case_flow(self):
        self.login()
        status, d, _ = self.upload(RAW, 'raw-test')
        self.assertEqual(status, 200, d)
        dev = next(i for i in d['case']['issues'] if i['code'] == 'DEV_NOTE' and i['cell'] == 'E6')
        self.assertTrue(dev['current'].startswith('【问题2】ASA Ⅲ级。（下拉框'))       # full cell text for editing
        self.assertEqual(self.upload(RAW, 'raw-test')[0], 409)                     # no silent overwrite

        status, d, _ = self.call('POST', '/api/cases/raw-test/cells', {'cells': {'E6': dev['suggestion'], 'F14': ''}})
        self.assertEqual(status, 200, d)
        cells = {(i['code'], i['cell']) for i in d['case']['issues']}
        self.assertNotIn(('DEV_NOTE', 'E6'), cells)
        self.assertNotIn(('REVIEW_COMMENT', 'F14'), cells)
        self.assertEqual(len(d['history']), 1)

        status, d, _ = self.call('POST', '/api/cases/raw-test/publish')
        self.assertEqual(status, 200, d)
        self.assertTrue(d['published'])
        self.assertTrue(os.path.exists(os.path.join(publish_case.GAME_CASES, 'raw-test', 'case.js')))
        with open(os.path.join(publish_case.GAME_CASES, 'index.js'), encoding='utf-8') as f:
            self.assertIn('raw-test', f.read())

        status, raw, _ = self.call('GET', '/api/cases/raw-test/download')
        self.assertEqual((status, raw[:2]), (200, b'PK'))

        status, d, _ = self.upload(RAW, 'raw-test', new=False)                  # new version; old one to history
        self.assertEqual(status, 200)
        self.assertEqual(len(d['history']), 2)
        self.assertTrue(d['stale'])

        status, d, _ = self.call('POST', '/api/cases/raw-test/unpublish')
        self.assertFalse(d['published'])
        self.assertFalse(os.path.exists(os.path.join(publish_case.GAME_CASES, 'raw-test')))

    def test_4_bad_input(self):
        self.login()
        self.assertEqual(self.call('POST', '/api/cases/new?id=../x', raw=b'PK')[0], 400)
        self.assertEqual(self.call('POST', '/api/cases/new?id=notxlsx', raw=b'hello')[0], 400)
        self.assertEqual(self.call('GET', '/api/cases/nope')[0], 404)
        self.assertEqual(self.call('GET', '/api/cases/raw-test/history/..%5C..%5Cusers.json')[0], 404)
        self.assertEqual(self.call('GET', '/admin/../app.py')[0], 404)

    def test_6_open_mode_default(self):
        """Default (no ADMIN_REQUIRE_LOGIN): no login needed, the request marker is still required."""
        app.REQUIRE_LOGIN = False
        saved_cookie, self.cookie = self.cookie, None
        try:
            status, data, _ = self.call('GET', '/api/status')
            self.assertEqual((status, data['open'], data['setup']), (200, True, True))
            self.assertEqual(self.call('GET', '/api/cases')[0], 200)
            self.assertEqual(self.call('POST', '/api/cases/new?id=x', raw=b'', csrf=False)[0], 403)
        finally:
            app.REQUIRE_LOGIN = True
            self.cookie = saved_cookie

    def test_5_lockout_after_repeated_wrong_passwords(self):
        app.SESSIONS = auth.Sessions()
        for _ in range(auth.MAX_FAILS):
            self.assertEqual(self.call('POST', '/api/login', {'username': 'admin', 'password': 'nope'})[0], 401)
        self.assertEqual(self.call('POST', '/api/login', {'username': 'admin', 'password': self.password})[0], 429)
        app.SESSIONS = auth.Sessions()


if __name__ == '__main__':
    unittest.main()
