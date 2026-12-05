"""Serve a temporary public game snapshot with real grading."""

import functools
import http.server
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import time
from urllib.parse import parse_qs, urlsplit

if __package__:
    from . import grading, publish_case
else:
    import grading
    import publish_case


GAME = Path(__file__).resolve().parents[1] / "anesthesia-game"
CASE = "lmx-liver"
ASSET_EXTENSIONS = {
    ".png", ".webp", ".jpg", ".jpeg", ".gif", ".svg", ".avif", ".ico",
    ".ogg", ".mp3", ".wav", ".m4a", ".mp4", ".woff", ".woff2",
}
PRIVATE_FOLDERS = ("现实场景实拍", "原始资料", "参考资料")
QUICK_TUNNEL_RETRY_DELAYS = (15, 30)


def cloudflared_path():
    executable = shutil.which("cloudflared")
    if executable:
        return executable
    for variable in ("ProgramFiles(x86)", "ProgramFiles"):
        directory = os.environ.get(variable)
        if directory:
            candidate = Path(directory) / "cloudflared" / "cloudflared.exe"
            if candidate.is_file():
                return str(candidate)
    raise RuntimeError("Install cloudflared first: winget install --id Cloudflare.cloudflared -e")


def copy_preview(destination):
    for folder, extensions in (("assets", ASSET_EXTENSIONS), ("css", {".css"}), ("js", {".js"})):
        origin = GAME / folder
        for root, directories, files in os.walk(origin):
            directory = Path(root)
            directories[:] = [
                name for name in directories
                if not name.startswith(PRIVATE_FOLDERS + (".",))
                and not (directory / name).is_symlink()
            ]
            for name in files:
                source = directory / name
                if name.startswith(".") or source.is_symlink() or source.suffix.lower() not in extensions:
                    continue
                target = destination / source.relative_to(GAME)
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, target)

    index = (GAME / "cases" / "index.js").read_text(encoding="utf-8")
    match = re.search(r"window\.CASE_INDEX\s*=\s*(\[.*\])\s*;", index, re.DOTALL)
    if not match:
        raise RuntimeError("Could not read the published case index.")
    selected = [entry for entry in json.loads(match[1]) if entry["id"] == CASE]
    if len(selected) != 1:
        raise RuntimeError(f"Publish the {CASE} case before starting the preview.")
    cases = destination / "cases"
    (cases / CASE).mkdir(parents=True)
    (cases / "index.js").write_text(
        "window.CASE_INDEX = " + json.dumps(selected, ensure_ascii=False) + ";\n", encoding="utf-8"
    )
    for name in ("case.js", "visit-pilot.js", "plan-pilot.js", "entry-pilot.js", "operative-pilot.js", "grading-examples.js"):
        shutil.copyfile(GAME / "cases" / CASE / name, cases / CASE / name)
    scenes = publish_case.SceneFolders(CASE, False, scenes_root=destination / "assets" / "scenes")
    (cases / CASE / "scene-index.json").write_text(json.dumps(scenes.index(), ensure_ascii=False), encoding="utf-8")

    page = (GAME / "index.html").read_text(encoding="utf-8")
    page = re.sub(r'<a\b[^>]*\bhref=["\']/admin/["\'][^>]*>.*?</a>', "", page, flags=re.DOTALL | re.IGNORECASE)
    page = page.replace("</head>", '<meta name="healthgame-prefill" content="default">\n</head>', 1)
    (destination / "index.html").write_text(page, encoding="utf-8")


class PreviewHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        if self.command in ("GET", "HEAD"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        request = urlsplit(self.path)
        if request.path == "/api/scene-index":
            if parse_qs(request.query).get("case") != [CASE]:
                self.send_error(404)
                return
            self.path = f"/cases/{CASE}/scene-index.json"
        return super().do_GET()

    def do_POST(self):
        if urlsplit(self.path).path == grading.API_PATH:
            return grading.handle_grade_request(self, require_origin=True)
        self.send_error(404)

    def list_directory(self, path):
        self.send_error(404)
        return None

    def log_message(self, format, *args):
        pass


def run_tunnel(executable, port):
    process = subprocess.Popen(
        [executable, "tunnel", "--protocol", "http2", "--url", f"http://127.0.0.1:{port}"],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8", errors="replace",
    )
    public_url = None
    rate_limited = False
    try:
        for line in process.stdout:
            url = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", line)
            if url and public_url is None:
                public_url = url[0]
                print(f"Public URL: {public_url}", flush=True)
            elif " INF " not in line and line.strip():
                print(line.rstrip(), flush=True)
            if "quick tunnel provisioning failed with status 429" in line.lower():
                rate_limited = True
        return process.wait(), rate_limited and public_url is None
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        process.stdout.close()


def run_preview():
    executable = cloudflared_path()
    with tempfile.TemporaryDirectory(prefix="healthcaregame-preview-") as temporary:
        copy_preview(Path(temporary))
        handler = functools.partial(PreviewHandler, directory=temporary)
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            port = server.server_address[1]
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                print("Opening a temporary public link. Press Ctrl+C to stop.", flush=True)
                for delay in (*QUICK_TUNNEL_RETRY_DELAYS, None):
                    exit_code, rate_limited = run_tunnel(executable, port)
                    if not rate_limited:
                        if exit_code == 0:
                            return
                        raise RuntimeError(f"cloudflared stopped with code {exit_code}.")
                    if delay is None:
                        raise RuntimeError("Cloudflare still refuses new Quick Tunnels (HTTP 429). Try again later.")
                    print(f"Cloudflare refused tunnel creation (HTTP 429). Retrying in {delay}s...", flush=True)
                    time.sleep(delay)
            finally:
                server.shutdown()


if __name__ == "__main__":
    try:
        run_preview()
    except KeyboardInterrupt:
        print("Public preview stopped.")
    except (OSError, ValueError, RuntimeError) as error:
        raise SystemExit(str(error)) from error
