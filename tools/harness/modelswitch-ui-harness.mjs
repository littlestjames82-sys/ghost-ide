// v3.39.0 Mid-chat model switching.
//
// Static pins over the web sources and both servers,
// plus a live drive of the extracted @@MODELSWITCH@@
// block against a fake inference layer.
//
// Findings this build started from: on the phone the
// model lived entirely in the native layer - Models
// (SharedPreferences "modelVariant") is the source of
// truth, LlamaBrain holds ONE handle (load() frees
// first, synchronized with generate()), and the app
// menu's Use action swapped by brain.free() +
// loadModelAndStart(), which replaces the whole
// WebView page (the conversation survived only
// because history is localStorage-persisted). The
// IdeServer /api/model/switch route existed but only
// refused. On desktop, server.py's MODEL/MODEL_NAME
// are the source of truth; /api/models/active set the
// active model and terminated the running server but
// never restarted it ("use Start model to load it"),
// and the Settings path switcher did the same.
//
// What shipped: the chat header's static tag became
// a picker over INSTALLED models. The MODELSWITCH
// block owns listing normalization (phone listing
// shape + desktop store shape), the one switch
// decision (refused while an agent run or a streaming
// reply is active - never swapped under a run, never
// silently deferred), the context-fit rule (turns
// window, then fit to the ACTIVE model's declared
// window: phone variants are served at N_CTX 4096,
// desktop at 8192) and the stateful switcher. A
// successful switch appends ONE divider entry to the
// history (role "divider": persisted in the session
// record, rendered back as a system line, never sent
// to a model) and nothing else in the history moves.
// The phone swap happens in place on the existing
// /api/model/switch route (GET lists, POST swaps
// with rollback + the MainActivity load marker); the
// desktop swap rides /api/models/active with
// chatSwitch:true (stop, start, wait, roll back).
// No new routes on either server: census unchanged.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(shell + "IdeServer.java", "utf8");
const manifestXml = readFileSync(apk +
  "app/src/main/AndroidManifest.xml", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- web sources ---------- */
const blkStart = src.indexOf("/*@@MODELSWITCH@@*/");
const blkEnd = src.indexOf("/*@@MODELSWITCH-END@@*/");
ck("MODELSWITCH web: @@MODELSWITCH@@ block + test " +
   "hook, exactly once",
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostModelSwitch") &&
   count(src, "/*@@MODELSWITCH@@*/") === 1);
ck("MODELSWITCH web: the chat head's static tag is " +
   "now the picker + state span",
   html.includes('id="chatModelSel"') &&
   html.includes('id="chatModelState"') &&
   !html.includes('<span class="tag">Qwen2.5-Coder 7B'));
ck("MODELSWITCH web: glue wires listing, swap, " +
   "lock and refresh to the switcher",
   src.includes("fetchModelListing") &&
   src.includes('fetch("/api/model/switch")') &&
   src.includes('fetch("/api/models/store")') &&
   src.includes('postJson("/api/model/switch", { id })') &&
   src.includes('{ id, chatSwitch: true }') &&
   src.includes("setModelSwitchLock") &&
   src.includes("refreshChatModels();") &&
   src.includes('$("chatModelSel").onchange'));
ck("MODELSWITCH web: the composer lock is real " +
   "(textarea + send + picker disabled, switching " +
   "state shown)",
   src.includes("ta.disabled = !!on;") &&
   src.includes("btn.disabled = !!on;") &&
   src.includes('"switching model…"'));
ck("MODELSWITCH web: dividers are part of the " +
   "saved record (push + render-back), and the " +
   "divider push is the switcher's only history " +
   "write",
   src.includes('history.push({ role: "divider", content: text })') &&
   src.includes('if (m.role === "divider")') &&
   src.includes('addMsg("SYSTEM", m.content)'));
ck("MODELSWITCH web: sends fit history to the " +
   "active model's window and meter a trim",
   src.includes("msHistoryForModel(history,") &&
   src.includes("activeModelCtxTokens()") &&
   src.includes("older message(s) left out of this send"));

/* ---------- servers ---------- */
ck("MODELSWITCH desktop: the chatSwitch swap waits " +
   "for the new model and rolls back on failure",
   serverPy.includes("def _switch_chat_model(mid):") &&
   serverPy.includes("def _wait_model_up(timeout_s):") &&
   serverPy.includes('data.get("chatSwitch")') &&
   serverPy.includes('"restored": restored') &&
   serverPy.includes('"ctxTokens": 8192'));
ck("MODELSWITCH desktop: an outside llama-server " +
   "is honestly unswappable",
   serverPy.includes("a llama-server started "
     .replace(" ", " ") ) &&
   serverPy.includes("outside GhostIDE is running"));
ck("MODELSWITCH phone: /api/model/switch lists " +
   "(GET) and swaps in place (POST) with rollback",
   ideServer.includes('method.equals("GET")') &&
   ideServer.includes("chatModelsJson()") &&
   ideServer.includes("switchChatModelJson(") &&
   ideServer.includes("Models.select(ctx, prev.id)") &&
   ideServer.includes('putString("loadMarker",') &&
   !ideServer.includes("models from the app menu"));
ck("MODELSWITCH versions: manifest + both servers " +
   "at 3.47.0 / 246, permissions still exactly 8",
   manifestXml.includes('android:versionName="3.47.0"') &&
   manifestXml.includes('android:versionCode="246"') &&
   count(manifestXml, "<uses-permission") === 8 &&
   serverPy.includes('APP_VERSION = "3.47.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.47.0";'));
ck("MODELSWITCH census: no new routes on either " +
   "server (206 desktop / 142 Java)",
   (serverPy.match(/parsed\.path ==/g) || []).length === 206 &&
   (ideServer.match(/path\.equals\("\/api/g) || []).length === 142);

/* ---------- live drive ---------- */
const blk = src.slice(blkStart, blkEnd);
const fakeWindow = {};
const hook = new Function("window",
  blk + "\nreturn window.__ghostModelSwitch;")(fakeWindow);

const rawPhone = {
  platform: "phone", ctxTokens: 8000, activeId: "a",
  models: [
    { id: "a", label: "Model A", bytes: 100,
      installed: true, active: true, ctxTokens: 8000 },
    { id: "b", label: "Model B", bytes: 200,
      installed: true, ctxTokens: 1000 },
    { id: "c", label: "Model C", bytes: 300,
      installed: false, ctxTokens: 1000 } ] };
const listing = hook.msNormalizeListing(rawPhone, "phone");
ck("MODELSWITCH drive: phone listing normalizes " +
   "(active, ctx, installed flags)",
   listing.activeId === "a" && listing.models.length === 3 &&
   listing.models[0].active === true &&
   listing.models[1].ctxTokens === 1000 &&
   listing.models[2].installed === false);

/* A conversation: 10 messages of 800 chars each
   (200 est. tokens apiece), snapshotted so a switch
   can be proven byte-for-byte non-destructive. */
function seedHistory() {
  const h = [];
  for (let i = 0; i < 5; i++) {
    h.push({ role: "user", content: "u" + i + " " +
      "x".repeat(795) });
    h.push({ role: "assistant", content: "a" + i + " " +
      "y".repeat(795) });
  }
  return h;
}

function makeEnv(history, postSwitchImpl, flags) {
  const env = {
    locks: [], dividers: [], postCalls: 0,
    fetchListing: async () => listing,
    postSwitch: async (id) => {
      env.postCalls++;
      return postSwitchImpl(id);
    },
    isAgentRunning: () => !!(flags && flags.agent),
    isChatBusy: () => !!(flags && flags.stream),
    getHistory: () => history,
    pushDivider: (text) => {
      env.dividers.push(text);
      history.push({ role: "divider", content: text });
    },
    setLock: (on) => env.locks.push(on),
    reserveTokens: () => 100,
    systemAllowance: () => 100,
  };
  return env;
}

/* (a)+(b)+(c): a good switch mid-chat. */
{
  const history = seedHistory();
  const before = JSON.stringify(history);
  const env = makeEnv(history, async (id) => ({
    ok: true, activeId: id, modelName: "Model B" }), {});
  const sw = hook.msCreateSwitcher(env);
  await sw.refresh();
  const r = await sw.switchTo("b");
  const after = JSON.stringify(history.slice(0, 10));
  ck("MODELSWITCH drive (a): switch preserves the " +
     "history + session record byte-for-byte, one " +
     "divider appended",
     r.ok === true && after === before &&
     history.length === 11 &&
     history[10].role === "divider" &&
     JSON.parse(JSON.stringify(history))[10].content
       === env.dividers[0]);
  ck("MODELSWITCH drive (b): the divider names the " +
     "switch and the trim the smaller window forces",
     env.dividers[0] ===
       "🔀 Switched to Model B (from Model A) · " +
       "context trimmed to fit Model B's window" &&
     r.trimmed === true);
  ck("MODELSWITCH drive (c): the composer lock " +
     "engages for the swap and releases after",
     JSON.stringify(env.locks) === "[true,false]" &&
     sw.state.switching === false &&
     sw.state.activeId === "b");
}

/* (d): a failed load restores the previous model. */
{
  const history = seedHistory();
  const before = JSON.stringify(history);
  const env = makeEnv(history, async () => ({
    ok: false, error: "kaboom", restored: true,
    activeId: "a" }), {});
  const sw = hook.msCreateSwitcher(env);
  await sw.refresh();
  const r = await sw.switchTo("b");
  ck("MODELSWITCH drive (d): failed load -> previous " +
     "model restored, honest result, no divider, " +
     "history untouched",
     r.ok === false && r.reason === "load-failed" &&
     r.restored === true && r.error === "kaboom" &&
     sw.state.activeId === "a" &&
     env.dividers.length === 0 &&
     JSON.stringify(history) === before &&
     JSON.stringify(env.locks) === "[true,false]");
}

/* (e): context assembly for the new model. */
{
  const history = seedHistory();
  history.splice(3, 0, { role: "divider",
    content: "🔀 earlier switch" });
  const fit = hook.msHistoryForModel(history, 0, {
    ctxTokens: 1000, systemTokens: 100,
    reserveTokens: 100 });
  ck("MODELSWITCH drive (e): the fitted send window " +
     "keeps the newest messages that fit, drops the " +
     "oldest, never carries dividers",
     fit.trimmed === true && fit.dropped === 6 &&
     fit.kept.length === 4 &&
     fit.kept.every((m) => m.role !== "divider") &&
     fit.kept[3].content.startsWith("a4"));
  const win = hook.msHistoryForModel(history, 2, {
    ctxTokens: 8000, systemTokens: 0, reserveTokens: 0 });
  ck("MODELSWITCH drive (e): the turns window " +
     "applies before the fit (2 turns = 4 messages)",
     win.kept.length === 4 && win.trimmed === false &&
     win.kept[0].content.startsWith("u3"));
  ck("MODELSWITCH drive (e): no trim note when the " +
     "target window is not smaller",
     hook.msTrimNoteNeeded(seedHistory(), 1000, 8000,
       100, 100) === false &&
     hook.msTrimNoteNeeded(seedHistory(), 8000, 1000,
       100, 100) === true);
}

/* (f): never swap under a running agent / stream. */
{
  const history = seedHistory();
  const envA = makeEnv(history, async () => ({
    ok: true, activeId: "b" }), { agent: true });
  const swA = hook.msCreateSwitcher(envA);
  await swA.refresh();
  const rA = await swA.switchTo("b");
  const envS = makeEnv(history, async () => ({
    ok: true, activeId: "b" }), { stream: true });
  const swS = hook.msCreateSwitcher(envS);
  await swS.refresh();
  const rS = await swS.switchTo("b");
  ck("MODELSWITCH drive (f): agent run / streaming " +
     "reply refuse the switch before any swap call " +
     "or lock",
     rA.ok === false && rA.reason === "agent" &&
     rA.text.includes("never swapped under a") &&
     rS.ok === false && rS.reason === "stream" &&
     envA.postCalls === 0 && envS.postCalls === 0 &&
     envA.locks.length === 0 && envS.locks.length === 0);
  const envC = makeEnv(history, async () => ({
    ok: true }), {});
  const swC = hook.msCreateSwitcher(envC);
  await swC.refresh();
  const rC = await swC.switchTo("c");
  const rSame = await swC.switchTo("a");
  ck("MODELSWITCH drive (f): an uninstalled model " +
     "and the already-active model refuse too",
     rC.ok === false && rC.reason === "not-installed" &&
     rSame.ok === false && rSame.reason === "same" &&
     envC.postCalls === 0);
}

/* (g): the desktop shape, and the honest empty. */
{
  const storeShape = {
    active: { id: "7b", name: "Qwen2.5-Coder-7B" },
    ctxTokens: 8192,
    models: [
      { id: "7b", name: "Qwen2.5-Coder-7B Instruct",
        role: "chat", bytes: 4683073536,
        installed: true },
      { id: "embed", name: "nomic-embed",
        role: "embedding", bytes: 1, installed: true },
      { id: "3b", name: "Qwen2.5-Coder-3B Instruct",
        role: "chat", bytes: 2104932800,
        installed: false } ] };
  const dl = hook.msNormalizeListing(storeShape,
    "desktop");
  ck("MODELSWITCH drive (g): desktop store shape " +
     "normalizes (chat roles only, active from the " +
     "store, desktop ctx)",
     dl.source === "desktop" && dl.activeId === "7b" &&
     dl.models.length === 2 &&
     dl.models[0].ctxTokens === 8192 &&
     dl.models[0].active === true);
  const empty = hook.msNormalizeListing(null, "phone");
  const envE = makeEnv([], async () => ({ ok: true }),
    {});
  envE.fetchListing = async () => empty;
  const swE = hook.msCreateSwitcher(envE);
  await swE.refresh();
  const rE = await swE.switchTo("a");
  ck("MODELSWITCH drive (g): no listing (no native " +
     "path) reports honestly - empty picker, switch " +
     "refused as not-installed, nothing crashes",
     empty.models.length === 0 && rE.ok === false &&
     rE.reason === "not-installed");
}

console.log("MODELSWITCH (v3.39): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
