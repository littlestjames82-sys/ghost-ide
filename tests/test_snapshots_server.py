#!/usr/bin/env python3
"""Integration tests for v3.60.0 (visual regression
snapshots) against a real server subprocess:

- baselines ride the existing binary route
  (POST /api/file64, the G25 asset path): bytes land
  byte-exact, read back byte-exact through /api/raw,
  traversal is refused, and the route's 8 MB cap holds
- the preview never serves the ghostide-snapshots/
  folder (while a lookalike prefix still serves), and
  a baseline write never bumps the preview generation
  (a normal save does - the control)
- tree checkpoints skip the snapshot folder

The phone mirror (IdeServer + PreviewSupport +
SnapshotSupport) is pinned by the snapshots harness's
source pins and the JVM SnTest suite; the WebView
render itself needs a device and is not claimed here.
"""
import base64
import http.client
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

INDEX = ("<!doctype html><html><body>"
         "<h1>Fixture</h1></body></html>\n")
# A real 1x1 PNG (68 bytes) - enough to prove the
# binary path moves bytes, not text.
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ"
    "AAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5C"
    "YII=")
MANIFEST = json.dumps({
    "version": 1,
    "entries": [{
        "page": "index.html", "w": 360, "h": 640,
        "file": "index.html__360x640.png",
        "capturedAt": "2026-12-08T10:00:00.000Z",
        "gen": 1, "bytes": len(PNG)}]})


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def call(port, method, path, body=None, timeout=60):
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


def raw(port, path):
    conn = http.client.HTTPConnection(
        "127.0.0.1", port, timeout=30)
    conn.request("GET", path)
    r = conn.getresponse()
    body = r.read()
    status = r.status
    conn.close()
    return status, body


class SnapshotsServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-snap-srv-"))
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
        (self.ws / "index.html").write_text(INDEX)
        self.procs = []
        self.port = self.start_server()

    def tearDown(self):
        for p in self.procs:
            p.terminate()
            try:
                p.wait(timeout=5)
            except Exception:
                p.kill()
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
        proc = subprocess.Popen(
            [sys.executable, str(self.app / "server.py")],
            cwd=str(self.app), env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, text=True)
        self.procs.append(proc)
        deadline = time.time() + 30
        while time.time() < deadline:
            try:
                st, _ = call(port, "GET", "/api/health",
                             timeout=2)
                if st == 200:
                    return port
            except Exception:
                pass
            if proc.poll() is not None:
                raise AssertionError(
                    "server exited early:\n"
                    + proc.stdout.read())
            time.sleep(0.2)
        raise AssertionError("server did not come up")

    def write_baseline(self):
        st, d = call(self.port, "POST", "/api/file64", {
            "path": "ghostide-snapshots/"
                    "index.html__360x640.png",
            "base64": base64.b64encode(PNG).decode()})
        self.assertEqual(st, 200, d)
        return d

    # ---------- the binary file route ----------

    def test_binary_write_is_byte_exact(self):
        d = self.write_baseline()
        self.assertEqual(d["size"], len(PNG))
        on_disk = (self.ws / "ghostide-snapshots"
                   / "index.html__360x640.png").read_bytes()
        self.assertEqual(on_disk, PNG)
        st, body = raw(
            self.port,
            "/api/raw?path=ghostide-snapshots/"
            "index.html__360x640.png")
        self.assertEqual(st, 200)
        self.assertEqual(body, PNG)

    def test_binary_write_refuses_traversal(self):
        st, d = call(self.port, "POST", "/api/file64", {
            "path": "../evil.png",
            "base64": base64.b64encode(PNG).decode()})
        self.assertIn(st, (400, 403))
        self.assertFalse((self.td / "evil.png").exists())

    def test_binary_write_caps_size(self):
        big = base64.b64encode(
            b"\x00" * (8 * 1024 * 1024 + 1)).decode()
        st, d = call(self.port, "POST", "/api/file64", {
            "path": "ghostide-snapshots/big.png",
            "base64": big})
        self.assertIn(st, (400, 413))
        self.assertIn("too large", d["error"])
        self.assertFalse(
            (self.ws / "ghostide-snapshots"
             / "big.png").exists())

    # ---------- the preview posture ----------

    def test_preview_never_serves_snapshots(self):
        self.write_baseline()
        st, d = call(self.port, "POST", "/api/file", {
            "path": "ghostide-snapshots/manifest.json",
            "content": MANIFEST})
        self.assertEqual(st, 200, d)
        (self.ws / "ghostide-snapshots-old").mkdir()
        (self.ws / "ghostide-snapshots-old"
         / "page.html").write_text(INDEX)
        st, d = call(self.port, "POST",
                     "/api/preview/start",
                     {"entry": "index.html",
                      "share": False})
        self.assertEqual(st, 200, d)
        st, body = raw(
            self.port,
            "/preview/ghostide-snapshots/manifest.json")
        self.assertEqual(st, 404)
        self.assertIn(b"not served by the preview", body)
        st, body = raw(
            self.port,
            "/preview/ghostide-snapshots/"
            "index.html__360x640.png")
        self.assertEqual(st, 404)
        st, body = raw(self.port, "/preview/index.html")
        self.assertEqual(st, 200)
        st, body = raw(
            self.port,
            "/preview/ghostide-snapshots-old/page.html")
        self.assertEqual(st, 200)

    def test_baseline_write_does_not_bump_preview_gen(
            self):
        st, d = call(self.port, "POST",
                     "/api/preview/start",
                     {"entry": "index.html",
                      "share": False})
        self.assertEqual(st, 200, d)
        gen0 = d["gen"]
        self.write_baseline()
        time.sleep(2.2)  # past the 1.5 s poller tick
        st, d = call(self.port, "GET",
                     "/api/preview/status")
        self.assertEqual(d["gen"], gen0)
        # Control: an ordinary save DOES bump it.
        st, d = call(self.port, "POST", "/api/file", {
            "path": "index.html",
            "content": INDEX + "<!-- edit -->\n"})
        self.assertEqual(st, 200, d)
        st, d = call(self.port, "GET",
                     "/api/preview/status")
        self.assertEqual(d["gen"], gen0 + 1)

    # ---------- checkpoints skip the folder ----------

    def test_checkpoint_skips_snapshot_folder(self):
        self.write_baseline()
        (self.ws / "keep.txt").write_text("keep me\n")
        st, d = call(self.port, "POST",
                     "/api/checkpoints",
                     {"runId": "run-snap",
                      "task": "snapshot test"})
        self.assertEqual(st, 200, d)
        self.assertTrue(d["ok"])
        home = self.td / "home"
        manifests = list(home.rglob("manifest.json"))
        ckpts = [p for p in manifests
                 if "checkpoints" in str(p)]
        self.assertEqual(len(ckpts), 1)
        m = json.loads(ckpts[0].read_text())
        paths = [f["path"] for f in m["files"]]
        self.assertIn("keep.txt", paths)
        self.assertIn("index.html", paths)
        self.assertFalse(any(
            p.startswith("ghostide-snapshots")
            for p in paths), paths)


if __name__ == "__main__":
    unittest.main()
