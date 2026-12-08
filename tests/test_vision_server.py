#!/usr/bin/env python3
"""Integration tests for v3.48.0 (vision in chat,
desktop side) against a real server subprocess (a
copied tree in a temp dir, the
test_model_switch_server pattern), with a FAKE
llama-server binary:

- the fake's file name carries the pinned release
  tag (b11429), so the store's visionEngine flag -
  which is True only for the pinned multimodal
  runtime - is exercised in its True state
- the fake records its argv (so the test can prove
  llama-server was started with --mmproj) and the
  last /v1/chat/completions body it received (so
  the test can prove the image part reached the
  inference endpoint in the OpenAI shape)
- the vision install is seeded by writing both
  GGUF stubs plus a vision-models.json registry
  record with matching sizes - exactly what the
  download worker writes when a download lands

Proof level, stated plainly: this proves the
server-side contract (store card, set-active,
--mmproj launch, payload forwarding) against a
fake endpoint. It does NOT prove a real VL model
sees an image - no real model runs in this
sandbox, and the catalog entry's upstream pins
are unverified (see VISION_CATALOG).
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
STUB = b"GGUF" + b"v" * 4096

FAKE_LLAMA = """#!/usr/bin/env python3
import http.server, json, os, sys
args = sys.argv[1:]
port = int(args[args.index("--port") + 1])
logdir = os.environ["FAKE_LLAMA_LOGDIR"]
with open(os.path.join(logdir, "argv.json"), "w") as f:
    json.dump(args, f)
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps({"status": "ok"}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b""
        with open(os.path.join(logdir, "last_post.json"),
                  "wb") as f:
            f.write(raw)
        body = json.dumps({"choices": [{"message": {
            "role": "assistant",
            "content": "fake reply"}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *a):
        pass
http.server.ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
"""

MODEL_FILE = "Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf"
MMPROJ_FILE = "mmproj-Qwen2.5-VL-3B-Instruct-f16.gguf"
DATA_URL = "data:image/jpeg;base64,/9j/FAKE"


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
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def callj(port, method, path, body=None, timeout=30):
    st, text = call(port, method, path, body, timeout)
    return st, json.loads(text)


class VisionServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-vis-srv-"))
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
        self.logdir = self.td / "fakelog"
        self.logdir.mkdir()
        # The pinned-release tag in the file name is
        # what _llama_vision_engine() keys on.
        self.fake = self.td / "llama-b11429-fake"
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
            "FAKE_LLAMA_LOGDIR": str(self.logdir),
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

    def seed_vision_install(self):
        mp = self.models / MODEL_FILE
        pp = self.models / MMPROJ_FILE
        mp.write_bytes(STUB)
        pp.write_bytes(STUB + b"p" * 128)
        rec = {
            "id": "vl3b", "file": MODEL_FILE,
            "mmprojFile": MMPROJ_FILE,
            "bytes": mp.stat().st_size,
            "mmprojBytes": pp.stat().st_size,
            "sha256": "0" * 64, "mmprojSha256": "1" * 64,
            "source": "vision-catalog", "verified": False,
            "downloaded_at": "2026-12-08T00:00:00Z"}
        (self.models / "vision-models.json").write_text(
            json.dumps([rec]))

    def wait_up(self, port, timeout=20):
        deadline = time.time() + timeout
        while time.time() < deadline:
            st, h = callj(port, "GET", "/api/health",
                          timeout=2)
            if h.get("model") == "up":
                return h
            time.sleep(0.25)
        self.fail("model did not come up")

    def test_vision_store_switch_launch_and_payload(self):
        port = self.start_server()
        st, health = callj(port, "GET", "/api/health")
        self.assertEqual(health["version"], "3.53.0")

        # Before seeding: the card exists, is a vision
        # card, is labelled unverified, shows the
        # ESTIMATE size, and is not installed; setting
        # it active is refused with the two-file reason.
        st, store = callj(port, "GET", "/api/models/store")
        self.assertTrue(store["visionEngine"], store)
        cards = {c["id"]: c for c in store["models"]}
        self.assertIn("vl3b", cards)
        card = cards["vl3b"]
        self.assertTrue(card["vision"], card)
        self.assertFalse(card["verified"], card)
        self.assertTrue(card["bytesEstimated"], card)
        self.assertFalse(card["installed"], card)
        st, d = callj(port, "POST", "/api/models/active",
                      {"id": "vl3b"})
        self.assertIn("error", d)
        self.assertIn("mmproj", d["error"])

        # Seed the install exactly as the download
        # worker records it.
        self.seed_vision_install()
        st, store = callj(port, "GET", "/api/models/store")
        card = {c["id"]: c for c in store["models"]}["vl3b"]
        self.assertTrue(card["installed"], card)
        self.assertTrue(card["mmprojInstalled"], card)
        self.assertFalse(card["bytesEstimated"], card)
        self.assertEqual(card["bytes"],
                         len(STUB) + len(STUB) + 128)

        # Set active + Start model: the fake must have
        # been launched with --mmproj pointing at the
        # projector file.
        st, d = callj(port, "POST", "/api/models/active",
                      {"id": "vl3b"})
        self.assertTrue(d["ok"], d)
        st, d = callj(port, "POST", "/api/model/start")
        self.wait_up(port)
        argv = json.loads(
            (self.logdir / "argv.json").read_text())
        self.assertIn("--mmproj", argv)
        mmproj_arg = argv[argv.index("--mmproj") + 1]
        self.assertTrue(
            mmproj_arg.endswith(MMPROJ_FILE), argv)
        model_arg = argv[argv.index("--model") + 1]
        self.assertTrue(
            model_arg.endswith(MODEL_FILE), argv)

        # A chat send carrying an image part: the
        # inference endpoint receives the part
        # verbatim, in the OpenAI shape.
        st, text = call(port, "POST", "/api/chat", {
            "messages": [
                {"role": "system", "content": "be brief"},
                {"role": "user", "content": [
                    {"type": "text",
                     "text": "what is in this image?"},
                    {"type": "image_url",
                     "image_url": {"url": DATA_URL}}]}],
            "stream": True})
        self.assertEqual(st, 200, text)
        got = json.loads(
            (self.logdir / "last_post.json").read_text())
        parts = got["messages"][-1]["content"]
        self.assertIsInstance(parts, list)
        self.assertEqual(parts[0]["type"], "text")
        self.assertEqual(parts[1]["type"], "image_url")
        self.assertEqual(
            parts[1]["image_url"]["url"], DATA_URL)

        # Delete (with stop) removes both files and
        # the card flips back to not-installed.
        st, d = callj(port, "POST", "/api/models/delete",
                      {"id": "vl3b", "stop": True})
        self.assertTrue(d["ok"], d)
        self.assertFalse((self.models / MODEL_FILE).exists())
        self.assertFalse(
            (self.models / MMPROJ_FILE).exists())
        st, store = callj(port, "GET", "/api/models/store")
        card = {c["id"]: c for c in store["models"]}["vl3b"]
        self.assertFalse(card["installed"], card)


if __name__ == "__main__":
    unittest.main()
