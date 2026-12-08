#!/usr/bin/env python3
"""Integration tests for v3.58.0 (git time machine)
against a real server subprocess whose workspace is
a REAL git repository built with the git CLI:

- file timeline: 4 commits including a rename,
  listed newest-first with full hash / date / author
  and the file's name AT each commit
- file-at-a-revision reads byte-equal to
  `git show <rev>:<name-at-rev>` on both sides of
  the rename; a binary revision is flagged, never
  garbled
- repo timeline (?full=1) and a commit's changed
  files (?names=1), rename included
- revision diffs: rev vs working tree and rev vs
  rev, with the expected added/removed line sets,
  the rename-crossing diff pairing the rename
- restore: writing a revision's content through
  the NORMAL save endpoint leaves an ordinary
  uncommitted modification, HEAD unmoved, and a
  Local History snapshot holding the pre-restore
  content (the restore is undoable)
- blame (?full=1): per-line authors at HEAD
- untracked file and non-repo workspace answer
  honestly (empty timelines, repo: false)
- the pre-existing default shapes of /api/git/log,
  /api/git/show, /api/git/diff and /api/git/blame
  are unchanged when the new params are absent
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

V1 = "one\ntwo\nthree\n"
V2 = "one\ntwo-two\nthree\n"
V3 = "one\ntwo-two\nthree\nfour\n"
V4 = "one\ntwo-two\nthree\nfour\nfive\n"
V4_MOD = "one\ntwo-two\nthree\nfour\nFIVE\n"
BIN1 = b"\x00\x01v1-bytes"
BIN2 = b"\x00\x02v2-bytes-longer"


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


def diff_line_sets(diff):
    added, removed = set(), set()
    for ln in (diff or "").splitlines():
        if ln.startswith("+") and not ln.startswith("+++"):
            added.add(ln[1:])
        elif ln.startswith("-") and not ln.startswith("---"):
            removed.add(ln[1:])
    return added, removed


class TimeMachineServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-tm-srv-"))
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
        self.procs = []
        self._git("init", "-q", "-b", "main")
        self._git("config", "user.email", "tm@example.com")
        self._git("config", "user.name", "TM Fixture")
        # c1: add a.txt + bin.dat (Ada, 2026-01-01)
        (self.ws / "a.txt").write_text(V1)
        (self.ws / "bin.dat").write_bytes(BIN1)
        self._git("add", "-A")
        self._commit("c1 add", "Ada One", "2026-01-01T10:00:00")
        # c2: rename a.txt -> b.txt + one line (Bob)
        self._git("mv", "a.txt", "b.txt")
        (self.ws / "b.txt").write_text(V2)
        self._git("add", "-A")
        self._commit("c2 rename and edit", "Bob Two",
                     "2026-01-02T10:00:00")
        # c3: extend b.txt, change bin.dat (Ada)
        (self.ws / "b.txt").write_text(V3)
        (self.ws / "bin.dat").write_bytes(BIN2)
        self._git("add", "-A")
        self._commit("c3 edit", "Ada One", "2026-01-03T10:00:00")
        # c4: extend b.txt (Cid)
        (self.ws / "b.txt").write_text(V4)
        self._git("add", "-A")
        self._commit("c4 edit", "Cid Three",
                     "2026-01-04T10:00:00")
        # An untracked file that git knows nothing of.
        (self.ws / "u.txt").write_text("untracked\n")
        self.hashes = {}
        for n, subj in ((0, "c4"), (1, "c3"), (2, "c2"),
                        (3, "c1")):
            self.hashes[subj] = self._git(
                "rev-parse", "HEAD~%d" % n).strip()

    def _git(self, *args):
        return subprocess.run(
            ["git", "-C", str(self.ws)] + list(args),
            capture_output=True, text=True,
            check=True).stdout

    def _git_bytes(self, *args):
        return subprocess.run(
            ["git", "-C", str(self.ws)] + list(args),
            capture_output=True, check=True).stdout

    def _commit(self, msg, author, date):
        env = dict(os.environ)
        env["GIT_AUTHOR_DATE"] = date + " +0000"
        env["GIT_COMMITTER_DATE"] = date + " +0000"
        subprocess.run(
            ["git", "-C", str(self.ws),
             "-c", "user.name=" + author,
             "-c", "user.email=tm@example.com",
             "commit", "-qm", msg],
            capture_output=True, text=True, check=True,
            env=env)

    def tearDown(self):
        for p in self.procs:
            p.terminate()
            try:
                p.wait(timeout=5)
            except Exception:
                p.kill()
        shutil.rmtree(self.td, ignore_errors=True)

    def start_server(self, ws=None):
        port = free_port()
        env = dict(os.environ)
        env.update({
            "HOME": str(self.td / "home"),
            "GHOST_IDE_PORT": str(port),
            "GHOST_IDE_WORKSPACE": str(ws or self.ws),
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

    def test_file_log_follows_rename(self):
        port = self.start_server()
        st, health = call(port, "GET", "/api/health")
        self.assertEqual(health["version"], "3.62.0")
        st, d = call(port, "GET", "/api/git/log?path=b.txt")
        self.assertEqual(st, 200, d)
        commits = d["commits"]
        self.assertEqual(len(commits), 4, commits)
        self.assertEqual(
            [c["subject"] for c in commits],
            ["c4 edit", "c3 edit", "c2 rename and edit",
             "c1 add"])
        self.assertEqual(
            [c["hash"] for c in commits],
            [self.hashes["c4"], self.hashes["c3"],
             self.hashes["c2"], self.hashes["c1"]])
        self.assertEqual(
            [c["author"] for c in commits],
            ["Cid Three", "Ada One", "Bob Two", "Ada One"])
        # The name AT each commit: a.txt before the
        # rename, b.txt from the rename on.
        self.assertEqual(
            [c["path"] for c in commits],
            ["b.txt", "b.txt", "b.txt", "a.txt"])
        for c in commits:
            self.assertEqual(len(c["hash"]), 40)
            self.assertGreater(c["date"], 0)

    def test_file_at_byte_exact_across_rename(self):
        port = self.start_server()
        st, d = call(port, "GET", "/api/git/log?path=b.txt")
        self.assertEqual(st, 200, d)
        for c in d["commits"]:
            st, r = call(
                port, "GET",
                "/api/git/show?hash=%s&path=%s"
                % (c["hash"], c["path"]))
            self.assertEqual(st, 200, r)
            self.assertFalse(r["binary"])
            want = self._git_bytes(
                "show", "%s:%s" % (c["hash"], c["path"]))
            self.assertEqual(
                r["content"].encode("utf-8"), want,
                "content mismatch at " + c["subject"])
            self.assertEqual(r["size"], len(want))

    def test_file_at_binary_flagged(self):
        port = self.start_server()
        for subj, blob in (("c3", BIN2), ("c1", BIN1)):
            st, r = call(
                port, "GET",
                "/api/git/show?hash=%s&path=bin.dat"
                % self.hashes[subj])
            self.assertEqual(st, 200, r)
            self.assertTrue(r["binary"], r)
            self.assertIsNone(r["content"])
            self.assertEqual(r["size"], len(blob))

    def test_repo_timeline_and_names(self):
        port = self.start_server()
        st, d = call(port, "GET", "/api/git/log?full=1")
        self.assertEqual(st, 200, d)
        self.assertEqual(len(d["commits"]), 4)
        self.assertEqual(d["commits"][0]["hash"],
                         self.hashes["c4"])
        self.assertEqual(d["commits"][0]["author"],
                         "Cid Three")
        st, d = call(
            port, "GET",
            "/api/git/show?hash=%s&names=1"
            % self.hashes["c2"])
        self.assertEqual(st, 200, d)
        ren = [f for f in d["files"]
               if f["status"].startswith("R")]
        self.assertEqual(len(ren), 1, d["files"])
        self.assertEqual(ren[0]["path"], "b.txt")
        self.assertEqual(ren[0]["oldPath"], "a.txt")
        st, d = call(
            port, "GET",
            "/api/git/show?hash=%s&names=1"
            % self.hashes["c4"])
        self.assertEqual(
            d["files"],
            [{"status": "M", "path": "b.txt"}])

    def test_diffs_expected_line_sets(self):
        port = self.start_server()
        # Working tree moves one line past c4.
        (self.ws / "b.txt").write_text(V4_MOD)
        st, d = call(
            port, "GET",
            "/api/git/diff?path=b.txt&from=%s"
            % self.hashes["c4"])
        self.assertEqual(st, 200, d)
        added, removed = diff_line_sets(d["diff"])
        self.assertEqual(added, {"FIVE"})
        self.assertEqual(removed, {"five"})
        # Revision vs previous revision (c3 -> c4).
        st, d = call(
            port, "GET",
            "/api/git/diff?path=b.txt&from=%s&to=%s"
            % (self.hashes["c3"], self.hashes["c4"]))
        self.assertEqual(st, 200, d)
        added, removed = diff_line_sets(d["diff"])
        self.assertEqual(added, {"five"})
        self.assertEqual(removed, set())
        # Across the rename (c1 -> c2) with both
        # names as pathspecs the rename is paired:
        # only the edited line moves.
        st, d = call(
            port, "GET",
            "/api/git/diff?path=a.txt&path2=b.txt"
            "&from=%s&to=%s"
            % (self.hashes["c1"], self.hashes["c2"]))
        self.assertEqual(st, 200, d)
        added, removed = diff_line_sets(d["diff"])
        self.assertEqual(added, {"two-two"})
        self.assertEqual(removed, {"two"})
        # A bad revision is refused, never run.
        st, d = call(
            port, "GET",
            "/api/git/diff?path=b.txt&from=--upload-pack")
        self.assertEqual(st, 400, d)

    def test_restore_via_normal_save_path(self):
        port = self.start_server()
        head_before = self._git("rev-parse", "HEAD").strip()
        # The working tree holds an uncommitted edit.
        (self.ws / "b.txt").write_text(V4_MOD)
        # Restore = fetch the revision, write it
        # through the NORMAL save endpoint (what the
        # panel's editor + saveFile does).
        st, r = call(
            port, "GET",
            "/api/git/show?hash=%s&path=b.txt"
            % self.hashes["c2"])
        self.assertEqual(st, 200, r)
        st, d = call(port, "POST", "/api/file",
                     {"path": "b.txt",
                      "content": r["content"]})
        self.assertEqual(st, 200, d)
        self.assertTrue(d.get("ok"), d)
        self.assertEqual((self.ws / "b.txt").read_text(),
                         V2)
        # Git sees an ordinary uncommitted change;
        # HEAD did not move; nothing was committed.
        st, d = call(port, "GET", "/api/git/status")
        mine = [c for c in d["changes"]
                if c["path"] == "b.txt"]
        self.assertEqual(len(mine), 1, d["changes"])
        self.assertEqual(mine[0]["worktree"], "M")
        self.assertEqual(mine[0]["index"], " ")
        self.assertEqual(
            self._git("rev-parse", "HEAD").strip(),
            head_before)
        # Local History holds the pre-restore content,
        # so the restore can be undone there.
        st, d = call(port, "GET", "/api/history?path=b.txt")
        self.assertEqual(st, 200, d)
        self.assertTrue(d["entries"], d)
        found = False
        for e in d["entries"]:
            st, snap = call(
                port, "GET",
                "/api/history/file?path=b.txt&ts=%s"
                % e["ts"])
            if snap.get("content") == V4_MOD:
                found = True
        self.assertTrue(
            found, "pre-restore snapshot missing")

    def test_blame_full_at_head(self):
        port = self.start_server()
        st, d = call(port, "GET",
                     "/api/git/blame?full=1&path=b.txt")
        self.assertEqual(st, 200, d)
        self.assertTrue(d["ok"], d)
        lines = d["lines"]
        self.assertEqual(len(lines), 5, lines)
        by_no = {e["line"]: e for e in lines}
        self.assertEqual(by_no[1]["author"], "Ada One")
        self.assertEqual(by_no[2]["author"], "Bob Two")
        self.assertEqual(by_no[4]["author"], "Ada One")
        self.assertEqual(by_no[5]["author"], "Cid Three")
        self.assertEqual(by_no[5]["hash"],
                         self.hashes["c4"][:7])
        # The default single-line blame is unchanged.
        st, d = call(port, "GET",
                     "/api/git/blame?path=b.txt&line=2")
        self.assertEqual(st, 200, d)
        self.assertTrue(d["ok"])
        self.assertEqual(d["author"], "Bob Two")

    def test_untracked_and_defaults_unchanged(self):
        port = self.start_server()
        # Untracked file: an honest empty timeline.
        st, d = call(port, "GET", "/api/git/log?path=u.txt")
        self.assertEqual(st, 200, d)
        self.assertEqual(d["commits"], [])
        st, d = call(
            port, "GET",
            "/api/git/show?hash=%s&path=u.txt"
            % self.hashes["c4"])
        self.assertEqual(st, 400, d)
        self.assertIn("error", d)
        # Default log shape unchanged: short hash +
        # subject, no new fields promised.
        st, d = call(port, "GET", "/api/git/log")
        self.assertEqual(st, 200, d)
        self.assertEqual(len(d["commits"]), 4)
        self.assertEqual(d["commits"][0]["subject"],
                         "c4 edit")
        self.assertLess(len(d["commits"][0]["hash"]), 40)
        # Default diff (worktree vs HEAD) unchanged.
        st, d = call(port, "GET", "/api/git/diff?path=b.txt")
        self.assertEqual(st, 200, d)
        self.assertEqual(d["diff"], "")
        # Default show (commit patch) unchanged.
        st, d = call(port, "GET",
                     "/api/git/show?hash=%s"
                     % self.hashes["c4"])
        self.assertEqual(st, 200, d)
        self.assertIn("+five", d["output"])

    def test_non_repo_workspace_honest(self):
        plain = self.td / "plain"
        plain.mkdir()
        (plain / "x.txt").write_text("no repo here\n")
        port = self.start_server(ws=plain)
        st, d = call(port, "GET", "/api/git/status")
        self.assertEqual(st, 200, d)
        self.assertFalse(d["repo"])
        st, d = call(port, "GET", "/api/git/log?full=1")
        self.assertEqual(st, 200, d)
        self.assertEqual(d["commits"], [])
        st, d = call(port, "GET", "/api/git/log?path=x.txt")
        self.assertEqual(st, 200, d)
        self.assertEqual(d["commits"], [])


if __name__ == "__main__":
    unittest.main()
