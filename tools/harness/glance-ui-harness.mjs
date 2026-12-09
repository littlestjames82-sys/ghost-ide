// v3.71.0 Workspace health glance.
//
// Static pins over the web sources plus a live drive
// of the extracted @@GLANCE@@ pure block.
//
// What shipped: a card at the top of the Tools panel
// aggregating records the app already keeps - the
// test runner's session record (localStorage
// ghostide.lastTests, NOT tied to a project), git
// status, the file listing's sizes, the backups in
// that listing, the v3.52 checkpoint list, the
// server TODO marker scan, and the v3.42 dep scan
// ONLY when one already ran this session (recorded
// through noteDepScan by the dep panel and the ship
// check, keyed by workspace label). Unknown and
// zero are different rows throughout: a clean repo
// says "clean", a non-repo says "Not a repo", a
// failed fetch says "Unavailable", an unscanned
// project says "Not scanned". The project switcher
// shows a mini line per project: live for the
// current one (computed at switcher open), the
// meta-map cached snapshot with an as-of date for
// the rest. Counts and values only - no combined
// verdict is computed or rendered anywhere.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const manifestXml = readFileSync(apk +
  "app/src/main/AndroidManifest.xml", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(apk +
  "app/src/main/java/com/ghostide/app/" +
  "IdeServer.java", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- extraction ---------- */
const blkStart = src.indexOf("/*@@GLANCE@@*/");
const blkEnd = src.indexOf("/*@@GLANCE-END@@*/");
const block = src.slice(blkStart,
  src.indexOf("\n", blkEnd) + 1);
const window = {};
new Function("window", block)(window);
const G = window.__ghostGlance;
ck("GL block extracts and exports the pure API",
  !!G && typeof G.glAssemble === "function" &&
  typeof G.glMiniLine === "function" &&
  typeof G.glMetaWithSnapshot === "function");

const glueStart = src.indexOf("/* v3.71.0 glance glue");
const glueEnd = src.indexOf("/*@@GLANCE-GLUE-END@@*/");
const glue = src.slice(glueStart, glueEnd);
ck("GL glue segment present", glueStart > 0 &&
  glueEnd > glueStart);

/* ---------- (a) full fixture -> exact rows ---------- */
const SS = 1000000;
const filesFx = [
  { path: "src/a.js", type: "file", size: 500, mtime: 10 },
  { path: "assets/big.bin", type: "file", size: 9000, mtime: 10 },
  { path: "mid.py", type: "file", size: 3000, mtime: 10 },
  { path: "z.txt", type: "file", size: 100, mtime: 10 },
  { path: "assets", type: "dir", size: 99999, mtime: 10 },
  { path: "f1.txt", type: "file", size: 2000, mtime: 10 },
  { path: "f2.txt", type: "file", size: 1500, mtime: 10 },
  { path: "f3.txt", type: "file", size: 1200, mtime: 10 },
  { path: "backups/ghostide-backup-20261201-100000.ghostbak",
    type: "file", size: 2048, mtime: 1000 },
  { path: "backups/ghostide-backup-sched-20261208-090000.ghostbak",
    type: "file", size: 4096, mtime: 5000 },
  { path: "backups/readme.txt", type: "file",
    size: 10, mtime: 9000 }];
const full = G.glAssemble({
  testsRec: { passed: 12, failed: 1, ms: 5, at: 2000000 },
  sessionStart: SS,
  gitStatus: { repo: true, branch: "main",
    changes: [{}, {}, {}], conflicts: [],
    ahead: 2, behind: 0 },
  filesPayload: { files: filesFx },
  checkpointsPayload: { checkpoints: [
    { createdAt: "2026-12-08 09:00:00", task: "older",
      files: 1, bytes: 10 },
    { createdAt: "2026-12-09 10:00:00", task: "Fix bug",
      files: 3, bytes: 2048 }] },
  todosPayload: { todos: [{}, {}, {}, {}] },
  depCache: { ws: "/ws/a", at: 2000000, flagged: 1,
    total: 9 },
  wsLabel: "/ws/a", now: 5000 + 3600000 });
const byKey = {};
for (const r of full.rows) byKey[r.key] = r;
ck("GL (a) row order is the card order",
  full.rows.map((r) => r.key).join(",") ===
  "tests,git,biggest,backup,checkpoint,todos,deps");
ck("GL (a) tests row exact",
  byKey.tests.value === "12 passed · 1 failed" &&
  byKey.tests.state === "bad" &&
  byKey.tests.jump === "tests");
ck("GL (a) git row exact",
  byKey.git.value === "main · 3 uncommitted change(s)" &&
  byKey.git.detail ===
    "2 ahead of the tracked upstream" &&
  byKey.git.state === "warn");
ck("GL (a) biggest is top 5 by size, dirs excluded",
  JSON.stringify(byKey.biggest.items) ===
  JSON.stringify([
    { path: "assets/big.bin", size: 9000 },
    { path: "backups/ghostide-backup-sched-20261208-090000.ghostbak", size: 4096 },
    { path: "mid.py", size: 3000 },
    { path: "backups/ghostide-backup-20261201-100000.ghostbak", size: 2048 },
    { path: "f1.txt", size: 2000 }]));
ck("GL (a) backup row picks the newest, tagged scheduled",
  byKey.backup.value ===
    "ghostide-backup-sched-20261208-090000.ghostbak" &&
  byKey.backup.detail.startsWith("Scheduled · ") &&
  byKey.backup.detail.endsWith("4 KB"));
ck("GL (a) checkpoint row takes max createdAt",
  byKey.checkpoint.value === "Fix bug" &&
  byKey.checkpoint.detail ===
    "2026-12-09 10:00:00 · 3 file(s) · 2 KB");
ck("GL (a) todos row exact",
  byKey.todos.value === "4 open" &&
  byKey.todos.state === "warn");
ck("GL (a) deps row exact",
  byKey.deps.value === "1 flagged of 9 checked" &&
  byKey.deps.state === "bad");
ck("GL (a) snapshot carries the mini-glance facts",
  JSON.stringify(full.snapshot.tests) ===
    JSON.stringify({ p: 12, f: 1 }) &&
  JSON.stringify(full.snapshot.git) ===
    JSON.stringify({ branch: "main", dirty: 3 }) &&
  full.snapshot.backupAt === 5000 &&
  full.snapshot.todos === 4);

/* ---------- (b) absent sources -> honest states ---------- */
const absent = G.glAssemble({
  testsRec: null, sessionStart: SS,
  gitStatus: { repo: false },
  filesPayload: { files: [] },
  checkpointsPayload: { checkpoints: [] },
  todosPayload: { todos: [] },
  depCache: null, wsLabel: "/ws/a", now: 2000000 });
const aK = {};
for (const r of absent.rows) aK[r.key] = r;
ck("GL (b) no test record -> Not run this session",
  aK.tests.value === "Not run this session" &&
  aK.tests.state === "unknown");
ck("GL (b) stale test record -> Not run this session, " +
   "old numbers shown as history",
  (() => {
    const r = G.glTestsRow(
      { passed: 7, failed: 0, ms: 1, at: 500 }, SS);
    return r.value === "Not run this session" &&
      r.detail.includes("7 passed, 0 failed") &&
      r.detail.includes("earlier session");
  })());
ck("GL (b) non-repo -> Not a repo (not zero)",
  aK.git.value === "Not a repo" &&
  aK.git.state === "unknown");
ck("GL (b) clean repo -> clean (zero is a real value)",
  (() => {
    const r = G.glGitRow({ repo: true, branch: "main",
      changes: [], conflicts: [] });
    return r.value === "main · clean" &&
      r.state === "ok";
  })());
ck("GL (b) git fetch failure -> Unavailable",
  G.glGitRow(null).value === "Unavailable");
ck("GL (b) conflicts surface as their own state",
  (() => {
    const r = G.glGitRow({ repo: true, branch: "dev",
      changes: [{}], conflicts: [{}] });
    return r.value === "dev · 1 conflicted file(s)" &&
      r.state === "bad";
  })());
ck("GL (b) no backups -> Never; listing failure -> " +
   "Unavailable (never faked as Never)",
  aK.backup.value === "Never" &&
  G.glBackupRow(null).value === "Unavailable" &&
  G.glBiggest(null, 5) === null);
ck("GL (b) no checkpoints -> None; failure -> Unavailable",
  aK.checkpoint.value === "None" &&
  G.glCheckpointRow(null).value === "Unavailable");
ck("GL (b) zero TODOs -> None open (a real zero)",
  aK.todos.value === "None open" &&
  aK.todos.state === "ok" &&
  G.glTodosRow(null).value === "Unavailable");
ck("GL (b) deps unscanned -> Not scanned; another " +
   "workspace's scan -> still Not scanned",
  aK.deps.value === "Not scanned" &&
  G.glDepsRow({ ws: "/ws/other", at: 1, flagged: 0,
    total: 3 }, "/ws/a").value === "Not scanned" &&
  G.glDepsRow({ ws: "/ws/a", at: 1, flagged: 0,
    total: 3 }, "/ws/a").value ===
    "0 flagged of 3 checked");

/* ---------- (c) jumps route to the owning tools ---------- */
ck("GL (c) glue fetches only the audited endpoints",
  glue.includes('grab("/api/git/status")') &&
  glue.includes('grab("/api/files")') &&
  glue.includes('grab("/api/checkpoints")') &&
  glue.includes('grab("/api/todos")') &&
  glue.includes('localStorage.getItem(' +
    '"ghostide.lastTests")'));
ck("GL (c) every jump lands on its owning tool",
  glue.includes('row.jump === "tests") openTests()') &&
  glue.includes('$("viewGit")') &&
  glue.includes('row.jump === "backup") openBackup()') &&
  glue.includes('$("toolTreeCkpts").click()') &&
  glue.includes('$("toolTodos").click()') &&
  glue.includes(
    'row.jump === "dephealth") openDepHealth()') &&
  glue.includes("openFile(it.path)"));
ck("GL (c) rows are DOM-built (no markup injection " +
   "in the segment)",
  !glue.includes("innerHTML") &&
  glue.includes("document.createElement"));

/* ---------- (d) refresh hooks ---------- */
ck("GL (d) the landing hook fires from all three " +
   "choke points and only those",
  count(src, "glanceNoteLanded();") === 3 &&
  count(src, "refreshGlance();") === 2);
ck("GL (d) refresh self-guards on Tools visibility " +
   "and never polls",
  glue.includes('panel.classList.contains("hidden")') &&
  !glue.includes("setInterval") &&
  !src.includes("setInterval(glance"));
ck("GL (d) a failed file listing cannot overwrite " +
   "a cached snapshot",
  glue.includes("if (inp.filesPayload)") &&
  glue.includes("glMetaWithSnapshot(psLoadMeta(),"));

/* ---------- (e) switcher mini-glance ---------- */
ck("GL (e) mini line from a snapshot is exact",
  G.glMiniLine(full.snapshot, 5000 + 3600000) ===
  "tests 12 passed, 1 failed · main (3 dirty) · " +
  "backup 1h ago · 4 TODOs");
ck("GL (e) mini line: no snapshot -> empty; " +
   "norepo + real zero TODOs still speak",
  G.glMiniLine(null, 0) === "" &&
  G.glMiniLine({ at: 0, tests: null, git: "norepo",
    backupAt: null, todos: 0 }, 1000) ===
  "not a repo · 0 TODOs");
ck("GL (e) snapshot write preserves pin/opened/missing",
  (() => {
    const meta = { "/ws/a": { opened: 5, pinned: true,
      missing: false } };
    const out = G.glMetaWithSnapshot(meta, "/ws/a",
      full.snapshot);
    return out["/ws/a"].pinned === true &&
      out["/ws/a"].opened === 5 &&
      out["/ws/a"].glance === full.snapshot &&
      meta["/ws/a"].glance === undefined;
  })());
ck("GL (e) switcher wiring: live at open for the " +
   "current project, as-of label for the rest",
  src.includes("psLiveGlance = await " +
    "glanceLiveSnapshot(") &&
  src.includes("glanceMiniFor(c)") &&
  glue.includes('"  ·  as of "') &&
  glue.includes("toLocaleDateString()") &&
  src.indexOf("function psRenderProjects") <
    src.indexOf("function glanceMiniFor"));

/* ---------- (f) honesty pins ---------- */
ck("GL (f) no combined-verdict wording in block or glue",
  !/\bscore\b/i.test(block) &&
  !/\bscore\b/i.test(glue) &&
  !/\bgrade\b/i.test(block) &&
  !/\bgrade\b/i.test(glue));
ck("GL (f) SSH workspaces get the refusal line, " +
   "not half-fetched rows",
  glue.includes("Workspace health is not ") &&
  glue.includes("available for SSH workspaces"));
ck("GL (f) dep cache is written by both scan sites",
  count(src, "noteDepScan(depScan);") === 2 &&
  src.includes("window.__glWsLabel"));

/* ---------- panel + census + version pins ---------- */
ck("GL card lives at the top of the Tools panel",
  html.includes('id="glanceCard"') &&
  html.includes('id="glanceBody"') &&
  html.indexOf('id="glanceCard"') <
    html.indexOf('id="toolTimeline"'));
ck("GL census unchanged: 220 desktop / 169 Java, " +
   "no new routes",
  (serverPy.match(/parsed\.path ==/g) || [])
    .length === 220 &&
  (ideServer.match(/path\.equals\("\/api/g) || [])
    .length === 169 &&
  !glue.includes("/api/glance"));
ck("GL version train is 3.71.0 / 270",
  serverPy.includes('APP_VERSION = "3.71.0"') &&
  ideServer.includes(
    'static final String VERSION = "3.71.0"') &&
  manifestXml.includes(
    'android:versionName="3.71.0"') &&
  manifestXml.includes(
    'android:versionCode="270"'));

console.log("GLANCE (v3.71): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
