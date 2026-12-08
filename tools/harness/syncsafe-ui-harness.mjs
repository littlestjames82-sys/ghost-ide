// v3.32.0 Conflict-safe LAN sync.
//
// Static pins: the SYNCSAFE pure block + test hook
// exist; both servers serve /api/sync/hashes and a
// guarded /api/sync/apply (the phone's IdeServer also
// gains bundle/apply parity); the web panel is wired
// (toolSync, plan before execute, execute refuses
// while any conflict is UNDECIDED); the native sync
// in MainActivity plans from hashes and never calls
// the old blind-overwrite paths.
//
// Live pins: the pure block is extracted and driven
// against a two-sided fixture -
//  (a) disjoint changes copy with no conflicts,
//  (b) same file changed on both sides since the
//      recorded base is a conflict, and each
//      resolution produces the right next base
//      (mine / theirs / both, with the keep-both
//      conflict copy recorded),
//  (c) first-ever sync (no base) with differing
//      same-name files is a conflict, not a copy,
//  (d) identical files skip, dest-only files are
//      listed and left alone,
//  (e) the next base from a clean sync makes a
//      one-sided follow-up change a safe copy, and
//      an unresolved (hold) conflict earns no base.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const root = home + "/workspace/ghost-ide/";
const aroot = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(root + "web/src/main.js", "utf8");
const app = readFileSync(root + "web/app.js", "utf8");
const html = readFileSync(root + "web/index.html", "utf8");
const serverPy = readFileSync(root + "server.py", "utf8");
const java = readFileSync(aroot +
  "app/src/main/java/com/ghostide/app/IdeServer.java", "utf8");
const main = readFileSync(aroot +
  "app/src/main/java/com/ghostide/app/MainActivity.java", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};

/* ---------- static pins ---------- */
ck("SS src: block markers and the pure test hook",
   src.includes("/*@@SYNCSAFE@@*/") &&
   src.includes("/*@@SYNCSAFE-END@@*/") &&
   src.includes("window.__ghostSyncSafe"));
ck("SS server.py: hashes route + guarded apply",
   serverPy.includes('"/api/sync/hashes"') &&
   serverPy.includes('"guarded": guarded') &&
   serverPy.includes('guard.get(f["path"])'));
ck("SS java: hashes + bundle + apply routes (parity)",
   java.includes('"/api/sync/hashes"') &&
   java.includes('"/api/sync/bundle"') &&
   java.includes('"/api/sync/apply"') &&
   java.includes("syncFiles()") &&
   java.includes("sha256Hex"));
ck("SS web: panel wired, plan gates execute",
   html.includes('id="toolSync"') &&
   src.includes('$("toolSync").onclick = openSync;') &&
   src.includes("syncMakePlan") &&
   src.includes("syncAllResolved(acts)") &&
   src.includes("/api/sync/hashes") &&
   src.includes("localStorage.getItem(baseKey)"));
ck("SS web: manifest is localStorage, never a file",
   src.includes("ghostide-sync-base:") &&
   !src.includes('path: ".ghostide-sync'));
ck("SS native: plans from hashes, dialogs resolve, "
   + "old blind overwrite is gone",
   main.includes("planSync(pull, base)") &&
   main.includes("/api/sync/hashes") &&
   main.includes("syncBase:") &&
   main.includes("askSyncResolution") &&
   !main.includes("doSyncPull") &&
   !main.includes("doSyncPush") &&
   !main.includes("overwriting files with the same name"));

/* ---------- live drive of the pure block ---------- */
const seg = src.slice(src.indexOf("/*@@SYNCSAFE@@*/"),
  src.indexOf("/*@@SYNCSAFE-END@@*/"));
const fn = new Function(seg.replace(
  /try \{ window\.__ghostSyncSafe[\s\S]*?catch \(e\) \{\}/,
  "return { syncHashMap, syncPlan, syncPlanFor, "
  + "syncConflictName, syncResolve, syncAllResolved, "
  + "syncNextBase, syncBaseKey, syncPlanSummary };")
  + "\nreturn { syncHashMap, syncPlan, syncPlanFor, "
  + "syncConflictName, syncResolve, syncAllResolved, "
  + "syncNextBase, syncBaseKey, syncPlanSummary };");
const S = fn();

const H = (s) => "h_" + s;
// Two-sided fixture. Base = last agreed sync.
const base = { "a.txt": H("a1"), "b.txt": H("b1"),
  "c.txt": H("c1"), "d.txt": H("d1") };
// Local (mine): a changed, b same, c changed, new.txt new.
// Remote (theirs): a same, b same, c changed differently,
// d deleted-ish (absent from remote is destOnly on push).
const local = { "a.txt": H("a2"), "b.txt": H("b1"),
  "c.txt": H("c2"), "new.txt": H("n1") };
const remote = { "a.txt": H("a1"), "b.txt": H("b1"),
  "c.txt": H("c3"), "d.txt": H("d1") };

const plan = S.syncPlan(local, remote, base);
ck("SS live (a): disjoint change copies, no conflict",
   plan.copy.includes("a.txt") &&
   plan.copy.includes("new.txt") &&
   !plan.conflict.includes("a.txt"));
ck("SS live (d): identical files skip, dest-only listed",
   plan.skip.includes("b.txt") &&
   plan.destOnly.includes("d.txt"));
ck("SS live (b): both-changed since base is a conflict",
   plan.conflict.length === 1 &&
   plan.conflict[0] === "c.txt");

const firstPlan = S.syncPlan(local, remote, {});
ck("SS live (c): first sync, differing same-name files "
   + "conflict (a.txt and c.txt), never copy",
   firstPlan.conflict.includes("a.txt") &&
   firstPlan.conflict.includes("c.txt") &&
   !firstPlan.copy.includes("a.txt") &&
   firstPlan.copy.includes("new.txt"));

ck("SS live: hash maps build from server-shaped lists",
   S.syncHashMap([{ path: "x", sha256: "abc" },
     { path: "y" }]).y === "" &&
   S.syncPlan({ x: "abc" }, { x: "" }, {}).conflict
     .includes("x"));

const actsHold = S.syncResolve(plan, {});
ck("SS live: unresolved conflict is a hold and blocks",
   actsHold.some((a) => a.action === "hold") &&
   !S.syncAllResolved(actsHold) &&
   !("c.txt" in S.syncNextBase(local, remote, plan,
      actsHold, "20261208")));

for (const [res, want] of [["mine", H("c2")],
    ["theirs", H("c3")]]) {
  const acts = S.syncResolve(plan, { "c.txt": res });
  const next = S.syncNextBase(local, remote, plan, acts,
    "20261208");
  // The state of both sides after the whole plan ran:
  // copies landed on the remote, the conflicted file
  // now holds the winning hash on both sides.
  const afterLocal = { ...local, "c.txt": want };
  const afterRemote = { ...remote, "c.txt": want,
    "a.txt": H("a2"), "new.txt": H("n1") };
  ck("SS live (b): resolution " + res + " sets the "
     + "agreed base and the follow-up is clean",
     S.syncAllResolved(acts) && next["c.txt"] === want &&
     next["a.txt"] === H("a2") &&
     S.syncPlan(afterLocal, afterRemote, next).conflict
       .length === 0 &&
     S.syncPlan(afterLocal, afterRemote, next).copy
       .length === 0);
}
const actsBoth = S.syncResolve(plan, { "c.txt": "both" });
const nextBoth = S.syncNextBase(local, remote, plan,
  actsBoth, "20261208");
ck("SS live (b): keep-both takes mine at the path and "
   + "records theirs under the conflict name",
   nextBoth["c.txt"] === H("c2") &&
   nextBoth["c.txt.conflict-20261208"] === H("c3") &&
   S.syncConflictName("c.txt", "20261208")
     === "c.txt.conflict-20261208");

const clean = S.syncPlan(local, local, {});
const cleanNext = S.syncNextBase(local, local, clean,
  S.syncResolve(clean, {}), "20261208");
const follow = S.syncPlan(
  { ...local, "a.txt": H("a3") }, local, cleanNext);
ck("SS live (e): after a clean sync, a one-sided "
   + "change is a safe copy, not a conflict",
   clean.conflict.length === 0 &&
   follow.copy.includes("a.txt") &&
   follow.conflict.length === 0);

ck("SS live: pull mirrors push (source/dest swap)",
   S.syncPlanFor("pull", local, remote, base).copy
     .includes("d.txt") &&
   S.syncPlanFor("push", local, remote, base).copy
     .includes("new.txt"));
ck("SS live: summary counts + base key shape",
   S.syncPlanSummary(plan).conflict === 1 &&
   S.syncBaseKey("http://x:5173", "/wsA", "/wsB")
     === "ghostide-sync-base:http://x:5173|/wsA|/wsB");
ck("SS bundle: built app.js carries the block",
   app.includes("__ghostSyncSafe") &&
   app.includes("syncNextBase"));

console.log(`SYNCSAFE (v3.32): ${passed} passed, `
  + `${failed} failed`);
process.exit(failed ? 1 : 0);
