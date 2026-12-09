// v3.64.0 Demo maker.
//
// Static pins over the web sources, both servers and
// the Android shell, plus live drives of the
// extracted @@DEMOMAKER@@ pure block: the GIF
// encoder is proven by an INDEPENDENT from-spec
// decoder written for this harness (header, the
// NETSCAPE2.0 loop extension, per-frame graphic
// control delays, image descriptors, and a full
// LZW decode whose pixels must reproduce the
// fixture frames exactly - including a 200x200
// stress frame that forces code-size growth and
// dictionary resets). The frame plan, the real-
// timing delays, the static-page detector, the
// size-cap reduce plan and the store-ZIP round
// trip (CRC cross-checked against a second,
// table-free CRC implementation) are all driven
// with fixtures whose answers are known by
// construction. The phone's WebView recording
// itself needs a device; the bridge's pure rules
// are pinned by DmTest on the JVM side.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(
  apk + "app/src/main/java/com/ghostide/app/IdeServer.java",
  "utf8");
const mainActivity = readFileSync(
  apk + "app/src/main/java/com/ghostide/app/MainActivity.java",
  "utf8");
const demoSupport = readFileSync(
  apk + "app/src/main/java/com/ghostide/app/DemoSupport.java",
  "utf8");
const manifest = readFileSync(
  apk + "app/src/main/AndroidManifest.xml", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- web: pure block ---------- */
ck("DEMO web: @@DEMOMAKER@@ block + test hook, exactly once",
   count(src, "/*@@DEMOMAKER@@*/") === 1 &&
   count(src, "/*@@DEMOMAKER-END@@*/") === 1 &&
   src.includes("window.__ghostDemoMaker"));
const block = src.slice(src.indexOf("/*@@DEMOMAKER@@*/"),
  src.indexOf("/*@@DEMOMAKER-END@@*/"));
ck("DEMO web: the block is pure (no network, no DOM, " +
   "no storage, no clock reads)",
   !block.includes("fetch(") &&
   !block.includes("document.") &&
   !block.includes("localStorage") &&
   !block.includes("Date.now()") &&
   !block.includes("new Date"));
const window = {};
new Function("window", block)(window);
const DM = window.__ghostDemoMaker;

ck("DEMO web: the stated sets (viewports, durations, " +
   "fps steps, caps)",
   JSON.stringify(DM.DEMO_VIEWPORTS.map((v) => [v.w, v.h]))
   === JSON.stringify([[360, 640], [768, 1024],
     [1280, 800]]) &&
   JSON.stringify(DM.DEMO_DURATIONS)
     === JSON.stringify([5, 10, 15, 20, 30]) &&
   JSON.stringify(DM.DEMO_FPS_STEPS.map((s) =>
     [s.fps, s.intervalMs]))
   === JSON.stringify([[4, 250], [2, 500], [1, 1000],
     [0.5, 2000]]) &&
   DM.DEMO_DIR === "demos" &&
   DM.DEMO_MAX_FRAMES === 120 &&
   DM.DEMO_PIXEL_BUDGET === 24000000 &&
   DM.DEMO_GIF_CAP === 6000000);

/* ---------- frame plan ---------- */
let plan = DM.demoPlan(10, 250, 360, 640);
ck("DEMO plan: 10 s at 250 ms on the phone viewport "
   + "is 41 frames, uncapped",
   plan.wanted === 41 && plan.frames === 41 &&
   !plan.capped && plan.spanMs === 10000);
plan = DM.demoPlan(30, 250, 1280, 800);
ck("DEMO plan: 30 s at 250 ms on the desktop "
   + "viewport hits the pixel budget at 23 frames",
   plan.wanted === 121 && plan.frames === 23 &&
   plan.capped && plan.cappedBy === "pixel budget");
plan = DM.demoPlan(30, 250, 360, 640);
ck("DEMO plan: 30 s at 250 ms on the phone viewport "
   + "is capped at 104 frames by the pixel budget",
   plan.wanted === 121 && plan.frames === 104 &&
   plan.capped);
plan = DM.demoPlan(5, 2000, 768, 1024);
ck("DEMO plan: 5 s at 2 s intervals is 3 frames",
   plan.wanted === 3 && plan.frames === 3 &&
   !plan.capped && plan.spanMs === 4000);

/* ---------- real-timing delays ---------- */
ck("DEMO delays: delays come from the real capture "
   + "times, the last frame gets the interval, "
   + "2 cs is the floor",
   JSON.stringify(DM.demoDelaysCs([0, 260, 540, 1500],
     250)) === JSON.stringify([26, 28, 96, 25]) &&
   JSON.stringify(DM.demoDelaysCs([0, 5], 250))
     === JSON.stringify([2, 25]));

/* ---------- static-page detector ---------- */
function img(w, h, fill) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = fill[0]; data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2]; data[i * 4 + 3] = fill[3];
  }
  return { width: w, height: h, data };
}
const stillA = img(4, 3, [10, 20, 30, 255]);
const stillB = img(4, 3, [10, 20, 30, 255]);
const movedB = img(4, 3, [10, 20, 30, 255]);
movedB.data[5] = 99;
ck("DEMO static: identical first frames read equal, "
   + "one moved pixel or another size does not",
   DM.demoPixelsEqual(stillA, stillB) &&
   !DM.demoPixelsEqual(stillA, movedB) &&
   !DM.demoPixelsEqual(stillA, img(5, 3,
     [10, 20, 30, 255])) &&
   !DM.demoPixelsEqual(stillA, null));

/* ---------- the GIF round trip ---------- */
function lzwDecode(data, minCodeSize) {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  let codeSize, dict, nextCode, prev;
  const reset = () => {
    codeSize = minCodeSize + 1;
    dict = new Map();
    nextCode = eoi + 1;
    prev = -1;
  };
  reset();
  const out = [];
  let bitPos = 0;
  const read = () => {
    let code = 0;
    for (let i = 0; i < codeSize; i++) {
      const byte = data[bitPos >> 3] || 0;
      code |= ((byte >> (bitPos & 7)) & 1) << i;
      bitPos++;
    }
    return code;
  };
  const strOf = (code) =>
    code < clear ? [code] : dict.get(code);
  while (true) {
    const code = read();
    if (code === clear) { reset(); continue; }
    if (code === eoi) break;
    if (prev < 0) {
      out.push(...strOf(code));
      prev = code;
      continue;
    }
    let entry;
    if (code === nextCode) {
      const ps = strOf(prev);
      entry = ps.concat(ps[0]);
    } else {
      entry = strOf(code).slice();
    }
    out.push(...entry);
    if (nextCode <= 4095) {
      const ps = strOf(prev);
      dict.set(nextCode, ps.concat(entry[0]));
      nextCode++;
      if (nextCode === (1 << codeSize) && codeSize < 12)
        codeSize++;
    }
    prev = code;
  }
  return new Uint8Array(out);
}
function parseGif(u8) {
  let pos = 0;
  const guard = () => {
    if (pos > u8.length)
      throw new Error("gif walk ran off the end");
  };
  const header = String.fromCharCode(
    ...u8.slice(0, 6));
  pos = 6;
  const w = u8[pos] | (u8[pos + 1] << 8);
  const h = u8[pos + 2] | (u8[pos + 3] << 8);
  const packed = u8[pos + 4];
  pos += 7;
  let gct = null;
  if (packed & 0x80) {
    const n = 3 * (1 << ((packed & 7) + 1));
    gct = u8.slice(pos, pos + n);
    pos += n;
  }
  let loop = null;
  const frames = [];
  let delay = 0;
  while (pos < u8.length) {
    const b = u8[pos++];
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = u8[pos++];
      if (label === 0xf9) {
        const sz = u8[pos++];
        delay = u8[pos + 1] | (u8[pos + 2] << 8);
        pos += sz + 1;
      } else if (label === 0xff) {
        const sz = u8[pos++];
        const app = String.fromCharCode(
          ...u8.slice(pos, pos + sz));
        pos += sz;
        let first = true;
        while (true) {
          const n = u8[pos++];
          if (n === 0) break;
          if (app === "NETSCAPE2.0" && first)
            loop = u8[pos + 1] | (u8[pos + 2] << 8);
          first = false;
          pos += n;
          guard();
        }
      } else {
        while (true) {
          const n = u8[pos++];
          if (n === 0) break;
          pos += n;
          guard();
        }
      }
    } else if (b === 0x2c) {
      const iw = u8[pos + 4] | (u8[pos + 5] << 8);
      const ih = u8[pos + 6] | (u8[pos + 7] << 8);
      const pk = u8[pos + 8];
      pos += 9;
      let pal = gct;
      if (pk & 0x80) {
        const n = 3 * (1 << ((pk & 7) + 1));
        pal = u8.slice(pos, pos + n);
        pos += n;
      }
      const minCode = u8[pos++];
      const data = [];
      while (true) {
        const n = u8[pos++];
        if (n === 0) break;
        for (let i = 0; i < n; i++) data.push(u8[pos++]);
        guard();
      }
      frames.push({ delay, w: iw, h: ih, palette: pal,
        indices: lzwDecode(new Uint8Array(data),
          minCode) });
      delay = 0;
    } else {
      throw new Error("bad block byte " + b);
    }
  }
  return { header, w, h, loop, frames };
}
function framePixels(parsed, fi) {
  const f = parsed.frames[fi];
  const out = [];
  for (let i = 0; i < f.indices.length; i++) {
    const o = f.indices[i] * 3;
    out.push([f.palette[o], f.palette[o + 1],
      f.palette[o + 2]]);
  }
  return out;
}
function imgPixels(im) {
  const out = [];
  for (let p = 0; p < im.width * im.height; p++)
    out.push(DM.demoComposite(im.data, p * 4));
  return out;
}
const f1 = { width: 8, height: 4,
  data: new Uint8ClampedArray(8 * 4 * 4) };
for (let y = 0; y < 4; y++)
  for (let x = 0; x < 8; x++) {
    const o = (y * 8 + x) * 4;
    const c = x < 4 ? [255, 0, 0] : [0, 0, 255];
    f1.data[o] = c[0]; f1.data[o + 1] = c[1];
    f1.data[o + 2] = c[2]; f1.data[o + 3] = 255;
  }
const f2 = { width: 8, height: 4,
  data: new Uint8ClampedArray(8 * 4 * 4) };
for (let y = 0; y < 4; y++)
  for (let x = 0; x < 8; x++) {
    const o = (y * 8 + x) * 4;
    const c = y < 2 ? [0, 200, 0] : [255, 255, 0];
    f2.data[o] = c[0]; f2.data[o + 1] = c[1];
    f2.data[o + 2] = c[2]; f2.data[o + 3] = 255;
  }
const gif = DM.demoEncodeGif([f1, f2], [25, 50]);
const parsed = parseGif(gif);
ck("DEMO gif: header, logical size, loop-forever "
   + "extension, one descriptor per frame",
   parsed.header === "GIF89a" && parsed.w === 8 &&
   parsed.h === 4 && parsed.loop === 0 &&
   parsed.frames.length === 2);
ck("DEMO gif: the graphic-control delays are the "
   + "given centiseconds",
   parsed.frames[0].delay === 25 &&
   parsed.frames[1].delay === 50);
ck("DEMO gif: the LZW decode reproduces both "
   + "fixture frames pixel for pixel",
   JSON.stringify(framePixels(parsed, 0))
     === JSON.stringify(imgPixels(f1)) &&
   JSON.stringify(framePixels(parsed, 1))
     === JSON.stringify(imgPixels(f2)));
ck("DEMO gif: encoding is deterministic and "
   + "mismatched sizes are refused",
   DM.demoEncodeGif([f1, f2], [25, 50])
     .every((b, i) => b === gif[i]) &&
   DM.demoEncodeGif([f1, img(9, 4, [0, 0, 0, 255])],
     [25, 25]) === null &&
   DM.demoEncodeGif([], []) === null);
/* Stress: 200x200 from 16 colours in a pattern
   whose every colour reaches the quantizer's
   sample - forces code growth + dictionary resets. */
const stress = { width: 200, height: 200,
  data: new Uint8ClampedArray(200 * 200 * 4) };
const stressPal = [];
for (let i = 0; i < 16; i++)
  stressPal.push([i * 16, 255 - i * 16, (i * 37) % 256]);
for (let p = 0; p < 200 * 200; p++) {
  const c = stressPal[(p >> 1) % 16];
  stress.data[p * 4] = c[0];
  stress.data[p * 4 + 1] = c[1];
  stress.data[p * 4 + 2] = c[2];
  stress.data[p * 4 + 3] = 255;
}
const stressGif = DM.demoEncodeGif([stress], [10]);
const stressParsed = parseGif(stressGif);
ck("DEMO gif: a 200x200 stress frame survives the "
   + "LZW round trip exactly (dictionary growth "
   + "and resets included)",
   stressParsed.frames.length === 1 &&
   JSON.stringify(framePixels(stressParsed, 0))
     === JSON.stringify(imgPixels(stress)));

/* ---------- the frames ZIP ---------- */
function crc32Slow(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++)
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1))
        : (c >>> 1);
  }
  return (c ^ 0xffffffff) >>> 0;
}
const zipEntries = [
  { name: "frame-000.png",
    bytes: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) },
  { name: "frame-001.png",
    bytes: new Uint8Array([137, 80, 78, 71, 4, 5]) },
  { name: "README.txt",
    bytes: new TextEncoder().encode("hello frames\n") }];
const zip = DM.demoZipStore(zipEntries);
let zpos = 0;
const zOut = [];
while (zip[zpos] === 0x50 && zip[zpos + 1] === 0x4b
    && zip[zpos + 2] === 0x03 && zip[zpos + 3] === 0x04) {
  const size = zip[zpos + 18] | (zip[zpos + 19] << 8)
    | (zip[zpos + 20] << 16)
    | (zip[zpos + 21] << 24);
  const crc = (zip[zpos + 14] | (zip[zpos + 15] << 8)
    | (zip[zpos + 16] << 16)
    | (zip[zpos + 17] << 24)) >>> 0;
  const nl = zip[zpos + 26] | (zip[zpos + 27] << 8);
  const el = zip[zpos + 28] | (zip[zpos + 29] << 8);
  const name = String.fromCharCode(
    ...zip.slice(zpos + 30, zpos + 30 + nl));
  const dataStart = zpos + 30 + nl + el;
  zOut.push({ name, crc,
    bytes: zip.slice(dataStart, dataStart + size) });
  zpos = dataStart + size;
}
ck("DEMO zip: local headers walk to exactly the "
   + "stored entries, bytes intact, CRCs right "
   + "under two independent implementations",
   zOut.length === 3 &&
   zOut.every((e, i) => e.name === zipEntries[i].name
     && e.bytes.every((b, j) =>
       b === zipEntries[i].bytes[j])
     && e.crc === crc32Slow(zipEntries[i].bytes)
     && e.crc === DM.demoCrc32(zipEntries[i].bytes)) &&
   zip[zpos] === 0x50 && zip[zpos + 1] === 0x4b &&
   zip[zpos + 2] === 0x01 && zip[zpos + 3] === 0x02);

/* ---------- the size-cap reduce plan ---------- */
ck("DEMO reduce: an over-cap GIF at 1280x800/4 fps "
   + "steps down to the phone viewport with the "
   + "computed estimate",
   (() => {
     const r = DM.demoReducePlan({ bytes: 12000000,
       w: 1280, h: 800, fpsIdx: 0, durationSec: 10 });
     return r && r.w === 360 && r.h === 640 &&
       r.fpsIdx === 0 && r.durationSec === 10 &&
       r.frames === 41 && r.estBytes === 4813043;
   })());
ck("DEMO reduce: an in-cap GIF needs no plan",
   DM.demoReducePlan({ bytes: 5000000, w: 360,
     h: 640, fpsIdx: 2, durationSec: 10 }) === null);
ck("DEMO estimate: bytes scale with pixels x frames",
   DM.demoEstimateBytes(10, 100, 100, 250) === 25000);

/* ---------- copy + names ---------- */
ck("DEMO copy: the clip label states frames + fps, "
   + "never a video claim",
   DM.demoClipLabel(2) === "clip (frames at 2 fps)" &&
   DM.demoClipLabel(0.5)
     === "clip (frames at 0.5 fps)");
ck("DEMO copy: the format line states there is no "
   + "MP4 and why (screen-record permission)",
   DM.demoFormatLine().includes("There is no MP4")
   && DM.demoFormatLine().includes(
     "screen-record permission"));
ck("DEMO copy: the intro scopes recording to the "
   + "previewed page, not the IDE",
   DM.demoIntroLines().join(" ").includes(
     "your project's page, not the IDE itself") &&
   DM.demoIntroLines().join(" ").includes(
     "stills, not a video stream"));
ck("DEMO copy: the static warning is the pinned "
   + "sentence",
   DM.demoStaticWarning()
     === "This page doesn't change over time - "
       + "the clip will be a still. It is still "
       + "recording; stop now if that is not what "
       + "you wanted.");
ck("DEMO copy: the desktop state is the honest "
   + "unavailable text",
   DM.demoDesktopLines()[0].startsWith(
     "Recording isn't available here") &&
   DM.demoDesktopLines()[0].includes("phone app") &&
   DM.demoDesktopLines()[0].includes(
     "same limit as visual snapshots"));
ck("DEMO names: the file base is sanitized, sized "
   + "and stamped",
   DM.demoFileBase("pages/about us.html", 360, 640,
     "20261208-203000")
   === "demo-pages_about_us.html-360x640-"
     + "20261208-203000");
ck("DEMO readme: page, viewport, per-frame timing "
   + "and the partial label",
   (() => {
     const t = DM.demoReadmeText({ page: "index.html",
       w: 360, h: 640, frames: 2,
       delaysMs: [250, 500], partial: true });
     return t.includes("Page: index.html") &&
       t.includes("Viewport: 360 x 640") &&
       t.includes("frame-000.png - 250 ms") &&
       t.includes("frame-001.png - 500 ms") &&
       t.includes("partial clip") &&
       t.includes("not a video stream");
   })());

/* ---------- web: glue pins ---------- */
ck("DEMO glue: Tools button + palette + i18n + wiring",
   html.includes('id="toolDemoMaker"') &&
   src.includes('$("toolDemoMaker").onclick = openDemoMaker') &&
   src.includes('{ title: "Demo maker", run: () => '
     + '$("toolDemoMaker").click() }') &&
   src.includes('toolDemoMaker: { en: "Demo maker"'));
ck("DEMO glue: the panel refuses on SSH workspaces first",
   src.includes("async function openDemoMaker() {\n"
     + "  if (sshRefuse()) return;"));
ck("DEMO glue: recording rides the bridge ticket "
   + "pull (start / pull frames / stop)",
   src.includes("window.GhostNative.startDemoCapture(")
   && src.includes(
     "window.GhostNative.takeDemoFrame(ticket)")
   && src.includes(
     "window.GhostNative.stopDemoCapture(ticket)")
   && src.includes("function demoCanCapture()"));
ck("DEMO glue: exports land in demos/ through the "
   + "binary route, partial clips are labelled",
   src.includes('DEMO_DIR + "/" + base + ".gif"') &&
   src.includes('DEMO_DIR + "/" + base + "-frames.zip"')
   && src.includes('fetch("/api/file64"') &&
   src.includes('(rec.partial ? " (partial)" : "")')
   && src.includes("Recording stopped early - keeping"));
ck("DEMO glue: no bridge means Record starts disabled "
   + "and the static warning renders from the block",
   src.includes("recBtn.disabled = !canCap") &&
   src.includes("pvDiv(els.warnBox, demoStaticWarning(),"));

/* ---------- servers ---------- */
ck("DEMO server: census unchanged at 219 desktop / "
   + "168 Java route occurrences (no new routes - "
   + "exports ride the existing binary file route)",
   (serverPy.match(/parsed\.path ==/g) || []).length
     === 220 &&
   (ideServer.match(/path\.equals\("\/api/g) || [])
     .length === 169);

/* ---------- the shell ---------- */
ck("DEMO shell: the bridge offers start / pull / "
   + "stop and the pure rules exist",
   mainActivity.includes(
     "public int startDemoCapture(final String url,")
   && mainActivity.includes(
     "public String takeDemoFrame(int ticket)")
   && mainActivity.includes(
     "public void stopDemoCapture(int ticket)")
   && mainActivity.includes("startDemoSession(")
   && demoSupport.includes(
     "static String validateSession(") &&
   demoSupport.includes(
     "MAX_TOTAL_PNG_BYTES = 7000000"));
ck("DEMO shell: NO screen-record machinery anywhere "
   + "in the session path (no MediaProjection, no "
   + "MediaRecorder, no consent intent)",
   !mainActivity.includes("MediaProjection") &&
   !mainActivity.includes("MediaRecorder") &&
   !mainActivity.includes(
     "createScreenCaptureIntent") &&
   !demoSupport.includes("MediaProjection"));
ck("DEMO shell: the manifest still carries exactly "
   + "the same 8 permissions",
   (manifest.match(/<uses-permission/g) || []).length
     === 8 &&
   !manifest.includes("MEDIA_PROJECTION"));

console.log("DEMOMAKER: " + passed + " passed, "
  + failed + " failed");
if (failed) process.exit(1);
