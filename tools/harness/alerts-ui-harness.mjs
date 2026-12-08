// v3.38.0 Background completion alerts.
//
// Static pins over the Android shell and web sources,
// plus a live drive of the extracted @@ALERTS@@ block
// with a faked bridge.
//
// Findings this build started from: the web layer
// already pinged on completion (notifyDone, the
// ghostide-notify toggle, the 20 s rule) and called
// GhostNative.jobDone on the phone - but the native
// postJobNotification posted even while the app was
// in the foreground, reused one notification id, and
// asked for the runtime permission at completion
// time; its tap landed nowhere in particular. Model
// downloads already posted honest done/error
// notifications from DownloadService; only their tap
// needed routing.
//
// What shipped: a dedicated completion path in the
// approval pattern. Supervision (pure, JVM-pinned by
// SvTest) owns the kind sanitizer, the decision word
// (posted / foreground / denied) and the notification
// text; GhostNative.completionAlert(kind, name, ok)
// posts only when backgrounded and granted, under a
// fresh grouped id per completion; a tap leaves the
// kind as a one-shot the page polls
// (takeCompletionOpen) and lands on the chat (runs)
// or the models panel (downloads, whose notifications
// DownloadService still posts, now carrying the same
// extra). The payload is exactly {kind, name, ok} -
// the run's name and its outcome - so no code or
// chat text can reach a lock screen; the drive below
// negative-asserts that with marker-laden run data.
// The toggle is the one ghostide-notify key, faced in
// Settings by the ping checkbox, the new
// background-alerts checkbox and the Tools button,
// plus a permission row that reports the denied
// state and opens Android's notification settings
// instead of the alert path ever requesting it.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const mainActivity = readFileSync(shell +
  "MainActivity.java", "utf8");
const supervision = readFileSync(shell +
  "Supervision.java", "utf8");
const downloadService = readFileSync(shell +
  "DownloadService.java", "utf8");
const ideServer = readFileSync(shell +
  "IdeServer.java", "utf8");
const manifestXml = readFileSync(apk +
  "app/src/main/AndroidManifest.xml", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- native: Supervision decisions ---------- */
ck("ALERTS shell: Supervision owns the completion " +
   "channel, group and id base",
   supervision.includes('DONE_CHANNEL =\n        "ghostide-jobs"') &&
   supervision.includes("DONE_GROUP") &&
   supervision.includes("DONE_ID_BASE = 2300") &&
   supervision.includes("EXTRA_COMPLETION"));
ck("ALERTS shell: Supervision owns the decision " +
   "word, kind sanitizer and notification text",
   supervision.includes("completionWord(boolean foreground") &&
   supervision.includes("completionKind(String raw)") &&
   supervision.includes("doneTitle(String kind, boolean ok)") &&
   supervision.includes("doneBody(String name, boolean ok)"));

/* ---------- native: MainActivity ---------- */
ck("ALERTS shell: completionAlert bridge takes " +
   "kind + name + ok and answers the decision word",
   mainActivity.includes(
     "public String completionAlert(final String kind,") &&
   mainActivity.includes(
     "Supervision.completionWord(") &&
   mainActivity.includes("appForeground, notificationsGranted()"));
ck("ALERTS shell: an unrecognized kind posts " +
   "nothing (answers \"unknown\")",
   mainActivity.includes('return "unknown";') &&
   mainActivity.includes('k.equals("models")'));
ck("ALERTS shell: completions post grouped under " +
   "a fresh id each, carrying the routing extra",
   mainActivity.includes(
     "completionIds.getAndIncrement()") &&
   mainActivity.includes(
     ".setGroup(Supervision.DONE_GROUP)") &&
   mainActivity.includes(
     "open.putExtra(Supervision.EXTRA_COMPLETION,"));
ck("ALERTS shell: the tap is noted in onCreate and " +
   "onNewIntent, extra consumed, one-shot take",
   count(mainActivity,
     "noteCompletionIntent(getIntent());") === 1 &&
   count(mainActivity,
     "noteCompletionIntent(intent);") === 1 &&
   mainActivity.includes(
     "intent.removeExtra(Supervision.EXTRA_COMPLETION)") &&
   mainActivity.includes(
     "public String takeCompletionOpen()"));
ck("ALERTS shell: the legacy job ping is " +
   "foreground-suppressed and never requests the " +
   "permission at completion time",
   mainActivity.includes("if (appForeground) return;") &&
   !mainActivity.includes("9041") &&
   mainActivity.includes("notificationsGrantedNow()"));
ck("ALERTS shell: the bridge can open Android's " +
   "notification settings (app details fallback)",
   mainActivity.includes(
     "public void openNotificationSettings()") &&
   mainActivity.includes(
     "ACTION_APP_NOTIFICATION_SETTINGS") &&
   mainActivity.includes(
     "ACTION_APPLICATION_DETAILS_SETTINGS"));
ck("ALERTS shell: downloads keep their own " +
   "notifications, now routed to the models panel",
   downloadService.includes(
     "Supervision.EXTRA_COMPLETION") &&
   downloadService.includes('"models");'));
ck("ALERTS shell: manifest at 3.60.0 / 259, still " +
   "exactly 8 permissions",
   manifestXml.includes('android:versionName="3.60.0"') &&
   manifestXml.includes('android:versionCode="259"') &&
   count(manifestXml, "<uses-permission") === 8);
ck("ALERTS versions: server.py + IdeServer agree " +
   "on 3.60.0",
   serverPy.includes('APP_VERSION = "3.60.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.60.0";'));

/* ---------- web sources ---------- */
const blkStart = src.indexOf("/*@@ALERTS@@*/");
const blkEnd = src.indexOf("/*@@ALERTS-END@@*/");
ck("ALERTS web: @@ALERTS@@ block + test hook, " +
   "exactly once",
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostAlerts") &&
   count(src, "/*@@ALERTS@@*/") === 1);
ck("ALERTS web: the three run paths end in " +
   "notifyRunDone; the old free-text pings are gone",
   src.includes('notifyRunDone("agent", task,') &&
   src.includes('notifyRunDone("plan", task,') &&
   src.includes('notifyRunDone("tests", "Fix my tests",') &&
   !src.includes('notifyDone("Agent finished"') &&
   !src.includes('notifyDone("Plan finished"') &&
   !src.includes('notifyDone("Fix-my-tests finished"'));
ck("ALERTS web: the chat ping still uses the " +
   "legacy jobDone path (unchanged)",
   src.includes(
     "window.GhostNative.jobDone(title, body);"));
ck("ALERTS web: the tap landing is polled and " +
   "routed (runs to chat, models to the panel)",
   src.includes("window.GhostNative.takeCompletionOpen") &&
   src.includes("function focusCompletion(kind)") &&
   src.includes('kind === "models") { openModelsPanel();'));
ck("ALERTS web: one notify switch - the setter " +
   "syncs Tools button, ping box and alerts box",
   src.includes("function setNotifyEnabled(on)") &&
   src.includes("function refreshNotifyControls()") &&
   src.includes('const b = $("setBgAlerts");') &&
   src.includes("setNotifyEnabled(e.target.checked);") &&
   src.includes("setNotifyEnabled(!notifyEnabled());"));
ck("ALERTS web: the permission row reports the " +
   "denied state and opens the system screen",
   html.includes('id="setBgAlerts"') &&
   html.includes('id="bgAlertsPermRow"') &&
   html.includes('id="bgAlertsPermBtn"') &&
   src.includes("function refreshBgAlertsRow()") &&
   src.includes(
     "window.GhostNative.openNotificationSettings"));

/* ---------- live drive of the block ---------- */
const blk = src.slice(blkStart, blkEnd);
const fakeWindow = {};
const hook = new Function("window",
  blk + "\nreturn window.__ghostAlerts;")(fakeWindow);

ck("ALERTS drive: the decision grid (off / short / " +
   "legacy / alert)",
   hook.notifyRunDecision({ enabled: false,
     worthIt: true, hasBridge: true }) === "off" &&
   hook.notifyRunDecision({ enabled: true,
     worthIt: false, hasBridge: true }) === "short" &&
   hook.notifyRunDecision({ enabled: true,
     worthIt: true, hasBridge: false }) === "legacy" &&
   hook.notifyRunDecision({ enabled: true,
     worthIt: true, hasBridge: true }) === "alert");
ck("ALERTS drive: the name is the task title, else " +
   "the project basename, else the generic name",
   hook.completionNameFor("Fix the parser", "/w/x")
     === "Fix the parser" &&
   hook.completionNameFor("", "/work/alpha proj")
     === "alpha proj" &&
   hook.completionNameFor("  ", "") === "Agent task" &&
   hook.completionNameFor("Fix\nthe\tparser", "")
     === "Fix the parser");
ck("ALERTS drive: the payload is exactly kind, " +
   "name, ok (unknown kind coerced to agent)",
   JSON.stringify(hook.completionPayload(
     "agent", "Fix the parser", true)) ===
     JSON.stringify({ kind: "agent",
       name: "Fix the parser", ok: true }) &&
   hook.completionPayload("bogus", "X", false).kind
     === "agent");

/* A run-finish composition, driven the way
   notifyRunDone composes it: decision first, bridge
   call only on "alert". */
const calls = [];
const fakeBridge = {
  completionAlert(kind, name, ok) {
    calls.push([kind, name, ok]);
    return "posted";
  },
};
const finish = (o) => {
  const d = hook.notifyRunDecision(o);
  if (d !== "alert") return d;
  return hook.completionAlertCall(fakeBridge,
    hook.completionPayload(o.kind, o.name, o.ok));
};
ck("ALERTS drive: a backgrounded run finish calls " +
   "the bridge with the payload and hears \"posted\"",
   finish({ enabled: true, worthIt: true,
     hasBridge: true, kind: "agent",
     name: "Fix the parser", ok: true }) === "posted" &&
   calls.length === 1 &&
   JSON.stringify(calls[0]) ===
     JSON.stringify(["agent", "Fix the parser", true]));
ck("ALERTS drive: toggle off means no call, ever",
   finish({ enabled: false, worthIt: true,
     hasBridge: true, kind: "agent",
     name: "Fix the parser", ok: false }) === "off" &&
   calls.length === 1);
ck("ALERTS drive: no bridge is a silent no-op",
   hook.completionAlertCall(null,
     hook.completionPayload("agent", "X", true))
       === "no-bridge" &&
   hook.completionAlertCall({},
     hook.completionPayload("agent", "X", true))
       === "no-bridge" &&
   hook.completionAlertCall(
     { completionAlert() { throw new Error("x"); } },
     hook.completionPayload("agent", "X", true))
       === "error");

/* PRIVACY, negative-assertion style: a run record
   stuffed with marker strings in its chat, code and
   error fields; the composition reads only the task
   title and the outcome, so no marker may appear in
   the payload or in the composed words. */
const run = {
  kind: "agent", ok: false,
  taskTitle: "Fix the parser",
  chatText: "CHAT_TEXT_MARKER the user said...",
  code: "function SECRET_CODE_MARKER() {}",
  error: "Error: ERROR_STACK_MARKER at line 9",
  summary: "SUMMARY_MARKER rewrote three files",
};
const payload = hook.completionPayload(
  run.kind, run.taskTitle, run.ok);
const words = hook.completionWords(
  run.kind, run.taskTitle, run.ok);
const hay = JSON.stringify(payload) + words.title +
  words.body;
ck("ALERTS drive: no chat, code, error or summary " +
   "text can ride into the payload or the words",
   !hay.includes("CHAT_TEXT_MARKER") &&
   !hay.includes("SECRET_CODE_MARKER") &&
   !hay.includes("ERROR_STACK_MARKER") &&
   !hay.includes("SUMMARY_MARKER") &&
   Object.keys(payload).join(",") === "kind,name,ok");
ck("ALERTS drive: the words mirror the native " +
   "text (same title and body Supervision builds)",
   hook.completionWords("agent", "Fix the parser",
     true).title === "Agent run finished" &&
   hook.completionWords("agent", "Fix the parser",
     true).body === "Fix the parser finished. Open " +
       "GhostIDE to see the result." &&
   hook.completionWords("tests", "Fix my tests",
     false).title === "Fix-my-tests run failed" &&
   hook.completionWords("plan", "Plan the trip",
     false).body.startsWith(
       "Plan the trip did not finish."));

console.log("ALERTS (v3.38): " + passed + " passed, " +
  failed + " failed");
if (failed) process.exit(1);
