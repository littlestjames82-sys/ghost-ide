// v3.63.0 Rubber-duck voice mode.
//
// Static pins over the web sources + manifest, plus a
// live drive of the extracted @@DUCKMODE@@ block (the
// persona contract, the send routing decision, the
// privacy lines, and the voice state machine).
//
// What shipped: a duck MODE on the plain chat stream
// (its own system prompt - no persona suffix, no
// project context, no attachments), with the tool
// paths made unreachable by routing (duckRoute
// answers "duck" whenever the mode is on, whatever
// the Agent/Plan toggles say, and sendChat consults
// it before the slash dispatch), a voice loop riding the
// composer recogniser's native callbacks while a
// duck session owns them (push-to-talk + hands-free,
// replies spoken through the existing speechSynthesis
// + speakText path, barge-in cancels speech), 🦆
// badges + dividers in the saved history, and a
// Summarize & exit that lands the duck's summary as
// a note message before the mode exits. The privacy
// lines match the audited recogniser truth: the
// native side reports "device" (on-device) or the
// system service (may use the network); the web
// layer never guesses.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const manifestXml = readFileSync(
  apk + "app/src/main/AndroidManifest.xml", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- pure block drive ---------- */
const dBlock = src.match(
  /\/\*@@DUCKMODE@@\*\/([\s\S]*?)\/\*@@DUCKMODE-END@@\*\//);
ck("DUCK web: @@DUCKMODE@@ block present, exactly once",
   !!dBlock && count(src, "/*@@DUCKMODE@@*/") === 1);
const D = new Function(dBlock[1] +
  "\nreturn { DUCK_SYSTEM, DUCK_INTRO, DUCK_PRIVACY_INTRO," +
  " duckPrivacyLine, duckExplainMissing, duckRoute," +
  " duckDivider, duckSummarizeText, duckBadgeFor," +
  " duckVoiceStep };")();

ck("DUCK persona: the contract is in the system prompt " +
   "(listener, reflect, exactly one question, no code, " +
   "no edits, leave-duck-mode for code)",
   D.DUCK_SYSTEM.includes("You are a rubber duck") &&
   D.DUCK_SYSTEM.includes("Never write code") &&
   D.DUCK_SYSTEM.includes("exactly ONE clarifying question") &&
   D.DUCK_SYSTEM.includes("Never edit files") &&
   D.DUCK_SYSTEM.includes("leave duck mode") &&
   D.DUCK_SYSTEM.includes("only what the programmer tells you"));
ck("DUCK route: duck on + Agent AND Plan toggles set " +
   "still routes to the duck (the tool fixture)",
   D.duckRoute(true, { agent: true, plan: true }) === "duck" &&
   D.duckRoute(true, {}) === "duck" &&
   D.duckRoute(true, null) === "duck");
ck("DUCK route: duck off routes normally",
   D.duckRoute(false, { agent: true }) === "normal" &&
   D.duckRoute(false, null) === "normal");
ck("DUCK dividers: exact on/off texts",
   D.duckDivider(true) ===
     "🦆 Rubber duck mode on - Ghost is listening, " +
     "not coding. Agent, Plan and slash commands are off." &&
   D.duckDivider(false) ===
     "🦆 Rubber duck mode off - back to normal Ghost.");
ck("DUCK summarize: the ask is exact and code-free",
   D.duckSummarizeText() ===
     "Please summarise the problem as you now understand " +
     "it: what I am trying to do, where I am stuck, and " +
     "the open questions. Plain words, no code - I will " +
     "use this summary after I leave duck mode.");
ck("DUCK badges: duck / note / plain entries",
   D.duckBadgeFor({ duck: true }) === "🦆" &&
   D.duckBadgeFor({ duck: "note" }) === "🦆 summary" &&
   D.duckBadgeFor({}) === "" &&
   D.duckBadgeFor(null) === "" &&
   [{ duck: true }, {}, { duck: "note" }]
     .map(D.duckBadgeFor).join("|") === "🦆||🦆 summary");

/* ---------- privacy copy (the audited STT truth) ---------- */
ck("DUCK privacy: the on-device line is exact",
   D.duckPrivacyLine("device") ===
     "Voice: on-device recognition - your voice stays " +
     "on this phone.");
ck("DUCK privacy: the system-service line is exact and " +
   "never claims the audio stays on the phone",
   D.duckPrivacyLine("system") ===
     "Voice: the system speech service is hearing you, " +
     "and it may use the network - recognition is not " +
     "on-device." &&
   !D.duckPrivacyLine("system").includes("stays on this phone"));
ck("DUCK privacy: before any session the line defers to " +
   "the native report (never guesses)",
   D.duckPrivacyLine(null).includes(
     "reports which recognition is live") &&
   D.DUCK_PRIVACY_INTRO.includes("may use the network") &&
   D.DUCK_PRIVACY_INTRO.includes("on-device recogniser") &&
   D.DUCK_INTRO.includes(D.DUCK_PRIVACY_INTRO) &&
   D.DUCK_INTRO.includes("Slash commands, Agent mode and " +
     "Plan mode are off"));
ck("DUCK missing: STT and TTS explanations are exact, " +
   "unknown kinds explain nothing",
   D.duckExplainMissing("stt") ===
     "Voice input is not available here: it needs the " +
     "phone's speech recogniser, which this device or " +
     "browser does not offer. The duck still works - " +
     "type instead." &&
   D.duckExplainMissing("tts") ===
     "Spoken replies are not available on this device " +
     "(no speech synthesis), so the duck's replies stay " +
     "on screen as text." &&
   D.duckExplainMissing("bogus") === "");

/* ---------- voice state machine drives ---------- */
const FULL = { stt: true, tts: true, handsFree: false,
  speak: true };
const eq = (r, s, a) => r.state === s &&
  JSON.stringify(r.actions) === JSON.stringify(a);
ck("DUCK voice: idle + mic (STT present) listens",
   eq(D.duckVoiceStep("idle", "mic", FULL),
     "listening", ["startListen"]));
ck("DUCK voice: idle + mic with NO recogniser explains " +
   "instead of listening",
   eq(D.duckVoiceStep("idle", "mic",
     { stt: false, tts: true, handsFree: false, speak: true }),
     "idle", ["explainStt"]));
ck("DUCK voice: listening + final hears thinking (send)",
   eq(D.duckVoiceStep("listening", "sttFinal", FULL),
     "thinking", ["send"]));
ck("DUCK voice: listening + STT error lands in idle",
   eq(D.duckVoiceStep("listening", "sttError", FULL),
     "idle", ["showError"]));
ck("DUCK voice: mic or stop while listening stops it",
   eq(D.duckVoiceStep("listening", "mic", FULL),
     "idle", ["stopListen"]) &&
   eq(D.duckVoiceStep("listening", "stop", FULL),
     "idle", ["stopListen"]));
ck("DUCK voice: reply done with speak+TTS speaks",
   eq(D.duckVoiceStep("thinking", "replyDone", FULL),
     "speaking", ["speak"]));
ck("DUCK voice: reply done, speak off, stays idle",
   eq(D.duckVoiceStep("thinking", "replyDone",
     { stt: true, tts: true, handsFree: false, speak: false }),
     "idle", []));
ck("DUCK voice: reply done, no TTS, hands-free listens " +
   "again",
   eq(D.duckVoiceStep("thinking", "replyDone",
     { stt: true, tts: false, handsFree: true, speak: true }),
     "listening", ["startListen"]));
ck("DUCK voice: stop while thinking aborts the reply",
   eq(D.duckVoiceStep("thinking", "stop", FULL),
     "idle", ["abort"]));
ck("DUCK voice: speech end parks (no hands-free)",
   eq(D.duckVoiceStep("speaking", "speechEnd", FULL),
     "idle", []));
ck("DUCK voice: speech end loops back (hands-free)",
   eq(D.duckVoiceStep("speaking", "speechEnd",
     { stt: true, tts: true, handsFree: true, speak: true }),
     "listening", ["startListen"]));
ck("DUCK voice: BARGE-IN - mic while speaking cancels " +
   "the speech and listens",
   eq(D.duckVoiceStep("speaking", "mic", FULL),
     "listening", ["cancelSpeech", "startListen"]));
ck("DUCK voice: stop while speaking cancels to idle",
   eq(D.duckVoiceStep("speaking", "stop", FULL),
     "idle", ["cancelSpeech"]));
ck("DUCK voice: mode off from any state cancels + stops",
   eq(D.duckVoiceStep("speaking", "modeOff", FULL),
     "idle", ["cancelSpeech", "stopListen"]) &&
   eq(D.duckVoiceStep("listening", "modeOff", FULL),
     "idle", ["cancelSpeech", "stopListen"]) &&
   eq(D.duckVoiceStep("thinking", "modeOff", FULL),
     "idle", ["cancelSpeech", "stopListen"]));
ck("DUCK voice: stale events are ignored, never " +
   "state-changing",
   eq(D.duckVoiceStep("idle", "sttFinal", FULL), "idle", []) &&
   eq(D.duckVoiceStep("speaking", "sttError", FULL),
     "speaking", []) &&
   eq(D.duckVoiceStep("thinking", "mic", FULL),
     "thinking", []));
ck("DUCK voice: the full loop walks idle -> listening " +
   "-> thinking -> speaking -> idle",
   (() => {
     let s = "idle";
     s = D.duckVoiceStep(s, "mic", FULL).state;
     if (s !== "listening") return false;
     s = D.duckVoiceStep(s, "sttFinal", FULL).state;
     if (s !== "thinking") return false;
     s = D.duckVoiceStep(s, "replyDone", FULL).state;
     if (s !== "speaking") return false;
     s = D.duckVoiceStep(s, "speechEnd", FULL).state;
     return s === "idle";
   })());

/* ---------- glue pins ---------- */
const sendSeg = src.split("async function sendChat()")[1]
  .split("\nlet chatAbort")[0];
ck("DUCK glue: sendChat consults duckRoute after the " +
   "slash parse but BEFORE the slash dispatch and the " +
   "plan/agent branches, and hands the text to duckSend",
   sendSeg.indexOf("duckRoute(duckOnState()") >
     sendSeg.indexOf("parseSlash(text)") &&
   sendSeg.indexOf("duckRoute(duckOnState()") <
     sendSeg.indexOf("if (slash)") &&
   sendSeg.indexOf("duckRoute(duckOnState()") <
     sendSeg.indexOf("runPlan(text)") &&
   sendSeg.indexOf("duckRoute(duckOnState()") <
     sendSeg.indexOf("runAgent(text)") &&
   sendSeg.includes("duckSend(text)"));
const duckSeg = src.split("/*@@DUCKMODE@@*/")[1]
  .split("Roadmap G16")[0];
ck("DUCK glue: the duck send's only endpoint is /api/chat " +
   "(no agent, no plan, no context fetch, no persona suffix)",
   count(duckSeg, '"/api/') === 1 &&
   duckSeg.includes('"/api/chat"') &&
   !duckSeg.includes("runAgent") &&
   !duckSeg.includes("runPlan(") &&
   !duckSeg.includes("agentQueue") &&
   !duckSeg.includes("personaSuffix(") &&
   duckSeg.includes("content: DUCK_SYSTEM"));
ck("DUCK glue: mode entry/exit push dividers, disable " +
   "and restore the Agent/Plan toggles, and never clear " +
   "history",
   count(duckSeg, 'role: "divider"') === 2 &&
   duckSeg.includes("el.disabled = true") &&
   duckSeg.includes("el.disabled = false") &&
   duckSeg.includes("duckPriorToggles") &&
   !duckSeg.includes("history.length = 0") &&
   !duckSeg.includes("history.splice"));
ck("DUCK glue: summarize marks the reply as the note " +
   "entry and exits through duckSetMode",
   duckSeg.includes('duck: summarizing ? "note" : true') &&
   duckSeg.includes("duckSend(duckSummarizeText()") &&
   duckSeg.includes("duckSetMode(false)"));
ck("DUCK glue: saved duck entries render their badges " +
   "back (loadHistory passes duckBadgeFor)",
   count(src, "duckBadgeFor(m)") === 2 &&
   src.includes('addMsg("YOU", m.content, false,'));
ck("DUCK glue: the voice loop rides the EXISTING paths - " +
   "composer recogniser for input, speechSynthesis + " +
   "speakText for output, cancel for barge-in",
   duckSeg.includes("startComposerDictation") &&
   duckSeg.includes("voicePromptAvailable()") &&
   duckSeg.includes("SpeechSynthesisUtterance") &&
   duckSeg.includes("speakText(duckLastReply)") &&
   duckSeg.includes("speechSynthesis.cancel()"));
ck("DUCK glue: the native callbacks delegate while the " +
   "duck owns the recogniser (state, partial, final + " +
   "the composer-mic stand-down)",
   count(src, "window.__ghostDuckVoice.owns()") === 4 &&
   src.includes("window.__ghostDuckVoice.state(") &&
   src.includes("window.__ghostDuckVoice.partial(") &&
   src.includes("window.__ghostDuckVoice.final("));
ck("DUCK glue: model-down entry is refused with the " +
   "reason, toggle unchecked",
   duckSeg.includes("The duck needs the model:") &&
   duckSeg.includes("tgl.checked = false"));

/* ---------- html + manifest pins ---------- */
ck("DUCK html: toggle + bar + controls exist, and the " +
   "toggle label states the no-code contract",
   html.includes('id="duckToggle"') &&
   html.includes('id="duckBar"') &&
   html.includes('id="duckMic"') &&
   html.includes('id="duckStop"') &&
   html.includes('id="duckHandsFree"') &&
   html.includes('id="duckSpeak"') &&
   html.includes('id="duckSummarize"') &&
   html.includes('id="duckPrivacy"') &&
   html.includes('id="duckStatus"') &&
   html.split('id="duckToggle"')[1].split("</label>")[0]
     .includes("never writes code or touches files"));
ck("DUCK train: manifest at 3.63.0 / 262, permissions " +
   "still exactly 8 (no new permission for voice - " +
   "RECORD_AUDIO was already there)",
   manifestXml.includes('android:versionName="3.63.0"') &&
   manifestXml.includes('android:versionCode="262"') &&
   (manifestXml.match(/<uses-permission /g) || [])
     .length === 8);
ck("DUCK census: the raw-HTML census in main.js is " +
   "unchanged at 101",
   (src.match(/innerHTML/g) || []).length === 101);

console.log("DUCKMODE HARNESS: " + passed + " passed, " +
  failed + " failed");
process.exit(failed ? 1 : 0);
