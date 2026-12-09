// v3.72.0 Phone gestures.
//
// Static pins over the web sources plus a live drive
// of the extracted @@GESTURES@@ pure block (config
// rules + the touch-sequence state machine) with
// synthetic touch event sequences.
//
// What shipped: a document-level multi-finger tap
// detector for the editor. Two-finger tap = Undo,
// three-finger tap = Redo by default; both are
// remappable in Settings (undo / redo / save /
// tree / chat / palette) and the whole set can be
// turned off. The audit it hangs on: the web layer
// had NO touch listeners at all (only pointerdown
// for grips, rows and handles), and CodeMirror
// claims single-finger touch for scroll/selection
// but never multi-finger taps - so the detector
// only reads touches and consumes exactly one
// event: the touchend that completes a recognised
// tap. Eligibility is decided once, when a
// sequence opens: enabled + touch device + an
// editor focused + no selection active + no
// overlay panel open. The late-finger rule is
// pinned: a finger landing after the window while
// a sequence is open poisons it (neither action
// fires) - a sloppy three-finger tap must never
// fire the two-finger action.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const src = readFileSync(ide + "web/src/main.js",
  "utf8");
const html = readFileSync(ide + "web/index.html",
  "utf8");
const css = readFileSync(ide + "web/style.css",
  "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- extraction ---------- */
const blkStart = src.indexOf("/*@@GESTURES@@*/");
const blkEnd = src.indexOf("/*@@GESTURES-END@@*/");
const block = src.slice(blkStart,
  src.indexOf("\n", blkEnd) + 1);
const window = {};
new Function("window", block)(window);
const G = window.__ghostGestures;
ck("GS block extracts and exports the pure API",
  !!G && typeof G.gsCreateDetector === "function" &&
  typeof G.gsConfig === "function" &&
  typeof G.gsActionFor === "function" &&
  typeof G.gsFirstFireText === "function");
ck("GS constants are the stated semantics " +
   "(250 ms window, 24 px move budget, " +
   "500 ms max hold)",
  G.GS_WINDOW_MS === 250 && G.GS_MOVE_PX === 24 &&
  G.GS_MAX_HOLD_MS === 500);
ck("GS block is pure (no DOM, no storage, " +
   "no network calls inside it)",
  !/document\.|localStorage|fetch\(|postJson\(/
    .test(block));

const glueStart = src.indexOf(
  "/* v3.72.0 gestures glue");
const glueEnd = src.indexOf(
  "/*@@GESTURES-GLUE-END@@*/");
const glue = src.slice(glueStart, glueEnd);
ck("GS glue segment present",
  glueStart > 0 && glueEnd > glueStart);

/* ---------- config rules ---------- */
ck("GS config: defaults are on / undo / redo",
  (() => { const c = G.gsConfig({});
    return c.enabled === true && c.two === "undo" &&
      c.three === "redo"; })());
ck("GS config: stored values honoured, junk " +
   "falls back per-gesture",
  (() => { const c = G.gsConfig(
      { gestures: false, gestureTwo: "save",
        gestureThree: "bogus" });
    return c.enabled === false && c.two === "save" &&
      c.three === "redo"; })());
ck("GS action set is exactly the six remappable " +
   "actions",
  JSON.stringify(G.GS_ACTIONS) === JSON.stringify(
    ["undo", "redo", "save", "tree", "chat",
     "palette"]));
ck("GS action-for: 2 -> two, 3 -> three, " +
   "anything else -> null",
  G.gsActionFor(G.gsConfig({}), 2) === "undo" &&
  G.gsActionFor(G.gsConfig({}), 3) === "redo" &&
  G.gsActionFor(G.gsConfig({}), 1) === null &&
  G.gsActionFor(G.gsConfig({}), 4) === null &&
  G.gsActionFor(null, 2) === null);
ck("GS first-fire text names the action, both " +
   "mappings, and the Settings path",
  (() => { const t = G.gsFirstFireText(
      G.gsConfig({}), "undo");
    return t.indexOf("Undo") === 0 &&
      t.includes("two-finger tap: Undo") &&
      t.includes("three-finger tap: Redo") &&
      t.includes("Settings -> PHONE -> Gestures " +
        "can change or turn these off."); })());

/* ---------- detector drives ---------- */
const CTX = { enabled: true, touchCapable: true,
  focused: "main", selectionActive: false,
  overlayOpen: false };
const S = (id, x, y, t, target) =>
  ({ type: "start", id, x, y, t,
     target: target || "main" });
const M = (id, x, y, t) =>
  ({ type: "move", id, x, y, t });
const E = (id, t) => ({ type: "end", id, t });
const C = (id, t) => ({ type: "cancel", id, t });
function drive(events, ctx) {
  const d = G.gsCreateDetector();
  const fires = [];
  let consumes = 0;
  for (const ev of events) {
    const out = d.handle(ev,
      ev.type === "start" ? (ctx || CTX) : null);
    if (out.fire) fires.push(out.fire);
    if (out.consume) consumes++;
  }
  return { fires, consumes };
}

/* (a) clean taps fire exactly once */
let r = drive([S(1, 100, 100, 0), S(2, 160, 100, 60),
  E(1, 180), E(2, 210)]);
ck("GS (a) two-finger tap fires undo-side " +
   "exactly once, on main, consuming one event",
  r.fires.length === 1 && r.fires[0].fingers === 2 &&
  r.fires[0].view === "main" && r.consumes === 1);
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  S(3, 220, 100, 100), E(2, 200), E(1, 220),
  E(3, 240)]);
ck("GS (a) three-finger tap fires the three-side " +
   "exactly once",
  r.fires.length === 1 && r.fires[0].fingers === 3 &&
  r.consumes === 1);
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 40),
  M(1, 108, 104, 90), M(2, 152, 96, 95),
  E(1, 200), E(2, 220)]);
ck("GS (a) small in-budget movement still fires",
  r.fires.length === 1 && r.fires[0].fingers === 2);

/* (b) shapes that must never fire */
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  M(1, 100, 220, 120), E(1, 200), E(2, 210)]);
ck("GS (b) a finger sliding past the move " +
   "budget (scroll shape) never fires",
  r.fires.length === 0 && r.consumes === 0);
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 300),
  E(1, 360), E(2, 380)]);
ck("GS (b) fingers landing past the window " +
   "apart never fire",
  r.fires.length === 0 && r.consumes === 0);
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  S(3, 220, 100, 400), E(1, 450), E(2, 460),
  E(3, 470)]);
ck("GS (b) a late third finger poisons the " +
   "sequence: NEITHER action fires",
  r.fires.length === 0 && r.consumes === 0);
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  E(1, 150), E(2, 170),
  S(3, 220, 100, 400), E(3, 480)]);
ck("GS (b) a finger landing after the tap " +
   "closed is a new sequence (the tap fired, " +
   "the lone finger does nothing)",
  r.fires.length === 1 && r.fires[0].fingers === 2);
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  E(1, 600), E(2, 620)]);
ck("GS (b) a press held past the max hold " +
   "never fires",
  r.fires.length === 0 && r.consumes === 0);
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  S(3, 220, 100, 90), S(4, 280, 100, 120),
  E(1, 200), E(2, 210), E(3, 220), E(4, 230)]);
ck("GS (b) four fingers never fire",
  r.fires.length === 0 && r.consumes === 0);
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  C(2, 120), E(1, 180)]);
ck("GS (b) a cancelled touch kills the sequence",
  r.fires.length === 0 && r.consumes === 0);

/* (c) focus routing */
r = drive([S(1, 100, 100, 0, "split"),
  S(2, 160, 100, 50, "split"), E(1, 180),
  E(2, 200)],
  { ...CTX, focused: "split" });
ck("GS (c) split focused: the tap fires for " +
   "the split editor",
  r.fires.length === 1 &&
  r.fires[0].view === "split");
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  E(1, 180), E(2, 200)],
  { ...CTX, focused: null });
ck("GS (c) no editor focused: nothing fires",
  r.fires.length === 0 && r.consumes === 0);
r = drive([S(1, 100, 100, 0, "split"),
  S(2, 160, 100, 50, "split"), E(1, 180),
  E(2, 200)], CTX);
ck("GS (c) touches on the OTHER editor than " +
   "the focused one never fire",
  r.fires.length === 0);
r = drive([S(1, 100, 100, 0),
  S(2, 160, 100, 50, "other"), E(1, 180),
  E(2, 200)], CTX);
ck("GS (c) a finger landing off the editor " +
   "kills the sequence",
  r.fires.length === 0);

/* (d) config gates the machine via ctx */
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  E(1, 180), E(2, 200)],
  { ...CTX, enabled: false });
ck("GS (d) gestures disabled: nothing fires",
  r.fires.length === 0 && r.consumes === 0);
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  E(1, 180), E(2, 200)],
  { ...CTX, touchCapable: false });
ck("GS (d) a non-touch device: nothing fires",
  r.fires.length === 0 && r.consumes === 0);
ck("GS (d) remapping resolves through config: " +
   "two-finger set to save fires 'save', not undo",
  G.gsActionFor(G.gsConfig(
    { gestureTwo: "save" }), 2) === "save" &&
  G.gsActionFor(G.gsConfig(
    { gestureTwo: "save" }), 3) === "redo" &&
  glue.includes('settings.gestureTwo') &&
  glue.includes('settings.gestureThree') &&
  glue.includes("gsActionFor(gsConfig(settings)") &&
  count(glue, "saveFile();") >= 1 &&
  glue.includes("KBD_ACTIONS.filesToggle()") &&
  glue.includes("KBD_ACTIONS.chatToggle()") &&
  glue.includes('openQuick("command")'));

/* (e) + (f) honest states in ctx and glue */
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  E(1, 180), E(2, 200)],
  { ...CTX, selectionActive: true });
ck("GS (e/f) a selection active at open (long-" +
   "press selection): nothing fires",
  r.fires.length === 0 && r.consumes === 0);
r = drive([S(1, 100, 100, 0), S(2, 160, 100, 50),
  E(1, 180), E(2, 200)],
  { ...CTX, overlayOpen: true });
ck("GS (f) an overlay panel open at open: " +
   "nothing fires",
  r.fires.length === 0 && r.consumes === 0);
ck("GS (e) glue labels empty history honestly " +
   "via the real CM depth fields",
  glue.includes("undoDepth(v.state) > 0") &&
  glue.includes("redoDepth(v.state) > 0") &&
  glue.includes('"Nothing to undo"') &&
  glue.includes('"Nothing to redo"') &&
  src.includes("undoDepth,\n  redoDepth,"));

/* (g) single-finger traffic passes through */
r = drive([S(1, 100, 100, 0), M(1, 100, 300, 100),
  M(1, 100, 500, 200), E(1, 300)]);
ck("GS (g) a single-finger scroll fires " +
   "nothing and consumes nothing",
  r.fires.length === 0 && r.consumes === 0);
r = drive([S(1, 100, 100, 0), E(1, 120)]);
ck("GS (g) a plain single tap fires nothing " +
   "and consumes nothing",
  r.fires.length === 0 && r.consumes === 0);
ck("GS (g) glue preventDefaults ONLY on the " +
   "detector's consume mark, and the move " +
   "listener is passive",
  count(glue, "e.preventDefault()") === 1 &&
  glue.includes("if (out.consume) " +
    "e.preventDefault();") &&
  glue.includes('addEventListener("touchmove"') &&
  glue.includes("{ passive: true }") &&
  glue.includes('addEventListener("touchstart"') &&
  glue.includes('addEventListener("touchend"') &&
  glue.includes('addEventListener("touchcancel"'));

/* ---------- glue + shell pins ---------- */
ck("GS glue routes undo/redo to the focused " +
   "view only (view / splitView by name)",
  glue.includes('if (view && view.hasFocus) ' +
    'return "main";') &&
  glue.includes("splitView.hasFocus") &&
  glue.includes("undo(v)") &&
  glue.includes("redo(v)"));
ck("GS glue samples selection + overlay state " +
   "at sequence open",
  glue.includes("v.state.selection.ranges") &&
  glue.includes("OVERLAY_PANEL_IDS") &&
  glue.includes('type === "start" ? ' +
    "gsSampleCtx() : null"));
ck("GS first-fire explanation fires once ever " +
   "(seen key written before the chip shows)",
  glue.includes("GS_SEEN_KEY") &&
  glue.includes("localStorage.setItem(" +
    "GS_SEEN_KEY, \"1\")") &&
  glue.includes("gsFirstFireText(gsConfig(" +
    "settings), action)"));
ck("GS feedback is the pill chip, shown with " +
   "the action's label",
  html.includes('id="gestureChip"') &&
  css.includes("#gestureChip") &&
  glue.includes("gsShowChip(") &&
  glue.includes("chip.textContent = text;"));
ck("GS settings live in the PHONE section " +
   "with the touch-only explanation, and the " +
   "section hides on non-touch devices",
  html.includes('id="gestureSettings"') &&
  html.includes('id="setGestures"') &&
  html.includes('id="setGestureTwo"') &&
  html.includes('id="setGestureThree"') &&
  html.includes("never trigger with a mouse") &&
  glue.includes('if (sec && !gsTouchCapable())'));
ck("GS settings persist through the house " +
   "settings store",
  src.includes("gestures: true, " +
    "gestureTwo: \"undo\"") &&
  src.includes("gestureThree: \"redo\"") &&
  glue.includes("settings.gestures = " +
    "e.target.checked;") &&
  count(glue, "saveSettings();") >= 3);
ck("GS no new innerHTML (census discipline) " +
   "and no server surface touched",
  !glue.includes("innerHTML") &&
  count(src, ".innerHTML") <= 101);

console.log("gestures harness: " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
