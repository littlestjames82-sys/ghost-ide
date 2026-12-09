// v3.66.0 Smart project switcher.
//
// Static pins over the web sources plus a live drive
// of the extracted @@PROJSWITCH@@ pure block.
//
// What shipped: the quick panel gains a "project"
// mode (Ctrl/⌘+P, a KEYMAP dispatcher entry) - fuzzy
// search over the workspaces the app can actually
// open (current + the canonical wsRecents + pins).
// Scoring is tiered (exact > prefix > substring >
// subsequence) and the ordering is pins first, then
// match, then recent use, then name - stated in the
// panel footer. Pins and last-opened times live in a
// companion meta map (ghostide-workspace-meta) next
// to the string-only recents list the launcher and
// the workspace menu share; finishWorkspaceSwitch is
// still the only recency writer, now routed through
// psTouch. A project is marked missing only when an
// open attempt fails (the web layer cannot stat an
// arbitrary folder), removal is the user's tap, and
// confirming a row calls the existing switchWorkspace
// - there is no parallel switch path.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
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
const blkStart = src.indexOf("/*@@PROJSWITCH@@*/");
const blkEnd = src.indexOf("/*@@PROJSWITCH-END@@*/");
const block = src.slice(blkStart,
  src.indexOf("\n", blkEnd) + 1);
const window = {};
new Function("window", block)(window);
const P = window.__ghostProjSwitch;

const kbStart = src.indexOf("/*@@KBDMOUSE@@*/");
const kbEnd = src.indexOf("/*@@KBDMOUSE-END@@*/");
const kbBlock = src.slice(kbStart,
  src.indexOf("\n", kbEnd) + 1);
const kbWindow = {};
new Function("window", kbBlock)(kbWindow);
const K = kbWindow.__ghostKbdMouse;

/* ---------- static pins ---------- */
ck("PS web: @@PROJSWITCH@@ block + test hook, exactly once",
   count(src, "/*@@PROJSWITCH@@*/") === 1 &&
   !!P && typeof P.psRank === "function" &&
   typeof P.psTouch === "function");
ck("PS web: footer copy is the one honest line, shown " +
   "in the panel footer element",
   P.PS_FOOTER ===
     "Sorted by match, then recent use; pins first." &&
   html.includes('id="quickFooter"') &&
   src.includes("foot.textContent = PS_FOOTER;"));
ck("PS web: KEYMAP gains the projectSwitch entry on " +
   "Ctrl/⌘+P with a dispatcher match",
   src.includes('{ id: "projectSwitch", ' +
     'action: "projectSwitch",') &&
   src.includes('match: { key: "p", mod: true }') &&
   src.includes("projectSwitch() {"));
ck("PS web: entries - palette command, workspace menu, " +
   "quick-panel project mode",
   src.includes('{ title: "Switch project", ' +
     'run: () => openQuick("project") }') &&
   src.includes('"Switch project… (Ctrl+P)"') &&
   src.includes('if (quickMode === "project") {') &&
   src.includes("await psOpenSwitcher();"));
ck("PS web: arrow navigation + selected-row Enter are " +
   "scoped to project mode in the quick input",
   src.includes('psMoveSel(e.key === "ArrowDown" ? 1 : -1)') &&
   src.includes("const c = psRows[psSel];"));
ck("PS web: rows render name / path / relative time, " +
   "the current marker, and the missing state",
   src.includes('"  ● current"') &&
   src.includes('"  ·  folder missing"') &&
   src.includes('" psMissing"') &&
   src.includes("psRelTime(c.opened, Date.now())"));
ck("PS css: project rows meet the phone touch target",
   css.includes(".psRow { min-height: 44px; }") &&
   css.includes(".psMissing .psName"));
const glue = src.slice(
  src.indexOf("v3.66.0 glue"),
  src.indexOf("/*@@ASTSEARCH@@*/"));
ck("PS web: confirm routes through the EXISTING switch " +
   "flow - no parallel workspace POST, no direct " +
   "finishWorkspaceSwitch call in the switcher glue",
   glue.includes("switchWorkspace(c.label, true)") &&
   !glue.includes('postJson("/api/workspace"') &&
   !glue.includes("finishWorkspaceSwitch("));
ck("PS web: a failed open marks the project missing " +
   "and reports it softly (the v3.37 precedent)",
   glue.includes(
     "psSaveMeta(psMarkMissing(psLoadMeta(), c.label));") &&
   glue.includes('" could not be opened - the folder ' +
     'may have "'));
const openSeg = src.slice(
  src.indexOf("async function psOpenSwitcher()"),
  src.indexOf("function psRenderProjects"));
const renderSeg = src.slice(
  src.indexOf("function psRenderProjects"),
  src.indexOf("function psMoveSel"));
ck("PS web: opening + rendering the switcher writes " +
   "NOTHING (no store writes on open or cancel)",
   !openSeg.includes("localStorage.setItem") &&
   !openSeg.includes("psSaveMeta") &&
   !openSeg.includes("psTouch(") &&
   !renderSeg.includes("localStorage.setItem") &&
   !renderSeg.includes("psSaveMeta") &&
   !renderSeg.includes("psTouch("));
ck("PS web: recency mutates only at the switch choke " +
   "point - finishWorkspaceSwitch routes through psTouch",
   count(src, "psTouch(") === 2 &&
   src.includes("const psT = psTouch(wsRecents, " +
     "psLoadMeta(), label,") &&
   src.includes("psSaveMeta(psT.meta);"));
ck("PS train: version sources at 3.67.0 / 266",
   manifestXml.includes('android:versionName="3.70.0"') &&
   manifestXml.includes('android:versionCode="269"') &&
   serverPy.includes('APP_VERSION = "3.70.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.70.0";'));

/* ---------- (f) binding collision, against KEYMAP ---------- */
const ev = (key, o) => K.kbdEventFacts(Object.assign(
  { key, ctrlKey: false, metaKey: false,
    shiftKey: false, altKey: false }, o || {}));
const dispatch = K.KEYMAP.filter((e) => e.match);
const hitsP = dispatch.filter((e) =>
  K.kbdMatch(e.match, ev("P", { ctrlKey: true })));
ck("PS drive: Ctrl+P matches ONLY the projectSwitch " +
   "entry in the whole KEYMAP; Ctrl+Shift+P does not " +
   "match it (the palette keeps that chord)",
   hitsP.length === 1 &&
   hitsP[0].id === "projectSwitch" &&
   K.kbdMatch(hitsP[0].match,
     ev("p", { metaKey: true })) &&
   !K.kbdMatch(hitsP[0].match,
     ev("P", { ctrlKey: true, shiftKey: true })) &&
   new Set(K.KEYMAP.map((e) => e.id)).size ===
     K.KEYMAP.length);

/* ---------- (a) scorer fixtures ---------- */
const labels = ["/work/zulu", "/work/axlxpxhxa",
  "/work/x-alpha-x", "/work/alphabet", "/work/alpha",
  "/work/qqq", "/home/alpha/zulu"];
const metaA = {};
const candsA = P.psCandidates(labels, metaA, null);
const rankedA = P.psRank(candsA, "alpha");
ck("PS drive: tiers order exact > prefix > substring " +
   "> name subsequence > path subsequence, and a " +
   "non-match is excluded (recency cannot rescue it)",
   rankedA.map((r) => r.name).join(",") ===
     "alpha,alphabet,x-alpha-x,axlxpxhxa,zulu" &&
   rankedA.map((r) => r.tier).join(",") === "5,4,3,2,1" &&
   !rankedA.some((r) => r.name === "qqq"));
ck("PS drive: a query matching nothing returns an " +
   "empty list, not everything",
   P.psRank(candsA, "wxyz").length === 0);
ck("PS drive: ranking is deterministic - same input, " +
   "same order, twice",
   JSON.stringify(P.psRank(candsA, "alpha")) ===
   JSON.stringify(rankedA));

/* tie-breaks: recency, then recorded time, then name */
const tie = P.psRank(P.psCandidates(
  ["/w/beta-two", "/w/beta-one"],
  { "/w/beta-one": {}, "/w/beta-two": {} }, null), "beta");
ck("PS drive: equal tiers break by recency order",
   tie.map((r) => r.name).join(",") ===
     "beta-two,beta-one");
const tie2 = P.psRank(P.psCandidates([],
  { "/o/aaa": { pinned: true, opened: 1000 },
    "/o/bbb": { pinned: true, opened: 2000 } }, null), "");
ck("PS drive: pinned-store dropouts (off the recents " +
   "list) break by recorded open time, newest first",
   tie2.map((r) => r.name).join(",") === "bbb,aaa");
const tie3 = P.psRank(P.psCandidates([],
  { "/o/zed": { pinned: true },
    "/o/abc": { pinned: true } }, null), "");
ck("PS drive: full ties break by name",
   tie3.map((r) => r.name).join(",") === "abc,zed");

/* ---------- (b) recency ---------- */
const t1 = P.psTouch(["/a", "/b", "/c"], {}, "/c", 5000);
ck("PS drive: a switch bumps the project to the top " +
   "of the empty-query list and stamps its open time",
   t1.recents.join(",") === "/c,/a,/b" &&
   t1.meta["/c"].opened === 5000 &&
   t1.meta["/c"].missing === false &&
   P.psRank(P.psCandidates(t1.recents, t1.meta, "/c"),
     "")[0].label === "/c");
ck("PS drive: the empty-query list is pins first, " +
   "then recency",
   P.psRank(P.psCandidates(["/a", "/b", "/c"],
     { "/c": { pinned: true } }, null), "")
     .map((r) => r.label).join(",") === "/c,/a,/b");

/* ---------- (c) pins ---------- */
const pinnedMeta = JSON.parse(JSON.stringify(
  P.psSetPinned({}, "/b", true)));
const candsC = P.psCandidates(["/a"], pinnedMeta, "/a");
ck("PS drive: a pin persists across a store reload " +
   "and a pinned project off the recents list is " +
   "still a candidate",
   candsC.some((c) => c.label === "/b" && c.pinned) &&
   candsC.find((c) => c.label === "/b").recentIdx === -1);
ck("PS drive: at equal match a pin sorts above an " +
   "unpinned, more recent project",
   P.psRank(P.psCandidates(["/a/beta"],
     { "/b/betamax": { pinned: true, opened: 10 } },
     null), "bet")
     .map((r) => r.label).join(",") ===
     "/b/betamax,/a/beta");

/* ---------- (d) missing ---------- */
const missMeta = P.psMarkMissing({}, "/gone");
ck("PS drive: a failed open's missing mark lands on " +
   "the candidate, and the next successful switch " +
   "(psTouch) clears it",
   P.psCandidates(["/gone"], missMeta, null)
     .find((c) => c.label === "/gone").missing ===
       true &&
   P.psTouch([], missMeta, "/gone", 9000)
     .meta["/gone"].missing === false);

/* ---------- store hygiene ---------- */
ck("PS drive: psRemove takes the project out of both " +
   "stores; psRelTime formats only real stamps",
   (() => {
     const r = P.psRemove(["/a", "/b"],
       { "/b": { pinned: true } }, "/b");
     return r.recents.join(",") === "/a" &&
       !("/b" in r.meta) &&
       P.psRelTime(null, 100000) === "" &&
       P.psRelTime(100000 - 30000, 100000) ===
         "just now" &&
       P.psRelTime(100000 - 300000, 100000) ===
         "5m ago" &&
       P.psRelTime(100000 - 10800000, 100000) ===
         "3h ago" &&
       P.psRelTime(100000 - 172800000, 100000) ===
         "2d ago";
   })());

console.log("PROJSWITCH (v3.66): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
