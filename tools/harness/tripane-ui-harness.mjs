// v3.44.0 Foldable / tablet tri-pane layout.
//
// Static pins over the web sources + live drives of
// the extracted @@TRIPANE@@ block. The honesty rules
// are the feature: tri-pane engages only at 1100px
// and above, the phone layout below it is pinned
// byte-for-byte (rule literals + the max-width:900px
// block count), collapse returns exactly the pane's
// width to the editor in the plan math, resizer keys
// follow the separator rule with the G33 clamps, and
// the foldable posture reports only what the UA
// exposes - both branches driven, absence tolerated.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
const manifestXml = readFileSync(
  apk + "app/src/main/AndroidManifest.xml", "utf8");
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

/* ---------- the pure block ---------- */
const blkStart = src.indexOf("/*@@TRIPANE@@*/");
const blkEnd = src.indexOf("/*@@TRIPANE-END@@*/");
ck("TRIPANE web: @@TRIPANE@@ block + test hook, exactly once",
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostTriPane") &&
   count(src, "/*@@TRIPANE@@*/") === 1);
const blk = src.slice(blkStart, blkEnd);
const api = new Function("window",
  blk + "; return window.__ghostTriPane;")({});
const { TRIPANE_MIN_WIDTH, TP_PANE_MIN, TP_PANE_MAX,
  tpModeFor, tpOrientationClass, tpDockMode,
  tpClampWidth, tpNormalizeState, tpEffWidth, tpPlan,
  tpResizeKey, tpPosture, createTriPane } = api;
ck("TRIPANE drive: block loads and exports the full api",
   TRIPANE_MIN_WIDTH === 1100 && TP_PANE_MIN === 150 &&
   TP_PANE_MAX === 560 &&
   typeof tpPlan === "function" &&
   typeof createTriPane === "function" &&
   typeof tpPosture === "function");

/* ---------- (a) breakpoint math ---------- */
ck("TRIPANE modes: phone / wide / tripane boundaries",
   tpModeFor(320) === "phone" &&
   tpModeFor(900) === "phone" &&
   tpModeFor(901) === "wide" &&
   tpModeFor(1099) === "wide" &&
   tpModeFor(1100) === "tripane" &&
   tpModeFor(1920) === "tripane");
const st0 = tpNormalizeState(null);
const below = tpPlan(st0, "land", 1099, 800, "dock", false);
const at = tpPlan(st0, "land", 1100, 800, "dock", false);
ck("TRIPANE plan: below the breakpoint no tripane; at it, docked markers + default widths",
   below.tripane === false && below.mode === "wide" &&
   at.tripane === true && at.dock === "dock" &&
   at.treeOff === false && at.chatOff === false &&
   at.filesW === null && at.chatW === null &&
   at.ariaFiles === 210 && at.ariaChat === 360 &&
   at.editorW === 1100 - 210 - 360 - 42);
ck("TRIPANE html: resizers are focusable separators with the G33 clamp range",
   html.includes('id="dragFiles" class="dragHandle"') &&
   html.includes('id="dragChat" class="dragHandle"') &&
   count(html, 'role="separator"') === 2 &&
   count(html, 'aria-orientation="vertical"') === 2 &&
   count(html, 'aria-valuemin="150"') === 2 &&
   count(html, 'aria-valuemax="560"') === 2 &&
   count(html, 'tabindex="0" role="separator"') === 2);
ck("TRIPANE css: docked chat is in flow; only the overlay floats",
   css.includes("body.tripane.chat-overlay #chat {") &&
   css.includes("position: fixed; top: 64px; right: 12px;") &&
   !css.includes("body.tripane #chat {\n    position: fixed"));

/* ---------- (b) collapse returns space ---------- */
const stB = tpNormalizeState({ land:
  { files: 240, chat: 380, treeOff: false, chatOff: false } });
const pFull = tpPlan(stB, "land", 1400, 900, "dock", false);
const stT = tpNormalizeState({ land:
  { files: 240, chat: 380, treeOff: true, chatOff: false } });
const pTree = tpPlan(stT, "land", 1400, 900, "dock", false);
const stC = tpNormalizeState({ land:
  { files: 240, chat: 380, treeOff: false, chatOff: true } });
const pChat = tpPlan(stC, "land", 1400, 900, "dock", false);
const stBoth = tpNormalizeState({ land:
  { files: 240, chat: 380, treeOff: true, chatOff: true } });
const pBoth = tpPlan(stBoth, "land", 1400, 900, "dock", false);
ck("TRIPANE plan: collapse returns exactly the pane's width to the editor",
   pFull.editorW === 1400 - 240 - 380 - 42 &&
   pTree.editorW - pFull.editorW === 240 &&
   pChat.editorW - pFull.editorW === 380 &&
   pBoth.editorW === 1400 - 42);
ck("TRIPANE plan: overlay chat occupies no row width and applies no inline width",
   (() => { const p = tpPlan(stB, "land", 1400, 900,
     "overlay", false);
     return p.dock === "overlay" && p.chatW === null &&
       p.editorW === 1400 - 240 - 42; })());
ck("TRIPANE css: collapsed panes and their handles leave the row; rails appear",
   css.includes("body.tripane.tree-off #files,") &&
   css.includes("body.tripane.tree-off #dragFiles { display: none; }") &&
   css.includes("body.tripane.chat-off #chat,") &&
   css.includes("body.tripane.chat-off #dragChat { display: none; }") &&
   css.includes("body.tripane.tree-off #treeRail {") &&
   css.includes("body.tripane.chat-off #chatRail {") &&
   css.includes("body.tripane.chat-overlay #dragChat { display: none; }"));

/* ---------- (c) per-orientation persistence ---------- */
ck("TRIPANE state: junk in, defaults out; widths clamped to the G33 range",
   tpNormalizeState("not json").land.files === null &&
   tpNormalizeState({ land: { files: 9999 } }).land.files === 560 &&
   tpNormalizeState({ land: { files: 5 } }).land.files === 150 &&
   tpNormalizeState({ land: { files: "x" } }).land.files === null &&
   tpNormalizeState({ port: { treeOff: 1 } }).port.treeOff === false &&
   tpClampWidth("nope") === null &&
   tpEffWidth("chat", tpNormPaneSafe()) === 360);
function tpNormPaneSafe() {
  return tpNormalizeState(null).land;
}
let stored = JSON.stringify({ land:
  { files: 240, chat: 380, treeOff: false, chatOff: false },
  port: { files: 200, chat: 300, treeOff: true, chatOff: false } });
const fakeEnv = {
  read: () => stored,
  write: (s) => { stored = s; },
  dock: () => "dock",
  postureEnv: () => ({ mq: () => null, posture: undefined }),
};
const ctrl = createTriPane(fakeEnv);
const planLand = ctrl.plan(1600, 900);
const planPort = ctrl.plan(1200, 1600);
ck("TRIPANE controller: orientation class picks its own pane state",
   planLand.oclass === "land" && planLand.filesW === 240 &&
   planLand.chatW === 380 && planLand.treeOff === false &&
   planPort.oclass === "port" && planPort.filesW === 200 &&
   planPort.treeOff === true &&
   tpOrientationClass(1200, 1600) === "port" &&
   tpOrientationClass(1600, 900) === "land");
ck("TRIPANE controller: resize + toggle persist per class, the other class untouched",
   (() => {
     ctrl.plan(1600, 900);
     if (ctrl.resizeTo("files", 300) !== 300) return false;
     if (ctrl.togglePane("chat").chatOff !== true) return false;
     const saved = JSON.parse(stored);
     if (saved.land.files !== 300 ||
         saved.land.chatOff !== true) return false;
     if (saved.port.files !== 200 ||
         saved.port.treeOff !== true) return false;
     ctrl.plan(1200, 1600);
     return ctrl.state().port.files === 200 &&
       ctrl.state().land.files === 300;
   })());

/* ---------- (d) resizer keyboard control ---------- */
ck("TRIPANE keys: separator rule, steps, shift, Home/End, clamps, non-keys refused",
   tpResizeKey("files", "ArrowRight", false, 210) === 220 &&
   tpResizeKey("files", "ArrowLeft", false, 210) === 200 &&
   tpResizeKey("chat", "ArrowLeft", false, 360) === 370 &&
   tpResizeKey("chat", "ArrowRight", false, 360) === 350 &&
   tpResizeKey("files", "ArrowRight", true, 210) === 250 &&
   tpResizeKey("chat", "ArrowLeft", true, 360) === 400 &&
   tpResizeKey("files", "Home", false, 400) === 150 &&
   tpResizeKey("chat", "End", false, 200) === 560 &&
   tpResizeKey("files", "ArrowLeft", false, 150) === 150 &&
   tpResizeKey("chat", "ArrowRight", false, 150) === 150 &&
   tpResizeKey("files", "ArrowUp", false, 210) === null &&
   tpResizeKey("files", "a", false, 210) === null &&
   tpResizeKey("chat", "Tab", false, 360) === null);
ck("TRIPANE controller: keyResize starts from the effective width and persists",
   (() => {
     const c2 = createTriPane(fakeEnv);
     c2.plan(1600, 900);
     const before = JSON.parse(stored).land.chat;
     const w = c2.keyResize("chat", "ArrowLeft", false);
     return w === before + 10 &&
       JSON.parse(stored).land.chat === before + 10 &&
       c2.keyResize("chat", "Enter", false) === null;
   })());
ck("TRIPANE glue: handles listen for keys in both modes; Ctrl+B / Ctrl+J route to collapse in tri-pane",
   src.includes('addEventListener("keydown"') &&
   src.includes("tpCtrl.keyResize(which, e.key,") &&
   src.includes("tpResizeKey(which, e.key, e.shiftKey,") &&
   src.includes('tpCtrl.togglePane("files")') &&
   src.includes('tpCtrl.togglePane("chat")') &&
   src.includes('$("viewFiles").click()') &&
   src.includes('$("viewChat").click()'));

/* ---------- (e) phone regression pins ---------- */
ck("TRIPANE css: the nine max-width:900px blocks are all still there, none added",
   count(css, "@media (max-width: 900px)") === 9);
ck("TRIPANE css: phone drawer / sheet / full-width rules byte-identical literals",
   css.includes("transform: translateX(-106%);") &&
   css.includes("body.drawer-open #files { transform: none; }") &&
   css.includes("body.sheet-full #chat { height: 86vh; }") &&
   css.includes("#chat {\n    width: auto !important; max-width: 100%;") &&
   css.includes("  .dragHandle { display: none; }") &&
   css.includes("body.chat-min #chat { height: auto; }"));
const tpSection = css.slice(
  css.indexOf("/* ---------- v3.44.0: tri-pane"));
ck("TRIPANE css: every tripane rule lives in the appended v3.44 section",
   tpSection.length > 500 &&
   css.indexOf("body.tripane") >=
     css.indexOf("/* ---------- v3.44.0: tri-pane") &&
   count(css, "body.tripane") ===
     count(tpSection, "body.tripane"));
ck("TRIPANE css: the v3.44 section touches no editor, split, mega or phone rules",
   !tpSection.includes("#editorRow") &&
   !tpSection.includes("#splitCol") &&
   !tpSection.includes("#megaPane") &&
   !tpSection.includes(".cm-editor") &&
   !tpSection.includes("max-width: 900px"));
ck("TRIPANE glue: the tripane class is added only from a tripane plan",
   count(src, 'classList.add("tripane")') === 1 &&
   src.indexOf('classList.add("tripane")') >
     src.indexOf("if (!p.tripane)") &&
   src.includes('b.classList.remove("tripane", "tree-off",'));
ck("TRIPANE html: phone furniture untouched (view bar, sheet grip, chat toggle)",
   html.includes('id="viewBar"') &&
   html.includes('id="sheetGrip"') &&
   html.includes('id="chatToggle"') &&
   html.includes('id="treeCollapseBtn"') &&
   html.includes('id="chatCollapseBtn"') &&
   html.includes('id="treeRail"') &&
   html.includes('id="chatRail"'));

/* ---------- (f) viewport segments ---------- */
ck("TRIPANE posture: no signals -> no hinge claim, absence tolerated",
   (() => { const p = tpPosture(
     { mq: () => null, posture: undefined });
     return p.available === false && p.segH === 0 &&
       p.segV === 0 && p.source === "none"; })() &&
   (() => { const p = tpPosture(
     { mq: () => { throw new Error("x"); } });
     return p.available === false && p.source === "none"; })() &&
   tpPosture(null).source === "none");
ck("TRIPANE posture: reported segments and posture are believed, exactly",
   (() => { const p = tpPosture({ mq: (q) =>
     q.includes("horizontal") ? true : false,
     posture: undefined });
     return p.segH === 2 && p.segV === 0 &&
       p.available === true && p.source === "segments"; })() &&
   (() => { const p = tpPosture({ mq: () => false,
     posture: "folded" });
     return p.folded === true && p.segH === 0 &&
       p.source === "posture"; })());
ck("TRIPANE plan: two horizontal segments hand the tree width to CSS (filesW null, occupies 0)",
   (() => { const p = tpPlan(stB, "land", 1400, 900,
     "dock", true);
     return p.hingeH === true && p.filesW === null &&
       p.editorW === 1400 - 380 - 42; })());
ck("TRIPANE css: the segment rule exists, env()-based, behind its own media query",
   css.includes("(horizontal-viewport-segments: 2)") &&
   css.includes("env(viewport-segment-width 0 0, 210px)") &&
   tpSection.includes("(horizontal-viewport-segments: 2)") &&
   src.includes('navigator.devicePosture'));

/* ---------- settings + focus cycle + neighbours ---------- */
ck("TRIPANE settings: chatDock defaults to dock, select offers dock + overlay",
   src.includes('chatDock: "dock"') &&
   html.includes('id="setChatDock"') &&
   html.includes('<option value="dock">Docked pane</option>') &&
   html.includes('<option value="overlay">Floating overlay</option>') &&
   src.includes('$("setChatDock").onchange') &&
   tpDockMode("overlay") === "overlay" &&
   tpDockMode("junk") === "dock" &&
   tpDockMode(undefined) === "dock");
ck("TRIPANE focus: F6 still cycles editor -> chat -> terminal; v3.30 compact chrome and v3.43 DeX guard untouched",
   src.includes('$("chatText").focus()') &&
   count(css, "@media (max-height: 500px)") === 1 &&
   src.includes("physKbdSeen") &&
   src.includes("uxKbdScrollAction"));
ck("TRIPANE glue: paneDrag routes persistence + aria through the tri-pane hooks",
   src.includes("tpDragMoved(side, w);") &&
   src.includes("tpDragEnded(side);") &&
   src.includes("ghostide-panes") &&
   src.includes("tpLegacyWidths()"));

/* ---------- version train ---------- */
ck("TRIPANE train: versions on 3.62.0 / 259, permissions still exactly 8",
   manifestXml.includes('android:versionName="3.62.0"') &&
   manifestXml.includes('android:versionCode="261"') &&
   serverPy.includes('APP_VERSION = "3.62.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.62.0";') &&
   count(manifestXml, "uses-permission") === 8);

console.log("TRIPANE (v3.44): " + passed + " passed, " +
  failed + " failed");
process.exit(failed ? 1 : 0);
