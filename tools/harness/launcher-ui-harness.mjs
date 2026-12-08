// v3.37.0 Home-screen shortcuts + widget.
//
// Static pins over the Android shell and web sources,
// plus a live drive of the extracted @@LAUNCHER@@
// block with faked bridge/server/DOM seams. (The
// @@SHORTCUTS@@ markers were already taken - by the
// R13 keyboard-shortcuts pack, whose harness is
// shortcuts-ui-harness.mjs; this feature's block is
// @@LAUNCHER@@ and this harness is launcher-*.):
//
// Shell: the manifest declares the static-shortcut
// meta-data on MainActivity and the widget receiver
// (unexported, APPWIDGET_UPDATE, provider meta-data);
// res/xml/shortcuts.xml carries the one static
// shortcut (New file); the widget info/layout/bg
// resources exist with the framework-honoured 30 min
// period; GhostShortcuts publishes up to 4 dynamic
// project shortcuts from the web layer's recents (API
// 25+ guarded, no permission anywhere); the widget
// provider reads only state the app already keeps
// (GhostShortcuts' prefs + Models' own records);
// MainActivity notes shortcut intents in onCreate and
// onNewIntent (extras consumed) and exposes the
// one-shot takeShortcutTarget + updateLauncherState
// bridge pair.
//
// Web: the block reports recents + current workspace
// to the shell on switch and after boot; a target is
// applied only after boot AND session restore finish
// (the restore IIFE sets __ghostRestoreDone in a
// finally); an already-open workspace is a note, a
// successful switch is a note, a refused switch is a
// SOFT fail - note, prune the recent so the shortcut
// disappears, re-report - never an alert; New file
// clicks the real button. switchWorkspace gained a
// quiet flag for exactly this and still alerts for
// interactive callers.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const res = apk + "app/src/main/res/";
const mainActivity = readFileSync(shell +
  "MainActivity.java", "utf8");
const ghostShortcuts = readFileSync(shell +
  "GhostShortcuts.java", "utf8");
const widgetProvider = readFileSync(shell +
  "GhostWidgetProvider.java", "utf8");
const ideServer = readFileSync(shell +
  "IdeServer.java", "utf8");
const manifestXml = readFileSync(apk +
  "app/src/main/AndroidManifest.xml", "utf8");
const shortcutsXml = readFileSync(res +
  "xml/shortcuts.xml", "utf8");
const widgetInfo = readFileSync(res +
  "xml/widget_ghost_info.xml", "utf8");
const widgetLayout = readFileSync(res +
  "layout/widget_ghost.xml", "utf8");
const widgetBg = readFileSync(res +
  "drawable/widget_bg.xml", "utf8");
const stringsXml = readFileSync(res +
  "values/strings.xml", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const src = readFileSync(ide + "web/src/main.js", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- manifest + resources ---------- */
ck("LAUNCHER manifest: 3.37.0 / versionCode 236",
   manifestXml.includes('android:versionName="3.37.0"') &&
   manifestXml.includes('android:versionCode="236"'));
ck("LAUNCHER manifest: MainActivity carries the " +
   "app-shortcuts meta-data",
   manifestXml.includes(
     'android:name="android.app.shortcuts"') &&
   manifestXml.includes(
     'android:resource="@xml/shortcuts"'));
ck("LAUNCHER manifest: widget receiver declared, " +
   "unexported, with the provider meta-data",
   manifestXml.includes('android:name=".GhostWidgetProvider"') &&
   manifestXml.includes('android:exported="false"') &&
   manifestXml.includes(
     "android.appwidget.action.APPWIDGET_UPDATE") &&
   manifestXml.includes(
     'android:name="android.appwidget.provider"') &&
   manifestXml.includes(
     'android:resource="@xml/widget_ghost_info"'));
ck("LAUNCHER manifest: permissions still exactly 8 " +
   "(shortcuts + widget need none)",
   count(manifestXml, "<uses-permission") === 8);
ck("LAUNCHER xml: one static shortcut, New file, " +
   "explicit MainActivity intent",
   count(shortcutsXml, "android:shortcutId=") === 1 &&
   shortcutsXml.includes('android:shortcutId="new_file"') &&
   shortcutsXml.includes(
     'android:action="com.ghostide.app.action.NEW_FILE"') &&
   shortcutsXml.includes(
     'android:targetClass="com.ghostide.app.MainActivity"') &&
   shortcutsXml.includes(
     "@string/shortcut_new_file_short"));
ck("LAUNCHER strings: shortcut + widget strings " +
   "present",
   stringsXml.includes(
     '<string name="shortcut_new_file_short">New file</string>') &&
   stringsXml.includes('<string name="widget_name">') &&
   stringsXml.includes('<string name="widget_description">'));
ck("WIDGET info: 30 min framework period, widget " +
   "layout, home-screen category",
   widgetInfo.includes(
     'android:updatePeriodMillis="1800000"') &&
   widgetInfo.includes(
     'android:initialLayout="@layout/widget_ghost"') &&
   widgetInfo.includes(
     'android:widgetCategory="home_screen"'));
ck("WIDGET layout: root + project/detail/model ids " +
   "on the bg drawable",
   widgetLayout.includes('android:id="@+id/widget_root"') &&
   widgetLayout.includes('android:id="@+id/widget_project"') &&
   widgetLayout.includes('android:id="@+id/widget_detail"') &&
   widgetLayout.includes('android:id="@+id/widget_model"') &&
   widgetLayout.includes(
     'android:background="@drawable/widget_bg"'));
ck("WIDGET bg: dark fill + green hairline shape",
   widgetBg.includes('<solid android:color="#17181C" />') &&
   widgetBg.includes('android:color="#2C6E49"'));

/* ---------- native code ---------- */
ck("LAUNCHER native: GhostShortcuts publishes up " +
   "to 4 dynamic shortcuts via setDynamicShortcuts, " +
   "API 25+ guarded",
   ghostShortcuts.includes("MAX_DYNAMIC = 4") &&
   ghostShortcuts.includes("setDynamicShortcuts") &&
   ghostShortcuts.includes(
     "Build.VERSION.SDK_INT < 25") &&
   ghostShortcuts.includes(
     '"com.ghostide.app.action.OPEN_WORKSPACE"'));
ck("LAUNCHER native: shortcut intents are explicit " +
   "MainActivity intents carrying the workspace extra",
   ghostShortcuts.includes("new Intent(ctx,") &&
   ghostShortcuts.includes("MainActivity.class);") &&
   ghostShortcuts.includes(
     "intent.putExtra(EXTRA_WORKSPACE, path)") &&
   ghostShortcuts.includes(
     '"ghostide.shortcut.workspace"'));
ck("WIDGET native: provider is framework-only " +
   "AppWidgetProvider + RemoteViews, state from " +
   "GhostShortcuts prefs and Models only",
   widgetProvider.includes(
     "extends AppWidgetProvider") &&
   widgetProvider.includes("RemoteViews") &&
   widgetProvider.includes(
     "GhostShortcuts.KEY_WIDGET_PROJECT_NAME") &&
   widgetProvider.includes("Models.selected(ctx)") &&
   widgetProvider.includes("Models.ready(ctx, v)") &&
   widgetProvider.includes("Models.part(ctx, v)") &&
   !widgetProvider.includes("androidx"));
ck("WIDGET native: tap opens MainActivity, into " +
   "the project when a path is stored",
   widgetProvider.includes(
     "GhostShortcuts.ACTION_OPEN_WORKSPACE") &&
   widgetProvider.includes(
     "PendingIntent.FLAG_IMMUTABLE") &&
   widgetProvider.includes(
     "setOnClickPendingIntent(R.id.widget_root, pi)"));
ck("LAUNCHER shell: MainActivity notes shortcut " +
   "intents in onCreate AND onNewIntent, extras " +
   "consumed, widget refreshed",
   count(mainActivity, "noteShortcutIntent(") >= 3 &&
   mainActivity.includes(
     "intent.removeExtra(GhostShortcuts.EXTRA_WORKSPACE)") &&
   mainActivity.includes(
     'pendingShortcutTarget = "ws:" + path;') &&
   mainActivity.includes(
     'pendingShortcutTarget = "newfile";'));
ck("LAUNCHER shell: bridge pair - one-shot " +
   "takeShortcutTarget, updateLauncherState parses " +
   "with the house Json and publishes",
   mainActivity.includes("public String takeShortcutTarget()") &&
   mainActivity.includes(
     "public void updateLauncherState(final String json)") &&
   mainActivity.includes("Json.parse(") &&
   mainActivity.includes("GhostShortcuts.publish(") &&
   mainActivity.includes(
     "GhostWidgetProvider.refreshAll("));
ck("LAUNCHER shell: no AndroidX in the new files",
   !ghostShortcuts.includes("androidx") &&
   !widgetProvider.includes("androidx"));

/* ---------- web sources ---------- */
const blkStart = src.indexOf("/*@@LAUNCHER@@*/");
const blkEnd = src.indexOf("/*@@LAUNCHER-END@@*/");
ck("LAUNCHER web: @@LAUNCHER@@ block + test hook " +
   "(keyboard @@SHORTCUTS@@ block untouched)",
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostShortcuts") &&
   count(src, "/*@@SHORTCUTS@@*/") === 1 &&
   count(src, "/*@@LAUNCHER@@*/") === 1);
ck("LAUNCHER web: session restore sets " +
   "__ghostRestoreDone in a finally (ordering pin)",
   src.includes("window.__ghostRestoreDone = true;") &&
   /finally \{\s+\/\* v3\.37\.0/.test(src));
ck("LAUNCHER web: switchWorkspace is quiet-aware, " +
   "reports launcher state on success, returns a bool",
   src.includes("async function switchWorkspace(p, quiet)") &&
   src.includes("if (!quiet) alert(d.error);") &&
   src.includes("pushLauncherState();"));
ck("LAUNCHER web: versions agree (server.py + " +
   "IdeServer at 3.37.0)",
   serverPy.includes('APP_VERSION = "3.37.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.37.0";'));

/* ---------- live drive of the block ---------- */
const blk = src.slice(blkStart, blkEnd);
const store = new Map();
const fakeLocalStorage = {
  getItem: (k) => store.has(k) ? store.get(k) : null,
  setItem: (k, v) => store.set(k, String(v)),
};
const bridgeCalls = { take: 0, updates: [] };
let bridgeTarget = "";
const fakeWindow = {
  __ghostBooted: true, __ghostRestoreDone: false,
  GhostNative: {
    takeShortcutTarget() {
      bridgeCalls.take++;
      const t = bridgeTarget; bridgeTarget = "";
      return t;
    },
    updateLauncherState(json) {
      bridgeCalls.updates.push(JSON.parse(json));
    },
  },
};
const msgs = [];
const switchCalls = [];
let newFileClicks = 0;
const fakeFetch = async (url) => ({
  json: async () => url === "/api/workspace"
    ? { workspace: "/work/alpha" } : {},
});
const makeHook = (win) => new Function(
  "window", "document", "localStorage", "setTimeout",
  "fetch", "switchWorkspace", "addMsg", "$",
  "wsRecents",
  blk + "\nreturn window.__ghostShortcuts;")(
  win,
  { addEventListener() {} },
  fakeLocalStorage,
  () => 0,
  fakeFetch,
  async (p, quiet) => {
    switchCalls.push([p, quiet]);
    return p !== "/gone/proj";
  },
  (who, text) => msgs.push(who + ": " + text),
  (id) => id === "newFileBtn"
    ? { click: () => newFileClicks++ } : null,
  ["/work/alpha", "/gone/proj", "/work/beta"]);
const hook = makeHook(fakeWindow);
const flush = async () => {
  for (let i = 0; i < 6; i++)
    await new Promise((r) => setImmediate(r));
};

ck("LAUNCHER drive: target parsing (ws / newfile / " +
   "junk)",
   hook.shortcutParseTarget("ws:/work/alpha").path ===
     "/work/alpha" &&
   hook.shortcutParseTarget("newfile").kind ===
     "newfile" &&
   hook.shortcutParseTarget("") === null &&
   hook.shortcutParseTarget("ws:") === null &&
   hook.shortcutParseTarget("junk") === null);
ck("LAUNCHER drive: baseName trims trailing slash",
   hook.shortcutBaseName("/work/alpha") === "alpha" &&
   hook.shortcutBaseName("/work/alpha/") === "alpha" &&
   hook.shortcutBaseName("on-device") === "on-device");
ck("LAUNCHER drive: pushLauncherState reports " +
   "recents + current workspace to the shell",
   await hook.pushLauncherState() === true &&
   bridgeCalls.updates.length === 1 &&
   bridgeCalls.updates[0].current === "/work/alpha" &&
   bridgeCalls.updates[0].recents.join(",") ===
     "/work/alpha,/gone/proj,/work/beta");
ck("LAUNCHER drive: poll waits for session restore " +
   "(bridge untouched while restore is pending)",
   hook.shortcutPollOnce() === false &&
   bridgeCalls.take === 0);
fakeWindow.__ghostRestoreDone = true;
bridgeTarget = "ws:/work/beta";
ck("LAUNCHER drive: after restore, the poll takes " +
   "the target and opens the workspace (quiet)",
   hook.shortcutPollOnce() === true);
await flush();
ck("LAUNCHER drive: the open went through " +
   "switchWorkspace(path, quiet=true) with a note",
   switchCalls.length === 1 &&
   switchCalls[0][0] === "/work/beta" &&
   switchCalls[0][1] === true &&
   msgs.some((m) => m.includes("Opened beta")));
ck("LAUNCHER drive: already-open workspace is a " +
   "note, no switch attempted",
   await hook.applyShortcutTarget(
     { kind: "workspace", path: "/work/alpha" }) ===
     "already" &&
   switchCalls.length === 1 &&
   msgs.some((m) => m.includes("Already in alpha")));
const updatesBefore = bridgeCalls.updates.length;
const staleResult = await hook.applyShortcutTarget(
  { kind: "workspace", path: "/gone/proj" });
await flush();
ck("LAUNCHER drive: stale project fails SOFT - " +
   "note, prune, re-report; no throw, no alert path",
   staleResult === "stale" &&
   !hook.getRecents().includes("/gone/proj") &&
   !(fakeLocalStorage.getItem(
     "ghostide-recent-workspaces") || "")
     .includes("/gone/proj") &&
   bridgeCalls.updates.length === updatesBefore + 1 &&
   !bridgeCalls.updates[bridgeCalls.updates.length - 1]
     .recents.includes("/gone/proj") &&
   msgs.some((m) => m.includes("not available")));
ck("LAUNCHER drive: New file target clicks the " +
   "real New file button",
   await hook.applyShortcutTarget({ kind: "newfile" }) ===
     "newfile" && newFileClicks === 1);
ck("LAUNCHER drive: dropping an unknown recent is " +
   "a no-op",
   hook.shortcutDropRecent("/nope/nothing") === false &&
   hook.getRecents().length === 2);
const bareHook = makeHook({ __ghostBooted: true,
  __ghostRestoreDone: true });
ck("LAUNCHER drive: no bridge (desktop) - the poll " +
   "settles handled without touching anything",
   bareHook.shortcutPollOnce() === true);

console.log("LAUNCHER (v3.37): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
