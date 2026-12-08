#!/usr/bin/env python3
"""Integration tests for v3.39.0 (mid-chat model
switching) against a real server subprocess (a copied
tree in a temp dir, the test_model_store_server
pattern), with a FAKE llama-server binary:

- the fake serves /health for any model whose file
  name does not contain "fail", and exits at once
  for one that does - so the swap's wait and its
  rollback both run for real, against the server's
  own process management
- POST /api/models/active with chatSwitch:true
  swaps to a good model (the running process is
  replaced, /api/model/info follows, health is up)
- swapping to the "fail" model answers an error
  with restored:true and the previous model active
  and answering again
- an unknown id is refused and changes nothing
- the store listing carries the desktop ctxTokens
  the chat picker fits history against
"""
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
STUB = b"GGUF" + b"s" * 4096

FAKE_LLAMA = """#!/usr/bin/env python3
import http.server, json, sys
args = sys.argv[1:]
port = int(args[args.index("--port") + 1])
model = args[args.index("--model") + 1]
if "fail" in model:
    sys.exit(3)
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps({"status": "ok"}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *a):
        pass
http.server.ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
"""


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def call(port, method, path, body=None, timeout=30):
    req = urllib.request.Request(
        "http://127.0.0.1:%d%s" % (port, path),
        method=method)
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, data=data,
                                    timeout=timeout) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())


class ModelSwitchServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-ms-srv-"))
        self.app = self.td / "app"
        self.app.mkdir()
        for f in ("server.py", "ghost_paths.py",
                  "updater.py", "workspace_trust.py",
                  "lsp_manager.py", "debug_bridge.py",
                  "embed_index.py", "VERSION.json"):
            shutil.copy(REPO / f, self.app / f)
        (self.app / "web").mkdir()
        (self.app / "web" / "index.html").write_text(
            "<html></html>")
        (self.app / "playground").mkdir()
        (self.app / "playground" / "hello.txt").write_text(
            "seeded")
        self.ws = self.td / "ws"
        self.ws.mkdir()
        self.models = self.td / "models"
        self.models.mkdir()
        self.fake = self.td / "fake-llama"
        self.fake.write_text(FAKE_LLAMA)
        self.fake.chmod(0o755)
        self.proc = None

    def tearDown(self):
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except Exception:
                self.proc.kill()
        shutil.rmtree(self.td, ignore_errors=True)

    def start_server(self):
        port = free_port()
        llama_port = free_port()
        env = dict(os.environ)
        env.update({
            "HOME": str(self.td / "home"),
            "GHOST_IDE_PORT": str(port),
            "GHOST_IDE_WORKSPACE": str(self.ws),
            "GHOST_IDE_MODELS": str(self.models),
            "LLAMA_SERVER_BIN": str(self.fake),
            "LLAMA_BASE": "http://127.0.0.1:%d" % llama_port,
            "PYTHONDONTWRITEBYTECODE": "1",
        })
        self.proc = subprocess.Popen(
            [sys.executable, str(self.app / "server.py")],
            cwd=str(self.app), env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, text=True)
        deadline = time.time() + 30
        while time.time() < deadline:
            try:
                st, _ = call(port, "GET", "/api/health",
                             timeout=2)
                if st == 200:
                    return port
            except Exception:
                pass
            if self.proc.poll() is not None:
                raise AssertionError(
                    "server exited early:\n"
                    + self.proc.stdout.read())
            time.sleep(0.2)
        raise AssertionError("server did not come up")

    def import_model(self, port, name):
        src = self.td / name
        src.write_bytes(STUB)
        st, d = call(port, "POST", "/api/models/import",
                     {"path": str(src)})
        self.assertEqual(st, 200, d)
        self.assertTrue(d["ok"], d)
        return d["model"]["id"]

    def wait_up(self, port, timeout=20):
        deadline = time.time() + timeout
        while time.time() < deadline:
            st, h = call(port, "GET", "/api/health",
                         timeout=2)
            if h.get("model") == "up":
                return h
            time.sleep(0.25)
        self.fail("model did not come up")

    def test_chat_switch_swaps_and_rolls_back(self):
        port = self.start_server()
        st, health = call(port, "GET", "/api/health")
        self.assertEqual(health["version"], "3.62.0")

        alpha = self.import_model(port, "alpha.gguf")
        beta = self.import_model(port, "beta.gguf")
        fail = self.import_model(port, "fail-one.gguf")

        # Plain set-active + Start model: the old path,
        # unchanged, brings alpha up.
        st, d = call(port, "POST", "/api/models/active",
                     {"id": alpha})
        self.assertTrue(d["ok"], d)
        st, d = call(port, "POST", "/api/model/start")
        self.wait_up(port)

        # The store listing carries the desktop window
        # the picker fits against.
        st, store = call(port, "GET", "/api/models/store")
        self.assertEqual(store["ctxTokens"], 8192)
        self.assertEqual(store["active"]["id"], alpha)

        # Mid-chat switch to beta: full swap, waited.
        st, d = call(port, "POST", "/api/models/active",
                     {"id": beta, "chatSwitch": True},
                     timeout=60)
        self.assertTrue(d["ok"], d)
        self.assertEqual(d["activeId"], beta)
        st, info = call(port, "GET", "/api/model/info")
        self.assertTrue(
            info["modelPath"].endswith("beta.gguf"), info)
        self.wait_up(port)

        # Switch to the model that will not load: the
        # answer is an error, restored is true, and
        # beta is active and answering again.
        st, d = call(port, "POST", "/api/models/active",
                     {"id": fail, "chatSwitch": True},
                     timeout=120)
        self.assertIn("error", d)
        self.assertTrue(d["restored"], d)
        st, info = call(port, "GET", "/api/model/info")
        self.assertTrue(
            info["modelPath"].endswith("beta.gguf"), info)
        self.wait_up(port)

        # Unknown id: refused, nothing moves.
        st, d = call(port, "POST", "/api/models/active",
                     {"id": "nope", "chatSwitch": True})
        self.assertIn("error", d)
        st, info = call(port, "GET", "/api/model/info")
        self.assertTrue(
            info["modelPath"].endswith("beta.gguf"), info)


if __name__ == "__main__":
    unittest.main()
