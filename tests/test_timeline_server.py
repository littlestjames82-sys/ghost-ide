#!/usr/bin/env python3
"""Integration tests for v3.65's one new route -
GET /api/history/all, the activity timeline's edit
source - against a real server subprocess (the
test_checkpoints_server pattern):

- snapshots written by real saves across several
  files (including a nested path) are listed with
  the path, snapshot id, size and write instant the
  timeline orders by
- ?root= lists an extra root's own history, and the
  per-file routes read that root too (the desktop
  parity fix: saves snapshot into the file's root,
  so reads must look there)
- an unknown root is an error, never a silent fall
  back to the primary workspace
- the route is read-only and absent from the SSH
  allowlists, so it refuses while a remote
  workspace is active
"""
import importlib.util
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


def call(port, method, path, payload=None, timeout=30):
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


class TimelineServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-timeline-srv-"))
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
        self.port = self.start_server()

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

    def save(self, path, content, root=None):
        body = {"path": path, "content": content}
        if root:
            body["root"] = root
        st, d = call(self.port, "POST", "/api/file", body)
        self.assertEqual(st, 200, d)
        self.assertNotIn("error", d)

    def test_history_all_lists_saves_across_files(self):
        self.save("a.txt", "one")
        self.save("a.txt", "one-two")
        self.save("sub/b.py", "print(1)\n")
        self.save("sub/b.py", "print(2)\n")
        st, d = call(self.port, "GET", "/api/history/all")
        self.assertEqual(st, 200)
        entries = d["entries"]
        self.assertEqual(len(entries), 2)
        by_path = {e["path"]: e for e in entries}
        self.assertEqual(sorted(by_path),
                         ["a.txt", "sub/b.py"])
        # The snapshot holds the PREVIOUS content, so
        # its size is the first version's size.
        self.assertEqual(by_path["a.txt"]["size"], 3)
        self.assertEqual(by_path["sub/b.py"]["size"],
                         len("print(1)\n"))
        for e in entries:
            self.assertRegex(e["ts"],
                             r"^\d{8}-\d{6}(-\d+)?$")
            self.assertGreater(e["at"], 0)
        ats = [e["at"] for e in entries]
        self.assertEqual(ats, sorted(ats, reverse=True))

    def test_history_all_empty_workspace(self):
        st, d = call(self.port, "GET", "/api/history/all")
        self.assertEqual(st, 200)
        self.assertEqual(d["entries"], [])

    def test_history_all_reads_extra_root(self):
        extra = self.td / "extra"
        extra.mkdir()
        st, d = call(self.port, "POST", "/api/workspace",
                     {"rootsAction": "add", "name": "Docs",
                      "path": str(extra)})
        self.assertEqual(st, 200, d)
        rid = [r for r in d["roots"]
               if not r["primary"]][0]["id"]
        self.save("doc.md", "v1", root=rid)
        self.save("doc.md", "v1-v2", root=rid)
        st, d = call(self.port, "GET",
                     "/api/history/all?root=" + rid)
        self.assertEqual(st, 200)
        self.assertEqual(len(d["entries"]), 1)
        self.assertEqual(d["entries"][0]["path"],
                         "doc.md")
        self.assertEqual(d["entries"][0]["size"], 2)
        # The primary root's listing stays separate.
        st, d = call(self.port, "GET", "/api/history/all")
        self.assertEqual(d["entries"], [])
        # The per-file routes read the root too.
        st, d = call(self.port, "GET",
                     "/api/history?path=doc.md&root="
                     + rid)
        self.assertEqual(st, 200)
        self.assertEqual(len(d["entries"]), 1)
        ts = d["entries"][0]["ts"]
        st, d = call(self.port, "GET",
                     "/api/history/file?path=doc.md&ts="
                     + ts + "&root=" + rid)
        self.assertEqual(st, 200)
        self.assertEqual(d["content"], "v1")

    def test_history_all_unknown_root_is_an_error(self):
        st, d = call(self.port, "GET",
                     "/api/history/all?root=r99")
        self.assertEqual(st, 400)
        self.assertIn("unknown root", d["error"])


class TimelineSshRefusalCase(unittest.TestCase):
    """history/all is local-only: absent from the SSH
    allowlists, refused by ssh_guard under a session
    (the test_checkpoints_server pattern)."""

    def test_ssh_guard_refuses_history_all(self):
        td = Path(tempfile.mkdtemp(
            prefix="ghostide-timeline-ssh-"))
        try:
            app = td / "app"
            app.mkdir()
            for f in ("server.py", "ghost_paths.py",
                      "updater.py", "workspace_trust.py",
                      "lsp_manager.py", "debug_bridge.py",
                      "embed_index.py", "VERSION.json"):
                shutil.copy(REPO / f, app / f)
            (app / "web").mkdir()
            (app / "web" / "index.html").write_text(
                "<html></html>")
            (app / "playground").mkdir()
            env_home = td / "home"
            env_home.mkdir()
            old = dict(os.environ)
            os.environ.update({
                "HOME": str(env_home),
                "GHOST_IDE_WORKSPACE": str(td / "ws"),
                "GHOST_IDE_MODELS": str(td / "models"),
            })
            sys.path.insert(0, str(app))
            try:
                spec = importlib.util.spec_from_file_location(
                    "ghostide_server_timeline",
                    app / "server.py")
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
            finally:
                os.environ.clear()
                os.environ.update(old)
                sys.path.remove(str(app))
            self.assertNotIn("/api/history/all",
                             mod.SSH_ALLOWED_GET)
            mod.SSH_SESSION = object()

            class FakeHandler:
                def __init__(self, path):
                    self.path = path
                    self.sent = None

                def send_json(self, obj, status=200):
                    self.sent = (status, obj)

            h = FakeHandler("/api/history/all")
            self.assertFalse(
                mod.ssh_guard(h, mod.SSH_ALLOWED_GET))
            self.assertEqual(h.sent[0], 400)
            self.assertEqual(h.sent[1].get("code"),
                             "ssh-workspace")
        finally:
            shutil.rmtree(td, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
