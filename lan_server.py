import os
import socket
import socketserver
import sys
import http.server

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "server"))

import app   # noqa: E402  game at /, case admin at /admin/ (server/app.py)
import auth  # noqa: E402

socketserver.TCPServer.allow_reuse_address = True

PORT = int(os.environ.get("PORT", "8090"))


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def main():
    ip = lan_ip()
    print("=" * 56)
    print("  Anesthesia Exam Game - LAN Server")
    print("=" * 56)
    print("  This PC : http://127.0.0.1:%d" % PORT)
    print("  LAN     : http://%s:%d" % (ip, PORT))
    print("  Admin   : http://%s:%d/admin/" % (ip, PORT))
    if not app.REQUIRE_LOGIN:
        print("  (Admin needs no password: anyone on this network can manage cases)")
    elif not auth.has_users():
        print("  (No admin account yet: run  python server/set_admin_password.py )")
    print("  Share the LAN address with devices on the same Wi-Fi")
    print("  Keep this window open. Press Ctrl+C to stop.")
    print("=" * 56)
    with ThreadingHTTPServer(("0.0.0.0", PORT), app.Handler) as httpd:
        httpd.serve_forever()


if __name__ == "__main__":
    main()
