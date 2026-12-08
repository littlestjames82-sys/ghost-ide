// v3.30.0 Android UX pass (keyboard / landscape / touch).
//
// Static pins: the UXPASS pure block exists with its
// test hook; both editors install EditorView.scrollMargins
// from uxScrollMarginsFor; the visualViewport resize
// wiring exists, decides through uxKeyboardOpened, is
// phone-guarded, and its two keep-visible helpers call
// the real scroll paths (editor dispatch with
// scrollIntoView: true, composer scrollIntoView). CSS
// pins: the compact-chrome block is keyed to max-height
// only and slims header / tab bar / status bar; the
// split orientation already adapts (row by default,
// column at max-width 900px) and now carries per-pane
// minimums; the touch pass covers the measured
// stragglers (banner buttons, status-bar buttons,
// split-head buttons) inside the phone width block
// only; the desktop base rules are untouched.
//
// Live pins: the UXPASS block is extracted from main.js
// and driven directly - the phone breakpoint is the
// codebase's 900px, a visualViewport height drop of
// >= 80px counts as the keyboard opening (small drops
// and growth do not), scroll margins exist only at
// phone widths, and a simulated keyboard sequence fires
// the opened decision exactly once.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const root = home + "/workspace/ghost-ide/";
const src = readFileSync(root + "web/src/main.js", "utf8");
const app = readFileSync(root + "web/app.js", "utf8");
const css = readFileSync(root + "web/style.css", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => (s.match(new RegExp(
  sub.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length;

/* ---------- static pins: JS ---------- */
ck("UX src: block markers and the pure test hook",
   src.includes("/*@@UXPASS@@*/") &&
   src.includes("/*@@UXPASS-END@@*/") &&
   src.includes("window.__ghostUxPass"));
ck("UX src: constants are the codebase breakpoint " +
   "and the keyboard drop floor",
   src.includes("const UX_PHONE_MAX_WIDTH = 900;") &&
   src.includes("const UX_KEYBOARD_MIN_DROP = 80;"));
ck("UX src: both editors install scrollMargins from " +
   "the pure helper",
   count(src, "EditorView.scrollMargins.of(() =>") === 2 &&
   count(src, "uxScrollMarginsFor(window.innerWidth)") === 2);
ck("UX src: visualViewport resize wiring exists and " +
   "decides through the pure block",
   src.includes("window.visualViewport.addEventListener(") &&
   src.includes('"resize", uxOnViewportResize') &&
   src.includes("function uxOnViewportResize()") &&
   /* v3.43.0: the decision now routes through
      uxKbdScrollAction (KBDMOUSE), which wraps
      uxKeyboardOpened with the hardware-keyboard
      guard - the pure-block decision rule stands. */
   src.includes("uxKbdScrollAction(") &&
   src.includes("uxViewportPrevH, h, physKbdSeen);"));
const wiring = src.split("function uxOnViewportResize()")[1] || "";
ck("UX src: wiring is phone-guarded (desktop widths " +
   "return before any scrolling)",
   wiring.includes("if (!uxIsPhoneWidth(window.innerWidth)) return;") &&
   wiring.includes("uxKeepCursorVisible();") &&
   wiring.includes("uxKeepComposerVisible();"));
const cursorFn = src.split("function uxKeepCursorVisible()")[1] || "";
ck("UX src: cursor helper dispatches the selection " +
   "head with scrollIntoView: true",
   cursorFn.includes("view.dispatch({") &&
   cursorFn.includes("scrollIntoView: true") &&
   cursorFn.includes("view.state.selection.main.head"));
const composerFn = src.split("function uxKeepComposerVisible()")[1] || "";
ck("UX src: composer helper scrolls the focused " +
   "chat textarea into view",
   composerFn.includes('document.activeElement !== ta') &&
   composerFn.includes('ta.scrollIntoView({ block: "nearest" })'));

/* ---------- static pins: CSS ---------- */
const compactAt = css.indexOf("@media (max-height: 500px)");
const compact = compactAt >= 0 ? css.slice(compactAt) : "";
ck("UX css: compact-chrome block is keyed to " +
   "max-height 500px and slims the chrome",
   compactAt >= 0 &&
   compact.includes("header { padding: 3px 10px; gap: 8px; }") &&
   compact.includes("header .tag { display: none; }") &&
   compact.includes("#statusBar { padding: 1px 12px;") &&
   compact.includes(".tab { padding: 2px 8px; }"));
ck("UX css: desktop base chrome is unchanged (the " +
   "slim header padding exists only in the compact block)",
   css.includes("gap: 16px; padding: 8px 14px;") &&
   css.indexOf("header { padding: 3px 10px") > compactAt);
ck("UX css: split orientation already adapts - row " +
   "by default, stacked at phone widths",
   css.includes("#editorRow { flex: 1; display: flex; min-height: 0; }") &&
   css.includes("#editorRow { flex-direction: column; }"));
ck("UX css: split panes carry usable minimums " +
   "(stacked min-height, wide min-width)",
   css.includes("#editor, #splitCol { min-height: 140px; }") &&
   css.includes("#editor, #splitCol { min-width: 180px; }") &&
   css.slice(css.indexOf("#editor, #splitCol { min-width: 180px; }") - 40,
             css.indexOf("#editor, #splitCol { min-width: 180px; }"))
     .includes("@media (min-width: 901px)"));
const bannerBtnAt = css.indexOf("#updateBanner button, #trustBanner button,");
const mediaBefore = bannerBtnAt >= 0
  ? css.slice(css.lastIndexOf("@media", bannerBtnAt), bannerBtnAt) : "";
ck("UX css: banner, status-bar and split-head buttons " +
   "join the 40px touch pass inside the phone block only",
   bannerBtnAt >= 0 &&
   mediaBefore.includes("(max-width: 900px)") &&
   css.includes("#statusBar button, .split-head button {") &&
   css.includes(".split-head button {\n    min-width: 40px;"));
ck("UX css: pre-existing touch minimums still stand " +
   "(symbol keys, tab close)",
   css.includes(".symKey {") && css.includes("height: 40px;") &&
   css.includes(".tabClose {\n    min-width: 40px; min-height: 40px;"));
ck("UX bundle: built app.js carries the pass and the " +
   "innerHTML census stays 101",
   app.includes("__ghostUxPass") &&
   app.includes("visualViewport") &&
   app.includes("uxScrollMarginsFor") &&
   (src.match(/innerHTML/g) || []).length === 101 &&
   (app.match(/innerHTML/g) || []).length === 101);

/* ---------- live block ---------- */
const block = src.split("/*@@UXPASS@@*/")[1]
  .split("/*@@UXPASS-END@@*/")[0];
const fakeWindow = {};
const api = new Function("window",
  block + "; return { UX_PHONE_MAX_WIDTH, " +
  "UX_KEYBOARD_MIN_DROP, uxIsPhoneWidth, uxKeyboardDrop, " +
  "uxKeyboardOpened, uxScrollMarginsFor };")(fakeWindow);
const { UX_PHONE_MAX_WIDTH, UX_KEYBOARD_MIN_DROP,
  uxIsPhoneWidth, uxKeyboardDrop, uxKeyboardOpened,
  uxScrollMarginsFor } = api;

ck("UX live: constants exported are 900 and 80, and " +
   "the test hook carries the same functions",
   UX_PHONE_MAX_WIDTH === 900 && UX_KEYBOARD_MIN_DROP === 80 &&
   fakeWindow.__ghostUxPass &&
   fakeWindow.__ghostUxPass.uxIsPhoneWidth === uxIsPhoneWidth &&
   fakeWindow.__ghostUxPass.uxScrollMarginsFor === uxScrollMarginsFor);
ck("UX live: phone width boundary - 900 is phone, " +
   "901 is not, non-numbers are not",
   uxIsPhoneWidth(390) && uxIsPhoneWidth(900) &&
   !uxIsPhoneWidth(901) && !uxIsPhoneWidth(1440) &&
   !uxIsPhoneWidth("900") && !uxIsPhoneWidth(undefined));
ck("UX live: keyboard drop math - a 320px drop opens, " +
   "40px of chrome noise and any growth do not",
   uxKeyboardDrop(700, 380) === 320 &&
   uxKeyboardOpened(700, 380) &&
   uxKeyboardDrop(700, 660) === 40 && !uxKeyboardOpened(700, 660) &&
   uxKeyboardDrop(700, 720) === 0 && !uxKeyboardOpened(700, 720) &&
   !uxKeyboardOpened(null, 300) && !uxKeyboardOpened(700, null));
ck("UX live: scroll margins exist only at phone " +
   "widths, with the 88px bottom margin",
   JSON.stringify(uxScrollMarginsFor(390)) ===
     JSON.stringify({ bottom: 88, top: 16 }) &&
   uxScrollMarginsFor(900) !== null &&
   uxScrollMarginsFor(901) === null &&
   uxScrollMarginsFor(1440) === null);

/* Simulated keyboard sequence through the same
   decision the wiring uses: heights wander (URL bar),
   plunge (keyboard), jitter, then recover (dismiss).
   The opened decision must fire exactly once, at the
   plunge. */
let prev = null, fires = 0, fireAt = -1;
[760, 740, 420, 430, 425, 760].forEach((h, i) => {
  if (uxKeyboardOpened(prev, h)) { fires++; fireAt = i; }
  prev = h;
});
ck("UX live: a simulated keyboard sequence fires " +
   "the opened decision exactly once, at the plunge",
   fires === 1 && fireAt === 2);

console.log("UXPASS (v3.30): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
