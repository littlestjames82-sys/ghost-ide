// v3.65.0 Global activity timeline with rollback.
//
// Static pins over the web sources and both servers,
// plus a live drive of the extracted @@TIMELINE@@
// block against fixture payloads shaped exactly like
// the real endpoints' responses.
//
// What shipped: one chronological, filterable view
// assembled from the records the app already keeps -
// Local History snapshots (via the one new read-only
// route, GET /api/history/all), the tree checkpoint
// list, agent run records (desktop only - the phone
// keeps none, and the source line names the gap),
// git log --full, and the backups in the file list.
// The timeline keeps no store and adds no rollback
// machinery: each entry's action routes to the flow
// that owns the record (history load, the v3.52
// checkpoint restore with its confirm copy unfork­ed,
// the time machine for commits - view only, never a
// git rollback - and the backup panel's restore
// flow). Pre-restore safety checkpoints surface as
// the "restore" kind. While the panel is open, the
// five record-landing choke points (save, tree
// checkpoint, finished run, commit, backup) refresh
// it in place through tlNoteLanded - never a poll.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(shell + "IdeServer.java", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- web sources ---------- */
ck("TL web: @@TIMELINE@@ block + test hook, exactly once",
   count(src, "/*@@TIMELINE@@*/") === 1 &&
   src.includes("window.__ghostTimeline"));
ck("TL web: Tools gains the Activity timeline button, wired",
   html.includes('id="toolTimeline"') &&
   src.includes('$("toolTimeline").onclick') &&
   src.includes("openTimeline()"));
ck("TL web: i18n + command palette entries ride the button",
   src.includes("toolTimeline: { en: \"🕰 Activity timeline\"") &&
   src.includes('{ title: "Activity timeline", run: () => ' +
     '$("toolTimeline").click() }'));
ck("TL web: the panel refuses on SSH workspaces like the " +
   "other local-record panels",
   src.includes("async function openTimeline() {\n" +
     "  if (sshRefuse()) return;"));
ck("TL web: sources are the existing records - history/all " +
   "per root, checkpoints, agent-runs, git log full, files",
   src.includes('fetch("/api/history/all"') &&
   src.includes('grab("/api/checkpoints")') &&
   src.includes('grab("/api/agent-runs")') &&
   src.includes('grab("/api/git/log?full=1")') &&
   src.includes('grab("/api/files")'));
ck("TL web: rollback routing - each action type goes to " +
   "the flow that owns the record",
   src.includes("loadHistorySnapshotIntoEditor(a.path, a.ts)") &&
   src.includes("restoreTreeCheckpointById(a.id)") &&
   src.includes("openRepoTimeline(a.hash)") &&
   src.includes("restoreBackupFlow(a.path)"));
ck("TL web: the history load + backup restore flows are " +
   "shared extractions, not timeline forks",
   src.includes("async function " +
     "loadHistorySnapshotIntoEditor(path, ts)") &&
   src.includes("await loadHistorySnapshotIntoEditor" +
     "(currentFile,") &&
   src.includes("async function restoreBackupFlow(p)") &&
   src.includes("row.onclick = () => restoreBackupFlow(p);"));
ck("TL web: refresh hooks land at the five record choke " +
   "points (save, checkpoint, run, commit, backup)",
   count(src, "tlNoteLanded();") === 5 &&
   src.includes("actRecord(\"edit\", { f: currentFile });\n" +
     "  tlNoteLanded();") &&
   src.includes("actRecord(\"commit\", {});\n" +
     "  tlNoteLanded();") &&
   src.includes("actRecord(\"backup\", { f: d.path || \"\" });\n" +
     "    tlNoteLanded();"));
ck("TL web: the refresh is merge-based and never polls " +
   "(no timer in the timeline glue)",
   src.includes("tlEntries = tlMergeEntries(tlEntries,") &&
   !src.slice(src.indexOf("v3.65: activity timeline glue"),
     src.indexOf("Mobile Cycle 3, S1"))
     .includes("setInterval"));

/* the timeline glue segment, for the negative pins */
const glue = src.slice(
  src.indexOf("v3.65: activity timeline glue"),
  src.indexOf("Mobile Cycle 3, S1"));
ck("TL web: NO git mutation anywhere in the timeline " +
   "glue (no checkout/reset/rebase/commit endpoints)",
   !glue.includes('"/api/git/checkout"') &&
   !glue.includes('"/api/git/reset"') &&
   !glue.includes('"/api/git/rebase"') &&
   !glue.includes('"/api/git/commit"') &&
   !glue.includes("postJson(\"/api/git/"));
ck("TL web: the checkpoint confirm copy is NOT forked - " +
   "the timeline routes to restoreTreeCheckpointById and " +
   "never restates treeChkptConfirmText",
   glue.includes("restoreTreeCheckpointById(a.id)") &&
   !glue.includes("treeChkptConfirmText") &&
   count(src, "function treeChkptConfirmText") === 1);

/* ---------- desktop server ---------- */
ck("TL py: _history_all walks .ghostide-history with the " +
   "500 cap and mtime-based epoch ms",
   serverPy.includes("def _history_all(base):") &&
   serverPy.includes('base / ".ghostide-history"') &&
   serverPy.includes("return out[:500]"));
ck("TL py: the read-only route exists and resolves roots",
   serverPy.includes('if parsed.path == "/api/history/all":') &&
   serverPy.includes("base = _root_base_for(qs)"));
ck("TL py: the per-file history routes gained the ?root= " +
   "the phone already had (reads follow the save's root)",
   serverPy.includes("hdir = (base / \".ghostide-history\" / rp.parent)") &&
   serverPy.includes("snap = (base / \".ghostide-history\" / rp.parent"));
ck("TL py: history/all is NOT in the SSH allowlists",
   !serverPy.split("SSH_ALLOWED_GET = frozenset({")[1]
     .split("})")[0].includes("/api/history"));

/* ---------- phone server ---------- */
ck("TL java: /api/history/all handler mirrors the desktop " +
   "shape (path/ts/size/at, 500 cap)",
   ideServer.includes('path.equals("/api/history/all")') &&
   ideServer.includes("collectSnaps(hroot, snaps)") &&
   ideServer.includes("if (n >= 500) break;"));
ck("TL java: history/all is NOT in sshAllowed",
   !ideServer.split("private static boolean sshAllowed")[1]
     .split("private static String sshErrorJson")[0]
     .includes("/api/history"));

/* ---------- census ---------- */
ck("TL census: 220 desktop / 169 Java route occurrences " +
   "(+1 read-only history/all branch per server)",
   (serverPy.match(/parsed\.path ==/g) || []).length === 220 &&
   (ideServer.match(/path\.equals\("\/api/g) || [])
     .length === 169);

/* ---------- live drive of the @@TIMELINE@@ block ---------- */
const blkStart = src.indexOf("/*@@TIMELINE@@*/");
const blkEnd = src.indexOf("/*@@TIMELINE-END@@*/");
const block = src.slice(blkStart,
  src.indexOf("\n", blkEnd) + 1);
const window = {};
new Function("window", block +
  "\nwindow.__ghostTimeline = { TL_KINDS, TL_FILTERS, " +
  "TL_CAP, tlMs, tlAssemble, tlFilter, tlMergeEntries, " +
  "tlSourcesLine };")(window);
const T = window.__ghostTimeline;
ck("TL drive: hook exports the pure helpers",
   !!T && typeof T.tlAssemble === "function" &&
   typeof T.tlFilter === "function" &&
   typeof T.tlMergeEntries === "function" &&
   typeof T.tlSourcesLine === "function" &&
   T.TL_KINDS.join(",") ===
     "edit,run,checkpoint,restore,commit,backup");

const H = (h) => Date.UTC(2026, 0, 1, h, 0, 0);
const iso = (ms) => new Date(ms).toISOString();
const SRC = {
  historyLists: [
    { root: "primary", rootName: "primary root",
      entries: [
        { path: "src/a.js", ts: "20260101-020000",
          size: 2048, at: H(2) },
        { path: "b.txt", ts: "20260101-050000",
          size: 512, at: H(5) } ] },
    { root: "r2", rootName: "lib",
      entries: [
        { path: "lib.js", ts: "20260101-030000",
          size: 1024, at: H(3) } ] } ],
  checkpoints: { checkpoints: [
    { id: "tckpt-1", createdAt: iso(H(4)), label: "",
      task: "fix the bug", files: 3, bytes: 4096 },
    { id: "tckpt-2", createdAt: iso(H(7)),
      label: "pre-restore", task: "", files: 5,
      bytes: 8192 } ] },
  runs: { runs: [
    { id: "run-1", task: "fix the bug\nwith details",
      mode: "act", outcome: "done",
      startedAt: iso(H(3)), endedAt: iso(H(4)),
      files: 2, treeCheckpoint: "tckpt-1",
      treeCheckpointSkipped: null },
    { id: "run-2", task: "", mode: "plan",
      outcome: "stopped", startedAt: iso(H(6)),
      endedAt: iso(H(6)), files: 0,
      treeCheckpoint: null,
      treeCheckpointSkipped: "too-large" } ] },
  commits: { commits: [
    { hash: "abcdef1234567890", date: H(1) / 1000,
      author: "Ryan", subject: "initial work" },
    { hash: "1234567890abcdef", date: H(8) / 1000,
      author: "Ryan", subject: "ship it" } ] },
  files: { files: [
    { path: "backups/ghostide-backup-20260101-090000.ghostbak",
      type: "file", size: 10240, mtime: H(9) },
    { path: "backups/ghostide-backup-sched-20260101-100000.ghostbak",
      type: "file", size: 20480, mtime: H(10) },
    { path: "src/a.js", type: "file", size: 100,
      mtime: H(11) },
    { path: "backups", type: "dir" } ] }
};
const built = T.tlAssemble(SRC);
ck("TL drive: assembly orders every source by time, " +
   "newest first, with the key tiebreak at equal times",
   built.entries.map((e) => e.key).join("|") === [
     "backup:backups/ghostide-backup-sched-20260101-100000.ghostbak",
     "backup:backups/ghostide-backup-20260101-090000.ghostbak",
     "commit:1234567890abcdef",
     "ckpt:tckpt-2",
     "run:run-2",
     "edit:b.txt:20260101-050000",
     "ckpt:tckpt-1",
     "run:run-1",
     "edit:r2::lib.js:20260101-030000",
     "edit:src/a.js:20260101-020000",
     "commit:abcdef1234567890"].join("|") &&
   built.total === 11);
ck("TL drive: kinds land exactly (pre-restore reads as " +
   "restore, the rest as their own kind)",
   built.entries.map((e) => e.kind).join(",") ===
     "backup,backup,commit,restore,run,edit," +
     "checkpoint,run,edit,edit,commit");
ck("TL drive: filters show exactly their kind",
   T.tlFilter(built.entries, "edit").length === 3 &&
   T.tlFilter(built.entries, "run").length === 2 &&
   T.tlFilter(built.entries, "checkpoint").length === 1 &&
   T.tlFilter(built.entries, "restore").length === 1 &&
   T.tlFilter(built.entries, "commit").length === 2 &&
   T.tlFilter(built.entries, "backup").length === 2 &&
   T.tlFilter(built.entries, "all").length === 11);
const byKey = {};
for (const e of built.entries) byKey[e.key] = e;
ck("TL drive: an extra-root edit carries its root label " +
   "and its qualified restore path",
   byKey["edit:r2::lib.js:20260101-030000"].detail
     .includes("root: lib") &&
   byKey["edit:r2::lib.js:20260101-030000"].action
     .path === "r2::lib.js" &&
   byKey["edit:r2::lib.js:20260101-030000"].action
     .type === "history");
ck("TL drive: a run with a tree checkpoint routes to " +
   "that checkpoint's restore, labelled as the brief's " +
   "exact words",
   byKey["run:run-1"].action.type === "checkpoint" &&
   byKey["run:run-1"].action.id === "tckpt-1" &&
   byKey["run:run-1"].actionLabel ===
     "Restore workspace to this checkpoint" &&
   byKey["run:run-1"].label === "fix the bug" &&
   byKey["ckpt:tckpt-1"].actionLabel ===
     "Restore workspace to this checkpoint");
ck("TL drive: a run without one is view only, with the " +
   "reason (skip named, never silent)",
   byKey["run:run-2"].action === null &&
   byKey["run:run-2"].note.includes("view only") &&
   byKey["run:run-2"].note.includes("skipped"));
ck("TL drive: commits route to the time machine at " +
   "their hash, seconds become ms",
   byKey["commit:1234567890abcdef"].action.type ===
     "timemachine" &&
   byKey["commit:1234567890abcdef"].action.hash ===
     "1234567890abcdef" &&
   byKey["commit:1234567890abcdef"].at === H(8));
ck("TL drive: backups route to the backup restore and " +
   "the scheduled tag rides the name, not a guess",
   byKey["backup:backups/ghostide-backup-sched-20260101-100000.ghostbak"]
     .detail.includes("scheduled") &&
   !byKey["backup:backups/ghostide-backup-20260101-090000.ghostbak"]
     .detail.includes("scheduled") &&
   byKey["backup:backups/ghostide-backup-20260101-090000.ghostbak"]
     .action.type === "backup");
ck("TL drive: the phone shape (no run records) assembles " +
   "from the rest and the source line names the gap",
   (() => {
     const b2 = T.tlAssemble({ historyLists:
       SRC.historyLists, checkpoints: SRC.checkpoints,
       runs: null, commits: SRC.commits,
       files: SRC.files });
     return b2.present.runs === false &&
       b2.entries.every((e) => e.kind !== "run") &&
       T.tlSourcesLine(b2.present).includes(
         "Not feeding this view here: " +
         "agent run records") &&
       T.tlSourcesLine(built.present).startsWith(
         "Built from Local History, tree " +
         "checkpoints, agent run records, git " +
         "commits, backups.");
   })());
ck("TL drive: merge prepends a landed record, dedupes " +
   "by key and keeps the order",
   (() => {
     const fresh = { key: "edit:b.txt:20260101-120000",
       at: H(12), kind: "edit", label: "b.txt",
       detail: "", action: null, note: "" };
     const m = T.tlMergeEntries(built.entries, [fresh]);
     const m2 = T.tlMergeEntries(m, built.entries);
     return m[0].key === fresh.key &&
       m.length === 12 && m2.length === 12;
   })());

console.log("TIMELINE (v3.65): " + passed + " passed, " +
  failed + " failed");
process.exit(failed ? 1 : 0);
