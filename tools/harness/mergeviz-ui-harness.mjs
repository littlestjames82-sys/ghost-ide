// v3.61.0 Visual merge-conflict editor.
//
// Static pins over the web sources and both servers,
// plus a live drive of the extracted @@MERGEVIZ@@
// pure block against marker fixtures whose segments,
// resolutions and gate verdicts are known exactly.
//
// What shipped: the D9 three-pane editor (panes from
// /api/git/conflict's index stages, per-block choice
// rows, phone cards) is upgraded - opening a file
// with conflict markers raises a banner offering
// "Resolve visually"; a file with markers but no git
// stages opens the resolver from its own markers
// (panes reconstructed per side, source labelled);
// malformed markers are reported as problems, never
// silently swallowed; "Mark resolved" is DISABLED
// until the result parses clean and a raw marker
// scan of the result finds nothing; saving goes
// through the normal POST /api/file path (Local
// History), and staging is a separate explicit tap
// on /api/git/stage - the resolver never runs merge,
// checkout, rebase or reset; binary conflicts get
// file-level terminal guidance only, flagged by both
// servers inside the existing /api/git/conflict
// response (no new routes).
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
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
ck("MV web: @@MERGEVIZ@@ block + test hook, exactly once",
   count(src, "/*@@MERGEVIZ@@*/") === 1 &&
   count(src, "/*@@MERGEVIZ-END@@*/") === 1 &&
   src.includes("window.__ghostMergeViz"));
const block = src.slice(src.indexOf("/*@@MERGEVIZ@@*/"),
  src.indexOf("/*@@MERGEVIZ-END@@*/"));
ck("MV web: the block is pure (no fetch, no DOM, " +
   "no storage, no clock)",
   !block.includes("fetch(") &&
   !block.includes("document.") &&
   !block.includes("localStorage") &&
   !block.includes("Date.now()"));
const window = {};
new Function("window", block)(window);
const MV = window.__ghostMergeViz;
ck("MV web: hook exposes parse/scan/resolve/gate",
   MV && typeof MV.parse === "function" &&
   typeof MV.scan === "function" &&
   typeof MV.resolve === "function" &&
   typeof MV.gate === "function" &&
   typeof MV.sideText === "function" &&
   typeof MV.progress === "function");

/* ---------- (a) standard 2-way markers ---------- */
const twoWay = ["line one", "<<<<<<< HEAD", "ours A",
  "ours B", "=======", "theirs A", ">>>>>>> feature",
  "line last"].join("\n");
const p2 = MV.parse(twoWay);
ck("MV (a) 2-way: segments are text/conflict/text",
   p2.segments.length === 3 &&
   p2.segments[0].kind === "text" &&
   p2.segments[0].text === "line one" &&
   p2.segments[1].kind === "conflict" &&
   p2.segments[2].kind === "text" &&
   p2.segments[2].text === "line last");
ck("MV (a) 2-way: sides and labels byte-exact, " +
   "no base, no problems",
   p2.segments[1].ours === "ours A\nours B" &&
   p2.segments[1].theirs === "theirs A" &&
   p2.segments[1].base === null &&
   p2.segments[1].oursLabel === "HEAD" &&
   p2.segments[1].theirsLabel === "feature" &&
   p2.problems.length === 0);
ck("MV (a) 2-way: unresolved resolve round-trips " +
   "the input byte-for-byte",
   MV.resolve(p2.segments, {}) === twoWay);

/* ---------- (b) diff3 with base ---------- */
const diff3 = ["a", "<<<<<<< HEAD", "o1",
  "||||||| base-label", "b1", "=======", "t1",
  ">>>>>>> side", "z"].join("\n");
const p3 = MV.parse(diff3);
ck("MV (b) diff3: base captured with its label",
   p3.segments.length === 3 &&
   p3.segments[1].base === "b1" &&
   p3.segments[1].baseLabel === "base-label" &&
   p3.segments[1].ours === "o1" &&
   p3.segments[1].theirs === "t1" &&
   p3.problems.length === 0 &&
   MV.resolve(p3.segments, {}) === diff3);
ck("MV (b) diff3: side reconstruction for the " +
   "marker-mode panes",
   MV.sideText(p3.segments, "ours") === "a\no1\nz" &&
   MV.sideText(p3.segments, "base") === "a\nb1\nz" &&
   MV.sideText(p3.segments, "theirs") === "a\nt1\nz");

/* ---------- (c) malformed markers ---------- */
const unterm = ["x", "<<<<<<< HEAD", "o1", "=======",
  "t1"].join("\n");
const pu = MV.parse(unterm);
ck("MV (c) unterminated block: reported at its " +
   "line, kept as literal text, nothing invented",
   pu.problems.length === 1 &&
   pu.problems[0].kind === "unterminated" &&
   pu.problems[0].line === 2 &&
   pu.segments.every((s) => s.kind === "text") &&
   MV.resolve(pu.segments, {}) === unterm);
const stray = ["a", "=======", "b", ">>>>>>> side"]
  .join("\n");
const ps = MV.parse(stray);
ck("MV (c) stray ======= and >>>>>>>: both " +
   "reported, no conflict segments appear",
   ps.problems.map((p) => p.kind).join(",") ===
     "stray-sep,stray-close" &&
   ps.segments.every((s) => s.kind === "text") &&
   MV.resolve(ps.segments, {}) === stray);

/* ---------- (d) resolution engine ---------- */
const two = ["head", "<<<<<<< A", "o1", "=======",
  "t1", ">>>>>>> B", "mid", "<<<<<<< A", "o2",
  "=======", "t2", ">>>>>>> B", "tail"].join("\n");
const pt = MV.parse(two);
ck("MV (d) ours + theirs-ours compose byte-exact",
   MV.resolve(pt.segments, { 0: "ours",
     1: "theirs-ours" }) ===
   ["head", "o1", "mid", "t2", "o2", "tail"]
     .join("\n"));
ck("MV (d) ours-theirs and a manual edit compose " +
   "byte-exact",
   MV.resolve(pt.segments, { 0: "ours-theirs",
     1: { manual: "hand\nmerged" } }) ===
   ["head", "o1", "t1", "mid", "hand", "merged",
    "tail"].join("\n"));
ck("MV (d) progress counts choices only",
   (() => { const pr = MV.progress(pt.segments,
     { 0: "ours" });
     return pr.total === 2 && pr.resolved === 1 &&
       pr.remaining === 1; })());

/* ---------- (e) the Mark-resolved gate ---------- */
ck("MV (e) a fully resolved result passes the gate",
   MV.gate(MV.resolve(pt.segments,
     { 0: "ours", 1: "theirs" })).ok === true);
ck("MV (e) a leftover block fails the gate",
   (() => { const g = MV.gate(two);
     return !g.ok && g.blocks === 2 &&
       g.markers.length === 6; })());
ck("MV (e) a marker a hand edit leaves behind " +
   "fails the gate even with zero parsed blocks",
   (() => { const g = MV.gate(
       "clean\n<<<<<<< HEAD\nmore");
     return !g.ok && g.blocks === 0 &&
       g.markers.length === 1 &&
       g.markers[0].line === 2; })());
ck("MV (e) ordinary text with a long equals rule " +
   "is not a marker (8+ equals signs pass)",
   MV.gate("title\n========\nbody").ok === true);

/* ---------- web: glue ---------- */
const glue = src.slice(src.indexOf("/*@@MERGEVIZ@@*/"),
  src.indexOf("// GitHub connect (v2.08)"));
ck("MV glue: banner markup + resolver additions " +
   "in the page",
   html.includes('id="conflictBanner"') &&
   html.includes('id="conflictBannerGo"') &&
   html.includes('id="conflictSource"') &&
   html.includes('id="conflictBinary"') &&
   html.includes('id="conflictStage"') &&
   html.includes(">Mark resolved</button>"));
ck("MV glue: opening a tab offers the resolver " +
   "(activateTab hook + banner copy)",
   src.includes("maybeConflictBanner(path,") &&
   src.includes('"Resolve visually"') === false &&
   html.includes(">Resolve visually</button>") &&
   src.includes('$("conflictBannerGo").onclick'));
ck("MV glue: stages open falls back to markers " +
   "when no git stages exist",
   src.includes("openConflictFromMarkers(path)") &&
   src.includes("async function openConflictFromMarkers") &&
   glue.includes('source: "markers"') &&
   glue.includes("mvSideText(parsed.segments,"));
ck("MV glue: the source line states stages vs " +
   "markers honestly",
   glue.includes("Source: git stages (base / ") &&
   glue.includes("Source: conflict markers in "));
ck("MV glue: Mark resolved saves through the " +
   "normal file path, never the save+stage endpoint",
   glue.includes('postJson("/api/file",') &&
   !glue.includes("/api/git/conflict/resolve"));
ck("MV glue: staging is a separate explicit tap",
   glue.includes('$("conflictStage").onclick') &&
   glue.includes('postJson("/api/git/stage",') &&
   glue.includes("staging is the separate step"));
ck("MV glue: the resolver executes no merge, " +
   "checkout, rebase or reset endpoint",
   !glue.includes("/api/git/checkout") &&
   !glue.includes("/api/git/merge") &&
   !glue.includes("/api/git/rebase") &&
   !glue.includes("/api/git/reset"));
ck("MV glue: the gate drives the button's " +
   "disabled state from a fresh scan",
   glue.includes("const gate = mvGate(ta.value);") &&
   glue.includes("save.disabled = !gate.ok"));
ck("MV glue: binary conflicts get guidance only " +
   "(commands shown as text, never run)",
   glue.includes("git checkout --ours -- ") &&
   glue.includes("The resolver does not run " +
     "checkout for you.") &&
   glue.includes("conflict is binary, so there " +
     "is no text to "));
ck("MV glue: progress reads R of T resolved",
   glue.includes('" of " + conflictTotal + " resolved"'));
ck("MV glue: the panel stays in the a11y keeper set",
   src.includes('"diffPanel", "conflictPanel",'));
ck("MV glue: no new raw-HTML rendering in main.js",
   count(src, "innerHTML") === 101);
ck("MV css: banner, source line, binary box and " +
   "the disabled gate are styled",
   css.includes("#conflictBanner") &&
   css.includes("#conflictSource") &&
   css.includes("#conflictBinary") &&
   css.includes("#conflictSave:disabled"));

/* ---------- servers: binary flag, no new routes */
ck("MV server: desktop flags binary conflicts " +
   "inside /api/git/conflict",
   serverPy.includes("def _looks_binary(data):") &&
   serverPy.includes('"binary": True') &&
   serverPy.includes("def _git_show_bytes"));
ck("MV server: phone flags binary conflicts in " +
   "the same response shape",
   ideServer.includes('sb.append(",\\"binary\\":true")') &&
   ideServer.includes("working.indexOf('\\0')"));
ck("MV server: the resolver adds no routes to " +
   "either server (the count moved only with " +
   "v3.65's read-only history/all route)",
   count(serverPy, 'if parsed.path == "/api/') === 219 &&
   count(ideServer, 'path.equals("/api') === 169);

console.log("MERGEVIZ: " + passed + " passed, " +
  failed + " failed");
process.exit(failed ? 1 : 0);
