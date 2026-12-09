// v3.68.0 Battery-saver generation profile.
//
// Static pins over the web sources + the phone
// shell, plus a live drive of the extracted
// @@BATTERYSAVER@@ pure block (the cap, the
// auto-arm rule, the generated copy) composed with
// the real answerMaxTokens from @@CHATOPTS@@.
//
// What shipped: one Settings toggle. While the
// saver is on, every generation request the web
// layer builds - chat (sendChat), the duck
// (duckSend), one-shot collects (collectChat: agent
// steps, plan runs, compaction, the commit drafter)
// and the model-switch context-fit reserve - has
// its reply budget capped at BS_MAX_TOKENS, and
// editor autocomplete is paused at its existing
// gate. The cap lands where each request is BUILT,
// so a reply already streaming keeps its budget.
// Auto-arm (a second, opt-in setting) reads the
// phone bridge's new batteryState() - the shell's
// sticky-intent reads - and only ever turns the
// saver ON; a manual off suppresses re-arming until
// the battery recovers. Threads and context size
// are NOT in the profile: no reachable knob exists
// (phone: fixed inside the prebuilt llama bridge;
// desktop: a launch flag, already 4).
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const manifestXml = readFileSync(apk +
  "app/src/main/AndroidManifest.xml", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(apk +
  "app/src/main/java/com/ghostide/app/" +
  "IdeServer.java", "utf8");
const mainActivity = readFileSync(apk +
  "app/src/main/java/com/ghostide/app/" +
  "MainActivity.java", "utf8");
const battSaverJava = readFileSync(apk +
  "app/src/main/java/com/ghostide/app/" +
  "BatterySaver.java", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- extraction ---------- */
const blkStart = src.indexOf("/*@@BATTERYSAVER@@*/");
const blkEnd = src.indexOf("/*@@BATTERYSAVER-END@@*/");
const block = src.slice(blkStart,
  src.indexOf("\n", blkEnd) + 1);
const window = {};
new Function("window", block)(window);
const B = window.__ghostBattSaver;
const coStart = src.indexOf("/*@@CHATOPTS@@*/");
const coEnd = src.indexOf("/*@@CHATOPTS-END@@*/");
const coBlock = src.slice(coStart,
  src.indexOf("\n", coEnd) + 1);
new Function("window", coBlock)(window);
const answerMaxTokens =
  window.__ghostChatOpts.answerMaxTokens;
const glue = src.slice(
  src.indexOf("/* ---------------- Battery saver (v3.68.0)"),
  src.indexOf("/* ---------------- Input history"));
const seg = (from, to) => src.slice(
  src.indexOf(from), src.indexOf(to));

/* ---------- static pins ---------- */
ck("BS web: @@BATTERYSAVER@@ block + test hook, " +
   "exactly once, all rules exposed",
   count(src, "/*@@BATTERYSAVER@@*/") === 1 &&
   !!B && typeof B.bsCapTokens === "function" &&
   typeof B.bsAutoShouldArm === "function" &&
   typeof B.bsAutoRecovered === "function" &&
   typeof B.bsProfileLine === "function" &&
   typeof B.bsAutoLine === "function" &&
   typeof B.bsChipText === "function" &&
   typeof B.bsAutoNote === "function");
ck("BS web: the profile's stated constants - cap " +
   "512, ceiling 2048, auto-arm threshold 20%",
   B.BS_MAX_TOKENS === 512 &&
   B.BS_TOKEN_CEILING === 2048 &&
   B.BS_AUTO_THRESHOLD === 20);
ck("BS shell: BatterySaver.java carries the same " +
   "numbers (one profile, both runtimes)",
   battSaverJava.includes(
     "MAX_REPLY_TOKENS = 512") &&
   battSaverJava.includes("TOKEN_CEILING = 2048") &&
   battSaverJava.includes(
     "AUTO_THRESHOLD_PCT = 20") &&
   battSaverJava.includes(
     "pct <= AUTO_THRESHOLD_PCT"));
ck("BS html: the Settings rows exist (toggle, " +
   "generated profile line, auto toggle + label " +
   "span, state line)",
   html.includes('id="setBattSaver"') &&
   html.includes('id="battSaverLine"') &&
   html.includes('id="setBattSaverAuto"') &&
   html.includes('id="battSaverAutoTxt"') &&
   html.includes('id="battSaverState"'));
ck("BS html: the chat header carries the saver " +
   "chip, hidden by default, beside the model state",
   html.includes('id="battSaverChip"') &&
   html.includes('id="chatModelState"') &&
   html.indexOf('id="battSaverChip"') >
     html.indexOf('id="chatModelState"'));
ck("BS web: settings defaults - battSaver and " +
   "battSaverAuto both default OFF",
   src.includes("battSaver: false, " +
     "battSaverAuto: false,"));
ck("BS web: the Settings copy is GENERATED from " +
   "the pure block, not hand-written in the glue",
   glue.includes('$("battSaverLine").textContent ' +
     "= bsProfileLine();") &&
   glue.includes('$("battSaverAutoTxt")' +
     ".textContent = bsAutoLine();"));
ck("BS web: the manual toggle is wired to the " +
   "setting, and a manual OFF clears the auto-arm " +
   "and suppresses re-arming",
   glue.includes('$("setBattSaver").onchange') &&
   glue.includes("settings.battSaver = " +
     "e.target.checked;") &&
   glue.includes("bsAutoArmed = false;") &&
   glue.includes("bsAutoSuppressed = true;"));
ck("BS web: the auto toggle is wired, and turning " +
   "it on evaluates an arm right away",
   glue.includes('$("setBattSaverAuto").onchange') &&
   glue.includes("settings.battSaverAuto = " +
     "e.target.checked;") &&
   glue.includes("bsMaybeAutoArm(true);"));
ck("BS web: the battery read is the phone bridge " +
   "only - GhostNative.batteryState, parsed, with " +
   "no bridge answering null (desktop never arms)",
   glue.includes("window.GhostNative" +
     ".batteryState()") &&
   glue.includes("JSON.parse(raw)") &&
   glue.includes("return null;"));
ck("BS shell: the bridge method exists and rides " +
   "the shell's own sticky-intent reads through " +
   "the pure formatter",
   mainActivity.includes(
     "public String batteryState()") &&
   mainActivity.includes("BatterySaver.stateJson" +
     "(batteryPct(),"));
ck("BS web: the chip sync shows the chip iff the " +
   "saver is effectively on, labelled (auto) only " +
   "for an auto-arm the user did not also set",
   glue.includes('chip.classList.toggle("hidden", ' +
     "!bsActive())") &&
   glue.includes("bsChipText(") &&
   glue.includes("bsAutoArmed && " +
     "!settings.battSaver"));
ck("BS web: boot evaluates the saver UI and a " +
   "quiet auto-arm check",
   glue.includes("bsSyncUi();") &&
   glue.includes("bsMaybeAutoArm(false);"));

/* ---------- application sites ---------- */
const sendSeg = seg("async function sendChat()",
  "/* ---------------- Phase 2: run / git / workspace");
ck("BS web: sendChat checks auto-arm before the " +
   "send and builds its budget through the cap",
   sendSeg.includes("bsMaybeAutoArm(true);") &&
   sendSeg.includes("const ansMax = " +
     "bsCapTokens(answerMaxTokens(") &&
   sendSeg.includes("max_tokens: ansMax,"));
const duckSeg = seg("async function duckSend(",
  "function duckSetMode(on)");
ck("BS web: duckSend checks auto-arm and builds " +
   "its budget through the cap",
   duckSeg.includes("bsMaybeAutoArm(true);") &&
   duckSeg.includes("const ansMax = " +
     "bsCapTokens(answerMaxTokens(") &&
   duckSeg.includes("max_tokens: ansMax,"));
const collectSeg = seg("async function collectChat(",
  "async function formatCurrentFile()");
ck("BS web: collectChat (agent steps, plan runs, " +
   "compaction, one-shots) checks auto-arm and " +
   "caps its budget - no generation path bypasses",
   collectSeg.includes("bsMaybeAutoArm(true);") &&
   collectSeg.includes("max_tokens: " +
     "bsCapTokens(maxTokens || 1024,"));
ck("BS web: the model-switch context-fit reserve " +
   "reserves the CAPPED budget, so the fit and the " +
   "send agree",
   src.includes("reserveTokens: () => " +
     "bsCapTokens(answerMaxTokens("));
const infillSeg = seg("function scheduleInfill(v)",
  "async function runInfill(v)");
ck("BS web: autocomplete is paused at its " +
   "existing gate while the saver is on, with the " +
   "honest status line",
   infillSeg.includes("if (bsActive()) {") &&
   infillSeg.includes('"autocomplete: paused ' +
     '(battery saver)"'));
ck("BS negative: no new server route for the " +
   "saver - the profile is web-layer + bridge only",
   !serverPy.includes("/api/battery") &&
   !ideServer.includes("/api/battery") &&
   !src.includes('fetch("/api/battery'));

/* ---------- (a) the cap, composed with the
   real answerMaxTokens ---------- */
const amt = (lenId, custom) => answerMaxTokens(
  lenId, false, 1024, custom);
ck("BS drive: saver OFF is today's behaviour " +
   "exactly - every length setting's budget " +
   "passes through unchanged",
   B.bsCapTokens(amt("short"), false) === 512 &&
   B.bsCapTokens(amt("normal"), false) === 1024 &&
   B.bsCapTokens(amt("long"), false) === 2048 &&
   B.bsCapTokens(amt("custom", 300), false) === 300 &&
   B.bsCapTokens(amt("custom", 2048), false) ===
     2048);
ck("BS drive: saver ON caps every budget above " +
   "512 to exactly 512, and never raises a smaller " +
   "one",
   B.bsCapTokens(amt("short"), true) === 512 &&
   B.bsCapTokens(amt("normal"), true) === 512 &&
   B.bsCapTokens(amt("long"), true) === 512 &&
   B.bsCapTokens(amt("custom", 300), true) === 300 &&
   B.bsCapTokens(amt("custom", 128), true) === 128 &&
   B.bsCapTokens(80, true) === 80 &&
   B.bsCapTokens(2048, true) === 512);
ck("BS drive: the cap is a pure function of the " +
   "budget and the toggle - a non-numeric budget " +
   "passes through untouched",
   B.bsCapTokens("1024", true) === 512 &&
   B.bsCapTokens(undefined, true) === undefined);

/* ---------- (b) mid-stream semantics ---------- */
ck("BS drive: a request BUILT with the saver off " +
   "keeps its budget after the toggle flips; the " +
   "NEXT build takes the cap (the cap is applied " +
   "at build time, never retroactively)",
   (() => {
     const builtOff = { max_tokens:
       B.bsCapTokens(1024, false) };
     const builtOn = { max_tokens:
       B.bsCapTokens(1024, true) };
     return builtOff.max_tokens === 1024 &&
       builtOn.max_tokens === 512;
   })());

/* ---------- (c) the generated copy ---------- */
ck("BS drive: the profile line states the exact " +
   "caps and the honest scope (next reply, " +
   "streaming untouched, autocomplete paused)",
   B.bsProfileLine().includes(
     "capped at 512 tokens") &&
   B.bsProfileLine().includes(
     "ask for up to 2048") &&
   B.bsProfileLine().includes(
     "editor autocomplete is paused") &&
   B.bsProfileLine().includes(
     "applies from the next reply") &&
   B.bsProfileLine().includes(
     "already streaming keeps the settings"));
ck("BS drive: the auto-arm line states the " +
   "threshold, the not-charging condition, the " +
   "manual-off rule and the phone-only truth",
   B.bsAutoLine().includes("at 20% or lower") &&
   B.bsAutoLine().includes("not charging") &&
   B.bsAutoLine().includes("stays on until you " +
     "turn Battery saver generation off") &&
   B.bsAutoLine().includes("Phone only"));
ck("BS drive: chip labels - plain for manual, " +
   "(auto) for an automatic arm; the arm note " +
   "names the battery percent and the cap",
   B.bsChipText(false) === "🍃 battery saver" &&
   B.bsChipText(true) ===
     "🍃 battery saver (auto)" &&
   B.bsAutoNote(17).includes("battery is at " +
     "17%") &&
   B.bsAutoNote(17).includes(
     "capped at 512 tokens"));

/* ---------- (e) the auto-arm fixtures ---------- */
ck("BS drive: auto-arm fixtures - 19% discharging " +
   "arms, 19% charging does not, 25% discharging " +
   "does not",
   B.bsAutoShouldArm(19, false, false) === true &&
   B.bsAutoShouldArm(19, true, false) === false &&
   B.bsAutoShouldArm(25, false, false) === false);
ck("BS drive: auto-arm boundaries - exactly 20% " +
   "arms, 21% does not, 0% arms, a suppressed arm " +
   "never fires, an unread battery never fires",
   B.bsAutoShouldArm(20, false, false) === true &&
   B.bsAutoShouldArm(21, false, false) === false &&
   B.bsAutoShouldArm(0, false, false) === true &&
   B.bsAutoShouldArm(19, false, true) === false &&
   B.bsAutoShouldArm(-1, false, false) === false &&
   B.bsAutoShouldArm("19", false, false) ===
     false);
ck("BS drive: recovery (the suppression reset) " +
   "is strictly past the threshold",
   B.bsAutoRecovered(21) === true &&
   B.bsAutoRecovered(20) === false &&
   B.bsAutoRecovered(19) === false &&
   B.bsAutoRecovered(-1) === false);

/* ---------- train ---------- */
ck("BS train: version sources at 3.68.0 / 267, " +
   "permissions still exactly 8",
   manifestXml.includes(
     'android:versionName="3.69.0"') &&
   manifestXml.includes(
     'android:versionCode="268"') &&
   serverPy.includes('APP_VERSION = "3.69.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.69.0";') &&
   (manifestXml.match(/<uses-permission /g) || [])
     .length === 8);
ck("BS census: the raw-HTML census in main.js is " +
   "unchanged at 101",
   (src.match(/innerHTML/g) || []).length === 101);

console.log("BATTERYSAVER (v3.68): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
