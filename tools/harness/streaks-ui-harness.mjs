// v3.56.0 Coding streaks + session digest.
//
// Static pins over the web sources plus a live drive
// of the extracted @@ACTIVITY@@ block against
// fixture events with injected offsets and clocks.
//
// What shipped: the web layer records the activity
// it genuinely observes (saves via saveFile - which
// autosave also calls - file runs, test runs via
// noteTestRun, agent/plan runs via postRunRecord,
// git commits, tree checkpoints, manual encrypted
// backups) into its own local store - the same
// store settings and sessions live in - so the log
// is identical on the phone and on desktop, never
// inside a workspace, never in a file listing or a
// sync set, and never sent anywhere: there are NO
// server endpoints for activity (route census
// unchanged). Days are local days and the web layer
// is the day-boundary authority (its Date is the
// device clock; a server may run in UTC). Raw
// events are kept 14 days, then folded into
// per-day rollups. Streaks, the 12-week heatmap and
// the session digests are pure functions of the
// events; active time is a stated estimate (gaps
// between actions, capped at 10 minutes each).
// Recording can be turned off in Settings (the
// record path then writes nothing) and the history
// can be cleared for real.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- web: pure block ---------- */
ck("STREAK web: @@ACTIVITY@@ block + test hook, exactly once",
   count(src, "/*@@ACTIVITY@@*/") === 1 &&
   src.includes("window.__ghostActivity"));
ck("STREAK web: the block is pure (no fetch, no storage, " +
   "no wall clock inside)",
   (() => {
     const b = src.slice(
       src.indexOf("/*@@ACTIVITY@@*/"),
       src.indexOf("/*@@ACTIVITY-END@@*/"));
     return !b.includes("fetch(")
       && !b.includes("localStorage")
       && !b.includes("Date.now()");
   })());
ck("STREAK web: the glue adds no endpoint calls at all " +
   "(activity is local-store only)",
   (() => {
     const g = src.slice(
       src.indexOf("v3.56.0 Streaks + session digest glue"),
       src.indexOf('$("toolStreaks").onclick'));
     return !g.includes("/api/") && !g.includes("fetch(")
       && !g.includes("postJson(");
   })());
ck("STREAK web: rendered text keeps the house census " +
   "(no new raw-HTML rendering in main.js)",
   (src.match(/innerHTML/g) || []).length === 101);

/* ---------- web: recording hooks ---------- */
ck("STREAK web: exactly the seven real observation points " +
   "record (save, run, test, agent, commit, checkpoint, backup)",
   src.includes('actRecord("edit", { f: currentFile })') &&
   src.includes('actRecord("run", { f: currentFile })') &&
   src.includes('actRecord("test", { p: d.passed | 0,') &&
   src.includes('actRecord("agent", { task: rec.task,') &&
   src.includes('actRecord("commit", {})') &&
   src.includes('actRecord("checkpoint", {})') &&
   src.includes('actRecord("backup", { f: d.path || "" })') &&
   count(src, 'actRecord("') === 7);
ck("STREAK web: recording OFF writes nothing (the record " +
   "path returns before any store write)",
   (() => {
     const g = src.slice(
       src.indexOf("function actRecord(kind, detail)"),
       src.indexOf("function actDayMap()"));
     return g.indexOf("settings.activityLog === false")
       < g.indexOf("actSaveEvents(evs)");
   })());
ck("STREAK web: clear history removes both stores for real",
   src.includes("localStorage.removeItem(ACT_EVENTS_KEY)") &&
   src.includes("localStorage.removeItem(ACT_DAYS_KEY)") &&
   src.includes('const ACT_EVENTS_KEY = "ghostide.activity.events"') &&
   src.includes('const ACT_DAYS_KEY = "ghostide.activity.days"'));
ck("STREAK web: settings default on, Settings switch + " +
   "clear button wired",
   src.includes("activityLog: true") &&
   html.includes('id="setActivity"') &&
   html.includes('id="setActivityClear"') &&
   src.includes('$("setActivity").onchange') &&
   src.includes('$("setActivity").checked = settings.activityLog !== false'));
ck("STREAK web: panel shows the OFF state honestly and " +
   "labels active time an estimate",
   src.includes("Activity recording is OFF") &&
   src.includes("active time (estimate):") &&
   src.includes("Current streak:") &&
   src.includes("0 · 1-4 · 5-14 · 15-29 · 30+ actions"));
ck("STREAK web: tools button, i18n, palette and wiring",
   html.includes('id="toolStreaks"') &&
   src.includes("toolStreaks: { en:") &&
   src.includes('{ title: "Streaks & digest", run: () => $("toolStreaks").click() }') &&
   src.includes('$("toolStreaks").onclick = openStreaks;'));
ck("STREAK web: heatmap styles exist",
   css.includes(".actHeat") && css.includes(".actH4") &&
   css.includes(".actDigest"));
ck("STREAK web: no blended score wording in block or glue",
   (() => {
     const b = src.slice(
       src.indexOf("/*@@ACTIVITY@@*/"),
       src.indexOf("/*@@ACTIVITY-END@@*/"));
     const g = src.slice(
       src.indexOf("v3.56.0 Streaks + session digest glue"),
       src.indexOf('$("toolStreaks").onclick'));
     return !/productivity|score/i.test(b)
       && !/productivity|score/i.test(g);
   })());

/* ---------- live drive of the @@ACTIVITY@@ block ---------- */
const blkStart = src.indexOf("/*@@ACTIVITY@@*/");
const blkEnd = src.indexOf("/*@@ACTIVITY-END@@*/");
const block = src.slice(blkStart, blkEnd);
const window = {};
new Function("window", block)(window);
const A = window.__ghostActivity;
const U = (y, mo, d, h, mi) =>
  Date.UTC(y, mo - 1, d, h || 0, mi || 0);
const ev = (t, k, extra) =>
  Object.assign({ t, k, s: 1 }, extra || {});

/* (a) rollup + streak math over a gapped calendar */
const cal = [
  ev(U(2026, 11, 30, 9, 0), "edit", { f: "a.js" }),
  ev(U(2026, 11, 30, 9, 5), "edit", { f: "a.js" }),
  ev(U(2026, 11, 30, 10, 0), "test", { p: 3, q: 1 }),
  ev(U(2026, 12, 1, 9, 0), "edit", { f: "a.js" }),
  ev(U(2026, 12, 1, 9, 10), "run", { f: "a.js" }),
  ev(U(2026, 12, 1, 9, 20), "commit"),
  /* 2026-12-02: the gap day - nothing recorded */
  ev(U(2026, 12, 3, 9, 0), "agent",
    { task: "T", outcome: "done", mode: "act" }),
  ev(U(2026, 12, 4, 9, 0), "edit", { f: "b.py" }),
  ev(U(2026, 12, 5, 9, 0), "edit", { f: "b.py" }),
  ev(U(2026, 12, 6, 9, 0), "edit", { f: "b.py" }),
];
const roll = A.actRollupEvents(cal, 0);
ck("STREAK drive (a): rollup counts are exact per day",
   roll["2026-11-30"].edits === 2 &&
   roll["2026-11-30"].tests === 1 &&
   roll["2026-11-30"].testPassed === 3 &&
   roll["2026-11-30"].testFailed === 1 &&
   roll["2026-11-30"].filesTouched === 1 &&
   roll["2026-11-30"].total === 3 &&
   roll["2026-12-01"].edits === 1 &&
   roll["2026-12-01"].runs === 1 &&
   roll["2026-12-01"].commits === 1 &&
   roll["2026-12-01"].filesTouched === 1 &&
   roll["2026-12-01"].total === 3 &&
   roll["2026-12-03"].agentRuns === 1 &&
   !("2026-12-02" in roll));
const info = A.actStreakInfo(roll, "2026-12-07");
ck("STREAK drive (a): gap ends the old run; longest spans " +
   "the two runs; an inactive today does not break the streak",
   info.longest === 4 && info.current === 4 &&
   info.activeDays === 6 && info.totalActions === 10);
const infoToday = A.actStreakInfo(
  A.actRollupEvents([...cal,
    ev(U(2026, 12, 7, 8, 0), "edit", { f: "a.js" })], 0),
  "2026-12-07");
ck("STREAK drive (a): an active today extends the current streak",
   infoToday.current === 5 && infoToday.longest === 5);

/* (b) heatmap buckets + shape */
ck("STREAK drive (b): heat levels match the stated scale " +
   "(0 / 1-4 / 5-14 / 15-29 / 30+)",
   A.actHeatLevel(0) === 0 && A.actHeatLevel(1) === 1 &&
   A.actHeatLevel(4) === 1 && A.actHeatLevel(5) === 2 &&
   A.actHeatLevel(14) === 2 && A.actHeatLevel(15) === 3 &&
   A.actHeatLevel(29) === 3 && A.actHeatLevel(30) === 4 &&
   A.actHeatLevel(100) === 4 &&
   JSON.stringify(A.ACT_HEAT_SCALE) === "[0,1,5,15,30]");
const heat = A.actHeatmap(
  { "2026-12-06": { total: 30 },
    "2026-12-07": { total: 2 } }, "2026-12-07");
ck("STREAK drive (b): heatmap is 84 cells, Sunday-aligned, " +
   "ends the week of today, future cells flagged empty",
   heat.length === 84 &&
   heat[0].date === "2026-09-20" &&
   heat[78].date === "2026-12-07" &&
   heat[78].total === 2 && heat[78].level === 1 &&
   heat[78].future === false &&
   heat[77].date === "2026-12-06" &&
   heat[77].level === 4 &&
   heat[83].date === "2026-12-12" &&
   heat[83].future === true && heat[83].total === 0);

/* (c) active-minutes estimate with the 10-minute cap */
ck("STREAK drive (c): gaps count up to the 10-minute cap " +
   "exactly (5 + capped 60 + 5 = 20)",
   A.ACT_GAP_CAP_MS === 600000 &&
   A.actActiveMinutes([0, 5, 65, 70].map(
     (m) => U(2026, 12, 1, 9, 0) + m * 60000)) === 20 &&
   A.actActiveMinutes([U(2026, 12, 1, 9, 0)]) === 0 &&
   roll["2026-12-01"].activeMinutes === 20);

/* (d) session digest: exact sections, real tallies, omissions */
const session = [
  ev(U(2026, 12, 5, 9, 0), "edit", { f: "a.js" }),
  ev(U(2026, 12, 5, 9, 3), "edit", { f: "b.py" }),
  ev(U(2026, 12, 5, 9, 4), "edit", { f: "a.js" }),
  ev(U(2026, 12, 5, 9, 10), "run", { f: "a.js" }),
  ev(U(2026, 12, 5, 9, 20), "test", { p: 5, q: 2 }),
  ev(U(2026, 12, 5, 9, 30), "agent",
    { task: "Fix the thing", outcome: "done",
      mode: "act" }),
  ev(U(2026, 12, 5, 9, 40), "commit"),
  ev(U(2026, 12, 5, 9, 41), "checkpoint"),
  ev(U(2026, 12, 5, 9, 42), "backup",
    { f: "backups/x.ghostbak" }),
];
const dg = A.actDigest(session, "Previous session");
ck("STREAK drive (d): digest sections and tallies match " +
   "the recorded events exactly",
   dg.sections.map((s) => s.title).join("|") ===
     "Files touched (2)|Edits|Runs|Tests|" +
     "Agent runs (1)|Commits|Checkpoints|Backups" &&
   dg.text.includes("- a.js") &&
   dg.text.includes("- b.py") &&
   dg.text.includes("3 file save(s)") &&
   dg.text.includes("1 test run(s): 5 passed, 2 failed") &&
   dg.text.includes("- Fix the thing - done") &&
   dg.text.includes("1 commit(s)") &&
   dg.text.includes("1 tree checkpoint(s) taken") &&
   dg.text.includes("1 encrypted backup(s) made"));
const dgQuiet = A.actDigest(
  [ev(U(2026, 12, 5, 9, 0), "edit", { f: "a.js" })],
  "Quiet session");
ck("STREAK drive (d): a session with no tests/agent/commits " +
   "has NO such sections (negative assertions)",
   dgQuiet.sections.map((s) => s.title).join("|") ===
     "Files touched (1)|Edits" &&
   !dgQuiet.text.includes("## Tests") &&
   !dgQuiet.text.includes("## Agent runs") &&
   !dgQuiet.text.includes("## Commits") &&
   !dgQuiet.text.includes("## Checkpoints"));

/* (f) DST: the 23-hour and 25-hour days are one day each */
const springOff = (ts) =>
  ts < Date.UTC(2026, 2, 8, 7, 0) ? -300 : -240;
const spring = A.actRollupEvents([
  ev(Date.UTC(2026, 2, 8, 4, 30), "edit", { f: "x" }),
  ev(Date.UTC(2026, 2, 8, 6, 30), "edit", { f: "x" }),
  ev(Date.UTC(2026, 2, 8, 7, 30), "edit", { f: "x" }),
  ev(Date.UTC(2026, 2, 9, 3, 30), "edit", { f: "x" }),
], springOff);
ck("STREAK drive (f): spring-forward - the 23-hour day is " +
   "one day (Mar 7 x1, Mar 8 x3, no other keys)",
   Object.keys(spring).sort().join(",") ===
     "2026-03-07,2026-03-08" &&
   spring["2026-03-07"].total === 1 &&
   spring["2026-03-08"].total === 3);
const fallOff = (ts) =>
  ts < Date.UTC(2026, 10, 1, 6, 0) ? -240 : -300;
const fall = A.actRollupEvents([
  ev(Date.UTC(2026, 10, 1, 4, 30), "edit", { f: "x" }),
  ev(Date.UTC(2026, 10, 1, 5, 30), "edit", { f: "x" }),
  ev(Date.UTC(2026, 10, 1, 6, 30), "edit", { f: "x" }),
  ev(Date.UTC(2026, 10, 2, 4, 30), "edit", { f: "x" }),
], fallOff);
ck("STREAK drive (f): fall-back - the 25-hour day with its " +
   "repeated hour is still one day (Nov 1 x4)",
   Object.keys(fall).join(",") === "2026-11-01" &&
   fall["2026-11-01"].total === 4);
ck("STREAK drive (f): day-key arithmetic walks month and " +
   "year boundaries",
   A.actAddDays("2026-12-31", 1) === "2027-01-01" &&
   A.actAddDays("2026-03-01", -1) === "2026-02-28" &&
   A.actDayKey(Date.UTC(2026, 0, 15, 12, 0), 0) ===
     "2026-01-15" &&
   A.actDayKey(Date.UTC(2026, 0, 15, 12, 0), 720) ===
     "2026-01-16");

/* fold/merge seam: stored rollups and live rollups combine */
const merged = A.actMergeDays(
  { "2026-11-01": Object.assign(A.actEmptyDay("2026-11-01"),
    { total: 7, edits: 7 }) },
  A.actRollupEvents(cal, 0));
ck("STREAK drive: folded rollups merge with live ones for " +
   "streaks across the fold boundary",
   merged["2026-11-01"].total === 7 &&
   merged["2026-11-30"].total === 3 &&
   A.actStreakInfo(merged, "2026-12-07").activeDays === 7);

console.log("STREAKS SUMMARY: " + passed
  + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
