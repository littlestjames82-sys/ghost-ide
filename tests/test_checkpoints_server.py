#!/usr/bin/env python3
"""Integration tests for v3.52 agent tree checkpoints
against a real server subprocess (the
test_sync_server pattern):

- POST /api/checkpoints snapshots the whole tree into
  the app-data area (DATA_DIR/checkpoints/<ws-key>/),
  with a manifest whose hashes match the tree
- POST /api/checkpoints/restore returns the tree
  byte-for-byte to the checkpoint state (modified
  reverted, created deleted, deleted brought back),
  and takes a pre-restore safety checkpoint whose own
  restore returns to the pre-restore state
- retention keeps the newest 10 plus everything from
  the last 48 hours, whichever is more generous
- an oversize tree is skipped (200, skip recorded),
  never half-taken, and leaves no partial checkpoint
- the checkpoint store never appears in /api/files
  or the /api/sync/hashes file set
- while an SSH session is active the checkpoint
  routes refuse (local workspaces only)
"""
import hashlib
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


def sha_bytes(raw):
    return hashlib.sha256(raw).hexdigest()


class CheckpointServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-ckpt-srv-"))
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

    def ckpt_root(self):
        wskey = hashlib.sha256(
            str(self.ws.resolve()).encode()).hexdigest()[:16]
        return (self.td / "home" / ".ghostide"
                / "checkpoints" / wskey)

    def seed_tree(self):
        (self.ws / "a.txt").write_text("alpha")
        (self.ws / "sub").mkdir()
        (self.ws / "sub" / "b.py").write_text("print(1)\n")
        (self.ws / "bin.dat").write_bytes(b"\x00\x01\x02" * 10)
        (self.ws / ".git").mkdir()
        (self.ws / ".git" / "config").write_text("machinery")
        (self.ws / "node_modules").mkdir()
        (self.ws / "node_modules" / "dep.js").write_text(
            "junk")

    def tree_bytes(self):
        out = {}
        for p in sorted(self.ws.rglob("*")):
            if p.is_file():
                out[str(p.relative_to(self.ws))] = \
                    p.read_bytes()
        return out

    def test_create_manifest_matches_tree(self):
        self.seed_tree()
        port = self.start_server()
        st, d = call(port, "POST", "/api/checkpoints",
                     {"runId": "run-1", "task": "do things"})
        self.assertEqual(st, 200)
        self.assertTrue(d["ok"])
        ck = d["checkpoint"]
        self.assertEqual(ck["runId"], "run-1")
        self.assertEqual(ck["task"], "do things")
        self.assertEqual(ck["files"], 3)
        root = self.ckpt_root()
        m = json.loads((root / ck["id"]
                        / "manifest.json").read_text())
        self.assertEqual(m["kind"],
                         "ghostide-tree-checkpoint")
        by_path = {f["path"]: f for f in m["files"]}
        self.assertEqual(sorted(by_path),
                         ["a.txt", "bin.dat", "sub/b.py"])
        self.assertEqual(by_path["a.txt"]["sha256"],
                         sha_bytes(b"alpha"))
        self.assertEqual(
            by_path["bin.dat"]["sha256"],
            sha_bytes(b"\x00\x01\x02" * 10))
        stored = (root / ck["id"] / "files"
                  / "sub" / "b.py").read_bytes()
        self.assertEqual(stored, b"print(1)\n")
        st, d = call(port, "GET", "/api/checkpoints")
        self.assertEqual(st, 200)
        self.assertEqual([c["id"] for c in d["checkpoints"]],
                         [ck["id"]])

    def test_restore_returns_tree_byte_identical(self):
        self.seed_tree()
        port = self.start_server()
        _, d = call(port, "POST", "/api/checkpoints",
                    {"runId": "run-2", "task": "t"})
        ckid = d["checkpoint"]["id"]
        before = self.tree_bytes()
        (self.ws / "a.txt").write_text("CHANGED")
        (self.ws / "new.txt").write_text("created by run")
        (self.ws / "newdir").mkdir()
        (self.ws / "newdir" / "x.txt").write_text("x")
        (self.ws / "sub" / "b.py").unlink()
        st, d = call(port, "GET",
                     "/api/checkpoints/diff?id=" + ckid)
        self.assertEqual(st, 200)
        self.assertEqual(d["counts"],
                         {"changed": 1, "created": 2,
                          "deleted": 1})
        st, d = call(port, "POST",
                     "/api/checkpoints/restore",
                     {"id": ckid})
        self.assertEqual(st, 200)
        self.assertTrue(d["ok"])
        self.assertEqual(d["result"]["reverted"], 1)
        self.assertEqual(d["result"]["deleted"], 2)
        self.assertEqual(d["result"]["broughtBack"], 1)
        self.assertEqual(self.tree_bytes(), before)
        self.assertFalse((self.ws / "newdir").exists())

    def test_restore_safety_checkpoint_roundtrip(self):
        self.seed_tree()
        port = self.start_server()
        _, d = call(port, "POST", "/api/checkpoints",
                    {"runId": "run-3", "task": "t"})
        ckid = d["checkpoint"]["id"]
        (self.ws / "a.txt").write_text("after")
        pre_restore = self.tree_bytes()
        st, d = call(port, "POST",
                     "/api/checkpoints/restore",
                     {"id": ckid})
        self.assertEqual(st, 200)
        safety = d["result"]["safetyCheckpoint"]
        self.assertTrue(safety)
        self.assertEqual(
            (self.ws / "a.txt").read_text(), "alpha")
        st, d = call(port, "POST",
                     "/api/checkpoints/restore",
                     {"id": safety})
        self.assertEqual(st, 200)
        self.assertEqual(self.tree_bytes(), pre_restore)

    def test_retention_policy(self):
        (self.ws / "a.txt").write_text("alpha")
        port = self.start_server()
        ids = []
        for i in range(12):
            _, d = call(port, "POST", "/api/checkpoints",
                        {"runId": "r%d" % i, "task": "t"})
            ids.append(d["checkpoint"]["id"])
        root = self.ckpt_root()
        # Age the five oldest past the 48h window by
        # rewriting their stored epoch, then take one
        # more checkpoint to trigger pruning.
        for ckid in ids[:5]:
            mp = root / ckid / "manifest.json"
            m = json.loads(mp.read_text())
            m["createdTs"] = time.time() - 72 * 3600
            mp.write_text(json.dumps(m))
        _, d = call(port, "POST", "/api/checkpoints",
                    {"runId": "r12", "task": "t"})
        self.assertTrue(d["ok"])
        _, d = call(port, "GET", "/api/checkpoints")
        kept = [c["id"] for c in d["checkpoints"]]
        # 13 total; newest 10 kept outright, the three
        # oldest aged ones fall outside both rules.
        self.assertEqual(len(kept), 10)
        for ckid in ids[:3]:
            self.assertNotIn(ckid, kept)
        for ckid in ids[3:]:
            self.assertIn(ckid, kept)

    def test_oversize_tree_skipped_cleanly(self):
        (self.ws / "a.txt").write_text("alpha")
        big = self.ws / "big.bin"
        with open(big, "wb") as f:
            f.truncate(201 * 1024 * 1024)
        port = self.start_server()
        st, d = call(port, "POST", "/api/checkpoints",
                     {"runId": "run-big", "task": "t"})
        self.assertEqual(st, 200)
        self.assertFalse(d["ok"])
        self.assertEqual(d["skipped"], "too-large")
        self.assertGreater(d["totalBytes"],
                           200 * 1024 * 1024)
        st, d = call(port, "GET", "/api/checkpoints")
        self.assertEqual(d["checkpoints"], [])
        root = self.ckpt_root()
        leftovers = list(root.iterdir()) if root.is_dir() \
            else []
        self.assertEqual(leftovers, [])

    def test_store_invisible_to_files_and_sync(self):
        self.seed_tree()
        port = self.start_server()
        _, before = call(port, "GET", "/api/sync/hashes")
        before_paths = sorted(
            f["path"] for f in before["files"])
        _, d = call(port, "POST", "/api/checkpoints",
                    {"runId": "run-4", "task": "t"})
        self.assertTrue(d["ok"])
        _, listing = call(port, "GET", "/api/files")
        listed = [f["path"] for f in listing["files"]]
        self.assertFalse(
            any("tckpt-" in p for p in listed), listed)
        _, after = call(port, "GET", "/api/sync/hashes")
        after_paths = sorted(
            f["path"] for f in after["files"])
        self.assertEqual(before_paths, after_paths)

    def test_restore_unknown_and_damaged_refuse(self):
        self.seed_tree()
        port = self.start_server()
        st, d = call(port, "POST",
                     "/api/checkpoints/restore",
                     {"id": "tckpt-19990101-000000-abcdef"})
        self.assertEqual(st, 400)
        _, d = call(port, "POST", "/api/checkpoints",
                    {"runId": "run-5", "task": "t"})
        ckid = d["checkpoint"]["id"]
        victim = (self.ckpt_root() / ckid / "files"
                  / "a.txt")
        victim.write_bytes(b"tampered")
        before = self.tree_bytes()
        st, d = call(port, "POST",
                     "/api/checkpoints/restore",
                     {"id": ckid})
        self.assertEqual(st, 400)
        self.assertIn("damaged", d["error"])
        self.assertEqual(self.tree_bytes(), before)


class SshRefusalCase(unittest.TestCase):
    """The checkpoint routes are local-only: they are
    absent from the SSH allowlists, and ssh_guard
    refuses them while a session is active."""

    def test_ssh_guard_refuses_checkpoint_routes(self):
        td = Path(tempfile.mkdtemp(
            prefix="ghostide-ckpt-ssh-"))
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
                    "ghostide_server_ckpt", app / "server.py")
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
            finally:
                os.environ.clear()
                os.environ.update(old)
                sys.path.remove(str(app))
            self.assertNotIn("/api/checkpoints",
                             mod.SSH_ALLOWED_GET)
            self.assertNotIn("/api/checkpoints",
                             mod.SSH_ALLOWED_POST)
            self.assertNotIn("/api/checkpoints/restore",
                             mod.SSH_ALLOWED_POST)
            self.assertNotIn("/api/checkpoints/diff",
                             mod.SSH_ALLOWED_GET)
            mod.SSH_SESSION = object()

            class FakeHandler:
                def __init__(self, path):
                    self.path = path
                    self.sent = None

                def send_json(self, obj, status=200):
                    self.sent = (status, obj)

            for path, allowed in (
                    ("/api/checkpoints",
                     mod.SSH_ALLOWED_POST),
                    ("/api/checkpoints/restore",
                     mod.SSH_ALLOWED_POST),
                    ("/api/checkpoints",
                     mod.SSH_ALLOWED_GET),
                    ("/api/checkpoints/diff?id=x",
                     mod.SSH_ALLOWED_GET)):
                h = FakeHandler(path)
                self.assertFalse(mod.ssh_guard(h, allowed))
                self.assertEqual(h.sent[0], 400)
                self.assertEqual(
                    h.sent[1].get("code"), "ssh-workspace")
        finally:
            shutil.rmtree(td, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
