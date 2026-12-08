// v3.61.0 Git time machine.
//
// Static pins over the web sources and both servers,
// plus a live drive of the extracted @@TIMEMACHINE@@
// pure block against fixtures whose dates, blame
// runs, diff tallies and confirm copy are known
// exactly.
//
// What shipped: a Time machine panel (Tools entry
// for the current file, Project timeline entry in
// the Git panel) walking git history through
// PARAM EXTENSIONS of the existing endpoints - zero
// new routes: /api/git/log?path= (--follow +
// --name-status, each commit carrying the file's
// name AT that commit) and ?full=1 for the repo
// timeline, /api/git/show?hash=&path= for a file at
// a revision (bytes: binary flagged, never garbled)
// and ?names=1 for a commit's changed files,
// /api/git/diff?from=&to=&path2= for revision diffs,
// /api/git/blame?full=1 for whole-file blame at
// HEAD. Restore writes through the editor + the
// normal save path only; the glue contains no
// reset / checkout / rebase / commit call.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(
  apk + "app/src/main/java/com/ghostide/app/IdeServer.java",
  "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- web: pure block ---------- */
ck("TM web: @@TIMEMACHINE@@ block + test hook, exactly once",
   count(src, "/*@@TIMEMACHINE@@*/") === 1 &&
   count(src, "/*@@TIMEMACHINE-END@@*/") === 1 &&
   src.includes("window.__ghostTimeMachine"));
const block = src.slice(src.indexOf("/*@@TIMEMACHINE@@*/"),
  src.indexOf("/*@@TIMEMACHINE-END@@*/"));
ck("TM web: the block is pure (no fetch, no DOM, " +
   "no storage, no clock reads)",
   !block.includes("fetch(") &&
   !block.includes("document.") &&
   !block.includes("localStorage") &&
   !block.includes("Date.now()") &&
   !block.includes("new Date"));
const window = {};
new Function("window", block)(window);
const TM = window.__ghostTimeMachine;

/* ---------- live drive: dates ---------- */
ck("TM civil: epoch day 0 is 1970-01-01",
   TM.civil(0).y === 1970 && TM.civil(0).m === 1 &&
   TM.civil(0).d === 1);
ck("TM fmtDate: epoch 0 at UTC is Jan 1, 1970",
   TM.fmtDate(0, 0) === "Jan 1, 1970");
ck("TM fmtDate: 2026-01-01T00:00Z at UTC",
   TM.fmtDate(1767225600, 0) === "Jan 1, 2026");
ck("TM fmtDate: the same instant at UTC-5 is " +
   "still Dec 31, 2025 (caller offset rules)",
   TM.fmtDate(1767225600, -300) === "Dec 31, 2025");
ck("TM fmtDate: leap day 2024-02-29",
   TM.fmtDate(1709164800, 0) === "Feb 29, 2024");
ck("TM fmtDate: a mid-day instant lands on its day",
   TM.fmtDate(1767225600 + 43200, 0) === "Jan 1, 2026");

/* ---------- live drive: stepper math ---------- */
ck("TM stepper: clamp + step + count label",
   TM.clampIdx(-3, 5) === 0 &&
   TM.clampIdx(9, 5) === 4 &&
   TM.clampIdx(2, 5) === 2 &&
   TM.clampIdx(2, 0) === 0 &&
   TM.stepIdx(0, -1, 5) === 0 &&
   TM.stepIdx(4, 1, 5) === 4 &&
   TM.stepIdx(1, 2, 5) === 3 &&
   TM.countLabel(0, 4) === "1 of 4" &&
   TM.countLabel(3, 4) === "4 of 4" &&
   TM.countLabel(0, 0) === "0 of 0");
ck("TM shortHash: first 7, tolerant of junk",
   TM.shortHash("abcdef1234567890") === "abcdef1" &&
   TM.shortHash("") === "" &&
   TM.shortHash(null) === "");

/* ---------- live drive: blame grouping ---------- */
const blameLines = [
  { line: 1, hash: "aaaaaaa", author: "Ada", time: 10 },
  { line: 2, hash: "aaaaaaa", author: "Ada", time: 10 },
  { line: 3, hash: "bbbbbbb", author: "Bob", time: 20 },
  { line: 4, hash: "bbbbbbb", author: "Bob", time: 20 },
  { line: 6, hash: "bbbbbbb", author: "Bob", time: 20 },
  { line: 7, hash: "", author: "Ada", time: 10 }];
const runs = TM.groupBlame(blameLines);
ck("TM blame: consecutive same-commit lines group, " +
   "a gap and a new commit break the run",
   runs.length === 4 &&
   runs[0].from === 1 && runs[0].to === 2 &&
   runs[0].count === 2 && runs[0].author === "Ada" &&
   runs[1].from === 3 && runs[1].to === 4 &&
   runs[2].from === 6 && runs[2].to === 6 &&
   runs[3].from === 7 && runs[3].author === "Ada");
ck("TM blame: empty input groups to nothing",
   TM.groupBlame([]).length === 0 &&
   TM.groupBlame(null).length === 0);

/* ---------- live drive: diff summary ---------- */
const diffFx = [
  "diff --git a/b.txt b/b.txt",
  "--- a/b.txt", "+++ b/b.txt",
  "@@ -1,3 +1,3 @@",
  " one", "-two", "+two-two", " three",
  "@@ -10,1 +10,2 @@",
  "+four"].join("\n");
const ds = TM.diffSummary(diffFx);
ck("TM diffSummary: headers are not tallied, " +
   "hunks counted",
   ds.additions === 2 && ds.deletions === 1 &&
   ds.hunks === 2);
ck("TM diffSummary: empty diff tallies zero",
   TM.diffSummary("").additions === 0 &&
   TM.diffSummary(null).hunks === 0);

/* ---------- live drive: restore confirm ---------- */
const confirmTxt = TM.restoreConfirm("b.txt",
  { hash: "abcdef1234567890", subject: "c2 rename" },
  "");
ck("TM restoreConfirm: names the file, the commit, " +
   "Local History, and the three NOTs",
   confirmTxt.includes("Restore b.txt") &&
   confirmTxt.includes("abcdef1") &&
   confirmTxt.includes("c2 rename") &&
   confirmTxt.includes("Local History") &&
   confirmTxt.includes("does NOT rewrite git " +
     "history") &&
   confirmTxt.includes("does NOT check anything " +
     "out") &&
   confirmTxt.includes("does NOT commit") &&
   confirmTxt.includes("ordinary uncommitted " +
     "change"));
ck("TM restoreConfirm: a dirty note is appended " +
   "only when given",
   TM.restoreConfirm("b.txt",
     { hash: "abcdef1234567890", subject: "x" },
     "Note: unsaved edits.")
     .endsWith("Note: unsaved edits.") &&
   !confirmTxt.includes("Note:"));

/* ---------- web: glue pins ---------- */
const glue = src.slice(
  src.indexOf("/* v3.58.0 Git time machine glue"),
  src.indexOf('$("gitTimeline").onclick'));
ck("TM glue: both entry points refuse on SSH " +
   "workspaces through sshRefuse()",
   glue.includes("async function openTimeMachine") &&
   glue.includes("async function openRepoTimeline") &&
   count(glue, "sshRefuse()") >= 2);
ck("TM glue: reads ride the extended endpoints",
   glue.includes('"/api/git/log?path="') &&
   glue.includes('"/api/git/log?full=1"') &&
   glue.includes('"&names=1"') &&
   glue.includes('"/api/git/blame?"') &&
   glue.includes('"full=1&path="') &&
   glue.includes('"&from="') &&
   glue.includes('"&path2="'));
ck("TM glue: revision reads use the file's name " +
   "AT the commit (rename-safe)",
   glue.includes("c.path || path") &&
   glue.includes("prev.path || path"));
ck("TM glue: restore goes through the editor + " +
   "the normal save path",
   glue.includes("await saveFile()") &&
   glue.includes("view.dispatch"));
ck("TM glue NEGATIVE: no history-rewriting or " +
   "mutating git call exists in the feature",
   !glue.includes("/api/git/checkout") &&
   !glue.includes("/api/git/commit") &&
   !glue.includes("/api/git/reset") &&
   !glue.includes("/api/git/rebase") &&
   !glue.includes('postJson("/api/git/'));
ck("TM glue: binary and truncated revisions " +
   "disable Restore, honestly labelled",
   glue.includes("Binary content ") &&
   glue.includes("Restore is not offered for " +
     "binary revisions") &&
   glue.includes("entry.truncated"));
ck("TM glue: honest empty states (no repo, " +
   "untracked) point at Local History",
   glue.includes("not a git ") &&
   glue.includes("is not tracked by git") &&
   glue.includes("Local History"));
ck("TM glue: blame is labelled exactly " +
   "\"Blame (at HEAD)\"",
   glue.includes('"Blame (at HEAD)"') &&
   html.includes("Blame (at HEAD)"));
ck("TM web: the raw-HTML census did not move " +
   "(glue builds DOM nodes only)",
   count(src, "innerHTML") === 101);

/* ---------- html pins ---------- */
ck("TM html: panel + both doors exist with " +
   "labelled controls",
   html.includes('id="tmPanel"') &&
   html.includes('id="toolTimeMachine"') &&
   html.includes('id="gitTimeline"') &&
   html.includes('id="tmRange"') &&
   html.includes('aria-label="Revision timeline"') &&
   html.includes('aria-label="Close time machine"'));
ck("TM web: tmPanel joined the a11y focus keeper",
   src.includes('"tmPanel", "rootsPanel"]'));

/* ---------- server pins (desktop) ---------- */
ck("TM server.py: log?path= follows renames and " +
   "carries per-commit names; ?full=1 repo shape",
   serverPy.includes('"--follow", "-100",') &&
   serverPy.includes('"--name-status",') &&
   serverPy.includes("_parse_file_log") &&
   serverPy.includes("_parse_full_log"));
ck("TM server.py: show?path= reads revision bytes " +
   "with a binary flag; ?names=1 lists changes",
   serverPy.includes("_git_show_rev_bytes") &&
   serverPy.includes('"binary": True, "size": size') &&
   serverPy.includes('"--name-status",') &&
   serverPy.includes('"oldPath"'));
ck("TM server.py: diff gains hex-pinned from/to " +
   "and the rename pathspec path2",
   serverPy.includes('"bad revision"') &&
   serverPy.includes('qs.get("path2")'));
ck("TM server.py: blame?full=1 is porcelain, " +
   "per-line, capped at 5000",
   serverPy.includes('"blame", "--porcelain", ' +
     '"--", rel') &&
   serverPy.includes("len(lines) >= 5000"));

/* ---------- server pins (phone, parity) ---------- */
ck("TM IdeServer: log?path= / ?full=1 mirror with " +
   "fileLogJson + fullLogJson",
   ideServer.includes('"--follow", "-100",') &&
   ideServer.includes('"--name-status",') &&
   ideServer.includes("fileLogJson(fl, fpath)") &&
   ideServer.includes("fullLogJson(fl)"));
ck("TM IdeServer: show?path= flags binary and " +
   "?names=1 lists changes, mirroring",
   ideServer.includes("chash + \":\" + spath") &&
   ideServer.includes("\\\"binary\\\":true") &&
   ideServer.includes("\\\"oldPath\\\""));
ck("TM IdeServer: diff from/to + path2 and " +
   "blame full mirror",
   ideServer.includes("\\\"bad \"") &&
   ideServer.includes('queryParam(query,\n') &&
   ideServer.includes('"path2")') &&
   ideServer.includes('queryParam(query, "full")') &&
   ideServer.includes("bCount >= 5000"));

console.log("TIMEMACHINE HARNESS: " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
