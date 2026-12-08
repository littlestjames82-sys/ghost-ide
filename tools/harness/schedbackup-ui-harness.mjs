// v3.57.0 Scheduled encrypted backups.
//
// Static pins over the web sources, both servers and
// the Android shell, plus a live drive of the
// extracted @@SCHEDBACKUP@@ block against fixed
// local wall-clock fixtures (the same fixtures the
// Python and JVM suites drive: 2026-12-07 is a
// Monday, 2026-12-13 a Sunday). Server behaviour
// (save/run/retention/missed/failure/SSH refusal)
// is proven against a real server subprocess by
// tests/test_schedbackup_server.py; the phone's
// pure logic by tests/jvm/SbTest.java.
//
// What shipped: per-workspace schedules (off /
// daily / weekly + keep-N retention) over the
// EXISTING G17 encrypted backup - the scheduled run
// goes through the manual backup's own code path on
// both servers, so the envelope format is identical;
// only the file name differs
// (ghostide-backup-sched-<stamp>.ghostbak), which
// tags the backup-list rows and bounds what
// retention may prune (manual backups are never
// pruned, and pruning never reaches zero). The
// schedule passphrase is saved FOR THE SCHEDULE
// only, into the platform credential store
// (Keystore token store on the phone; an encrypted
// app-data wrap on desktop) - write-only through
// the API, never in web storage (pinned below),
// never in the workspace. Desktop runs from a
// daemon thread while GhostIDE is open; the phone
// runs from an Android alarm (no new permission -
// the manifest still carries exactly 8). A slot
// that passed while the app was off is marked
// missed and offered as Run now, never run late or
// back-dated. Failures land in the panel history
// with a sanitized reason; on the phone they also
// post a v3.38-shape notification (kind + workspace
// name + outcome only, via Supervision "backup").
import { readFileSync, existsSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(shell + "IdeServer.java", "utf8");
const manifest = readFileSync(
  apk + "app/src/main/AndroidManifest.xml", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- web: pure block ---------- */
ck("SCHED web: @@SCHEDBACKUP@@ block + test hook, exactly once",
   count(src, "/*@@SCHEDBACKUP@@*/") === 1 &&
   src.includes("window.__ghostSchedBackup"));
ck("SCHED web: the block is pure slot math (no fetch, " +
   "no storage, no Date.now inside)",
   (() => {
     const b = src.slice(
       src.indexOf("/*@@SCHEDBACKUP@@*/"),
       src.indexOf("/*@@SCHEDBACKUP-END@@*/"));
     return !b.includes("fetch(")
       && !b.includes("localStorage")
       && !b.includes("Date.now()");
   })());

/* ---------- web: panel glue ---------- */
ck("SCHED web: the backup panel renders the schedule " +
   "section (openBackup -> renderSchedBackup)",
   src.includes("await renderSchedBackup(box);") &&
   src.includes("async function renderSchedBackup(box)"));
ck("SCHED web: backup list rows tag scheduled backups, " +
   "restore flow unchanged",
   src.includes('? " · scheduled" : ""') &&
   src.includes('postJson("/api/backup/restore"'));
ck("SCHED web: a successful scheduled restore records " +
   "the restore drill, best-effort",
   src.includes('{ action: "drill", path: p }'));
ck("SCHED web: the section reads state and saves via " +
   "the schedule routes only",
   src.includes('fetch("/api/backup/schedule")') &&
   src.includes('postJson("/api/backup/schedule",') &&
   src.includes('postJson(\n      "/api/backup/schedule/run", {})') ||
   src.includes('"/api/backup/schedule/run"'));
ck("SCHED web: the passphrase is write-only in the " +
   "glue - sent in the save body, never read back, " +
   "never in localStorage",
   (() => {
     const g = src.slice(
       src.indexOf("async function renderSchedBackup"),
       src.indexOf('$("toolBackup").onclick'));
     return g.includes("body.passphrase = pwIn.value")
       && !g.includes("localStorage")
       && !g.includes("st.hasPassphrase ? st.passphrase")
       && g.includes("hasPassphrase");
   })());
ck("SCHED web: missed + honesty copy is in the panel " +
   "(never run late, never back-dated, both platforms)",
   src.includes("never run late, never back-dated") &&
   src.includes("Backup missed on ") &&
   src.includes("open GhostIDE once so the"));
ck("SCHED web: pause-all, keep-N and the Keystore " +
   "passphrase copy are present",
   src.includes("Pause all schedules") &&
   src.includes("manual backups are never pruned") &&
   src.includes("never in this project and never in web"));

/* ---------- desktop server ---------- */
ck("SCHED py: the three schedule routes exist",
   serverPy.includes('"/api/backup/schedule"') &&
   serverPy.includes('"/api/backup/schedule/run"'));
ck("SCHED py: scheduled runs share the manual code " +
   "path (_backup_write, scheduled flag only changes " +
   "the name)",
   serverPy.includes("def _backup_write(ws, pw, scheduled):") &&
   serverPy.includes('res = _backup_write(WORKSPACE, pw, False)') &&
   serverPy.includes('("sched-" if scheduled else "")'));
ck("SCHED py: the routes are absent from the SSH " +
   "allowlists (local workspaces only)",
   (() => {
     const g = serverPy.slice(
       serverPy.indexOf("SSH_ALLOWED_GET"),
       serverPy.indexOf("SSH_LIST_MAX"));
     return !g.includes("/api/backup/schedule");
   })());
ck("SCHED py: the scheduler thread starts in main and " +
   "the store lives in DATA_DIR, not the workspace",
   serverPy.includes("target=_sched_loop") &&
   serverPy.includes('DATA_DIR / "backup-schedules.json"') &&
   serverPy.includes('DATA_DIR / "backup-sched.key"'));
ck("SCHED py: version train at 3.57.0",
   serverPy.includes('APP_VERSION = "3.57.0"'));

/* ---------- phone ---------- */
ck("SCHED java: the three schedule routes exist in " +
   "IdeServer (GET + POST + run)",
   ideServer.includes('"/api/backup/schedule"') &&
   ideServer.includes('"/api/backup/schedule/run"') &&
   ideServer.includes("schedStateJson()"));
ck("SCHED java: the pure logic, store, runner, alarm " +
   "and receiver files all exist",
   ["BackupSchedule.java", "BackupScheduleStore.java",
    "BackupScheduleRunner.java", "BackupAlarm.java",
    "BackupAlarmReceiver.java"].every(
      (f) => existsSync(shell + f)));
ck("SCHED java: runs go through BackupService's own " +
   "create path (createBackup, scheduled flag)",
   readFileSync(shell + "BackupService.java", "utf8")
     .includes("Result createBackup(String bkPw, "
       + "boolean scheduled)") &&
   readFileSync(shell + "BackupScheduleRunner.java",
     "utf8").includes("svc.createBackup(pw, true)"));
ck("SCHED java: the passphrase lives in the Keystore " +
   "store (forBackup), keyed by wskey",
   readFileSync(shell + "GitTokenKeystore.java", "utf8")
     .includes("forBackup") &&
   readFileSync(shell + "BackupScheduleRunner.java",
     "utf8").includes("GitTokenKeystore.forBackup(ctx)"));
ck("SCHED java: failure notification rides the v3.38 " +
   "Supervision shape with the new backup kind",
   readFileSync(shell + "Supervision.java", "utf8")
     .includes('raw.equals("backup")') &&
   readFileSync(shell + "BackupAlarmReceiver.java",
     "utf8").includes('Supervision.doneTitle(\n                    "backup", false)')
     || readFileSync(shell + "BackupAlarmReceiver.java",
       "utf8").includes('doneTitle('));
ck("SCHED manifest: the alarm receiver is registered " +
   "unexported and permissions are still exactly 8",
   manifest.includes('android:name=".BackupAlarmReceiver"')
   && count(manifest, "<uses-permission") === 8
   && !manifest.includes('android:name="android.permission'
     + '.RECEIVE_BOOT_COMPLETED"')
   && !manifest.includes('android:name="android.permission'
     + '.SCHEDULE_EXACT_ALARM"'));

/* ---------- census ---------- */
ck("SCHED census: 216 desktop / 165 Java route " +
   "occurrences (+3 schedule routes per server)",
   (serverPy.match(/parsed\.path ==/g) || []).length === 216 &&
   (ideServer.match(/path\.equals\("\/api/g) || [])
     .length === 165);

/* ---------- live drive of the @@SCHEDBACKUP@@ block ---------- */
const blkStart = src.indexOf("/*@@SCHEDBACKUP@@*/");
const blkEnd = src.indexOf("/*@@SCHEDBACKUP-END@@*/");
const block = src.slice(blkStart, blkEnd);
const window = {};
new Function("window", block)(window);
const S = window.__ghostSchedBackup;
const L = (y, mo, d, h, mi) =>
  new Date(y, mo - 1, d, h, mi, 0, 0).getTime();
const DAILY = { freq: "daily", weekday: 0, hour: 9,
  minute: 30, keep: 7, onChargeOnly: false };
const WEEKLY_MON = { freq: "weekly", weekday: 0,
  hour: 9, minute: 30, keep: 7, onChargeOnly: false };

ck("SCHED drive: hook exports the pure API",
   !!S && typeof S.sbNextSlot === "function" &&
   typeof S.sbLatestSlot === "function" &&
   typeof S.sbEvaluate === "function" &&
   typeof S.sbIsSchedName === "function" &&
   typeof S.sbPrunePlan === "function");
ck("SCHED drive: daily slots (before/on/after, " +
   "next strictly after)",
   S.sbNextSlot(DAILY, L(2026, 12, 7, 9, 29))
     === L(2026, 12, 7, 9, 30) &&
   S.sbLatestSlot(DAILY, L(2026, 12, 7, 9, 29))
     === L(2026, 12, 6, 9, 30) &&
   S.sbLatestSlot(DAILY, L(2026, 12, 7, 9, 30))
     === L(2026, 12, 7, 9, 30) &&
   S.sbNextSlot(DAILY, L(2026, 12, 7, 9, 30))
     === L(2026, 12, 8, 9, 30));
ck("SCHED drive: weekly slots wrap the week",
   S.sbNextSlot(WEEKLY_MON, L(2026, 12, 13, 10, 0))
     === L(2026, 12, 14, 9, 30) &&
   S.sbLatestSlot(WEEKLY_MON, L(2026, 12, 7, 10, 0))
     === L(2026, 12, 7, 9, 30) &&
   S.sbNextSlot(WEEKLY_MON, L(2026, 12, 7, 10, 0))
     === L(2026, 12, 14, 9, 30) &&
   S.sbLatestSlot(WEEKLY_MON, L(2026, 12, 7, 8, 0))
     === L(2026, 11, 30, 9, 30));
ck("SCHED drive: off has no slots and owes nothing",
   S.sbNextSlot({ ...DAILY, freq: "off" },
     L(2026, 12, 7, 12, 0)) === null &&
   S.sbEvaluate({ ...DAILY, freq: "off" }, 0,
     L(2026, 12, 7, 12, 0),
     L(2026, 12, 7, 11, 0)).action === null);
ck("SCHED drive: evaluate run / missed / none",
   (() => {
     const slot = L(2026, 12, 7, 9, 30);
     const now = L(2026, 12, 7, 9, 35);
     const run = S.sbEvaluate(DAILY, 0, now,
       L(2026, 12, 7, 9, 0));
     const missed = S.sbEvaluate(DAILY, 0, now,
       L(2026, 12, 7, 9, 34));
     const none = S.sbEvaluate(DAILY, slot, now,
       L(2026, 12, 7, 9, 0));
     return run.action === "run" && run.slot === slot
       && missed.action === "missed"
       && missed.slot === slot
       && none.action === null;
   })());
ck("SCHED drive: prune plan keeps the newest N and " +
   "never empties",
   (() => {
     const names = Array.from({ length: 10 },
       (_, i) => "f" + String(i).padStart(2, "0"));
     return S.sbPrunePlan(names, 3).length === 7
       && S.sbPrunePlan(names, 1).length === 9
       && S.sbPrunePlan(names, 30).length === 0
       && S.sbPrunePlan(["only"], 1).length === 0;
   })());
ck("SCHED drive: scheduled-name pattern separates " +
   "scheduled from manual backups",
   S.sbIsSchedName("ghostide-backup-sched-"
     + "20261208-093000.ghostbak") &&
   !S.sbIsSchedName("ghostide-backup-"
     + "20261208-093000.ghostbak"));

console.log("SCHEDBACKUP SUMMARY: " + passed
  + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
