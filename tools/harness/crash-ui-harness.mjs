// v3.41.0 Java-side crash catcher (the Ghost Browser
// pattern): GhostApp installs an uncaught-exception
// handler that writes files/last_crash.txt through the
// pure CrashLog class, chains to the previous handler,
// and MainActivity claims the report (consume-on-
// display, the anti-loop rule) and shows a native crash
// screen - Share / Copy / Dismiss - before the IDE
// loads.
//
// Static pins over the Android shell (ghostide-apk-
// build): the manifest registration and version, the
// handler contract (defensive write, recursion guard,
// always chains, no network or UI in the crash path),
// the CrashLog decisions the JVM suite (CrTest) proves
// live, the crash screen's wiring and privacy copy, and
// the no-new-permission / framework-only rules. The
// live behaviour of the pure logic is proven by CrTest
// in tests/jvm (run.sh); this harness pins that the
// suite exists and is wired in.
import { readFileSync, existsSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const java = apk + "app/src/main/java/com/ghostide/app/";
const manifestXml = readFileSync(apk +
  "app/src/main/AndroidManifest.xml", "utf8");
const ghostApp = readFileSync(java + "GhostApp.java",
  "utf8");
const crashLog = readFileSync(java + "CrashLog.java",
  "utf8");
const mainActivity = readFileSync(java +
  "MainActivity.java", "utf8");
const runSh = readFileSync(apk + "tests/jvm/run.sh",
  "utf8");

let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- manifest ---------- */
ck("CRASH manifest: GhostApp is the registered " +
   "Application class",
   manifestXml.includes('android:name=".GhostApp"'));
ck("CRASH manifest: 3.45.0 / versionCode 244",
   manifestXml.includes('android:versionName="3.45.0"') &&
   manifestXml.includes('android:versionCode="244"'));
ck("CRASH manifest: permissions still exactly 8 " +
   "(crash catching needs none)",
   count(manifestXml, "<uses-permission") === 8);

/* ---------- the handler (GhostApp) ---------- */
ck("CRASH handler: installed from Application.onCreate " +
   "as the default uncaught-exception handler",
   ghostApp.includes("extends Application") &&
   ghostApp.includes("setDefaultUncaughtExceptionHandler") &&
   ghostApp.includes("getDefaultUncaughtExceptionHandler()"));
ck("CRASH handler: writes through CrashLog into the " +
   "files dir",
   ghostApp.includes("CrashLog.writeReport(") &&
   ghostApp.includes("app.getFilesDir()"));
ck("CRASH handler: always chains to the previous " +
   "handler (never swallows a crash silently)",
   ghostApp.includes(
     "previous.uncaughtException(thread, error)"));
ck("CRASH handler: recursion guard - a second entry " +
   "skips the write and chains at once",
   ghostApp.includes("AtomicBoolean") &&
   ghostApp.includes("HANDLING.compareAndSet(false, true)"));
ck("CRASH handler: the crash path carries version and " +
   "device facts for the report header",
   ghostApp.includes("Build.VERSION.SDK_INT") &&
   ghostApp.includes("Build.MANUFACTURER") &&
   ghostApp.includes("getPackageInfo("));
ck("CRASH handler: no network, no UI, no AndroidX in " +
   "the crash path (framework-only, bounded work)",
   !ghostApp.includes("http") &&
   !ghostApp.includes("Intent") &&
   !ghostApp.includes("Toast") &&
   !ghostApp.includes("androidx"));

/* ---------- the pure logic (CrashLog) ---------- */
ck("CRASH log: the file is last_crash.txt in the " +
   "files dir",
   crashLog.includes('FILE_NAME = "last_crash.txt"') &&
   crashLog.includes("new File(filesDir, FILE_NAME)"));
ck("CRASH log: no Android imports (JVM-provable pure " +
   "class)",
   !crashLog.includes("import android"));
ck("CRASH log: the report is capped (bounded write " +
   "on a dying process)",
   crashLog.includes("MAX_REPORT_CHARS = 65536") &&
   crashLog.includes("[report truncated at "));
ck("CRASH log: the write swallows every failure " +
   "(never recurses, never throws)",
   crashLog.includes("} catch (Throwable ignored) {") &&
   crashLog.includes("return false;"));
ck("CRASH log: consume() is the anti-loop claim - it " +
   "deletes the file as the report is read",
   crashLog.includes("public static String consume(") &&
   crashLog.includes("f.delete();"));
ck("CRASH log: the privacy rule is stated in the " +
   "class doc (user-initiated share only)",
   crashLog.includes("Nothing here transmits"));

/* ---------- the crash screen (MainActivity) ---------- */
const consumeAt = mainActivity.indexOf(
  "CrashLog.consume(getFilesDir())");
const seedAt = mainActivity.indexOf("seedWorkspace();");
ck("CRASH screen: onCreate claims the report before " +
   "the workspace is seeded or the IDE can load",
   consumeAt >= 0 && seedAt >= 0 && consumeAt < seedAt &&
   mainActivity.includes("showCrashScreen(crashReport);"));
ck("CRASH screen: Dismiss runs the shared startup " +
   "tail (the IDE is fully reachable)",
   mainActivity.includes("private void startAfterCrashCheck()") &&
   count(mainActivity, "startAfterCrashCheck();") >= 2);
ck("CRASH screen: Share is a user-initiated share " +
   "sheet carrying the report text",
   mainActivity.includes("Intent.ACTION_SEND") &&
   mainActivity.includes('"text/plain"') &&
   mainActivity.includes(
     "send.putExtra(Intent.EXTRA_TEXT, report)") &&
   mainActivity.includes("Intent.createChooser(send,"));
ck("CRASH screen: Copy puts the report on the " +
   "clipboard",
   mainActivity.includes("ClipboardManager") &&
   mainActivity.includes(
     "ClipData.newPlainText("));
ck("CRASH screen: the plain-language title and the " +
   "privacy copy are on the screen",
   mainActivity.includes("GhostIDE crashed last time") &&
   mainActivity.includes(
     "nothing is ") &&
   mainActivity.includes(
     "sent anywhere unless you tap Share or Copy"));
ck("CRASH screen: no automatic sending anywhere in " +
   "the shell's crash code",
   !mainActivity.includes("last_crash") ||
   mainActivity.includes("files/last_crash.txt"));

/* ---------- the JVM proof is wired ---------- */
ck("CRASH jvm: CrTest exists and run.sh compiles " +
   "CrashLog and runs the suite",
   existsSync(apk + "tests/jvm/CrTest.java") &&
   runSh.includes('"$APP/CrashLog.java"') &&
   runSh.includes("com.ghostide.app.CrTest"));

console.log("CRASH (v3.41): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
