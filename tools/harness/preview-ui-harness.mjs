// v3.61.0 Live-reload web preview + QR.
//
// Static pins over the web sources and both servers,
// plus live drives of the extracted @@PREVIEW@@ pure
// block. The QR encoder is verified three independent
// ways: (1) the data codewords for "HELLO WORLD" at
// version 1-M equal the hand-derived bit-packing
// vector; (2) the format/version information fields
// satisfy their BCH divisibility by construction; and
// (3) a full DECODER written for this harness reads
// the produced matrices back - format info, unmasking,
// zigzag, de-interleaving, Reed-Solomon syndrome check
// (definitional: a valid block evaluates to zero at
// every generator root), byte-mode payload - and must
// recover the exact input strings.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(
  apk + "app/src/main/java/com/ghostide/app/IdeServer.java",
  "utf8");
const pvSupport = readFileSync(
  apk + "app/src/main/java/com/ghostide/app/PreviewSupport.java",
  "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- web: pure block ---------- */
ck("PV web: @@PREVIEW@@ block + test hook, exactly once",
   count(src, "/*@@PREVIEW@@*/") === 1 &&
   count(src, "/*@@PREVIEW-END@@*/") === 1 &&
   src.includes("window.__ghostPreview"));
const block = src.slice(src.indexOf("/*@@PREVIEW@@*/"),
  src.indexOf("/*@@PREVIEW-END@@*/"));
ck("PV web: the block is pure (no fetch, no DOM, " +
   "no storage, no clock reads)",
   !block.includes("fetch(") &&
   !block.includes("document.") &&
   !block.includes("localStorage") &&
   !block.includes("Date.now()") &&
   !block.includes("new Date"));
const window = {};
new Function("window", block)(window);
const PV = window.__ghostPreview;

/* ---------- web: glue pins ---------- */
ck("PV glue: Tools button + panel wiring",
   html.includes('id="toolWebPreview"') &&
   src.includes('$("toolWebPreview").onclick = openWebPreview') &&
   src.includes('{ title: "Web preview", run: () => '
     + '$("toolWebPreview").click() }') &&
   src.includes('toolWebPreview: { en: "Web preview"'));
ck("PV glue: SSH refusal first, shared todoPanel, " +
   "server-driven state",
   src.includes("async function openWebPreview() {\n"
     + "  if (sshRefuse()) return;") &&
   src.includes('$("todoTitle").textContent = "Web preview"') &&
   src.includes('fetch("/api/preview/status")') &&
   src.includes('postJson("/api/preview/start", {') &&
   src.includes('postJson("/api/preview/stop", {})'));
ck("PV glue: QR drawn to a canvas from the encoded "
   + "matrix, link copy + open + stop controls",
   src.includes("function pvDrawQr(canvas, text)") &&
   src.includes("pvQrEncode(text)") &&
   src.includes('navigator.clipboard.writeText(showUrl)') &&
   src.includes('window.open(urls.local, "_blank")'));
ck("PV glue: workspace switch stops the preview",
   src.includes('postJson("/api/preview/stop", {})'
     + ".catch(() => {})"));

/* ---------- QR: hand-derived data vector ---------- */
const hello = PV.pvQrDataCodewords("HELLO WORLD", 1);
const helloWant = [0x40, 0xb4, 0x84, 0x54, 0xc4, 0xc4,
  0xf2, 0x05, 0x74, 0xf5, 0x24, 0xc4, 0x40, 0xec, 0x11,
  0xec];
ck("PV QR: HELLO WORLD data codewords at V1-M equal "
   + "the hand-derived bit-packing vector",
   JSON.stringify(hello) === JSON.stringify(helloWant));
ck("PV QR: an over-long payload at a forced version "
   + "is refused, never truncated",
   PV.pvQrDataCodewords("x".repeat(40), 1) === null);

/* ---------- QR: BCH field checks ---------- */
function polyMod(value, gen) {
  // GF(2) polynomial remainder of value modulo gen.
  const gl = gen.toString(2).length;
  let v = value;
  while (v.toString(2).length >= gl) {
    v ^= gen << (v.toString(2).length - gl);
  }
  return v;
}
let fmtOk = true;
for (let mask = 0; mask < 8; mask++) {
  const f = PV.pvQrFormatBits(mask);
  const raw = f ^ 0x5412;
  if (polyMod(raw, 0x537) !== 0) fmtOk = false;
  if ((raw >>> 10) !== mask) fmtOk = false; // level M = 00
}
ck("PV QR: format bits for all 8 masks are BCH-valid "
   + "and carry level M + the mask", fmtOk);
let verOk = true;
for (let v = 7; v <= 10; v++) {
  const bits = PV.pvQrVersionBits(v);
  if ((bits >>> 12) !== v) verOk = false;
  if (polyMod(bits, 0x1f25) !== 0) verOk = false;
}
ck("PV QR: version bits for V7-V10 are BCH-valid "
   + "and carry the version", verOk);

/* ---------- QR: the independent decoder ---------- */
const DEC_ECC = { 1: [10, [[1, 16]]], 2: [16, [[1, 26]]],
  3: [26, [[1, 44]]], 4: [18, [[2, 32]]],
  5: [24, [[2, 43]]], 6: [16, [[4, 27]]],
  7: [18, [[4, 31]]], 8: [22, [[2, 38], [2, 39]]],
  9: [22, [[3, 36], [2, 37]]],
  10: [26, [[4, 43], [1, 44]]] };
const DEC_ALIGN = { 1: [], 2: [6, 18], 3: [6, 22],
  4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38],
  8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
const DEC_MASKS = [
  (r, c) => (r + c) % 2 === 0, (r, c) => r % 2 === 0,
  (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => (r * c) % 2 + (r * c) % 3 === 0,
  (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0,
  (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0];
const D_GEXP = [], D_GLOG = [];
(function () {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    D_GEXP[i] = x; D_GLOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++)
    D_GEXP[i] = D_GEXP[i - 255];
})();
function decFunctionMap(version) {
  const size = version * 4 + 17;
  const fn = [];
  for (let r = 0; r < size; r++)
    fn.push(new Array(size).fill(false));
  const mark = (r, c) => {
    if (r >= 0 && r < size && c >= 0 && c < size)
      fn[r][c] = true;
  };
  for (let i = 0; i < size; i++) { mark(6, i); mark(i, 6); }
  const box = (cr, cc) => {
    for (let dr = -4; dr <= 4; dr++)
      for (let dc = -4; dc <= 4; dc++)
        mark(cr + dr, cc + dc);
  };
  box(3, 3); box(3, size - 4); box(size - 4, 3);
  const centers = DEC_ALIGN[version];
  for (const r of centers)
    for (const c of centers) {
      if ((r === centers[0] && c === centers[0])
          || (r === centers[0]
              && c === centers[centers.length - 1])
          || (r === centers[centers.length - 1]
              && c === centers[0])) continue;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++)
          mark(r + dr, c + dc);
    }
  for (let i = 0; i <= 5; i++) mark(i, 8);
  mark(7, 8); mark(8, 8); mark(8, 7);
  for (let i = 9; i < 15; i++) mark(8, 14 - i);
  for (let i = 0; i < 8; i++) mark(8, size - 1 - i);
  for (let i = 8; i < 15; i++) mark(size - 15 + i, 8);
  mark(size - 8, 8);
  if (version >= 7)
    for (let i = 0; i < 18; i++) {
      mark(Math.floor(i / 3), size - 11 + (i % 3));
      mark(size - 11 + (i % 3), Math.floor(i / 3));
    }
  return fn;
}
function decReadFormat(m) {
  let v = 0;
  const get = (i) => {
    if (i <= 5) return m[i][8];
    if (i === 6) return m[7][8];
    if (i === 7) return m[8][8];
    if (i === 8) return m[8][7];
    return m[8][14 - i];
  };
  for (let i = 0; i < 15; i++) v |= (get(i) & 1) << i;
  return v ^ 0x5412;
}
function decSyndromesZero(cw, ecLen) {
  // A valid RS block evaluates to 0 at a^0..a^(ecLen-1)
  // (Horner over GF(256), coefficients highest first).
  for (let i = 0; i < ecLen; i++) {
    let acc = 0;
    for (const b of cw) {
      const mul = acc === 0 ? 0
        : D_GEXP[(D_GLOG[acc] + i) % 255];
      acc = mul ^ b;
    }
    if (acc !== 0) return false;
  }
  return true;
}
function pvDecode(modules) {
  const size = modules.length;
  const version = (size - 17) / 4;
  const fmt = decReadFormat(modules);
  const levelBits = (fmt >>> 13) & 3;
  const mask = (fmt >>> 10) & 7;
  if (levelBits !== 0) throw new Error("not level M");
  const fn = decFunctionMap(version);
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const up = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      const r = up ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (fn[r][c]) continue;
        let v = modules[r][c];
        if (DEC_MASKS[mask](r, c)) v ^= 1;
        bits.push(v);
      }
    }
  }
  const cws = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    cws.push(b);
  }
  const [ecLen, groups] = DEC_ECC[version];
  const blocks = [];
  for (const [cnt, per] of groups)
    for (let k = 0; k < cnt; k++)
      blocks.push({ dataLen: per, data: [], ecc: [] });
  const maxData = Math.max(...blocks.map((b) => b.dataLen));
  let p = 0;
  for (let i = 0; i < maxData; i++)
    for (const b of blocks)
      if (i < b.dataLen) b.data.push(cws[p++]);
  for (let i = 0; i < ecLen; i++)
    for (const b of blocks) b.ecc.push(cws[p++]);
  for (const b of blocks)
    if (!decSyndromesZero(b.data.concat(b.ecc), ecLen))
      throw new Error("RS syndrome nonzero");
  const dataBytes = [];
  for (const b of blocks) dataBytes.push(...b.data);
  let bp = 0;
  const take = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const byte = dataBytes[Math.floor(bp / 8)];
      v = (v << 1) | ((byte >>> (7 - (bp % 8))) & 1);
      bp++;
    }
    return v;
  };
  const mode = take(4);
  if (mode !== 4) throw new Error("not byte mode");
  const len = take(version <= 9 ? 8 : 16);
  const out = [];
  for (let i = 0; i < len; i++) out.push(take(8));
  return new TextDecoder().decode(new Uint8Array(out));
}
const roundTrips = [
  "HELLO WORLD",
  "http://127.0.0.1:5173/preview/index.html?k=abc123",
  "http://192.168.1.42:18763/preview/index.html"
    + "?k=0123456789abcdeffedcba9876543210",
  "https://192.168.1.42:5173/preview/sub/page.html"
    + "?k=0123456789abcdeffedcba9876543210",
  "x".repeat(200)];
let rtOk = true, rtDetail = "";
for (const t of roundTrips) {
  try {
    const enc = PV.pvQrEncode(t);
    if (!enc) { rtOk = false; rtDetail = "null encode"; break; }
    const back = pvDecode(enc.modules);
    if (back !== t) {
      rtOk = false;
      rtDetail = "mismatch at length " + t.length;
      break;
    }
  } catch (e) {
    rtOk = false; rtDetail = e.message; break;
  }
}
ck("PV QR: the independent decoder recovers every "
   + "round-trip payload (incl. LAN URLs and a "
   + "200-char payload) with zero RS syndromes"
   + (rtOk ? "" : " - " + rtDetail), rtOk);
ck("PV QR: a 214-char payload exceeds V10-M and "
   + "encodes to null, honestly",
   PV.pvQrEncode("x".repeat(214)) === null);
const v1 = PV.pvQrEncode("HELLO WORLD");
ck("PV QR: V1 geometry - size 21, finder row dark, "
   + "separator light, timing alternates, dark module "
   + "at (13, 8)",
   v1.size === 21 && v1.version === 1 &&
   v1.modules[0].slice(0, 7).every((v) => v === 1) &&
   v1.modules[0][7] === 0 &&
   v1.modules[6][8] === 1 && v1.modules[6][9] === 0 &&
   v1.modules[13][8] === 1);
const v2 = PV.pvQrEncode("http://127.0.0.1:5173/");
ck("PV QR: V2 alignment pattern center is dark",
   v2.version === 2 && v2.modules[18][18] === 1 &&
   v2.modules[16][16] === 1 &&
   v2.modules[17][17] === 0);

/* ---------- URLs + state copy ---------- */
const stShare = { active: true, entry: "index.html",
  share: true, token: "tok123", port: 18763,
  tls: false, ips: ["192.168.1.42"], phone: true,
  lastFiles: [], lastCssOnly: false };
const u1 = PV.pvUrls(stShare);
ck("PV urls: LAN URL is the phone's http address "
   + "with the entry and the token",
   u1.lan === "http://192.168.1.42:18763/preview/"
     + "index.html?k=tok123" &&
   u1.local === "http://127.0.0.1:18763/preview/"
     + "index.html?k=tok123");
const u2 = PV.pvUrls({ ...stShare, tls: true,
  port: 5173, phone: false });
ck("PV urls: desktop LAN mode rides https",
   u2.lan.startsWith("https://192.168.1.42:5173/"));
const u3 = PV.pvUrls({ ...stShare, share: false });
ck("PV urls: sharing off has no LAN URL",
   u3.lan === null && u3.local !== null);
const u4 = PV.pvUrls({ ...stShare, entry: "sub/a b.html" });
ck("PV urls: entry segments are encoded, slashes kept",
   u4.lan.includes("/preview/sub/a%20b.html"));
const u5 = PV.pvUrls({ active: false });
ck("PV urls: off means no URLs",
   u5.local === null && u5.lan === null);
ck("PV copy: off and this-device-only lines",
   PV.pvStateLines({ active: false })[0]
     === "Web preview is off." &&
   PV.pvStateLines({ ...stShare, share: false })[0]
     .startsWith("This device only"));
ck("PV copy: sharing states the Wi-Fi exposure in "
   + "plain words",
   PV.pvStateLines(stShare)[0].includes(
     "Anyone on this Wi-Fi can open this link while "
     + "sharing is on."));
ck("PV copy: sharing with no reachable address says "
   + "why (desktop loopback bind / phone no address)",
   PV.pvStateLines({ ...stShare, ips: [],
     phone: false })[0].includes("GHOST_IDE_HOST") &&
   PV.pvStateLines({ ...stShare, ips: [],
     phone: true })[0].includes("no Wi-Fi address"));
ck("PV copy: the last-change line names files and "
   + "the CSS swap",
   PV.pvStateLines({ ...stShare,
     lastFiles: ["style.css"], lastCssOnly: true })
     .some((l) => l.includes("Last change: style.css")
       && l.includes("stylesheets swapped")));

/* ---------- servers: routes + posture ---------- */
ck("PV server: census 220 desktop / 175 Java route "
   + "occurrences after the 3 new control routes",
   (serverPy.match(/parsed\.path ==/g) || []).length
     === 220 &&
   (ideServer.match(/path\.equals\("\/api/g) || [])
     .length === 175);
ck("PV server: control routes on both servers, "
   + "host-only on both",
   serverPy.includes('"/api/preview/status"') &&
   serverPy.includes('"/api/preview/start"') &&
   serverPy.includes('"/api/preview/stop"') &&
   ideServer.includes('"/api/preview/status"') &&
   ideServer.includes('"/api/preview/start"') &&
   ideServer.includes('"/api/preview/stop"') &&
   serverPy.includes("web preview is controlled ") &&
   ideServer.includes("web preview is controlled "));
ck("PV server: the gate is one pure decision on each "
   + "side, with the brief's three refusals",
   serverPy.includes("def _preview_gate(") &&
   pvSupport.includes("static String[] gate(") &&
   serverPy.includes('"LAN sharing is off for this preview"') &&
   pvSupport.includes('"LAN sharing is off for this preview"') &&
   serverPy.includes('"a valid preview link is required"') &&
   pvSupport.includes('"a valid preview link is required"'));
ck("PV server: serving refuses under SSH on both "
   + "sides and never leaves the workspace root",
   serverPy.includes("def _pv_serve(self, parsed):") &&
   serverPy.includes('{"error": SSH_REFUSAL,') &&
   ideServer.includes("private void pvServe(") &&
   ideServer.includes("SshRemote.REFUSAL"));
ck("PV server: saves bump the generation on both "
   + "sides (file write + rename + delete)",
   count(serverPy, "_preview_note_change") >= 3 &&
   count(ideServer, "pvNoteChange") >= 3);
ck("PV server: the external-edit poller exists on "
   + "both sides at 1.5 s",
   serverPy.includes("def _preview_poll_loop():") &&
   serverPy.includes("PREVIEW_POLL_SECONDS = 1.5") &&
   ideServer.includes("PV_POLL_MS = 1500"));
ck("PV phone: LAN sharing rebinds the socket and "
   + "stopping binds back (two owners since Companion: "
   + "preview share OR companion, loopback only when "
   + "both are off)",
   ideServer.includes("synchronized void setLanBound(")
   && ideServer.includes("private void updateLanBound()")
   && ideServer.includes("previewShare = pvActive && pvShare;")
   && ideServer.includes("boolean companionOn = companion != null")
   && ideServer.includes(
     "setLanBound(previewShare || companionOn);")
   && count(ideServer, "updateLanBound();") >= 3);

/* ---------- servers: the snippet is one string ---- */
const pySnippet = execFileSync("python3", ["-c",
  "import server; print(server.PREVIEW_SNIPPET)"],
  { cwd: ide, env: { ...process.env,
    HOME: "/tmp/pv-harness-home",
    PYTHONDONTWRITEBYTECODE: "1" },
    encoding: "utf8" }).trim();
const snipStart = pvSupport.indexOf("SNIPPET =");
const javaSnippetText = pvSupport.slice(snipStart,
  pvSupport.indexOf('</script>"', snipStart)
    + '</script>"'.length);
const javaSnippet = [...javaSnippetText.matchAll(
  /"((?:[^"\\]|\\.)*)"/g)]
  .map((mm) => mm[1].replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\")).join("");
ck("PV snippet: the desktop and phone servers inject "
   + "the byte-identical reload client",
   pySnippet === javaSnippet &&
   pySnippet.includes("/preview/__events?since=") &&
   pySnippet.includes("cssOnly"));

console.log("\npreview harness: " + passed + " passed, "
  + failed + " failed");
if (failed) process.exit(1);
