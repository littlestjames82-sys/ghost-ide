#!/usr/bin/env python3
"""Integration tests for v3.59.0 (live-reload web
preview + QR) against a real server subprocess serving
a fixture web site:

- served HTML carries the reload snippet while the
  same file read through the file API - and the bytes
  on disk - stay byte-identical (injection is
  response-only)
- assets serve byte-exact with the right content
  types; the root path redirects to the entry; a
  directory serves its index.html
- the reload channel is real: a CSS save through the
  IDE returns on the long-poll as a cssOnly event, an
  HTML save as a full-reload event, and an edit made
  OUTSIDE the IDE is caught by the poller
- path traversal in several shapes never escapes the
  workspace and never serves the outside secret
- the LAN gate over real HTTP (the client binds
  127.0.0.2 as its source address, which the server
  does NOT treat as loopback): sharing off refuses,
  sharing on without the token refuses, a wrong token
  refuses, the ?k= link serves and sets the cookie,
  the cookie then serves on its own; the control
  routes are host-only from that source too
- start validation, stop semantics (the off state is
  honest and the token dies)
- the pure gate + inject helpers, driven in a
  subprocess against the copied server module
"""
import http.client
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

INDEX = ("<!doctype html><html><head>"
         "<link rel=\"stylesheet\" href=\"style.css\">"
         "</head><body><h1>Fixture</h1>"
         "<script src=\"app.js\"></script>"
         "</body></html>\n")
CSS = "h1 { color: red; }\n"
CSS2 = "h1 { color: blue; }\n"
JS = "console.log('fixture');\n"
PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
       b"\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06"
       b"\x00\x00\x00\x1f\x15\xc4\x89")
SVG = ("<svg xmlns=\"http://www.w3.org/2000/svg\">"
       "</svg>\n")
SUB = "<html><body>sub page</body></html>\n"
SECRET = "TOP-SECRET-OUTSIDE-WORKSPACE"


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


def raw(port, path, source=None, headers=None, method="GET"):
    """One raw HTTP request; source binds the client
    address (127.0.0.2 poses as a LAN caller)."""
    conn = http.client.HTTPConnection(
        "127.0.0.1", port, timeout=30,
        source_address=(source, 0) if source else None)
    conn.request(method, path, headers=headers or {})
    r = conn.getresponse()
    body = r.read()
    hs = {k.lower(): v for k, v in r.getheaders()}
    status = r.status
    conn.close()
    return status, hs, body


class PreviewServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-pv-srv-"))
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
        (self.ws / "style.css").write_text(CSS)
        (self.ws / "app.js").write_text(JS)
        (self.ws / "img.png").write_bytes(PNG)
        (self.ws / "icon.svg").write_text(SVG)
        (self.ws / "sub").mkdir()
        (self.ws / "sub" / "index.html").write_text(SUB)
        (self.td / "secret.txt").write_text(SECRET)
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

    def start_preview(self, **kw):
        st, d = call(self.port, "POST",
                     "/api/preview/start", kw)
        self.assertEqual(st, 200, d)
        self.assertTrue(d["active"])
        return d

    # ---------- serving + injection ----------

    def test_served_html_injected_disk_untouched(self):
        self.start_preview()
        st, hs, body = raw(self.port, "/preview/index.html")
        self.assertEqual(st, 200)
        self.assertIn("text/html", hs["content-type"])
        text = body.decode()
        self.assertIn("GhostIDE live preview", text)
        self.assertIn("<h1>Fixture</h1>", text)
        self.assertLess(text.index("GhostIDE live preview"),
                        text.lower().index("</body>"))
        # The file API returns the file byte-identical,
        # and the disk bytes never changed.
        st, d = call(self.port, "GET",
                     "/api/file?path=index.html")
        self.assertEqual(st, 200)
        self.assertEqual(d["content"], INDEX)
        self.assertEqual(
            (self.ws / "index.html").read_text(), INDEX)

    def test_assets_byte_exact_and_typed(self):
        self.start_preview()
        for path, want_type, want in (
                ("/preview/style.css", "text/css", CSS),
                ("/preview/app.js", "text/javascript", JS),
                ("/preview/icon.svg", "image/svg+xml", SVG)):
            st, hs, body = raw(self.port, path)
            self.assertEqual(st, 200, path)
            self.assertIn(want_type, hs["content-type"])
            self.assertEqual(body.decode(), want)
        st, hs, body = raw(self.port, "/preview/img.png")
        self.assertEqual(st, 200)
        self.assertIn("image/png", hs["content-type"])
        self.assertEqual(body, PNG)

    def test_root_redirect_and_dir_index(self):
        self.start_preview()
        st, hs, _ = raw(self.port, "/preview")
        self.assertEqual(st, 302)
        self.assertEqual(hs["location"],
                         "/preview/index.html")
        st, _, body = raw(self.port, "/preview/sub/")
        self.assertEqual(st, 200)
        self.assertIn("sub page", body.decode())
        st, _, body = raw(self.port, "/preview/nope.css")
        self.assertEqual(st, 404)

    def test_start_validation(self):
        st, d = call(self.port, "POST", "/api/preview/start",
                     {"entry": "style.css"})
        self.assertEqual(st, 400)
        self.assertIn("HTML file", d["error"])
        st, d = call(self.port, "POST", "/api/preview/start",
                     {"entry": "missing.html"})
        self.assertEqual(st, 400)
        st, d = call(self.port, "POST", "/api/preview/start",
                     {"entry": "../secret.html"})
        self.assertEqual(st, 400)
        st, d = call(self.port, "GET", "/api/preview/status")
        self.assertFalse(d["active"])
        d = self.start_preview(entry="sub/index.html")
        self.assertEqual(d["entry"], "sub/index.html")

    # ---------- traversal ----------

    def test_traversal_refused(self):
        self.start_preview()
        for path in (
                "/preview/../secret.txt",
                "/preview/%2e%2e%2fsecret.txt",
                "/preview/..%5csecret.txt",
                "/preview/%2e%2e/%2e%2e/etc/hostname",
                "/preview/sub/../../secret.txt"):
            st, _, body = raw(self.port, path)
            self.assertIn(st, (400, 403, 404), path)
            self.assertNotIn(SECRET.encode(), body, path)

    # ---------- the reload channel ----------

    def _poll_events(self, since, box):
        try:
            st, hs, body = raw(
                self.port,
                "/preview/__events?since=%d" % since)
            box.append((st, json.loads(body.decode())))
        except Exception as e:  # surfaced by assertions
            box.append((None, {"error": str(e)}))

    def test_css_save_event_then_html_save_event(self):
        d = self.start_preview()
        gen = d["gen"]
        box = []
        t = threading.Thread(
            target=self._poll_events, args=(gen, box))
        t.start()
        time.sleep(0.3)
        st, _ = call(self.port, "POST", "/api/file",
                     {"path": "style.css", "content": CSS2})
        self.assertEqual(st, 200)
        t.join(timeout=10)
        self.assertEqual(len(box), 1)
        st, ev = box[0]
        self.assertEqual(st, 200)
        self.assertGreater(ev["gen"], gen)
        self.assertIn("style.css", ev["files"])
        self.assertTrue(ev["cssOnly"])
        # An HTML save is a full-reload event.
        st, d = call(self.port, "GET", "/api/preview/status")
        gen = d["gen"]
        box = []
        t = threading.Thread(
            target=self._poll_events, args=(gen, box))
        t.start()
        time.sleep(0.3)
        st, _ = call(self.port, "POST", "/api/file",
                     {"path": "index.html",
                      "content": INDEX.replace(
                          "Fixture", "Fixture 2")})
        self.assertEqual(st, 200)
        t.join(timeout=10)
        st, ev = box[0]
        self.assertEqual(st, 200)
        self.assertIn("index.html", ev["files"])
        self.assertFalse(ev["cssOnly"])

    def test_external_edit_caught_by_poller(self):
        d = self.start_preview()
        gen = d["gen"]
        # Let the poller take its baseline snapshot.
        time.sleep(2.0)
        box = []
        t = threading.Thread(
            target=self._poll_events, args=(gen, box))
        t.start()
        time.sleep(0.3)
        (self.ws / "style.css").write_text(CSS2)
        t.join(timeout=15)
        self.assertEqual(len(box), 1)
        st, ev = box[0]
        self.assertEqual(st, 200)
        self.assertGreater(ev["gen"], gen)
        self.assertIn("style.css", ev["files"])

    # ---------- the LAN gate over real HTTP ----------

    LAN = "127.0.0.2"

    def test_gate_from_a_lan_source(self):
        # Preview off: even a LAN caller hears "off".
        st, _, body = raw(self.port, "/preview/index.html",
                          source=self.LAN)
        self.assertEqual(st, 404)
        self.assertIn(b"web preview is off", body)
        # Sharing OFF (default): refused from LAN,
        # served on loopback.
        d = self.start_preview()
        self.assertFalse(d["share"])
        st, _, body = raw(self.port, "/preview/index.html",
                          source=self.LAN)
        self.assertEqual(st, 403)
        self.assertIn(b"LAN sharing is off", body)
        st, _, _ = raw(self.port, "/preview/index.html")
        self.assertEqual(st, 200)
        # Control routes refuse a LAN source twice
        # over: the pair gate turns it away first (401,
        # no pair token), and a caller WITH a pair token
        # still hits the host-only check (403) - the
        # preview token in the status is the host's.
        st, _, body = raw(self.port, "/api/preview/status",
                          source=self.LAN)
        self.assertEqual(st, 401)
        st, code = call(self.port, "GET", "/api/pair/code")
        self.assertEqual(st, 200)
        conn = http.client.HTTPConnection(
            "127.0.0.1", self.port, timeout=30,
            source_address=(self.LAN, 0))
        payload = json.dumps({"code": code["code"]})
        conn.request("POST", "/api/pair/join", payload,
                     {"Content-Type": "application/json"})
        r = conn.getresponse()
        joined = json.loads(r.read().decode())
        conn.close()
        self.assertEqual(r.status, 200, joined)
        st, _, body = raw(
            self.port, "/api/preview/status",
            source=self.LAN,
            headers={"X-Pair-Token": joined["token"]})
        self.assertEqual(st, 403)
        self.assertIn(b"controlled", body)
        # Sharing ON: the token is the price of entry.
        d = self.start_preview(share=True)
        tok = d["token"]
        self.assertTrue(tok)
        st, _, body = raw(self.port, "/preview/index.html",
                          source=self.LAN)
        self.assertEqual(st, 403)
        self.assertIn(b"valid preview link", body)
        st, _, body = raw(
            self.port, "/preview/index.html?k=wrong",
            source=self.LAN)
        self.assertEqual(st, 403)
        st, hs, body = raw(
            self.port, "/preview/index.html?k=" + tok,
            source=self.LAN)
        self.assertEqual(st, 200)
        self.assertIn(b"Fixture", body)
        cookie = hs.get("set-cookie", "")
        self.assertIn("ghostpreview=" + tok, cookie)
        # The cookie alone now authenticates assets and
        # the events channel.
        st, _, body = raw(
            self.port, "/preview/style.css",
            source=self.LAN,
            headers={"Cookie": "ghostpreview=" + tok})
        self.assertEqual(st, 200)
        self.assertEqual(body.decode(), CSS)
        st, _, body = raw(
            self.port, "/preview/__events?since=0",
            source=self.LAN,
            headers={"Cookie": "ghostpreview=" + tok})
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(body.decode())["gen"],
                         d["gen"])

    def test_stop_kills_token_and_serving(self):
        d = self.start_preview(share=True)
        tok = d["token"]
        st, d2 = call(self.port, "POST", "/api/preview/stop")
        self.assertEqual(st, 200)
        self.assertFalse(d2["active"])
        self.assertIsNone(d2["token"])
        st, _, body = raw(
            self.port, "/preview/index.html?k=" + tok,
            source=self.LAN)
        self.assertEqual(st, 404)
        self.assertIn(b"web preview is off", body)
        st, _, _ = raw(self.port, "/preview/index.html")
        self.assertEqual(st, 404)

    # ---------- pure helpers (subprocess) ----------

    def test_gate_and_inject_units(self):
        code = (
            "import json, server\n"
            "g = server._preview_gate\n"
            "out = {\n"
            " 'off': g(True, False, False, None, None),\n"
            " 'loop': g(True, True, False, 't', None),\n"
            " 'noshare': g(False, True, False, 't', 't'),\n"
            " 'notok': g(False, True, True, 't', None),\n"
            " 'wrong': g(False, True, True, 't', 'x'),\n"
            " 'ok': g(False, True, True, 't', 't'),\n"
            " 'ct': server._preview_content_type('a/b.PNG'),\n"
            " 'ct2': server._preview_content_type('x.bin'),\n"
            " 'inj': server._preview_inject("
            "'<body>hi</body>', 7),\n"
            " 'inj2': server._preview_inject('no body', 3),\n"
            "}\n"
            "print(json.dumps(out))\n")
        env = dict(os.environ)
        env["PYTHONDONTWRITEBYTECODE"] = "1"
        r = subprocess.run(
            [sys.executable, "-c", code],
            cwd=str(self.app), env=env,
            capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout.strip().splitlines()[-1])
        self.assertEqual(out["off"][0], 404)
        self.assertEqual(out["loop"], [0, None])
        self.assertEqual(out["noshare"][0], 403)
        self.assertEqual(out["notok"][0], 403)
        self.assertEqual(out["wrong"][0], 403)
        self.assertEqual(out["ok"], [0, None])
        self.assertEqual(out["ct"], "image/png")
        self.assertEqual(out["ct2"],
                         "application/octet-stream")
        self.assertIn("var gen=7;", out["inj"])
        self.assertLess(out["inj"].index("GhostIDE live"),
                        out["inj"].index("</body>"))
        self.assertTrue(out["inj2"].startswith("no body"))
        self.assertIn("var gen=3;", out["inj2"])


if __name__ == "__main__":
    unittest.main()
