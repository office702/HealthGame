"""Create a case-admin account or change its password (run on the server computer).

    python server/set_admin_password.py            # 账号 admin
    python server/set_admin_password.py 张老师      # 指定账号名

The password is typed in the console (not shown) and only its salted hash is
saved to server/admin_users.json.
"""
import getpass
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import auth  # noqa: E402


def main():
    username = (sys.argv[1] if len(sys.argv) > 1 else 'admin').strip()
    if not username:
        print('账号名不能为空。')
        return 1
    pw = getpass.getpass(f'为账号「{username}」设置密码（至少 8 位，输入时不显示）：')
    if len(pw) < 8:
        print('密码至少 8 位，未保存。')
        return 1
    if getpass.getpass('再输入一次：') != pw:
        print('两次输入不一致，未保存。')
        return 1
    auth.set_password(username, pw)
    print(f'已保存账号「{username}」。用这个账号登录 http://<本机地址>:8090/admin/')
    return 0


if __name__ == '__main__':
    sys.exit(main())
