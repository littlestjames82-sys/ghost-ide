#!/usr/bin/env python3
"""Integration tests for v3.49.0 (release wizard)
against a real server subprocess (a copied tree in
a temp dir, the test_model_switch_server pattern)
whose workspace is a REAL git repository:

- GET /api/git/log?since=<tag> returns exactly the
  commits after the tag (the wizard's changelog
  source); a ref that fails the branch pin is a
  400, never a git flag
- GET /api/git/tags carries the creator date the
  wizard orders tags by
- POST /api/git/tag with a message creates an
  ANNOTATED tag carrying that message (verified
  with real git plumbing); without a message it
  stays lightweight, as before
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


class ReleaseWizServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-rw-srv-"))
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
        self.proc = None
        self._git("init", "-q")
        self._git("config", "user.email", "wiz@example.com")
        self._git("config", "user.name", "Wizard Fixture")
        (self.ws / "package.json").write_text(
            '{"name": "fixture", "version": "1.2.3"}\n')
        self._git("add", "-A")
        self._git("commit", "-qm", "chore: initial import")
        self._git("tag", "v1.2.3")
        for subj in ("feat: add export",
                     "fix(parser): handle empty file"):
            (self.ws / "work.txt").write_text(
                subj + "\n", )
            self._git("add", "-A")
            self._git("commit", "-qm", subj)

    def _git(self, *args):
        return subprocess.run(
            ["git", "-C", str(self.ws)] + list(args),
            capture_output=True, text=True, check=True).stdout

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

    def test_log_since_tag(self):
        port = self.start_server()
        st, health = call(port, "GET", "/api/health")
        self.assertEqual(health["version"], "3.70.0")
        st, d = call(port, "GET",
                     "/api/git/log?since=v1.2.3")
        self.assertEqual(st, 200, d)
        subjects = [c["subject"] for c in d["commits"]]
        self.assertEqual(subjects, [
            "fix(parser): handle empty file",
            "feat: add export"])
        st, d = call(port, "GET", "/api/git/log")
        self.assertEqual(len(d["commits"]), 3)

    def test_log_since_bad_ref_refused(self):
        port = self.start_server()
        st, d = call(port, "GET",
                     "/api/git/log?since=--all")
        self.assertEqual(st, 400, d)
        self.assertIn("bad since ref", d["error"])

    def test_tags_carry_dates(self):
        port = self.start_server()
        st, d = call(port, "GET", "/api/git/tags")
        self.assertEqual(st, 200, d)
        self.assertEqual(len(d["tags"]), 1)
        tag = d["tags"][0]
        self.assertEqual(tag["name"], "v1.2.3")
        self.assertTrue(tag["target"])
        self.assertGreater(tag["date"], 1700000000)

    def test_annotated_tag_with_message(self):
        port = self.start_server()
        st, d = call(port, "POST", "/api/git/tag", {
            "action": "create", "name": "v1.3.0",
            "message": "v1.3.0 - 2026-12-08"})
        self.assertEqual(st, 200, d)
        self.assertTrue(d["ok"])
        obj_type = self._git(
            "cat-file", "-t", "v1.3.0").strip()
        self.assertEqual(obj_type, "tag")
        contents = self._git(
            "for-each-ref", "refs/tags/v1.3.0",
            "--format=%(contents)").strip()
        self.assertEqual(contents, "v1.3.0 - 2026-12-08")
        st, d = call(port, "POST", "/api/git/tag", {
            "action": "create", "name": "v1.3.1"})
        self.assertEqual(st, 200, d)
        self.assertEqual(self._git(
            "cat-file", "-t", "v1.3.1").strip(),
            "commit")


if __name__ == "__main__":
    unittest.main()
