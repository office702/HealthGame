"""Run a temporary, read-only public preview of the teaching game."""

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


GAME = Path(__file__).resolve().parents[1] / "anesthesia-game"
CASE = "lmx-liver"
ASSET_EXTENSIONS = {
    ".png", ".webp", ".jpg", ".jpeg", ".gif", ".svg", ".avif", ".ico",
    ".ogg", ".mp3", ".wav", ".m4a", ".woff", ".woff2",
}
PRIVATE_FOLDERS = ("现实场景实拍", "原始资料", "参考资料")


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
    shutil.copyfile(GAME / "cases" / CASE / "case.js", cases / CASE / "case.js")

    page = (GAME / "index.html").read_text(encoding="utf-8")
    page = re.sub(r'<a\b[^>]*\bhref=["\']/admin/["\'][^>]*>.*?</a>', "", page, flags=re.DOTALL | re.IGNORECASE)
    (destination / "index.html").write_text(page, encoding="utf-8")


class PreviewHandler(http.server.SimpleHTTPRequestHandler):
    def list_directory(self, path):
        self.send_error(404)
        return None

    def log_message(self, format, *args):
        pass


def run_preview():
    executable = cloudflared_path()
    with tempfile.TemporaryDirectory(prefix="healthcaregame-preview-") as temporary:
        copy_preview(Path(temporary))
        handler = functools.partial(PreviewHandler, directory=temporary)
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            port = server.server_address[1]
            threading.Thread(target=server.serve_forever, daemon=True).start()
            process = subprocess.Popen(
                [executable, "tunnel", "--protocol", "http2", "--url", f"http://127.0.0.1:{port}"],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8", errors="replace",
            )
            try:
                print("Opening a temporary public link. Press Ctrl+C to stop.", flush=True)
                for line in process.stdout:
                    url = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", line)
                    if url:
                        print(f"Public URL: {url[0]}", flush=True)
                    elif " ERR " in line or " WRN " in line:
                        print(line.rstrip(), flush=True)
                raise RuntimeError(f"cloudflared stopped with code {process.wait()}.")
            finally:
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()
                process.stdout.close()
                server.shutdown()


if __name__ == "__main__":
    try:
        run_preview()
    except KeyboardInterrupt:
        print("Public preview stopped.")
    except (OSError, ValueError, RuntimeError) as error:
        raise SystemExit(str(error)) from error
