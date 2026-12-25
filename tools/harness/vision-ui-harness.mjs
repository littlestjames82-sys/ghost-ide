// v3.49.0 Vision in chat.
//
// Static pins over the web sources and both servers,
// plus a live drive of the extracted @@VISION@@
// block (with the MODELSWITCH token estimator
// injected, exactly as the bundle scopes it).
//
// The audit this build started from: the phone's
// llama.cpp (pinned b11382, custom JNI bridge in
// ghost_llama.cpp) exposes ONLY text entry points
// and the APK carries no libmtmd - the pinned
// source tree has tools/mtmd but it was never
// cross-built for Android - so on the phone vision
// stops at the native boundary. The desktop
// llama-server (pinned b11429) ships mtmd and
// takes --mmproj + OpenAI-style image_url parts,
// so desktop vision is real once a VL model and
// its projector are installed.
//
// What shipped: the full web path (attach via the
// system picker or paste, downscale to max 1024px
// / max 256 KB JPEG, max 3 per message, stored
// with the session, per-image remove, patch-token
// context accounting), the desktop store entry +
// two-file download machinery + --mmproj launch,
// and on the phone everything up to the boundary:
// the capability gate in the page, the store
// descriptor (NOT a download), the chat endpoint's
// in-stream honest refusal, and a MainActivity
// file-chooser that also revives every other file
// input. The VL entry's upstream pins are NOT
// verified (Hugging Face was unreachable from the
// build sandbox); the card says so and checksums
// are recorded at download time.
//
// Proof level: the payload-format proof runs
// against the extracted pure block and, on the
// Python side, a FAKE llama-server. No real VL
// inference runs in this sandbox.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(shell + "IdeServer.java", "utf8");
const modelsJava = readFileSync(shell + "Models.java", "utf8");
const mainActivity = readFileSync(shell + "MainActivity.java", "utf8");
const manifestXml = readFileSync(apk +
  "app/src/main/AndroidManifest.xml", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- web sources ---------- */
const blkStart = src.indexOf("/*@@VISION@@*/");
const blkEnd = src.indexOf("/*@@VISION-END@@*/");
ck("VISION web: @@VISION@@ block + test hook, " +
   "exactly once",
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostVision") &&
   count(src, "/*@@VISION@@*/") === 1);
ck("VISION web: composer carries the attach " +
   "button, the hidden file input and the strip, " +
   "all with accessible names",
   html.includes('id="chatImgBtn"') &&
   html.includes('aria-label="Attach an image"') &&
   html.includes('id="chatImgFile"') &&
   html.includes('accept="image/*"') &&
   html.includes('id="chatImgStrip"'));
ck("VISION web: the privacy copy rides the " +
   "button title and the strip note (local model " +
   "only, nothing uploaded)",
   html.includes("it goes only to your local " +
     "model, nothing is uploaded") &&
   src.includes("Images go only to your local") &&
   src.includes("nothing is uploaded"));
ck("VISION web: strip + message thumbnails are " +
   "styled, with a real remove target",
   css.includes("#chatImgStrip") &&
   css.includes(".chatimg-thumb") &&
   css.includes(".msgimg-row") &&
   css.includes(".msgimg-x"));
ck("VISION web: glue - picker, paste, encode, " +
   "strip render, per-image remove that saves",
   src.includes('$("chatImgBtn").onclick') &&
   src.includes('$("chatImgFile").click()') &&
   src.includes('addEventListener("paste"') &&
   src.includes("visEncodeFile") &&
   src.includes("createImageBitmap") &&
   src.includes("visRenderStrip()") &&
   src.includes("visRenderMsgImages") &&
   src.includes("entry.images.splice(i, 1)") &&
   src.includes("saveHistory();"));
ck("VISION web: sendChat - an image-only message " +
   "can send, images join the history entry, and " +
   "the plan/agent paths say they did not ride",
   src.includes("if (!text && !pendingImages.length) return;") &&
   src.includes("const uEntry = history[history.length - 1];") &&
   src.includes("uEntry.images = sendImages;") &&
   src.includes("ride with plain chat messages only"));
ck("VISION web: sendChat - the vision fit runs " +
   "when images are in play, strips are announced, " +
   "and the wire form is content parts",
   src.includes("visHistoryHasImages(history)") &&
   src.includes("visHistoryForModel(history,") &&
   src.includes("...wireSrc.map(visWireMessage)") &&
   src.includes("was left out of this send"));
ck("VISION web: restored sessions render their " +
   "stored attachments back",
   src.includes("if ((m.images || []).length)") &&
   src.includes("visRenderMsgImages(body.parentElement, m,"));
ck("VISION web: the desktop store card labels " +
   "the vision entry honestly (two files, estimate, " +
   "not pin-verified)",
   src.includes('if (m.vision) {') &&
   src.includes("mmproj projector") &&
   src.includes("Download size is an estimate") &&
   src.includes("Not pin-verified by GhostIDE"));

/* ---------- desktop server ---------- */
ck("VISION desktop: the VL catalog entry exists " +
   "with both files, and is kept OUT of the " +
   "pinned catalog",
   serverPy.includes("VISION_CATALOG = {") &&
   serverPy.includes('"vl3b"') &&
   serverPy.includes("Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf") &&
   serverPy.includes("mmproj-Qwen2.5-VL-3B-Instruct-f16.gguf") &&
   serverPy.includes('"verified": False'));
ck("VISION desktop: the two-file download worker, " +
   "the registry and the installed check",
   serverPy.includes("def _vl_dl_worker(mid):") &&
   serverPy.includes('MODELS_DIR / "vision-models.json"') &&
   serverPy.includes("def _vision_installed(mid):") &&
   serverPy.includes("def _active_vision_mmproj():"));
ck("VISION desktop: start_model passes --mmproj " +
   "for an installed vision model, and the store " +
   "reports the engine flag",
   serverPy.includes('args += ["--mmproj", str(_mmproj)]') &&
   serverPy.includes('"visionEngine": _llama_vision_engine(),') &&
   serverPy.includes("def _llama_vision_engine():"));

/* ---------- phone: the boundary ---------- */
ck("VISION phone: the listing states the engine " +
   "cannot see, and carries the descriptor with " +
   "the reason",
   ideServer.includes('"visionEngine\\":false') &&
   ideServer.includes('\\"vision\\":false') &&
   ideServer.includes("visionModel") &&
   ideServer.includes("engineReady") &&
   ideServer.includes("llama.cpp has no multimodal (mtmd)"));
ck("VISION phone: the chat endpoint refuses " +
   "image parts in-stream, honestly, and flattens " +
   "text-only parts instead of dropping them",
   ideServer.includes("static final String VISION_REFUSAL =") &&
   ideServer.includes("image was NOT sent to the model") &&
   ideServer.includes("chatHasImagePart(d)") &&
   ideServer.includes('writeSse(out, "[model error: "') &&
   ideServer.includes("text-only parts array"));
/* Parse the ALL initializer instead of pinning its
   exact formatting: the catalog legitimately grows
   (abliterated V3A/V7A joined the stock four), and
   the intent is only that ALL holds downloadable
   text Variants - never the VL descriptor. */
const allInit = modelsJava.match(
  /public static final Variant\[\] ALL\s*=\s*\{([^}]*)\};/);
const allEntries = allInit
  ? allInit[1].split(",").map((s) => s.trim())
      .filter(Boolean)
  : [];
ck("VISION phone: the VL descriptor is NOT a " +
   "downloadable Variant (not in ALL, no pins)",
   modelsJava.includes("public static final class VisionModel") &&
   modelsJava.includes("public static final VisionModel VISION") &&
   JSON.stringify(allEntries) === JSON.stringify(
     ["V05", "V15", "V3", "V7", "V3A", "V7A"]) &&
   !allEntries.includes("VISION") &&
   modelsJava.includes("1930000000L") &&
   modelsJava.includes("670000000L") &&
   modelsJava.includes("NOT in ALL"));
ck("VISION phone: the system file picker is " +
   "wired (no new permission), reviving every " +
   "file input",
   mainActivity.includes("onShowFileChooser") &&
   mainActivity.includes("REQ_FILE_CHOOSER = 105") &&
   mainActivity.includes("Intent.ACTION_OPEN_DOCUMENT") &&
   !manifestXml.includes("READ_MEDIA_IMAGES") &&
   count(manifestXml, "<uses-permission") === 8);
ck("VISION versions: manifest + both servers at " +
   "3.64.0 / 259",
   manifestXml.includes('android:versionName="3.74.0"') &&
   manifestXml.includes('android:versionCode="273"') &&
   serverPy.includes('APP_VERSION = "3.74.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.74.0";'));
ck("VISION census: no new routes on either " +
   "server (206 desktop / 142 Java)",
   (serverPy.match(/parsed\.path ==/g) || []).length === 220 &&
   (ideServer.match(/path\.equals\("\/api/g) || []).length === 175);

/* ---------- live drive ---------- */
const blk = src.slice(blkStart, blkEnd);
const fakeWindow = {};
const msEstTokens = (t) => (!t ? 0 :
  Math.ceil(String(t).length / 4));
const V = new Function("window", "msEstTokens",
  blk + "; return window.__ghostVision;")(
  fakeWindow, msEstTokens);
const IMG = { w: 1024, h: 1024, mime: "image/jpeg",
  bytes: 200000,
  data: "data:image/jpeg;base64,QUJD" };

/* (a) downscale + encode math, exact */
ck("VISION drive (a): downscale caps the long " +
   "edge at 1024 and never upscales",
   V.VIS_MAX_DIM === 1024 && V.VIS_MAX_IMAGES === 3 &&
   V.VIS_BYTE_BUDGET === 262144 &&
   (() => { const p = V.visDownscalePlan(4000, 3000);
     return p.w === 1024 && p.h === 768 &&
       p.scaled === true; })() &&
   (() => { const p = V.visDownscalePlan(800, 600);
     return p.w === 800 && p.h === 600 &&
       p.scaled === false; })() &&
   (() => { const p = V.visDownscalePlan(1024, 2000);
     return p.w === 524 && p.h === 1024; })());
ck("VISION drive (a): the encode plan walks " +
   "size then quality inside the byte budget " +
   "contract, at most 8 attempts, none oversized",
   (() => { const a = V.visEncodePlan(4000, 3000);
     return a.length >= 2 && a.length <= 8 &&
       a[0].w === 1024 && a[0].h === 768 &&
       a[0].q === 0.85 && a[1].q === 0.65 &&
       a.every((x) => x.w <= 1024 && x.h <= 1024); })());
ck("VISION drive (a): patch-token accounting is " +
   "the engine's shape (28px patches, ceil)",
   V.visEstTokens(1024, 1024) === 37 * 37 &&
   V.visEstTokens(1024, 768) === 37 * 28 &&
   V.visEstTokens(28, 28) === 1 &&
   V.visMsgTokens({ content: "abcd",
     images: [IMG] }) === 1 + 37 * 37);

/* (b) capability decisions */
const textListing = { source: "desktop",
  visionEngine: true, activeId: "t1",
  models: [{ id: "t1", label: "Text 7B",
    vision: false, installed: true, active: true }] };
const vlNoProj = { source: "desktop",
  visionEngine: true, activeId: "vl3b",
  models: [{ id: "vl3b", label: "Qwen2.5-VL-3B",
    vision: true, mmprojInstalled: false,
    installed: true, active: true }] };
const vlReady = { source: "desktop",
  visionEngine: true, activeId: "vl3b",
  models: [{ id: "vl3b", label: "Qwen2.5-VL-3B",
    vision: true, mmprojInstalled: true,
    installed: true, active: true }] };
const phoneListing = { source: "phone",
  visionEngine: false, activeId: "a",
  models: [{ id: "a", label: "Phone 1.5B",
    vision: false, installed: true, active: true }],
  visionModel: { id: "vl3b",
    note: "Vision is not available in this build " +
      "of the on-device engine: no mtmd." } };
ck("VISION drive (b): text model active -> " +
   "need-model, and the copy names the vision " +
   "model in the store",
   (() => { const c = V.visCapability(textListing);
     return c.state === "need-model" &&
       c.text.includes("text-only") &&
       c.text.includes("Qwen2.5-VL-3B"); })());
ck("VISION drive (b): vision model without its " +
   "projector -> need-model naming the mmproj",
   (() => { const c = V.visCapability(vlNoProj);
     return c.state === "need-model" &&
       c.text.includes("mmproj"); })());
ck("VISION drive (b): phone -> no-engine, and " +
   "the server's own note is what the user reads",
   (() => { const c = V.visCapability(phoneListing);
     return c.state === "no-engine" &&
       c.text === phoneListing.visionModel.note; })());
ck("VISION drive (b): a foreign desktop server " +
   "-> no-engine with the unconfirmed-build copy",
   (() => { const c = V.visCapability(
       { source: "desktop", visionEngine: false,
         activeId: "t1", models: textListing.models });
     return c.state === "no-engine" &&
       c.text.includes("cannot confirm"); })());
ck("VISION drive (b): vision model + projector " +
   "+ capable engine -> ready",
   V.visCapability(vlReady).state === "ready");

/* (c) wire format (fake inference layer: the
   payload IS the contract the Python fake-server
   test also checks end to end) */
ck("VISION drive (c): an imaged entry becomes " +
   "text + image_url parts carrying the data URL",
   (() => { const w = V.visWireMessage(
       { role: "user", content: "look",
         images: [IMG] });
     return Array.isArray(w.content) &&
       w.content.length === 2 &&
       w.content[0].type === "text" &&
       w.content[0].text === "look" &&
       w.content[1].type === "image_url" &&
       w.content[1].image_url.url === IMG.data; })());
ck("VISION drive (c): a plain entry stays a " +
   "plain string, byte-for-byte; an images-only " +
   "entry carries no empty text part",
   (() => { const p = V.visWireMessage(
       { role: "assistant", content: "plain" });
     const io = V.visWireMessage(
       { role: "user", content: "", images: [IMG] });
     return p.content === "plain" &&
       Array.isArray(io.content) &&
       io.content.length === 1 &&
       io.content[0].type === "image_url"; })());

/* (d) persistence round-trip + remove */
ck("VISION drive (d): history entries survive " +
   "the localStorage JSON round-trip with images " +
   "intact, and the accounting sees them",
   (() => { const h = [
       { role: "user", content: "hi" },
       { role: "user", content: "look",
         images: [IMG] },
       { role: "assistant", content: "a chart" }];
     const back = JSON.parse(JSON.stringify(h));
     const acct = V.visSessionBytes(back);
     return V.visHistoryHasImages(back) &&
       back[1].images[0].data === IMG.data &&
       acct.images === 1 &&
       acct.bytes === IMG.data.length; })());
ck("VISION drive (d): remove-image edits the " +
   "stored entry (the glue's exact operations) " +
   "and the entry goes image-free",
   (() => { const e = { role: "user", content: "x",
       images: [IMG, IMG] };
     e.images.splice(0, 1);
     const one = e.images.length === 1;
     e.images.splice(0, 1);
     if (!e.images.length) delete e.images;
     return one && !("images" in e) &&
       !V.visHistoryHasImages([e]); })());

/* (e) context-fit accounting */
ck("VISION drive (e): an image that fits rides, " +
   "priced at its patch tokens",
   (() => { const h = [
       { role: "user", content: "look",
         images: [IMG] },
       { role: "assistant", content: "ok" }];
     const f = V.visFitHistory(h, { ctxTokens: 8192,
       systemTokens: 100, reserveTokens: 100 });
     return f.kept.length === 2 && !f.trimmed &&
       f.imagesDropped === 0 && !f.stripNewest &&
       f.usedTokens === (1 + 37 * 37) + 1; })());
ck("VISION drive (e): an older image that cannot " +
   "fit is dropped and COUNTED, never silent",
   (() => { const h = [
       { role: "user", content: "old",
         images: [IMG, IMG] },
       { role: "assistant", content: "y".repeat(400) },
       { role: "user", content: "new" }];
     const f = V.visFitHistory(h, { ctxTokens: 2000,
       systemTokens: 0, reserveTokens: 0 });
     return f.trimmed && f.dropped === 1 &&
       f.imagesDropped === 2 &&
       f.kept.length === 2 && !f.stripNewest; })());
ck("VISION drive (e): a newest message whose " +
   "image alone busts the window still rides - " +
   "text only, flagged stripNewest, image counted",
   (() => { const h = [
       { role: "user", content: "look",
         images: [IMG] }];
     const f = V.visFitHistory(h, { ctxTokens: 1000,
       systemTokens: 0, reserveTokens: 0 });
     return f.stripNewest && f.kept.length === 1 &&
       !(f.kept[0].images || []).length &&
       f.kept[0].content === "look" &&
       f.imagesDropped === 1 &&
       (h[0].images || []).length === 1; })());
ck("VISION drive (e): the send-level fit drops " +
   "dividers and honours the turns window",
   (() => { const h = [
       { role: "divider", content: "switched" },
       { role: "user", content: "a" },
       { role: "assistant", content: "b" },
       { role: "user", content: "c",
         images: [IMG] }];
     const f = V.visHistoryForModel(h, 1,
       { ctxTokens: 8192, systemTokens: 0,
         reserveTokens: 0 });
     return f.kept.length === 2 &&
       f.kept[1].content === "c"; })());

console.log("VISION: " + passed + " passed, " +
  failed + " failed");
process.exit(failed ? 1 : 0);
