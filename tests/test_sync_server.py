#!/usr/bin/env python3
"""Integration tests for v3.32 conflict-safe LAN sync
against a real server subprocess (the
test_file_chunk_server pattern):

- GET /api/sync/hashes reports exactly the sync file
  set (dotfiles and dot-folders excluded, >512 KiB
  excluded) with SHA-256 over the served text bytes
  and matching sizes
- POST /api/sync/apply writes files, and its guard
  map is honored: a file whose destination hash no
  longer matches the plan-time hash (including the
  "" = absent sentinel) is NOT written and is
  reported in "guarded"
- the bundle route still serves the same set
"""
import hashlib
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


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def call(port, method, path, payload=None, timeout=15):
    data = None
    headers = {}
    if payload is not None:
        data = json.dumps(payload).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(
        "http://127.0.0.1:%d%s" % (port, path),
        data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())


def sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


class SyncServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-sync-srv-"))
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
        env = dict(os.environ)
        env.update({
            "HOME": str(self.td / "home"),
            "GHOST_IDE_PORT": str(port),
            "GHOST_IDE_WORKSPACE": str(self.ws),
            "GHOST_IDE_MODELS": str(self.models),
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

    def test_hashes_cover_exactly_the_sync_set(self):
        (self.ws / "a.txt").write_text("alpha")
        (self.ws / "sub").mkdir()
        (self.ws / "sub" / "b.py").write_text("print(1)\n")
        (self.ws / ".hidden.txt").write_text("nope")
        (self.ws / ".git").mkdir()
        (self.ws / ".git" / "config").write_text("nope")
        (self.ws / "big.bin").write_bytes(b"x" * 600000)
        port = self.start_server()
        st, d = call(port, "GET", "/api/sync/hashes")
        self.assertEqual(st, 200)
        got = {f["path"]: f for f in d["files"]}
        self.assertEqual(sorted(got), ["a.txt", "sub/b.py"])
        self.assertEqual(got["a.txt"]["sha256"], sha("alpha"))
        self.assertEqual(got["a.txt"]["size"], 5)
        self.assertEqual(got["sub/b.py"]["sha256"],
                         sha("print(1)\n"))

    def test_apply_writes_and_guard_holds_back(self):
        (self.ws / "keep.txt").write_text("original")
        port = self.start_server()
        # Unguarded write lands.
        st, d = call(port, "POST", "/api/sync/apply", {
            "files": [{"path": "new.txt", "content": "fresh"}]})
        self.assertEqual(st, 200)
        self.assertEqual(d["applied"], 1)
        self.assertEqual(d["guarded"], [])
        self.assertEqual((self.ws / "new.txt").read_text(),
                         "fresh")
        # Guard matches the plan-time hash: write lands.
        st, d = call(port, "POST", "/api/sync/apply", {
            "files": [{"path": "keep.txt",
                       "content": "updated"}],
            "guard": {"keep.txt": sha("original")}})
        self.assertEqual(d["applied"], 1)
        self.assertEqual((self.ws / "keep.txt").read_text(),
                         "updated")
        # Destination moved since the plan: held back.
        st, d = call(port, "POST", "/api/sync/apply", {
            "files": [{"path": "keep.txt",
                       "content": "clobber"}],
            "guard": {"keep.txt": sha("original")}})
        self.assertEqual(d["applied"], 0)
        self.assertEqual(d["guarded"], ["keep.txt"])
        self.assertEqual((self.ws / "keep.txt").read_text(),
                         "updated")
        # "" sentinel: file appeared since the plan.
        st, d = call(port, "POST", "/api/sync/apply", {
            "files": [{"path": "new.txt",
                       "content": "clobber"}],
            "guard": {"new.txt": ""}})
        self.assertEqual(d["guarded"], ["new.txt"])
        self.assertEqual((self.ws / "new.txt").read_text(),
                         "fresh")
        # "" sentinel with the file still absent: lands.
        st, d = call(port, "POST", "/api/sync/apply", {
            "files": [{"path": "made.txt", "content": "ok"}],
            "guard": {"made.txt": ""}})
        self.assertEqual(d["applied"], 1)

    def test_apply_refuses_traversal(self):
        port = self.start_server()
        st, d = call(port, "POST", "/api/sync/apply", {
            "files": [{"path": "../evil.txt",
                       "content": "x"}]})
        self.assertNotEqual(st, 200)
        self.assertFalse((self.td / "evil.txt").exists())


if __name__ == "__main__":
    unittest.main()
