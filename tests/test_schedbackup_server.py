#!/usr/bin/env python3
"""Tests for v3.55 scheduled encrypted backups.

Pure-logic cases import a private copy of the server
module with a temp HOME/workspace (the checkpoints
SSH-case pattern) and drive the slot math against
fixed local wall-clock fixtures:

- next/latest slot for daily + weekly, day-boundary
  and week-wrap cases, strictness at the exact slot
- sched_evaluate: run vs missed vs nothing owed
- the retention prune plan (never empties the set)
- the saved-passphrase at-rest encryption (the
  passphrase string appears in no store file)
- the scheduler tick: a due slot fires, the global
  pause and a per-workspace off both hold it back,
  and a slot that passed while the scheduler was off
  is marked missed, never run late

Server cases run a real subprocess (the checkpoints
pattern):

- save + state round-trip; the passphrase is in no
  response, no store file and no workspace file
- Run now makes a scheduled backup whose decrypted
  tree is byte-identical to a manual backup of the
  same tree (same format, same code path)
- retention prunes scheduled files to exactly N,
  never touches a manual backup, never reaches zero
- failures are recorded with a sanitized reason (no
  absolute path leaks into the state response)
- a slot that passed while the server was off is
  marked missed at startup, with no backup made
- the restore-drill record lands via the drill action
- the three routes refuse while an SSH session is
  active (absent from the allowlists + ssh_guard)
"""
import datetime as dt
import hashlib
import importlib.util
import io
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
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
PW = "sched-pass-123"
MANUAL_PW = "manual-pass-123"

SERVER_FILES = ("server.py", "ghost_paths.py",
                "updater.py", "workspace_trust.py",
                "lsp_manager.py", "debug_bridge.py",
                "embed_index.py", "VERSION.json")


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


def local_ts(y, m, d, hh=0, mm=0):
    return dt.datetime(y, m, d, hh, mm).timestamp()


def load_module(td):
    """Import a private copy of server.py bound to a
    temp HOME + workspace inside td. Returns the
    module. Caller cleans td up."""
    app = td / "app"
    app.mkdir(parents=True, exist_ok=True)
    for f in SERVER_FILES:
        shutil.copy(REPO / f, app / f)
    (app / "web").mkdir(exist_ok=True)
    (app / "web" / "index.html").write_text("<html></html>")
    (app / "playground").mkdir(exist_ok=True)
    home = td / "home"
    home.mkdir(parents=True, exist_ok=True)
    ws = td / "ws"
    ws.mkdir(parents=True, exist_ok=True)
    old = dict(os.environ)
    os.environ.update({
        "HOME": str(home),
        "GHOST_IDE_WORKSPACE": str(ws),
        "GHOST_IDE_MODELS": str(td / "models"),
        "PYTHONDONTWRITEBYTECODE": "1",
    })
    sys.path.insert(0, str(app))
    try:
        spec = importlib.util.spec_from_file_location(
            "ghostide_server_sched", app / "server.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
    finally:
        os.environ.clear()
        os.environ.update(old)
        sys.path.remove(str(app))
    return mod


class PureLogicCase(unittest.TestCase):
    """Slot math + evaluate + prune + sanitize,
    against fixed local fixtures. 2026-12-07 is a
    Monday; 2026-12-13 is a Sunday."""

    DAILY = {"freq": "daily", "weekday": 0, "hour": 9,
             "minute": 30, "keep": 7, "onChargeOnly": False}
    WEEKLY_MON = {"freq": "weekly", "weekday": 0,
                  "hour": 9, "minute": 30, "keep": 7,
                  "onChargeOnly": False}

    @classmethod
    def setUpClass(cls):
        cls.td = Path(tempfile.mkdtemp(
            prefix="ghostide-sched-pure-"))
        cls.mod = load_module(cls.td)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.td, ignore_errors=True)

    def test_daily_slots(self):
        m = self.mod
        # 09:29 -> next is today 09:30, latest is
        # yesterday's slot.
        now = local_ts(2026, 12, 7, 9, 29)
        self.assertEqual(
            m.sched_next_slot(self.DAILY, now),
            local_ts(2026, 12, 7, 9, 30))
        self.assertEqual(
            m.sched_latest_slot(self.DAILY, now),
            local_ts(2026, 12, 6, 9, 30))
        # Exactly on the slot: latest is the slot
        # itself, next is tomorrow (strictly after).
        now = local_ts(2026, 12, 7, 9, 30)
        self.assertEqual(
            m.sched_latest_slot(self.DAILY, now), now)
        self.assertEqual(
            m.sched_next_slot(self.DAILY, now),
            local_ts(2026, 12, 8, 9, 30))
        # After the slot.
        now = local_ts(2026, 12, 7, 23, 59)
        self.assertEqual(
            m.sched_latest_slot(self.DAILY, now),
            local_ts(2026, 12, 7, 9, 30))

    def test_weekly_slots_and_wrap(self):
        m = self.mod
        # Sunday 10:00 -> next is Monday 09:30.
        now = local_ts(2026, 12, 13, 10, 0)
        self.assertEqual(
            m.sched_next_slot(self.WEEKLY_MON, now),
            local_ts(2026, 12, 14, 9, 30))
        # Monday after the slot: latest is today,
        # next wraps a full week.
        now = local_ts(2026, 12, 7, 10, 0)
        self.assertEqual(
            m.sched_latest_slot(self.WEEKLY_MON, now),
            local_ts(2026, 12, 7, 9, 30))
        self.assertEqual(
            m.sched_next_slot(self.WEEKLY_MON, now),
            local_ts(2026, 12, 14, 9, 30))
        # Monday before the slot: latest is last
        # week's, next is today's.
        now = local_ts(2026, 12, 7, 8, 0)
        self.assertEqual(
            m.sched_latest_slot(self.WEEKLY_MON, now),
            local_ts(2026, 11, 30, 9, 30))
        self.assertEqual(
            m.sched_next_slot(self.WEEKLY_MON, now),
            local_ts(2026, 12, 7, 9, 30))

    def test_off_has_no_slots(self):
        m = self.mod
        off = dict(self.DAILY, freq="off")
        now = local_ts(2026, 12, 7, 12, 0)
        self.assertIsNone(m.sched_next_slot(off, now))
        self.assertIsNone(m.sched_latest_slot(off, now))
        self.assertEqual(
            m.sched_evaluate(off, 0, now, now - 60),
            (None, None))

    def test_evaluate_run_missed_none(self):
        m = self.mod
        slot = local_ts(2026, 12, 7, 9, 30)
        now = local_ts(2026, 12, 7, 9, 35)
        # Slot arrived while the scheduler ran.
        self.assertEqual(
            m.sched_evaluate(self.DAILY, 0, now,
                             local_ts(2026, 12, 7, 9, 0)),
            ("run", slot))
        # Scheduler started after the slot: missed.
        self.assertEqual(
            m.sched_evaluate(self.DAILY, 0, now,
                             local_ts(2026, 12, 7, 9, 34)),
            ("missed", slot))
        # Slot already accounted: nothing owed.
        self.assertEqual(
            m.sched_evaluate(self.DAILY, slot, now,
                             local_ts(2026, 12, 7, 9, 0)),
            (None, None))

    def test_prune_plan(self):
        m = self.mod
        names = ["f%02d" % i for i in range(10)]
        self.assertEqual(m.sched_prune_plan(names, 3),
                         names[:7])
        # keep=1 leaves exactly one, never zero.
        self.assertEqual(m.sched_prune_plan(names, 1),
                         names[:9])
        self.assertEqual(m.sched_prune_plan(names, 30),
                         [])
        self.assertEqual(m.sched_prune_plan([], 7), [])
        self.assertEqual(
            m.sched_prune_plan(["only"], 1), [])

    def test_sanitize_hides_paths(self):
        m = self.mod
        out = m._sched_sanitize(
            "boom at /secret/home/proj/backups now",
            "/secret/home/proj")
        self.assertNotIn("/secret/home/proj", out)
        self.assertIn("proj", out)

    def test_passphrase_at_rest(self):
        m = self.mod
        blob = m._sched_pw_encrypt(PW)
        self.assertNotIn(PW, blob)
        self.assertEqual(m._sched_pw_decrypt(blob), PW)
        # Through the store: the JSON on disk carries
        # no passphrase either.
        store = m._sched_store_load()
        e = m._sched_entry(store, "/some/ws")
        e["pwEnc"] = blob
        m._sched_store_save(store)
        raw = m._sched_store_path().read_text()
        self.assertNotIn(PW, raw)
        self.assertTrue((m.DATA_DIR
                         / "backup-sched.key").is_file())


class TickCase(unittest.TestCase):
    """The scheduler tick against a private module:
    due fires, pause/off hold, missed is marked."""

    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-sched-tick-"))
        self.mod = load_module(self.td)
        self.ws = self.td / "ws"
        (self.ws / "a.txt").write_text("alpha")
        self.ws_str = str(self.mod.WORKSPACE)
        now = dt.datetime.now()
        slot_dt = now - dt.timedelta(minutes=5)
        self.cfg = {
            "freq": "daily", "weekday": 0,
            "hour": slot_dt.hour, "minute": slot_dt.minute,
            "keep": 7, "onChargeOnly": False}
        self.slot = self.mod.sched_latest_slot(
            self.cfg, time.time())
        store = self.mod._sched_store_load()
        e = self.mod._sched_entry(store, self.ws_str)
        e["cfg"] = self.cfg
        e["pwEnc"] = self.mod._sched_pw_encrypt(PW)
        e["lastSlot"] = self.slot - 86400.0
        self.mod._sched_store_save(store)

    def tearDown(self):
        shutil.rmtree(self.td, ignore_errors=True)

    def sched_files(self):
        bdir = self.ws / "backups"
        if not bdir.is_dir():
            return []
        return sorted(f.name for f in bdir.iterdir())

    def test_tick_runs_due_slot(self):
        m = self.mod
        m._SCHED_STARTED[0] = time.time() - 3600
        m._sched_tick()
        files = self.sched_files()
        self.assertEqual(len(files), 1)
        self.assertTrue(m.SCHED_BK_NAME_RE.match(files[0]))
        st = m._sched_state(self.ws_str)
        self.assertTrue(st["lastOk"])
        self.assertEqual(st["history"][0]["source"],
                         "schedule")
        # A second tick owes nothing new.
        m._sched_tick()
        self.assertEqual(len(self.sched_files()), 1)

    def test_tick_pause_and_off_hold(self):
        m = self.mod
        m._SCHED_STARTED[0] = time.time() - 3600
        store = m._sched_store_load()
        store["pausedAll"] = True
        m._sched_store_save(store)
        m._sched_tick()
        self.assertEqual(self.sched_files(), [])
        store = m._sched_store_load()
        store["pausedAll"] = False
        e = m._sched_entry(store, self.ws_str)
        e["cfg"] = dict(self.cfg, freq="off")
        m._sched_store_save(store)
        m._sched_tick()
        self.assertEqual(self.sched_files(), [])

    def test_tick_marks_missed_never_late(self):
        m = self.mod
        # Scheduler "started" a minute ago; the slot
        # is five minutes old: it passed while off.
        m._SCHED_STARTED[0] = time.time() - 60
        m._sched_tick()
        self.assertEqual(self.sched_files(), [])
        st = m._sched_state(self.ws_str)
        self.assertEqual(st["missedSlot"], self.slot)
        self.assertEqual(st["history"][0]["source"],
                         "missed")


class SchedBackupServerCase(unittest.TestCase):
    def setUp(self):
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-sched-srv-"))
        self.app = self.td / "app"
        self.app.mkdir()
        for f in SERVER_FILES:
            shutil.copy(REPO / f, self.app / f)
        (self.app / "web").mkdir()
        (self.app / "web" / "index.html").write_text(
            "<html></html>")
        (self.app / "playground").mkdir()
        (self.app / "playground" / "hello.txt").write_text(
            "seeded")
        self.ws = self.td / "ws"
        self.ws.mkdir()
        (self.ws / "a.txt").write_text("alpha")
        (self.ws / "sub").mkdir()
        (self.ws / "sub" / "b.py").write_text("print(1)\n")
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

    def store_file(self):
        return (self.td / "home" / ".ghostide"
                / "backup-schedules.json")

    def save_schedule(self, with_pw=True, keep=7):
        body = {"cfg": {"freq": "weekly", "weekday": 2,
                        "hour": 3, "minute": 15,
                        "keep": keep,
                        "onChargeOnly": False}}
        if with_pw:
            body["passphrase"] = PW
        st, r = call(self.port, "POST",
                     "/api/backup/schedule", body)
        self.assertEqual(st, 200, r)
        return r

    def sched_names(self):
        bdir = self.ws / "backups"
        if not bdir.is_dir():
            return []
        return sorted(
            f.name for f in bdir.iterdir()
            if f.name.startswith("ghostide-backup-sched-"))

    def test_save_state_and_passphrase_secrecy(self):
        r = self.save_schedule()
        self.assertTrue(r["hasPassphrase"])
        self.assertEqual(r["cfg"]["freq"], "weekly")
        self.assertEqual(r["cfg"]["keep"], 7)
        st, state = call(self.port, "GET",
                         "/api/backup/schedule")
        self.assertEqual(st, 200)
        self.assertTrue(state["hasPassphrase"])
        # The passphrase is in NO response...
        self.assertNotIn(PW, json.dumps(state))
        # ...no store file...
        self.assertNotIn(PW, self.store_file().read_text())
        # ...and no workspace file.
        for p in self.ws.rglob("*"):
            if p.is_file():
                self.assertNotIn(
                    PW, p.read_text(errors="ignore"))

    def test_run_now_matches_manual_format(self):
        self.save_schedule()
        st, man = call(self.port, "POST",
                       "/api/backup/create",
                       {"passphrase": MANUAL_PW})
        self.assertEqual(st, 200, man)
        st, r = call(self.port, "POST",
                     "/api/backup/schedule/run", {})
        self.assertEqual(st, 200, r)
        self.assertTrue(r["ran"]["ok"], r["ran"])
        names = self.sched_names()
        self.assertEqual(len(names), 1)
        # Decrypt both envelopes in-process and compare
        # the trees byte for byte: same format, same
        # code path.
        mod = load_module(self.td / "dec")
        man_raw = mod.backup_decrypt(
            MANUAL_PW,
            (self.ws / man["path"]).read_text())
        sch_raw = mod.backup_decrypt(
            PW, (self.ws / "backups" / names[0]).read_text())

        def tree(raw):
            out = {}
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                for info in z.infolist():
                    if not info.is_dir():
                        out[info.filename] = z.read(
                            info.filename)
            return out
        self.assertEqual(tree(man_raw), tree(sch_raw))
        self.assertIn("a.txt", tree(sch_raw))

    def test_retention_prunes_scheduled_only(self):
        bdir = self.ws / "backups"
        bdir.mkdir()
        for i in range(5):
            (bdir / ("ghostide-backup-sched-2026010%d"
                     "-00000%d.ghostbak" % (i + 1, i + 1))
             ).write_text("fake")
        manual = bdir / "ghostide-backup-20260101-000000.ghostbak"
        manual.write_text("manual")
        self.save_schedule(keep=2)
        st, r = call(self.port, "POST",
                     "/api/backup/schedule/run", {})
        self.assertTrue(r["ran"]["ok"], r["ran"])
        names = self.sched_names()
        # 5 fakes + 1 new, keep 2: the new one and the
        # newest fake survive; the manual file is
        # never pruned.
        self.assertEqual(len(names), 2)
        self.assertIn("ghostide-backup-sched-20260105"
                      "-000005.ghostbak", names)
        self.assertTrue(manual.is_file())
        # keep=1: exactly one remains, never zero.
        self.save_schedule(keep=1)
        st, r = call(self.port, "POST",
                     "/api/backup/schedule/run", {})
        self.assertTrue(r["ran"]["ok"], r["ran"])
        self.assertEqual(len(self.sched_names()), 1)

    def test_failure_recorded_and_sanitized(self):
        self.save_schedule()
        # Make backups/ a regular file: the write must
        # fail, and the raw IO error names the absolute
        # path - the recorded reason must not.
        bdir = self.ws / "backups"
        if bdir.is_dir():
            shutil.rmtree(bdir)
        bdir.write_text("not a dir")
        st, r = call(self.port, "POST",
                     "/api/backup/schedule/run", {})
        self.assertEqual(st, 200, r)
        self.assertFalse(r["ran"]["ok"])
        self.assertTrue(r["ran"]["reason"])
        st, state = call(self.port, "GET",
                         "/api/backup/schedule")
        self.assertFalse(state["lastOk"])
        # The reason strings (state + history) must not
        # carry the workspace's absolute path, even
        # though the raw IO error names it. (The state
        # "workspace" field itself is the app's own
        # loopback UI naming its project - not a leak.)
        self.assertNotIn(str(self.ws), state["lastReason"])
        self.assertNotIn(str(self.ws),
                         state["history"][0]["reason"])
        self.assertNotIn(str(self.ws), r["ran"]["reason"])
        self.assertEqual(state["history"][0]["ok"], False)

    def test_run_without_passphrase_fails_honestly(self):
        self.save_schedule(with_pw=False)
        st, r = call(self.port, "POST",
                     "/api/backup/schedule/run", {})
        self.assertFalse(r["ran"]["ok"])
        self.assertIn("passphrase", r["ran"]["reason"])

    def test_drill_record(self):
        self.save_schedule()
        st, r = call(self.port, "POST",
                     "/api/backup/schedule/run", {})
        name = r["ran"]["file"]
        st, state = call(self.port, "POST",
                         "/api/backup/schedule",
                         {"action": "drill",
                          "path": "backups/" + name})
        self.assertEqual(st, 200, state)
        self.assertIsNotNone(state["lastRestoreTs"])
        # A manual backup name is refused as a drill.
        st, bad = call(self.port, "POST",
                       "/api/backup/schedule",
                       {"action": "drill",
                        "path": "backups/ghostide-backup"
                                "-20260101-000000.ghostbak"})
        self.assertEqual(st, 400)


class MissedAtStartupCase(unittest.TestCase):
    """A slot that passed while the server was off is
    marked missed by the first scheduler tick - and no
    backup is made late."""

    def test_missed_marked_at_startup(self):
        td = Path(tempfile.mkdtemp(
            prefix="ghostide-sched-missed-"))
        proc = None
        try:
            app = td / "app"
            app.mkdir()
            for f in SERVER_FILES:
                shutil.copy(REPO / f, app / f)
            (app / "web").mkdir()
            (app / "web" / "index.html").write_text(
                "<html></html>")
            (app / "playground").mkdir()
            ws = td / "ws"
            ws.mkdir()
            (ws / "a.txt").write_text("alpha")
            home = td / "home"
            (home / ".ghostide").mkdir(parents=True)
            now = dt.datetime.now()
            slot_dt = now - dt.timedelta(hours=2)
            slot = slot_dt.replace(
                second=0, microsecond=0).timestamp()
            store = {
                "pausedAll": False,
                "workspaces": {str(ws): {
                    "cfg": {"freq": "daily", "weekday": 0,
                            "hour": slot_dt.hour,
                            "minute": slot_dt.minute,
                            "keep": 7,
                            "onChargeOnly": False},
                    "lastSlot": slot - 86400.0}},
                "history": []}
            (home / ".ghostide"
             / "backup-schedules.json").write_text(
                json.dumps(store))
            port = free_port()
            env = dict(os.environ)
            env.update({
                "HOME": str(home),
                "GHOST_IDE_PORT": str(port),
                "GHOST_IDE_WORKSPACE": str(ws),
                "GHOST_IDE_MODELS": str(td / "models"),
                "PYTHONDONTWRITEBYTECODE": "1",
            })
            proc = subprocess.Popen(
                [sys.executable, str(app / "server.py")],
                cwd=str(app), env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT, text=True)
            deadline = time.time() + 30
            state = None
            while time.time() < deadline:
                try:
                    st, state = call(
                        port, "GET", "/api/backup/schedule",
                        timeout=2)
                    if st == 200 and state.get("missedSlot"):
                        break
                except Exception:
                    pass
                time.sleep(0.3)
            self.assertIsNotNone(state)
            self.assertEqual(state["missedSlot"], slot)
            self.assertFalse((ws / "backups").is_dir()
                             and list((ws / "backups")
                                      .iterdir()))
        finally:
            if proc:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except Exception:
                    proc.kill()
            shutil.rmtree(td, ignore_errors=True)


class SshRefusalCase(unittest.TestCase):
    def test_schedule_routes_refuse_under_ssh(self):
        td = Path(tempfile.mkdtemp(
            prefix="ghostide-sched-ssh-"))
        try:
            mod = load_module(td)
            for path in ("/api/backup/schedule",
                         "/api/backup/schedule/run"):
                self.assertNotIn(path, mod.SSH_ALLOWED_GET)
                self.assertNotIn(path,
                                 mod.SSH_ALLOWED_POST)
            mod.SSH_SESSION = object()

            class FakeHandler:
                def __init__(self, path):
                    self.path = path
                    self.sent = None

                def send_json(self, obj, status=200):
                    self.sent = (status, obj)

            for path, allowed in (
                    ("/api/backup/schedule",
                     mod.SSH_ALLOWED_GET),
                    ("/api/backup/schedule",
                     mod.SSH_ALLOWED_POST),
                    ("/api/backup/schedule/run",
                     mod.SSH_ALLOWED_POST)):
                h = FakeHandler(path)
                self.assertFalse(mod.ssh_guard(h, allowed))
                self.assertEqual(h.sent[0], 400)
                self.assertEqual(
                    h.sent[1].get("code"), "ssh-workspace")
        finally:
            shutil.rmtree(td, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
