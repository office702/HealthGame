"""Admin accounts and login sessions for the LAN server.

Accounts live in server/admin_users.json (override with ADMIN_USERS_FILE):
    {"users": [{"username": "admin", "salt": "…", "hash": "…", "iterations": 310000}]}
Only salted PBKDF2-SHA256 hashes are stored. Create or change an account on the
server computer with:
    python server/set_admin_password.py [用户名]

Sessions are random tokens kept in memory (a server restart logs everyone out).
Repeated wrong passwords from one address are slowed down.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ITERATIONS = 310_000
SESSION_HOURS = 8
MAX_FAILS = 5            # then wait LOCK_SECONDS before trying again
LOCK_SECONDS = 60


def users_file() -> str:
    return os.environ.get('ADMIN_USERS_FILE') or os.path.join(HERE, 'admin_users.json')


def _load() -> dict:
    try:
        with open(users_file(), encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return {'users': []}


def has_users() -> bool:
    return bool(_load().get('users'))


def _hash(password: str, salt: bytes, iterations: int) -> str:
    return hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, iterations).hex()


def set_password(username: str, password: str) -> None:
    data = _load()
    salt = secrets.token_bytes(16)
    entry = {'username': username, 'salt': salt.hex(), 'hash': _hash(password, salt, ITERATIONS), 'iterations': ITERATIONS}
    data['users'] = [u for u in data.get('users', []) if u['username'] != username] + [entry]
    path = users_file()
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def verify(username: str, password: str) -> bool:
    for u in _load().get('users', []):
        if hmac.compare_digest(u['username'], username):
            return hmac.compare_digest(_hash(password, bytes.fromhex(u['salt']), u['iterations']), u['hash'])
    # Same amount of work for unknown names, so timing does not reveal valid usernames.
    _hash(password, b'\0' * 16, ITERATIONS)
    return False


class Sessions:
    def __init__(self):
        self._lock = threading.Lock()
        self._sessions: dict[str, tuple[str, float]] = {}
        self._fails: dict[str, tuple[int, float]] = {}

    def locked_for(self, addr: str) -> int:
        with self._lock:
            n, until = self._fails.get(addr, (0, 0))
            return max(0, int(until - time.time())) if n >= MAX_FAILS else 0

    def login(self, addr: str, username: str, password: str) -> str | None:
        if self.locked_for(addr):
            return None
        ok = verify(username, password)
        with self._lock:
            if not ok:
                n, _ = self._fails.get(addr, (0, 0))
                n += 1
                self._fails[addr] = (n, time.time() + LOCK_SECONDS)
                return None
            self._fails.pop(addr, None)
            token = secrets.token_urlsafe(32)
            self._sessions[token] = (username, time.time() + SESSION_HOURS * 3600)
            return token

    def user(self, token: str | None) -> str | None:
        if not token:
            return None
        with self._lock:
            item = self._sessions.get(token)
            if not item:
                return None
            if item[1] < time.time():
                self._sessions.pop(token, None)
                return None
            return item[0]

    def logout(self, token: str | None) -> None:
        with self._lock:
            self._sessions.pop(token or '', None)
