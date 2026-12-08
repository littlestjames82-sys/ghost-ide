#!/usr/bin/env python3
"""Integration tests for v3.31 /api/file/chunk against a
real server subprocess (a copied tree in a temp dir, the
test_model_store_server pattern):

- ranged reads are byte-exact against the file on disk,
  including the final partial chunk, and paging by the
  returned offset+length reassembles the whole file
- multi-byte UTF-8 is never split: a mid-character
  offset is adjusted back to the character boundary
- offsets/lengths are clamped honestly (past-EOF,
  over-max length, negative) and length=0 is a stat
- path traversal is refused, a missing file is 404,
  and binary content fails honestly instead of being
  served with replacement characters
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
import urllib.parse
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def call(port, method, path, timeout=15):
    req = urllib.request.Request(
        "http://127.0.0.1:%d%s" % (port, path), method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())


def chunk_url(path, offset, length):
    return "/api/file/chunk?" + urllib.parse.urlencode(
        {"path": path, "offset": offset, "length": length})


class FileChunkServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-chunk-srv-"))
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

    def chunk(self, port, path, offset, length):
        return call(port, "GET",
                    chunk_url(path, offset, length))

    def test_ranged_reads_byte_exact_and_paging(self):
        # 300,000 bytes of known ASCII content.
        line = "0123456789abcdef\n"
        data = (line * (300000 // len(line) + 1))[:300000]
        (self.ws / "big.txt").write_text(data)
        port = self.start_server()
        st, c1 = self.chunk(port, "big.txt", 0, 131072)
        self.assertEqual(st, 200, c1)
        self.assertEqual(c1["offset"], 0)
        self.assertEqual(c1["length"], 131072)
        self.assertEqual(c1["total"], 300000)
        self.assertFalse(c1["eof"])
        self.assertEqual(c1["content"], data[:131072])
        seen = c1["content"]
        off = c1["offset"] + c1["length"]
        last = None
        while True:
            st, c = self.chunk(port, "big.txt", off, 131072)
            self.assertEqual(st, 200, c)
            self.assertEqual(c["offset"], off)
            seen += c["content"]
            last = c
            if c["eof"]:
                break
            off = c["offset"] + c["length"]
        # Final partial chunk: 300000 - 2*131072 = 37856.
        self.assertEqual(last["length"], 37856)
        self.assertEqual(seen, data)

    def test_utf8_never_split(self):
        text = "héllo wörld — ünïcode\n" * 2000
        raw = text.encode("utf-8")
        (self.ws / "uni.txt").write_bytes(raw)
        port = self.start_server()
        seen = b""
        off = 0
        while True:
            st, c = self.chunk(port, "uni.txt", off, 1000)
            self.assertEqual(st, 200, c)
            self.assertEqual(c["offset"], off)
            seen += c["content"].encode("utf-8")
            if c["eof"]:
                break
            off = c["offset"] + c["length"]
        self.assertEqual(seen, raw)
        # A mid-character offset (byte 2 is inside the
        # two-byte 'é' at bytes 1-2) adjusts back to 1.
        st, c = self.chunk(port, "uni.txt", 2, 50)
        self.assertEqual(st, 200, c)
        self.assertEqual(c["offset"], 1)
        self.assertTrue(c["content"].startswith("é"))

    def test_clamping_and_stat(self):
        (self.ws / "small.txt").write_text("x" * 5000)
        port = self.start_server()
        st, c = self.chunk(port, "small.txt", 10 ** 9, 100)
        self.assertEqual(st, 200, c)
        self.assertEqual(c["offset"], 5000)
        self.assertEqual(c["length"], 0)
        self.assertTrue(c["eof"])
        st, c = self.chunk(port, "small.txt", 0, 10 ** 9)
        self.assertEqual(st, 200, c)
        self.assertLessEqual(c["length"], 131072)
        st, c = self.chunk(port, "small.txt", -50, -1)
        self.assertEqual(st, 200, c)
        self.assertEqual(c["offset"], 0)
        self.assertEqual(c["length"], 0)
        st, c = self.chunk(port, "small.txt", 0, 0)
        self.assertEqual(st, 200, c)
        self.assertEqual(c["total"], 5000)
        self.assertEqual(c["content"], "")
        self.assertFalse(c["eof"])

    def test_traversal_missing_and_binary(self):
        (self.ws / "ok.txt").write_text("fine")
        port = self.start_server()
        st, d = self.chunk(port, "../outside.txt", 0, 100)
        self.assertEqual(st, 400, d)
        self.assertIn("error", d)
        st, d = self.chunk(port, "nope.txt", 0, 100)
        self.assertEqual(st, 404, d)
        self.assertIn("error", d)
        (self.ws / "bin.dat").write_bytes(
            bytes(range(256)) * 40)
        st, d = self.chunk(port, "bin.dat", 0, 4096)
        self.assertEqual(st, 400, d)
        self.assertIn("binary", d["error"])


if __name__ == "__main__":
    unittest.main()
