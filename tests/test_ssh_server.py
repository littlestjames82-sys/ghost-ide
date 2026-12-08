#!/usr/bin/env python3
"""Integration tests for v3.51.0 (SSH remote
workspaces, desktop side) against a REAL OpenSSH
server on localhost - no stubs on the SSH path:

- a real sshd (system /usr/sbin/sshd when present,
  else the extracted openssh-server fixture under
  ~/workspace/downloads/ssh-fixture) on a high port,
  with a throwaway user, a throwaway host key and a
  project folder it fully owns under /srv (the home
  must live outside ~/workspace: the sandbox userns
  blocks cross-user traversal into the workspace
  tree)
- the desktop server booted as a subprocess (the
  test_model_switch_server pattern: copied tree,
  temp HOME), driven over HTTP

Cases: (a) key-auth round trip - TOFU fingerprint
matches ssh-keygen's, trust connects, list/read/
write/chunk are byte-exact on the remote disk,
disconnect restores the local workspace; (b) a
second connect skips the hostkey step (TOFU stored);
(c) a changed host key is a hard stop (409, no
session, no file access); (d) password auth works
and the password is asserted ABSENT from every file
the server wrote anywhere in its temp tree (the
negative gate); (e) run/git/LSP refuse with the
honest ssh-workspace message while remote; (f) key
auth with the app key NOT installed fails even
though the account has a password (no silent
fallback); (g) sshd dying mid-save surfaces an
honest error and the remote original stays intact
(put-to-temp-then-rename).

Proof level, stated plainly: this proves the whole
desktop SSH path against a real OpenSSH server. The
phone backend (SshRemote.java) mirrors the design
and its pure helpers are JVM-tested (SshTest), but
no Android runtime exists in this sandbox, so the
phone SFTP path itself is not executed here.

Needs root (user creation + sshd). Skips cleanly
when not root or when no sshd binary exists.
"""
import json
import os
import pwd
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
FIXTURE = Path.home() / "workspace/downloads/ssh-fixture"
SSH_USER = "sshtest"
SSH_HOME = Path("/srv/sshws/home")
PROJECT = SSH_HOME / "sshtest-project"
PASSWORD = "sshws-test-pw-9f3e-distinctive"

MODULES = ("server.py", "ghost_paths.py", "updater.py",
           "workspace_trust.py", "lsp_manager.py",
           "debug_bridge.py", "embed_index.py",
           "VERSION.json")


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
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def callj(port, method, path, body=None, timeout=30):
    st, text = call(port, method, path, body, timeout)
    return st, json.loads(text)


def find_sshd():
    for cand in ("/usr/sbin/sshd",
                 str(FIXTURE / "root/usr/sbin/sshd")):
        if os.path.exists(cand) and os.access(cand, os.X_OK):
            return cand
    return None


def find_sftp_server():
    for cand in ("/usr/lib/openssh/sftp-server",
                 "/usr/libexec/sftp-server",
                 str(FIXTURE / "root/usr/lib/openssh/sftp-server")):
        if os.path.exists(cand):
            return cand
    return None


def ensure_user(name, home=None):
    try:
        pwd.getpwnam(name)
        return
    except KeyError:
        pass
    args = ["useradd", "-m", "-s", "/bin/sh", name] \
        if home is None else \
        ["useradd", "-d", str(home), "-s", "/bin/sh", name]
    subprocess.run(args, check=True)


@unittest.skipUnless(os.geteuid() == 0,
                     "needs root for sshd + test user")
class SshServerCase(unittest.TestCase):
    sshd_proc = None
    sshd_port = None
    sshd_tmp = None
    host_key = None

    @classmethod
    def setUpClass(cls):
        cls.sshd_bin = find_sshd()
        if not cls.sshd_bin:
            raise unittest.SkipTest("no sshd binary")
        sftp = find_sftp_server()
        if not sftp:
            raise unittest.SkipTest("no sftp-server binary")
        ensure_user("sshd")
        Path("/run/sshd").mkdir(parents=True, exist_ok=True)
        ensure_user(SSH_USER, SSH_HOME)
        subprocess.run(
            ["chpasswd"],
            input="%s:%s\n" % (SSH_USER, PASSWORD),
            text=True, check=True)
        SSH_HOME.mkdir(parents=True, exist_ok=True)
        (SSH_HOME / ".ssh").mkdir(exist_ok=True)
        PROJECT.mkdir(parents=True, exist_ok=True)
        (PROJECT / "sub").mkdir(exist_ok=True)
        (PROJECT / "hello.txt").write_bytes(b"hello ssh\n")
        (PROJECT / "sub" / "code.py").write_bytes(
            b"print('remote')\n")
        # The sftp subsystem binary must be exec-able by
        # the login user; stage a root-owned copy on a
        # traversable path (the fixture tree under
        # ~/workspace is not traversable cross-user).
        cls.sftp_server = "/srv/sshws/sftp-server"
        if not os.path.exists(cls.sftp_server):
            shutil.copy(sftp, cls.sftp_server)
            os.chmod(cls.sftp_server, 0o755)
        subprocess.run(["chown", "-R",
                        "%s:%s" % (SSH_USER, SSH_USER),
                        str(SSH_HOME)], check=True)
        os.chmod(SSH_HOME, 0o755)
        os.chmod(SSH_HOME / ".ssh", 0o700)
        cls.sshd_tmp = Path(tempfile.mkdtemp(
            prefix="ghostide-sshd-"))
        cls.host_key = cls.sshd_tmp / "host_ed25519"
        cls._gen_host_key(cls.host_key)
        cls._start_sshd()

    @classmethod
    def _gen_host_key(cls, path):
        subprocess.run(
            ["ssh-keygen", "-t", "ed25519", "-N", "",
             "-f", str(path)], check=True,
            stdout=subprocess.DEVNULL)

    @classmethod
    def _start_sshd(cls):
        # Restarts keep the SAME port: known_hosts is
        # keyed by host:port, and the changed-key case
        # depends on the port staying put.
        if cls.sshd_port is None:
            cls.sshd_port = free_port()
        cfg = cls.sshd_tmp / "sshd_config"
        cfg.write_text(
            "Port %d\n"
            "ListenAddress 127.0.0.1\n"
            "HostKey %s\n"
            "PidFile %s\n"
            "PasswordAuthentication yes\n"
            "PubkeyAuthentication yes\n"
            "PermitRootLogin no\n"
            "UsePAM no\n"
            "Subsystem sftp %s\n"
            % (cls.sshd_port, cls.host_key,
               cls.sshd_tmp / "sshd.pid", cls.sftp_server))
        cls.sshd_proc = subprocess.Popen(
            [cls.sshd_bin, "-D", "-f", str(cfg),
             "-E", str(cls.sshd_tmp / "sshd.log")],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True)
        deadline = time.time() + 15
        while time.time() < deadline:
            try:
                s = socket.create_connection(
                    ("127.0.0.1", cls.sshd_port), timeout=1)
                s.close()
                return
            except OSError:
                if cls.sshd_proc.poll() is not None:
                    log = ""
                    try:
                        log = (cls.sshd_tmp / "sshd.log") \
                            .read_text()
                    except Exception:
                        pass
                    raise AssertionError(
                        "sshd exited early:\n" + log)
                time.sleep(0.2)
        raise AssertionError("sshd did not come up")

    @classmethod
    def _stop_sshd(cls):
        if cls.sshd_proc:
            # Kill the whole process group: terminating
            # the listener alone leaves forked session
            # children (and live connections) behind.
            try:
                os.killpg(os.getpgid(cls.sshd_proc.pid),
                          15)
            except Exception:
                cls.sshd_proc.terminate()
            try:
                cls.sshd_proc.wait(timeout=5)
            except Exception:
                cls.sshd_proc.kill()
            cls.sshd_proc = None
            # Session children setsid() away from the
            # listener's group; they run as the login
            # user, so sweep by user too - an established
            # connection must actually drop.
            subprocess.run(["pkill", "-TERM", "-u",
                            SSH_USER],
                           stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL)
            time.sleep(0.5)

    @classmethod
    def tearDownClass(cls):
        cls._stop_sshd()
        if cls.sshd_tmp:
            shutil.rmtree(cls.sshd_tmp, ignore_errors=True)

    # ---------- per-test server ----------

    def setUp(self):
        # The project folder is class-shared; reset it
        # so cases never see each other's writes.
        (PROJECT / "hello.txt").write_bytes(b"hello ssh\n")
        (PROJECT / "sub" / "code.py").write_bytes(
            b"print('remote')\n")
        shutil.rmtree(PROJECT / "made", ignore_errors=True)
        keep = PROJECT / "keep.txt"
        if keep.exists():
            keep.unlink()
        self.td = Path(tempfile.mkdtemp(
            prefix="ghostide-ssh-srv-"))
        self.app = self.td / "app"
        self.app.mkdir()
        for f in MODULES:
            shutil.copy(REPO / f, self.app / f)
        (self.app / "web").mkdir()
        (self.app / "web" / "index.html").write_text(
            "<html></html>")
        (self.app / "playground").mkdir()
        (self.app / "playground" / "hello.txt").write_text(
            "seeded")
        self.ws = self.td / "ws"
        self.ws.mkdir()
        (self.ws / "local.txt").write_text("local file")
        self.models = self.td / "models"
        self.models.mkdir()
        self.proc = None
        self.port = self._start_server()
        self.label = "ssh://%s@127.0.0.1:%d%s" % (
            SSH_USER, self.sshd_port, PROJECT)

    def tearDown(self):
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except Exception:
                self.proc.kill()
        shutil.rmtree(self.td, ignore_errors=True)

    def _start_server(self):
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

    # ---------- helpers ----------

    def install_app_key(self):
        st, d = callj(self.port, "GET", "/api/ssh/pubkey")
        self.assertEqual(st, 200)
        self.assertIn("ssh-ed25519", d["pubkey"])
        ak = SSH_HOME / ".ssh" / "authorized_keys"
        ak.write_text(d["pubkey"].strip() + "\n")
        os.chmod(ak, 0o600)
        subprocess.run(["chown", "%s:%s" % (SSH_USER, SSH_USER),
                        str(ak)], check=True)
        return d["pubkey"]

    def connect_key(self, trust):
        return callj(self.port, "POST", "/api/ssh/connect", {
            "host": "127.0.0.1", "port": self.sshd_port,
            "user": SSH_USER, "path": str(PROJECT),
            "auth": "key", "password": "", "trust": trust})

    def connect_key_full(self):
        self.install_app_key()
        st, d = self.connect_key(False)
        self.assertEqual(d.get("status"), "hostkey")
        st, d = self.connect_key(True)
        self.assertEqual(st, 200)
        self.assertTrue(d.get("ok"))
        self.assertEqual(d.get("workspace"), self.label)
        return d

    def expected_fingerprint(self):
        out = subprocess.run(
            ["ssh-keygen", "-lf", str(self.host_key) + ".pub"],
            check=True, capture_output=True, text=True).stdout
        return out.split()[1]

    # ---------- cases ----------

    def test_a_key_roundtrip_byte_exact(self):
        self.install_app_key()
        st, d = self.connect_key(False)
        self.assertEqual(st, 200)
        self.assertEqual(d.get("status"), "hostkey")
        self.assertEqual(d.get("fingerprint"),
                         self.expected_fingerprint())
        st, d = self.connect_key(True)
        self.assertTrue(d.get("ok"))
        self.assertEqual(d.get("workspace"), self.label)
        st, w = callj(self.port, "GET", "/api/workspace")
        self.assertTrue(w.get("remote"))
        self.assertEqual(w.get("workspace"), self.label)
        st, files = callj(self.port, "GET", "/api/files")
        paths = {f["path"] for f in files["files"]}
        self.assertIn("hello.txt", paths)
        self.assertIn("sub/code.py", paths)
        st, f = callj(self.port, "GET",
                      "/api/file?path=hello.txt")
        self.assertEqual(f["content"], "hello ssh\n")
        # Write a new file in a new subdir, byte-exact
        # on the remote disk (unicode included).
        payload = "n€w file ✓\nsecond line\n"
        st, d = callj(self.port, "POST", "/api/file", {
            "path": "made/deep.txt", "content": payload})
        self.assertTrue(d.get("ok"))
        self.assertEqual(
            (PROJECT / "made" / "deep.txt").read_bytes(),
            payload.encode())
        # Overwrite an existing file.
        st, d = callj(self.port, "POST", "/api/file", {
            "path": "hello.txt", "content": "changed!\n"})
        self.assertTrue(d.get("ok"))
        self.assertEqual((PROJECT / "hello.txt").read_bytes(),
                         b"changed!\n")
        # Chunk view of the remote file.
        st, c = callj(self.port, "GET",
                      "/api/file/chunk?path=hello.txt"
                      "&offset=0&length=4")
        self.assertEqual(c["content"], "chan")
        self.assertEqual(c["total"], 9)
        # No temp litter left by the atomic save.
        names = {p.name for p in PROJECT.iterdir()}
        self.assertFalse(any("ghostide-tmp" in n
                             for n in names))
        # Disconnect restores the local workspace.
        st, d = callj(self.port, "POST",
                      "/api/ssh/disconnect", {})
        self.assertTrue(d.get("ok"))
        st, w = callj(self.port, "GET", "/api/workspace")
        self.assertEqual(w.get("workspace"), str(self.ws))

    def test_b_tofu_stored_second_connect_direct(self):
        self.connect_key_full()
        callj(self.port, "POST", "/api/ssh/disconnect", {})
        st, d = self.connect_key(False)
        self.assertEqual(st, 200)
        self.assertTrue(d.get("ok"),
                        "stored host key should skip TOFU: %s" % d)
        self.assertEqual(d.get("workspace"), self.label)

    def test_c_changed_host_key_hard_stop(self):
        self.connect_key_full()
        callj(self.port, "POST", "/api/ssh/disconnect", {})
        old_key = Path(str(self.host_key))
        saved = Path(str(self.host_key) + ".saved")
        shutil.copy(old_key, saved)
        shutil.copy(str(old_key) + ".pub",
                    str(saved) + ".pub")
        try:
            self._stop_sshd()
            os.unlink(old_key)
            os.unlink(str(old_key) + ".pub")
            self._gen_host_key(old_key)
            self._start_sshd()
            st, d = self.connect_key(False)
            self.assertEqual(st, 409)
            self.assertEqual(d.get("code"), "host-key-changed")
            # No session: workspace + files stay local.
            st, w = callj(self.port, "GET", "/api/workspace")
            self.assertEqual(w.get("workspace"), str(self.ws))
            st, files = callj(self.port, "GET", "/api/files")
            paths = {f["path"] for f in files["files"]}
            self.assertIn("local.txt", paths)
        finally:
            self._stop_sshd()
            shutil.copy(saved, old_key)
            shutil.copy(str(saved) + ".pub",
                        str(old_key) + ".pub")
            self._start_sshd()

    def test_d_password_auth_never_persisted(self):
        body = {"host": "127.0.0.1", "port": self.sshd_port,
                "user": SSH_USER, "path": str(PROJECT),
                "auth": "password", "password": PASSWORD,
                "trust": False}
        st, d = callj(self.port, "POST", "/api/ssh/connect",
                      body)
        self.assertEqual(d.get("status"), "hostkey")
        body["trust"] = True
        st, d = callj(self.port, "POST", "/api/ssh/connect",
                      body)
        self.assertEqual(st, 200)
        self.assertTrue(d.get("ok"))
        st, f = callj(self.port, "GET",
                      "/api/file?path=hello.txt")
        self.assertEqual(f["content"], "hello ssh\n")
        callj(self.port, "POST", "/api/ssh/disconnect", {})
        # THE NEGATIVE GATE: the password must appear in
        # NO file anywhere under the server's temp tree
        # (data dir, ssh state, settings, logs - all of
        # it), even after disconnect.
        needle = PASSWORD.encode()
        hits = []
        for root, _dirs, names in os.walk(self.td):
            for n in names:
                p = Path(root) / n
                try:
                    if needle in p.read_bytes():
                        hits.append(str(p))
                except Exception:
                    pass
        self.assertEqual(hits, [],
                         "password persisted in: %s" % hits)

    def test_e_remote_refusals(self):
        self.connect_key_full()
        for method, path, body in (
                ("POST", "/api/run", {"path": "hello.txt"}),
                ("GET", "/api/git/status", None),
                ("POST", "/api/lsp/open",
                 {"path": "hello.txt", "content": "x"}),
                ("POST", "/api/terminal",
                 {"command": "ls"}),
                ("POST", "/api/search", {"q": "hello"})):
            st, d = callj(self.port, method, path, body)
            self.assertEqual(d.get("code"), "ssh-workspace",
                             "%s %s -> %s" % (method, path, d))
            self.assertIn("Not available for SSH workspaces",
                          d.get("error", ""))

    def test_f_key_auth_no_password_fallback(self):
        # authorized_keys WITHOUT the app key; the
        # account still has a working password. Key
        # auth must fail cleanly, never fall back.
        ak = SSH_HOME / ".ssh" / "authorized_keys"
        if ak.exists():
            ak.unlink()
        st, d = self.connect_key(True)
        self.assertEqual(st, 400)
        self.assertEqual(d.get("code"), "auth-failed")
        st, w = callj(self.port, "GET", "/api/workspace")
        self.assertEqual(w.get("workspace"), str(self.ws))

    def test_g_drop_mid_save_original_intact(self):
        self.connect_key_full()
        (PROJECT / "keep.txt").write_bytes(b"original\n")
        self._stop_sshd()
        try:
            st, d = callj(self.port, "POST", "/api/file", {
                "path": "keep.txt",
                "content": "overwritten-partial"})
            self.assertIn("error", d)
            self.assertIn(d.get("code"),
                          ("ssh-down", "ssh-failed"))
        finally:
            self._start_sshd()
        self.assertEqual((PROJECT / "keep.txt").read_bytes(),
                         b"original\n")


if __name__ == "__main__":
    unittest.main()
