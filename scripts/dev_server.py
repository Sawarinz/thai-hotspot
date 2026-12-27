#!/usr/bin/env python3
"""Local server with caching disabled: python3 scripts/dev_server.py [port] [--open]

--open opens the app in the browser. The page's "Update data" button sends
POST /api/update, which runs fetch_firms.py. The public website has no such
endpoint; there the GitHub Action updates the data.
"""
import functools
import http.server
import json
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
update_lock = threading.Lock()


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def reply(self, code, **body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/api/update":  # lets the launcher see that the app is already running
            return self.reply(200, app="thai-hotspot", updating=update_lock.locked())
        return super().do_GET()

    def do_POST(self):
        if self.path != "/api/update":
            return self.reply(404, error="not found")
        # only this app's own page may start a download, not another website
        host = self.headers.get("Host", "")
        port = self.server.server_address[1]
        if host not in (f"127.0.0.1:{port}", f"localhost:{port}") or self.headers.get("Origin") != f"http://{host}":
            return self.reply(403, error="forbidden")
        if not update_lock.acquire(blocking=False):
            return self.reply(409, error="An update is already running")
        try:
            run = subprocess.run([sys.executable, str(ROOT / "scripts" / "fetch_firms.py")],
                                 stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=600)
            print(run.stdout, end="", flush=True)
            if run.returncode:
                return self.reply(500, error=(run.stdout.strip().splitlines() or ["Update failed"])[-1][:200])
            return self.reply(200, ok=True)
        except subprocess.TimeoutExpired:
            return self.reply(500, error="The update took too long")
        finally:
            update_lock.release()


def main():
    args = [a for a in sys.argv[1:] if a != "--open"]
    port = int(args[0]) if args else 8010
    url = f"http://127.0.0.1:{port}"
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=str(ROOT)))
    print(f"Serving {ROOT} at {url}", flush=True)
    if "--open" in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
