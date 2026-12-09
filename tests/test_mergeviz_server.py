#!/usr/bin/env python3
"""Integration tests for v3.57.0 (visual merge
editor) against a real server subprocess whose
workspace is a REAL git repository with REAL merge
conflicts, built with the git CLI:

- GET /api/git/conflict returns stage texts that
  match `git show :1:` / `:2:` / `:3:` byte-for-byte
- the v3.57 flow - save the resolved text through
  the NORMAL file endpoint, then stage through the
  stage endpoint as a separate step - leaves git
  status clean for the file, moves HEAD nowhere and
  leaves MERGE_HEAD in place (the resolver never
  runs merge/checkout/rebase/reset itself)
- a binary conflict comes back flagged binary with
  no texts, so the client offers guidance only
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


class MergeVizServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-mv-srv-"))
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
        self._git("init", "-q", "-b", "main")
        self._git("config", "user.email", "mv@example.com")
        self._git("config", "user.name", "MergeViz Fixture")
        # Base commit: a text file and a binary file.
        (self.ws / "c.txt").write_text(
            "alpha\nbeta\ngamma\n")
        (self.ws / "b.bin").write_bytes(
            b"\x00\x01\x02base" + bytes(range(256)))
        self._git("add", "-A")
        self._git("commit", "-qm", "base")
        # Feature branch changes both files.
        self._git("checkout", "-qb", "feature")
        (self.ws / "c.txt").write_text(
            "alpha\nbeta FEATURE\ngamma\n")
        (self.ws / "b.bin").write_bytes(
            b"\x00\x09\x09feat" + bytes(range(255, -1, -1)))
        self._git("commit", "-qam", "feature")
        # Main changes both files differently.
        self._git("checkout", "-q", "main")
        (self.ws / "c.txt").write_text(
            "alpha\nbeta MAIN\ngamma\n")
        (self.ws / "b.bin").write_bytes(
            b"\x00\x05\x05main" + bytes(range(100, 220)))
        self._git("commit", "-qam", "main")
        r = subprocess.run(
            ["git", "-C", str(self.ws), "merge", "feature"],
            capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0,
                            "fixture merge must conflict")

    def _git(self, *args):
        return subprocess.run(
            ["git", "-C", str(self.ws)] + list(args),
            capture_output=True, text=True,
            check=True).stdout

    def _git_bytes(self, *args):
        return subprocess.run(
            ["git", "-C", str(self.ws)] + list(args),
            capture_output=True, check=True).stdout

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

    def test_stages_match_git_show_byte_for_byte(self):
        port = self.start_server()
        st, health = call(port, "GET", "/api/health")
        self.assertEqual(health["version"], "3.63.0")
        st, d = call(port, "GET",
                     "/api/git/conflict?path=c.txt")
        self.assertEqual(st, 200, d)
        self.assertEqual(d["stages"], [1, 2, 3])
        for stage, key in ((1, "base"), (2, "ours"),
                           (3, "theirs")):
            want = self._git_bytes(
                "show", ":%d:c.txt" % stage).decode("utf-8")
            self.assertEqual(d[key], want,
                             "stage %d mismatch" % stage)
        self.assertIn("<<<<<<<", d["working"])
        self.assertFalse(d.get("binary"))

    def test_save_then_stage_as_separate_steps(self):
        port = self.start_server()
        head_before = self._git(
            "rev-parse", "HEAD").strip()
        st, d = call(port, "GET",
                     "/api/git/conflict?path=c.txt")
        self.assertEqual(st, 200, d)
        resolved = d["working"].replace(
            "<<<<<<< HEAD\nbeta MAIN\n=======\n"
            "beta FEATURE\n>>>>>>> feature",
            "beta MAIN + FEATURE")
        self.assertNotIn("<<<<<<<", resolved)
        # Step 1: save through the NORMAL file endpoint.
        # The file must still be unmerged afterwards -
        # saving is not staging.
        st, d = call(port, "POST", "/api/file",
                     {"path": "c.txt", "content": resolved})
        self.assertEqual(st, 200, d)
        self.assertTrue(d.get("ok"), d)
        st, d = call(port, "GET", "/api/git/status")
        self.assertIn("c.txt", d["conflicts"])
        # Step 2: the separate stage tap.
        st, d = call(port, "POST", "/api/git/stage",
                     {"path": "c.txt"})
        self.assertEqual(st, 200, d)
        self.assertTrue(d.get("ok"), d)
        st, d = call(port, "GET", "/api/git/status")
        self.assertNotIn("c.txt", d["conflicts"])
        # Only the untouched binary conflict remains.
        self.assertEqual(d["conflicts"], ["b.bin"])
        staged = [c for c in d["changes"]
                  if c["path"] == "c.txt"]
        self.assertTrue(staged and
                        staged[0]["index"] != " ")
        # The resolver's flow ran no merge operation:
        # HEAD is untouched and the merge is still in
        # progress, waiting for the user's commit.
        self.assertEqual(
            self._git("rev-parse", "HEAD").strip(),
            head_before)
        self.assertTrue(
            (self.ws / ".git" / "MERGE_HEAD").exists())
        self.assertEqual(
            (self.ws / "c.txt").read_text(), resolved)

    def test_binary_conflict_flagged_no_texts(self):
        port = self.start_server()
        st, d = call(port, "GET",
                     "/api/git/conflict?path=b.bin")
        self.assertEqual(st, 200, d)
        self.assertTrue(d.get("binary"))
        self.assertIsNone(d["base"])
        self.assertIsNone(d["ours"])
        self.assertIsNone(d["theirs"])
        self.assertIsNone(d["working"])


if __name__ == "__main__":
    unittest.main()
