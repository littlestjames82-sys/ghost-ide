#!/usr/bin/env python3
"""Integration tests for v3.62 multi-root workspaces
against a real server subprocess (the
test_checkpoints_server pattern):

- a second folder registers as a named root (rides
  POST /api/workspace with a rootsAction field - no
  new route paths) and GET /api/workspace reports the
  root set, primary first
- the tree lists both roots; a file in the extra root
  reads and writes byte-exact through the root-named
  file APIs, with its Local History snapshot landing in
  that root
- traversal shapes cannot escape their root, an
  unknown root id is an error (never a silent fall-back
  to the primary), and the primary tree is untouched by
  extra-root writes
- find-in-project with roots=all finds matches in BOTH
  roots, each tagged with its root; the default search
  keeps the historic primary-only shape
- a tree checkpoint for an agent run still keys on the
  PRIMARY workspace while extra roots exist
- the root set persists across a server restart (same
  app-data dir), and single-root behavior is unchanged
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


class MultiRootServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-mr-srv-"))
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
        self.ws = self.td / "ws"
        self.ws.mkdir()
        (self.ws / "main.py").write_text(
            "print('primary needle')\n")
        self.extra = self.td / "extra"
        (self.extra / "docs").mkdir(parents=True)
        (self.extra / "docs" / "guide.txt").write_text(
            "extra needle here\n")
        self.models = self.td / "models"
        self.models.mkdir()
        self.proc = None
        self.port = None

    def tearDown(self):
        self.stop_server()
        shutil.rmtree(self.td, ignore_errors=True)

    def stop_server(self):
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except Exception:
                self.proc.kill()
            self.proc = None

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
                    self.port = port
                    return port
            except Exception:
                pass
            if self.proc.poll() is not None:
                raise AssertionError(
                    "server exited early:\n"
                    + self.proc.stdout.read())
            time.sleep(0.2)
        raise AssertionError("server did not come up")

    def add_extra_root(self):
        st, d = call(self.port, "POST", "/api/workspace", {
            "rootsAction": "add", "name": "Docs",
            "path": str(self.extra)})
        self.assertEqual(st, 200, d)
        roots = d["roots"]
        self.assertEqual(roots[0]["id"], "primary")
        self.assertTrue(roots[0]["primary"])
        self.assertEqual(len(roots), 2)
        self.assertEqual(roots[1]["name"], "Docs")
        return roots[1]["id"]

    def test_roots_roundtrip_and_confinement(self):
        self.start_server()
        # Single-root baseline: the workspace reports
        # exactly one (primary) root and the file APIs
        # behave as they always have.
        st, d = call(self.port, "GET", "/api/workspace")
        self.assertEqual(st, 200)
        self.assertEqual(len(d["roots"]), 1)
        self.assertEqual(d["roots"][0]["id"], "primary")

        rid = self.add_extra_root()
        self.assertRegex(rid, r"^r[0-9]+$")

        # The root set rides GET /api/workspace too.
        st, d = call(self.port, "GET", "/api/workspace")
        self.assertEqual([r["id"] for r in d["roots"]],
                         ["primary", rid])

        # (a) the tree lists both roots.
        st, d = call(self.port, "GET", "/api/files")
        self.assertIn("main.py",
                      [f["path"] for f in d["files"]])
        st, d = call(self.port, "GET",
                     "/api/files?root=" + rid)
        self.assertEqual(st, 200)
        self.assertIn("docs/guide.txt",
                      [f["path"] for f in d["files"]])

        # (a) read + write in the extra root round-trip
        # byte-exact, including non-ASCII content.
        st, d = call(self.port, "GET",
                     "/api/file?path=docs/guide.txt&root="
                     + rid)
        self.assertEqual(d["content"], "extra needle here\n")
        body = "café ☕ needle\nsecond line\n"
        st, d = call(self.port, "POST", "/api/file", {
            "path": "docs/guide.txt", "content": body,
            "root": rid})
        self.assertEqual(st, 200, d)
        self.assertEqual(
            (self.extra / "docs" / "guide.txt")
            .read_text(encoding="utf-8"), body)
        # The write's Local History snapshot landed in
        # the EXTRA root, and the primary tree gained
        # nothing at all.
        snaps = list((self.extra / ".ghostide-history")
                     .rglob("*.snap"))
        self.assertEqual(len(snaps), 1)
        self.assertEqual(snaps[0].read_text(),
                         "extra needle here\n")
        self.assertFalse((self.ws / "docs").exists())
        self.assertFalse(
            (self.ws / ".ghostide-history").exists())

        # (b) traversal: no shape escapes its root.
        for bad in ("../ws/main.py", "..%2F..%2Fetc",
                    "/etc/passwd", "docs/../../ws/main.py"):
            st, d = call(self.port, "GET",
                         "/api/file?path=" + bad
                         + "&root=" + rid)
            self.assertEqual(st, 400, (bad, d))
            self.assertIn("error", d)
        st, d = call(self.port, "POST", "/api/file", {
            "path": "../evil.txt", "content": "x",
            "root": rid})
        self.assertEqual(st, 400)
        self.assertFalse((self.td / "evil.txt").exists())
        # An unknown root id errors - it never falls
        # back to writing in the primary.
        st, d = call(self.port, "POST", "/api/file", {
            "path": "evil.txt", "content": "x",
            "root": "r99"})
        self.assertEqual(st, 400)
        self.assertFalse((self.ws / "evil.txt").exists())
        self.assertFalse((self.extra / "evil.txt").exists())

        # Rename + delete stay inside the root.
        st, d = call(self.port, "POST", "/api/file/rename", {
            "from": "docs/guide.txt", "to": "docs/g2.txt",
            "root": rid})
        self.assertEqual(st, 200, d)
        self.assertTrue((self.extra / "docs" / "g2.txt")
                        .is_file())
        st, d = call(self.port, "POST", "/api/file/delete", {
            "path": "docs/g2.txt", "root": rid})
        self.assertEqual(st, 200, d)
        self.assertFalse((self.extra / "docs" / "g2.txt")
                         .exists())
        # A root itself cannot be deleted via the API.
        st, d = call(self.port, "POST", "/api/file/delete", {
            "path": ".", "root": rid})
        self.assertEqual(st, 400)
        self.assertTrue(self.extra.is_dir())

    def test_global_search_and_checkpoint_scope(self):
        self.start_server()
        rid = self.add_extra_root()
        # (c) the default search keeps the historic
        # primary-only shape (no root fields).
        st, d = call(self.port, "POST", "/api/search",
                     {"query": "needle"})
        self.assertEqual(st, 200)
        self.assertEqual(len(d["matches"]), 1)
        self.assertEqual(d["matches"][0]["path"], "main.py")
        self.assertNotIn("root", d["matches"][0])
        # roots=all finds both, tagged by root.
        st, d = call(self.port, "POST", "/api/search",
                     {"query": "needle", "roots": "all"})
        self.assertEqual(st, 200)
        by_root = {}
        for m in d["matches"]:
            by_root.setdefault(m["root"], []).append(m)
        self.assertEqual(set(by_root), {"primary", rid})
        self.assertEqual(by_root[rid][0]["path"],
                         "docs/guide.txt")
        self.assertEqual(by_root[rid][0]["rootName"],
                         "Docs")
        # (d) a tree checkpoint still keys on the
        # PRIMARY workspace while the extra root exists.
        st, d = call(self.port, "POST", "/api/checkpoints", {
            "runId": "mr-test-run", "task": "scope check"})
        self.assertEqual(st, 200, d)
        wskey = hashlib.sha256(
            str(self.ws.resolve()).encode()).hexdigest()[:16]
        ckroot = (self.td / "home" / ".ghostide"
                  / "checkpoints" / wskey)
        self.assertTrue(ckroot.is_dir())
        extrakey = hashlib.sha256(
            str(self.extra.resolve()).encode()
        ).hexdigest()[:16]
        self.assertFalse((self.td / "home" / ".ghostide"
                          / "checkpoints" / extrakey).exists())

    def test_root_validation_and_persistence(self):
        self.start_server()
        (self.ws / "sub").mkdir(exist_ok=True)
        # Nesting is refused both ways, the primary
        # itself is refused, duplicates are refused.
        for payload in (
                {"rootsAction": "add", "name": "Self",
                 "path": str(self.ws)},
                {"rootsAction": "add", "name": "Inner",
                 "path": str(self.ws / "sub")},
                {"rootsAction": "add", "name": "Outer",
                 "path": str(self.td)},
                {"rootsAction": "add", "name": "Ghost",
                 "path": str(self.td / "nope")},
                {"rootsAction": "add", "name": "",
                 "path": str(self.extra)},
                {"rootsAction": "remove", "id": "primary"},
                {"rootsAction": "remove", "id": "r99"},
                {"rootsAction": "bogus"}):
            st, d = call(self.port, "POST", "/api/workspace",
                         payload)
            self.assertEqual(st, 400, (payload, d))
            self.assertIn("error", d)
        rid = self.add_extra_root()
        st, d = call(self.port, "POST", "/api/workspace", {
            "rootsAction": "add", "name": "Again",
            "path": str(self.extra)})
        self.assertEqual(st, 400)
        # (e) the registry survives a server restart
        # (same app-data dir): the root set is back.
        self.stop_server()
        self.start_server()
        st, d = call(self.port, "GET", "/api/workspace")
        self.assertEqual([r["id"] for r in d["roots"]],
                         ["primary", rid])
        st, d = call(self.port, "GET",
                     "/api/file?path=docs/guide.txt&root="
                     + rid)
        self.assertEqual(d["content"], "extra needle here\n")
        # Removal unregisters; the folder and its files
        # stay on disk.
        st, d = call(self.port, "POST", "/api/workspace", {
            "rootsAction": "remove", "id": rid})
        self.assertEqual(st, 200, d)
        self.assertEqual(len(d["roots"]), 1)
        self.assertTrue(
            (self.extra / "docs" / "guide.txt").is_file())


if __name__ == "__main__":
    unittest.main()
