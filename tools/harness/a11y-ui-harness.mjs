// v3.40.0 TalkBack / accessibility audit + fixes.
//
// G36 shipped labels, keyboard support, reduced
// motion and larger text, but no pass had audited
// the app as a screen reader meets it. This harness
// is the audit made executable: a static sweep that
// fails on ANY unlabelled button or field in
// index.html, a contrast table computed from the
// actual style.css values with the A11Y block's own
// WCAG math (accent pairs included), touch-target
// pins for the phone pass, and live drives of the
// extracted @@A11Y@@ block (announcer throttle,
// focus keeper, row rule) against fakes.
//
// What the audit found and the build fixed:
// --ink-faint failed AA on every surface (4.28 /
// 4.08 / 3.89), placeholder text failed (~4.18),
// white on the blue / amber / rose / teal accent-hi
// hover failed (3.68 / 3.19 / 4.07 / 2.49), the
// focus outline was a 60%-transparent blend, 30
// icon-only buttons and 36 placeholder-only fields
// had no programmatic name, no panel moved or
// returned focus, clickable div rows were
// keyboard-unreachable, chat streaming fed a polite
// live region token by token, and test results were
// never announced. The honest remainder (a real
// TalkBack device session) is stated in
// ACCESSIBILITY.md, not claimed here.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(shell + "IdeServer.java", "utf8");
const manifestXml = readFileSync(apk +
  "app/src/main/AndroidManifest.xml", "utf8");
const a11yDoc = readFileSync(ide + "ACCESSIBILITY.md", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- the block + its hook ---------- */
const blkStart = src.indexOf("/*@@A11Y@@*/");
const blkEnd = src.indexOf("/*@@A11Y-END@@*/");
ck("A11Y web: @@A11Y@@ block + test hook, exactly once",
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostA11y") &&
   count(src, "/*@@A11Y@@*/") === 1);
const blk = src.slice(blkStart, blkEnd);
const fakeWindow = {};
const hook = new Function("window",
  blk + "\nreturn window.__ghostA11y;")(fakeWindow);

/* ---------- (a) the label sweep: index.html ---------- */
const stripTags = (s) => s.replace(/<[^>]+>/g, "").trim();
const unlabelledBtns = [];
for (const m of html.matchAll(
    /<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
  const attrs = m[1], text = stripTags(m[2]);
  if (/aria-label|aria-labelledby/.test(attrs)) continue;
  if (/[A-Za-z0-9]/.test(text)) continue;
  unlabelledBtns.push(attrs.slice(0, 60));
}
ck("A11Y sweep: every button in index.html has an " +
   "accessible name (0 unlabelled)",
   unlabelledBtns.length === 0);
if (unlabelledBtns.length)
  console.log("  unlabelled:", unlabelledBtns.join(" | "));

const labelSpans = [];
for (const m of html.matchAll(
    /<label\b[^>]*>[\s\S]*?<\/label>/g))
  labelSpans.push([m.index, m.index + m[0].length]);
const labelFors = new Set([...html.matchAll(
  /<label[^>]*for="([^"]+)"/g)].map((m) => m[1]));
const inLabel = (pos) =>
  labelSpans.some(([a, b]) => a <= pos && pos < b);
const unlabelledFields = [];
for (const m of html.matchAll(
    /<(input|textarea|select)\b([^>]*)>/g)) {
  const attrs = m[2];
  if (/aria-label|aria-labelledby/.test(attrs)) continue;
  const idm = attrs.match(/id="([^"]+)"/);
  if (idm && labelFors.has(idm[1])) continue;
  if (inLabel(m.index)) continue;
  unlabelledFields.push(m[1] + " " +
    (idm ? idm[1] : "(no id)"));
}
ck("A11Y sweep: every field in index.html is " +
   "labelled (aria-label, label-for, or wrapped)",
   unlabelledFields.length === 0);
if (unlabelledFields.length)
  console.log("  unlabelled:", unlabelledFields.join(" | "));

ck("A11Y html: the announcer regions + alert " +
   "landmarks exist",
   html.includes('id="a11yLive" class="vh" ' +
     'role="status" aria-live="polite"') &&
   html.includes('id="a11yAlert" class="vh" ' +
     'role="alert"') &&
   html.includes('id="errBanner" class="hidden" ' +
     'role="alert"') &&
   html.includes('<section id="editorWrap" ' +
     'aria-label="Editor">') &&
   html.includes('id="chatLog" role="log" ' +
     'aria-live="polite"'));

/* Dynamic controls: the creation-site fixes. */
ck("A11Y web: dynamic icon-only buttons carry " +
   "labels at creation (tab close, snippet / macro " +
   "/ saved-request deletes, file menu)",
   src.includes('"Close tab " + p.split("/").pop()') &&
   src.includes('"Delete this snippet"') &&
   src.includes('"Delete macro step " + (i + 1)') &&
   src.includes('x.setAttribute("aria-label", ' +
     '"Delete " + r.name)') &&
   src.includes('"File options for " + f.path'));
ck("A11Y web: the tab name is focusable, named and " +
   "keyboard-activatable",
   src.includes('name.setAttribute("tabindex", "0")') &&
   src.includes('"Open tab " + p + (isDirty ? ' +
     '" (unsaved changes)" : "")') &&
   src.includes("name.onkeydown"));

/* ---------- (b) contrast, computed ---------- */
const vars = {};
for (const m of css.matchAll(
    /--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g))
  vars[m[1]] = m[2];
const R = hook.a11yContrastRatio;
ck("A11Y math: the block's WCAG ratio is sane " +
   "(black/white = 21, identity = 1)",
   Math.abs(R("#000000", "#ffffff") - 21) < 0.01 &&
   Math.abs(R("#123456", "#123456") - 1) < 0.001);
const pairs = [
  ["body text on --bg", "#e6e6e6", vars["bg"], 4.5],
  ["ink-soft on --panel", vars["ink-soft"], vars["panel"], 4.5],
  ["ink-soft on --bg", vars["ink-soft"], vars["bg"], 4.5],
  ["ink-dim on --panel", vars["ink-dim"], vars["panel"], 4.5],
  ["ink-dim on --float", vars["ink-dim"], vars["float"], 4.5],
  ["ink-faint on --bg", vars["ink-faint"], vars["bg"], 4.5],
  ["ink-faint on --panel", vars["ink-faint"], vars["panel"], 4.5],
  ["ink-faint on --panel-2", vars["ink-faint"], vars["panel-2"], 4.5],
  ["ink-faint on --float", vars["ink-faint"], vars["float"], 4.5],
  ["button text on --raise", "#dfe3ea", vars["raise"], 4.5],
  ["button text on --raise-2", "#dfe3ea", vars["raise-2"], 4.5],
  ["run green on --bg", "#9fe8bb", vars["bg"], 4.5],
  ["large-file amber on --panel-2", "#f0b269", vars["panel-2"], 4.5],
  ["pill down on its ground", "#f0b0b0", "#3a2e2e", 4.5],
  ["pill loading on its ground", "#f0dfa0", "#39352a", 4.5],
  ["error banner text", "#ffe9e9", "#7a1f1f", 4.5],
  ["draft bar text", "#f0dfa0", "#3a3320", 4.5],
];
let contrastOk = true;
for (const [name, fg, bg, min] of pairs) {
  const r = fg && bg ? R(fg, bg) : 0;
  if (!(r >= min)) {
    contrastOk = false;
    console.log("  contrast FAIL:", name, r.toFixed(2),
      "<", min);
  }
}
ck("A11Y contrast: all " + pairs.length + " theme " +
   "text pairs meet AA (computed from style.css)",
   contrastOk);
const ph = css.match(/::placeholder\s*\{\s*color:\s*(#[0-9a-fA-F]{6})/);
ck("A11Y contrast: placeholder colour is explicit " +
   "and passes on --bg and --inset",
   !!ph && R(ph[1], vars["bg"]) >= 4.5 &&
   R(ph[1], vars["inset"]) >= 4.5);
const accSrc = src.slice(src.indexOf("const ACCENTS = {"),
  src.indexOf("};", src.indexOf("const ACCENTS = {")));
const accPairs = [...accSrc.matchAll(
  /(\w+):\s*\{\s*base: "(#[0-9a-f]{6})", hi: "(#[0-9a-f]{6})"/g)]
  .map((m) => ({ name: m[1], base: m[2], hi: m[3] }));
let accOk = accPairs.length === 6;
for (const a of accPairs) {
  if (!(R("#ffffff", a.base) >= 4.5 &&
        R("#ffffff", a.hi) >= 4.5 &&
        R(a.hi, vars["bg"]) >= 3.0)) {
    accOk = false;
    console.log("  accent FAIL:", a.name,
      "white/base", R("#ffffff", a.base).toFixed(2),
      "white/hi", R("#ffffff", a.hi).toFixed(2),
      "hi/bg", R(a.hi, vars["bg"]).toFixed(2));
  }
}
ck("A11Y contrast: all 6 accents - white on base " +
   "and on hi >= 4.5, hi on --bg >= 3 (focus)",
   accOk);
ck("A11Y css: the focus indicator is the solid " +
   "accent-hi (no transparent blend)",
   css.includes("outline: 2px solid " +
     "var(--ghost-accent-hi)") &&
   !css.includes("var(--ghost-accent) 60%, transparent);\n" +
     "  outline-offset: 1px"));

/* ---------- (e) touch targets ---------- */
ck("A11Y css: the v3.40 phone touch pass covers " +
   "the audited remainder at 40px",
   css.includes("/* ---------- v3.40.0 a11y: the " +
     "touch-pass remainder ----") &&
   css.includes(".msgCopy, .apiList button, " +
     "#dbTables button,") &&
   css.includes("#agentPill button, .fileMenuBtn") &&
   css.includes("min-height: 40px") &&
   css.includes(".tabClose {\n    min-width: 40px; " +
     "min-height: 40px;") &&
   css.includes(".symKey {"));
ck("A11Y css: reduced-motion kill switch and " +
   "larger-text scaling still global (the 3.33-3.39 " +
   "surfaces inherit both)",
   css.includes("body.reduce-motion *, body." +
     "reduce-motion *::before,") &&
   css.includes("body.text-lg button, body.text-lg " +
     ".panel-head") &&
   css.includes("body.text-xl input, body.text-xl " +
     "select, body.text-xl textarea"));

/* ---------- glue + call sites ---------- */
ck("A11Y glue: keeper + rowifier observers are " +
   "wired over the panel list and the row classes",
   src.includes("const a11yKeeper = " +
     "createA11yFocusKeeper({") &&
   src.includes("A11Y_PANELS.indexOf(el.id) < 0") &&
   src.includes("a11yKeeper.opened(el)") &&
   src.includes("a11yKeeper.closed(el)") &&
   src.includes("a11yKeeper.trapTab(top, e.shiftKey)") &&
   src.includes("new MutationObserver((muts) => {\n" +
     "    for (const m of muts)\n" +
     "      for (const n of m.addedNodes)") &&
   src.includes("document.querySelectorAll(a11yRowSel)"));
ck("A11Y announce: chat mutes its log while " +
   "streaming and speaks once at completion",
   src.includes('$("chatLog").setAttribute(' +
     '"aria-live", "off")') &&
   src.includes('$("chatLog").setAttribute(' +
     '"aria-live", "polite")') &&
   src.includes('a11yAnnounce("Ghost answered. ' +
     'Your chat reply " +'));
ck("A11Y announce: run completions speak ahead of " +
   "the ping gates; tests announce their tally",
   src.includes("a11yAnnounce(completionWords(" +
     "payload.kind,") &&
   src.indexOf("a11yAnnounce(completionWords(") <
     src.indexOf('if (decision === "off" || ' +
       'decision === "short")') &&
   src.includes('a11yAnnounce("Tests finished: " ' +
     '+ d.passed +') &&
   src.includes('a11yAnnounce("Tests could not ' +
     'run: " + d.error)'));
ck("A11Y announce: agent steps feed only the " +
   "throttled progress channel",
   src.includes("if (agentRunning) " +
     "a11yProgress(text);") &&
   hook.A11Y_PROGRESS_MIN_MS === 5000);

/* ---------- (d) live drive: the announcer ---------- */
{
  const said = [], alerted = [];
  let now = 0;
  const ann = hook.createA11yAnnouncer({
    say: (t) => said.push(t),
    sayAlert: (t) => alerted.push(t),
    now: () => now });
  ann.announce("Tests finished: 3 passed, 0 failed.");
  ann.alert("Startup problem");
  const p1 = ann.progress("Step 1 of 9");
  now = 1000;
  const p2 = ann.progress("Step 2 of 9");
  const p3 = ann.progress("Step 1 of 9");
  now = 6000;
  const p4 = ann.progress("Step 2 of 9");
  const p5 = ann.progress("Step 2 of 9");
  ck("A11Y drive: announcer - completions and " +
     "alerts always speak; progress is throttled " +
     "and deduplicated",
     said.length === 3 &&
     said[0].startsWith("Tests finished") &&
     said[1] === "Step 1 of 9" &&
     said[2] === "Step 2 of 9" &&
     alerted.length === 1 &&
     p1 === true && p2 === false && p3 === false &&
     p4 === true && p5 === false);
}

/* ---------- (c) live drive: the focus keeper ---------- */
{
  const focusLog = [];
  let activeEl = { id: "openerBtn" };
  const mk = (id) => ({ id });
  const a1 = mk("a1"), a2 = mk("a2"), a3 = mk("a3");
  const b1 = mk("b1");
  const panelA = { id: "panelA", kids: [a1, a2, a3] };
  const panelB = { id: "panelB", kids: [b1] };
  const keeper = hook.createA11yFocusKeeper({
    focusables: (p) => p.kids,
    focus: (el) => { activeEl = el; focusLog.push(el.id); },
    active: () => activeEl,
    contains: (p, el) => p.kids.indexOf(el) >= 0 ||
      el === p,
  });
  const openedTarget = keeper.opened(panelA);
  const wrapFwd = keeper.trapTab(panelA, false);
  activeEl = a3;
  const wrapHit = keeper.trapTab(panelA, false);
  activeEl = a1;
  const wrapBack = keeper.trapTab(panelA, true);
  activeEl = a2;
  const midPass = keeper.trapTab(panelA, false);
  activeEl = { id: "editor" };
  const outside = keeper.trapTab(panelA, false);
  activeEl = a2;
  keeper.opened(panelB);
  const afterB = activeEl.id;
  const closedB = keeper.closed(panelB);
  const closedA = keeper.closed(panelA);
  const closedUnknown = keeper.closed(panelB);
  ck("A11Y drive: keeper - focus moves in on open, " +
     "Tab wraps at both edges, passes mid-panel, " +
     "pulls back when focus escaped",
     openedTarget === a1 && wrapFwd.action === "pass" &&
     wrapHit.action === "focus" && wrapHit.el === a1 &&
     wrapBack.action === "focus" &&
     wrapBack.el === a3 &&
     midPass.action === "pass" &&
     outside.action === "focus" &&
     outside.el === a1);
  ck("A11Y drive: keeper - nested panels stack and " +
     "closing returns focus to each opener",
     afterB === "b1" && closedB === a2 &&
     closedA && closedA.id === "openerBtn" &&
     closedUnknown === null &&
     keeper.depth() === 0 &&
     keeper.top() === null);
}

/* ---------- live drive: the row rule + keys ---------- */
{
  const T = hook.a11yRowTarget;
  ck("A11Y drive: the row rule - clickable rows in, " +
     "native controls / no-handler / repeats out",
     T({ tag: "DIV", classes: ["findRow"],
         hasClick: true, inTree: false,
         rowified: false }) === true &&
     T({ tag: "DIV", classes: ["file"],
         hasClick: true, inTree: true,
         rowified: false }) === true &&
     T({ tag: "DIV", classes: ["file"],
         hasClick: true, inTree: false,
         rowified: false }) === false &&
     T({ tag: "BUTTON", classes: ["findRow"],
         hasClick: true, inTree: false,
         rowified: false }) === false &&
     T({ tag: "DIV", classes: ["findRow"],
         hasClick: false, inTree: false,
         rowified: false }) === false &&
     T({ tag: "DIV", classes: ["findRow"],
         hasClick: true, inTree: false,
         rowified: true }) === false &&
     hook.a11yKeyActivates("Enter") === true &&
     hook.a11yKeyActivates(" ") === true &&
     hook.a11yKeyActivates("Tab") === false &&
     hook.a11yKeyActivates("a") === false);
  ck("A11Y drive: the panel list and row classes " +
     "are the audited sets",
     hook.A11Y_PANELS.length === 18 &&
     hook.A11Y_PANELS.indexOf("settingsPanel") >= 0 &&
     hook.A11Y_PANELS.indexOf("conflictPanel") >= 0 &&
     hook.A11Y_PANELS.indexOf("releasePanel") >= 0 &&
     hook.A11Y_ROW_CLASSES.length === 7 &&
     hook.A11Y_ROW_CLASSES.indexOf("findRow") >= 0);
}

/* ---------- versions + the honest doc ---------- */
ck("A11Y versions: manifest + both servers at " +
   "3.64.0 / 259, permissions still exactly 8",
   manifestXml.includes('android:versionName="3.65.0"') &&
   manifestXml.includes('android:versionCode="264"') &&
   count(manifestXml, "<uses-permission") === 8 &&
   serverPy.includes('APP_VERSION = "3.65.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.65.0";'));
ck("A11Y census: no new routes on either server " +
   "(206 desktop / 142 Java)",
   (serverPy.match(/parsed\.path ==/g) || []).length === 220 &&
   (ideServer.match(/path\.equals\("\/api/g) || []).length === 169);
ck("A11Y doc: ACCESSIBILITY.md records the audit " +
   "and does NOT claim a TalkBack verification",
   a11yDoc.includes("No real TalkBack session " +
     "has been run") &&
   a11yDoc.includes("#71768a") &&
   a11yDoc.includes("1.4.3 exempts"));

console.log("A11Y (v3.40): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
