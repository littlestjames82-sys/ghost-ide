// v3.43.0 External keyboard + mouse / DeX pass.
//
// Static pins over the web sources + live drives of
// the extracted @@KBDMOUSE@@ block. The honesty rules
// are the feature: the shortcuts panel must be
// generated from the same KEYMAP table the dispatcher
// consumes, every dispatch entry must resolve to a
// real action, every editor/legacy entry must name
// the exact code literal that implements it, hover
// rules must live behind the fine-pointer media
// query only, and the v3.30 soft-keyboard heuristic
// must stay quiet once a hardware keyboard is in use.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
const pkg = readFileSync(ide + "package.json", "utf8");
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
const blkStart = src.indexOf("/*@@KBDMOUSE@@*/");
const blkEnd = src.indexOf("/*@@KBDMOUSE-END@@*/");
ck("KBDMOUSE web: @@KBDMOUSE@@ block + test hook, exactly once",
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostKbdMouse") &&
   count(src, "/*@@KBDMOUSE@@*/") === 1);
const blk = src.slice(blkStart, blkEnd);
const api = new Function("window", "uxKeyboardOpened",
  blk + "; return window.__ghostKbdMouse;")(
    {}, (a, b) => Math.max(0, (a || 0) - (b || 0)) >= 80);
const { KEYMAP, kbdMatch, kbdEventFacts, kbdTargetKind,
  kbdEntryApplies, kbdCloseTabAllowed, uxKbdScrollAction,
  ctxMenuModel, ctxMenuPos, keysRows } = api;
ck("KBDMOUSE drive: block loads and exports the full api",
   !!KEYMAP && typeof kbdMatch === "function" &&
   typeof ctxMenuModel === "function" &&
   typeof uxKbdScrollAction === "function");

/* ---------- (a) one table, real handlers ---------- */
ck("KBDMOUSE table: every entry is fully formed",
   KEYMAP.length >= 36 &&
   KEYMAP.every((e) => e.id && e.keys && e.what) &&
   new Set(KEYMAP.map((e) => e.id)).size === KEYMAP.length);
const actStart = src.indexOf("const KBD_ACTIONS = {");
const actEnd = src.indexOf("kbdNotePhysKey", actStart);
const actionsSrc = src.slice(actStart, actEnd);
const dispatchEntries = KEYMAP.filter((e) => e.match);
ck("KBDMOUSE table: every dispatch entry resolves to a real action",
   dispatchEntries.length >= 16 &&
   dispatchEntries.every((e) => e.action &&
     actionsSrc.includes(e.action + "(")));
ck("KBDMOUSE table: every editor/legacy entry names its implementing literal, present in the source",
   KEYMAP.filter((e) => e.code && e.via !== "codemirror")
     .every((e) => src.includes(e.code)));
ck("KBDMOUSE table: codemirror entries ride on basicSetup from the codemirror package",
   KEYMAP.filter((e) => e.via === "codemirror")
     .every((e) => e.code === "basicSetup") &&
   src.includes('import { basicSetup } from "codemirror";') &&
   pkg.includes('"codemirror"'));
ck("KBDMOUSE panel: keysRows() is the table, 1:1",
   keysRows().length === KEYMAP.length &&
   keysRows().every((r, i) => r.keys === KEYMAP[i].keys &&
     r.what === KEYMAP[i].what));
ck("KBDMOUSE panel: the HTML table is generated, not hardcoded",
   html.includes('id="keysRows"') &&
   !html.includes("<td>Ctrl/⌘ K</td>") &&
   !html.includes("<td>Ctrl/⌘ Shift P</td>") &&
   src.includes("function renderKeysPanel()") &&
   src.includes("renderKeysPanel();") &&
   src.includes("for (const r of keysRows())"));
ck("KBDMOUSE panel: the physical-keyboard note ships in the panel",
   html.includes("Physical keyboard:") &&
   html.includes("press F6 to move focus out") &&
   html.includes("Right-click works too"));

/* ---------- (b) key-event drives ---------- */
const byId = (id) => KEYMAP.find((e) => e.id === id);
const ev = (key, o) => kbdEventFacts(Object.assign(
  { key, ctrlKey: false, metaKey: false, shiftKey: false,
    altKey: false }, o || {}));
ck("KBD drive: F5 runs, Shift+F5 is tests (and not run)",
   kbdMatch(byId("runFile").match, ev("F5")) &&
   !kbdMatch(byId("runFile").match, ev("F5", { shiftKey: true })) &&
   kbdMatch(byId("runTests").match, ev("F5", { shiftKey: true })));
ck("KBD drive: Ctrl+Shift+F finds in project (either mod, shifted char)",
   kbdMatch(byId("findProject").match,
     ev("F", { ctrlKey: true, shiftKey: true })) &&
   kbdMatch(byId("findProject").match,
     ev("F", { metaKey: true, shiftKey: true })) &&
   !kbdMatch(byId("findProject").match,
     ev("f", { ctrlKey: true })));
ck("KBD drive: Ctrl+backtick terminal, Ctrl+B files, Ctrl+Shift+G git, Ctrl+J chat",
   kbdMatch(byId("terminalToggle").match, ev("`", { ctrlKey: true })) &&
   kbdMatch(byId("filesToggle").match, ev("b", { ctrlKey: true })) &&
   kbdMatch(byId("gitToggle").match,
     ev("G", { ctrlKey: true, shiftKey: true })) &&
   kbdMatch(byId("chatToggle").match, ev("j", { ctrlKey: true })));
ck("KBD drive: Shift+Alt+F formats; a stray Ctrl breaks it",
   kbdMatch(byId("formatDoc").match,
     ev("F", { shiftKey: true, altKey: true })) &&
   !kbdMatch(byId("formatDoc").match,
     ev("F", { shiftKey: true, altKey: true, ctrlKey: true })));
ck("KBD drive: Ctrl+Tab / Ctrl+Shift+Tab are distinct tab steps",
   kbdMatch(byId("nextTab").match, ev("Tab", { ctrlKey: true })) &&
   !kbdMatch(byId("nextTab").match,
     ev("Tab", { ctrlKey: true, shiftKey: true })) &&
   kbdMatch(byId("prevTab").match,
     ev("Tab", { ctrlKey: true, shiftKey: true })) &&
   kbdMatch(byId("nextTabPg").match,
     ev("PageDown", { ctrlKey: true })) &&
   kbdMatch(byId("prevTabPg").match,
     ev("PageUp", { metaKey: true })));
ck("KBD drive: Ctrl+1..9 is tab-by-index; Ctrl+0 is not",
   kbdMatch(byId("tabByIndex").match, ev("3", { ctrlKey: true })) &&
   kbdMatch(byId("tabByIndex").match, ev("9", { metaKey: true })) &&
   !kbdMatch(byId("tabByIndex").match, ev("0", { ctrlKey: true })) &&
   !kbdMatch(byId("tabByIndex").match, ev("3", {})));
ck("KBD drive: plain Tab matches NO dispatch entry (the editor owns it)",
   dispatchEntries.every((e) => !kbdMatch(e.match, ev("Tab")) &&
     !kbdMatch(e.match, ev("Tab", { shiftKey: true }))));
ck("KBD drive: target kinds and the editable guard",
   kbdTargetKind({ inEditor: true, editable: true }) === "editor" &&
   kbdTargetKind({ inEditor: false, editable: true }) === "editable" &&
   kbdTargetKind({}) === "plain" &&
   !kbdEntryApplies(byId("closeTab"), "editable") &&
   kbdEntryApplies(byId("closeTab"), "editor") &&
   kbdEntryApplies(byId("nextTab"), "editable") &&
   kbdCloseTabAllowed("editor") && kbdCloseTabAllowed("plain") &&
   !kbdCloseTabAllowed("editable"));
ck("KBD glue: dispatcher consumes KEYMAP and guards defaultPrevented",
   src.includes("for (const en of KEYMAP)") &&
   src.includes("kbdEntryApplies(en, kind)") &&
   src.includes("kbdMatch(en.match, kbdEventFacts(e))") &&
   src.includes("if (e.defaultPrevented) return;") &&
   src.includes("KBD_ACTIONS[en.action]"));

/* ---------- Tab in both editors ---------- */
ck("KBD editors: indentWithTab is installed in BOTH panes (split was the bug)",
   count(src, "keymap.of([indentWithTab])") === 2 &&
   src.includes("the split pane never had indentWithTab"));

/* ---------- (c) context menus ---------- */
ck("CTX drive: tab menu is exactly close / others / all",
   JSON.stringify(ctxMenuModel("tab").map((i) => i.id)) ===
   JSON.stringify(["close", "closeOthers", "closeAll"]));
ck("CTX drive: editor menu gates cut/copy on a selection, keeps AI actions",
   (() => { const m = ctxMenuModel("editor", { hasSel: false });
     const cut = m.find((i) => i.id === "cut");
     const paste = m.find((i) => i.id === "paste");
     return cut.disabled === true && !paste.disabled &&
       m.some((i) => i.id === "aiExplain") &&
       m.some((i) => i.id === "inlineAi") &&
       m.some((i) => i.sep); })() &&
   ctxMenuModel("editor", { hasSel: true })
     .find((i) => i.id === "cut").disabled === false &&
   ctxMenuModel("nope").length === 0);
ck("CTX drive: menu position clamps inside the window",
   (() => { const p = ctxMenuPos(5, 5, 170, 200, 400, 800);
     const q = ctxMenuPos(390, 790, 170, 200, 400, 800);
     return p.left === 8 && p.top === 8 &&
       q.left === 400 - 170 - 8 && q.top === 800 - 200 - 8; })());
ck("CTX glue: tree rows right-click into the existing file menu",
   src.includes("el.oncontextmenu = (e) => {") &&
   src.includes("showFileMenu(f, e);"));
ck("CTX glue: tabs and both editors open #ctxMenu",
   src.includes('openCtxMenu("tab", { path: p }, e.clientX, e.clientY)') &&
   src.includes("attachEditorCtxMenu(view);") &&
   src.includes("attachEditorCtxMenu(splitView);") &&
   html.includes('id="ctxMenu"'));
ck("CTX glue: focus returns to the opener; Esc and outside click close",
   src.includes("ctxReturnFocus = document.activeElement;") &&
   src.includes('if (e.key === "Escape") closeCtxMenu();') &&
   src.includes("!m.contains(e.target)) closeCtxMenu();"));
ck("CTX glue: the file menu gains Duplicate for its target",
   html.includes('id="menuDuplicate"') &&
   src.includes('$("menuDuplicate").onclick') &&
   src.includes("copyName(menuTarget.path)"));

/* ---------- (d) hover gating ---------- */
const cssLines = css.split("\n");
const mediaAt = cssLines.findIndex(
  (l) => l.includes("@media (hover: hover) and (pointer: fine)"));
ck("HOVER css: the fine-pointer media query exists exactly once",
   mediaAt >= 0 &&
   count(css, "@media (hover: hover) and (pointer: fine)") === 1);
ck("HOVER css: every :hover rule lives inside the media block",
   cssLines.every((l, i) => !/:hover/.test(l) ||
     !/\{/.test(l) || i > mediaAt));
ck("HOVER css: :active touch feedback stays ungated",
   cssLines.findIndex((l) =>
     l.includes(".dragHandle:active")) >= 0 &&
   cssLines.findIndex((l) =>
     l.includes(".dragHandle:active")) < mediaAt);

/* ---------- wheel: nothing swallows it ---------- */
ck("WHEEL: no wheel listener exists anywhere in the web layer (native scrolling is the mechanism)",
   !src.includes('addEventListener("wheel"') &&
   count(src, "wheel") === 0);

/* ---------- (e) the soft-keyboard guard ---------- */
ck("UX guard drive: a viewport drop scrolls only with no hardware keyboard",
   uxKbdScrollAction(1000, 800, false) === true &&
   uxKbdScrollAction(1000, 800, true) === false &&
   uxKbdScrollAction(1000, 990, false) === false &&
   uxKbdScrollAction(null, 800, false) === false);
ck("UX guard glue: the v3.30 handler consults physKbdSeen, declared before it",
   src.includes("uxKbdScrollAction(") &&
   src.includes("uxViewportPrevH, h, physKbdSeen);") &&
   src.indexOf("let physKbdSeen = false;") >= 0 &&
   src.indexOf("let physKbdSeen = false;") <
     src.indexOf("function uxOnViewportResize()") &&
   src.includes("function kbdNotePhysKey(e)"));

/* ---------- version train ---------- */
ck("KBDMOUSE version: 3.52.0 / 251 across manifest + servers, permissions still exactly 8",
   manifestXml.includes('android:versionName="3.52.0"') &&
   manifestXml.includes('android:versionCode="251"') &&
   count(manifestXml, "<uses-permission") === 8 &&
   serverPy.includes('APP_VERSION = "3.52.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.52.0";'));

console.log("KBDMOUSE (v3.43): " + passed + " passed, " +
  failed + " failed");
if (failed) process.exit(1);
