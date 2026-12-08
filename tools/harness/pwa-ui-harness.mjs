// v3.61.0 Make it a PWA converter.
//
// Static pins over the web sources and both servers,
// plus live drives of the extracted @@PWA@@ pure
// block over fixture projects: a bare project audits
// as exactly the missing items and generates a
// manifest / service worker / wiring set whose
// re-audit is all-pass; a project with a hand-written
// manifest is graded present-but-invalid where it is
// wrong and is never overwritten without the diff +
// the explicit choice (glue pins); the icon renderer
// is checked pixel-exact (maskable corners are the
// background, the centre is the source), and its
// output is encoded into real PNGs whose headers are
// decoded back at exactly 192x192 and 512x512.
import { readFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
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

/* ---------- web: pure block ---------- */
ck("PWA web: @@PWA@@ block + test hook, exactly once",
   count(src, "/*@@PWA@@*/") === 1 &&
   count(src, "/*@@PWA-END@@*/") === 1 &&
   src.includes("window.__ghostPwa"));
const block = src.slice(src.indexOf("/*@@PWA@@*/"),
  src.indexOf("/*@@PWA-END@@*/"));
/* The generated service worker is a string the
   block BUILDS, not code it runs - its fetch( is
   data. The purity scan skips that one builder. */
const blockCode = block.slice(0,
    block.indexOf("function pwaSwBuild"))
  + block.slice(block.indexOf("function pwaWireHtml"));
ck("PWA web: the block is pure (no network, no DOM, " +
   "no storage, no clock reads)",
   !blockCode.includes("fetch(") &&
   !blockCode.includes("document.") &&
   !blockCode.includes("localStorage") &&
   !blockCode.includes("Date.now()") &&
   !blockCode.includes("new Date"));
const window = {};
new Function("window", block)(window);
const PW = window.__ghostPwa;
ck("PWA web: the stated defaults and caps",
   PW.PWA_DEFAULT_THEME === "#171a21" &&
   PW.PWA_DEFAULT_BACKGROUND === "#ffffff" &&
   PW.PWA_PRECACHE_MAX_FILE === 2097152 &&
   PW.PWA_PRECACHE_MAX_TOTAL === 26214400 &&
   JSON.stringify(PW.PWA_ICON_SIZES) === "[192,512]");

/* ---------- fixture A: a bare project ---------- */
const htmlA = "<!DOCTYPE html>\n<html>\n<head>\n"
  + "<title>Weather Tiles</title>\n"
  + "<meta name=\"description\" content=\"Tiny "
  + "weather tiles\">\n</head>\n<body>\n"
  + "<h1>Hi</h1>\n</body>\n</html>\n";
const metaA = PW.pwaExtractMeta(htmlA);
ck("PWA meta: title and description come out of "
   + "the page; no theme, link or registration",
   metaA.title === "Weather Tiles" &&
   metaA.description === "Tiny weather tiles" &&
   metaA.themeColor === "" &&
   !metaA.hasManifestLink && !metaA.hasThemeMeta &&
   !metaA.hasSwRegister);
const factsA = { entryFound: true,
  entryPath: "index.html", manifestFound: false,
  manifestPath: "", manifestError: "",
  manifest: null, swFound: false, swPath: "",
  swHasFetch: false, wiringManifest: false,
  wiringTheme: false, wiringSw: false,
  swRegWhere: "", scannedJs: 0 };
const itemsA = PW.pwaAudit(factsA);
const byIdA = {};
for (const it of itemsA) byIdA[it.id] = it.status;
ck("PWA audit A: a bare project passes only the "
   + "entry item; the other ten are missing",
   itemsA.length === 11 &&
   byIdA.entry === "pass" &&
   ["manifest", "name", "start", "display",
    "icons", "sw", "swfetch", "link-manifest",
    "link-theme", "link-sw"].every(
     (id) => byIdA[id] === "missing") &&
   PW.pwaSummaryLine(itemsA)
     === "1 pass · 10 missing · 0 invalid");

/* ---------- fixture C: theme-colour prefill ---- */
const htmlC = "<html><head><title>T</title>"
  + "<meta name=\"theme-color\" content=\"#3a7bd5\">"
  + "</head><body></body></html>";
ck("PWA prefill C: a meta theme-color is the "
   + "prefill; without one the stated default is",
   PW.pwaPrefill(PW.pwaExtractMeta(htmlC), "X")
     .themeColor === "#3a7bd5" &&
   PW.pwaPrefill(metaA, "X").themeColor
     === PW.PWA_DEFAULT_THEME &&
   PW.pwaPrefill(metaA, "X").name
     === "Weather Tiles");

/* ---------- generation from fixture A ---------- */
const fieldsA = Object.assign(
  PW.pwaPrefill(metaA, "proj"),
  { startUrl: "index.html" });
const iconsA = PW.pwaIconEntries("icons/");
const manTextA = PW.pwaManifestText(fieldsA, iconsA);
const manA = PW.pwaManifestParse(manTextA);
ck("PWA generate A: the manifest parses and "
   + "carries the prefilled values + icon set",
   manA.ok && manA.manifest.name === "Weather Tiles"
   && manA.manifest.short_name === "Weather Tile"
   && manA.manifest.description
     === "Tiny weather tiles"
   && manA.manifest.start_url === "index.html"
   && manA.manifest.display === "standalone"
   && manA.manifest.theme_color === "#171a21"
   && manA.manifest.icons.length === 3
   && manA.manifest.icons[0].src
     === "icons/icon-192.png"
   && manA.manifest.icons[2].purpose === "maskable");
const filesA = [
  { path: "index.html", type: "file", size: 300 },
  { path: "style.css", type: "file", size: 500 },
  { path: "app.js", type: "file", size: 2000 },
  { path: "manifest.json", type: "file", size: 400 },
  { path: "big.png", type: "file", size: 3000000 },
  { path: "service-worker.js", type: "file",
    size: 1000 },
  { path: "node_modules/x.js", type: "file",
    size: 100 },
  { path: "notes.md", type: "file", size: 50 }];
const planA = PW.pwaPrecachePlan(filesA,
  { swDir: "", swPath: "service-worker.js" });
ck("PWA generate A: the precache list is exactly "
   + "the static shell; the oversize file and the "
   + "worker itself are excluded by name + reason",
   JSON.stringify(planA.include) === JSON.stringify(
     ["app.js", "index.html", "manifest.json",
      "style.css"]) &&
   planA.excluded.length === 2 &&
   planA.excluded.some((e) => e.path === "big.png"
     && e.reason.includes("2 MB")) &&
   planA.excluded.some((e) =>
     e.path === "service-worker.js"
     && e.reason.includes("never precached")) &&
   planA.skipped === 2);
const cacheA = PW.pwaCacheName(fieldsA.name,
  planA.include);
const swA = PW.pwaSwBuild(cacheA, planA.include,
  "index.html");
ck("PWA generate A: the service worker precaches "
   + "exactly the plan, has a fetch handler and a "
   + "hashed cache name",
   swA.includes("const CACHE = \"" + cacheA + "\"")
   && swA.includes("\"./index.html\"")
   && swA.includes("\"./manifest.json\"")
   && !swA.includes("big.png")
   && PW.pwaSwHasFetch(swA)
   && cacheA.indexOf("weather-tiles-v") === 0);
const wiredA = PW.pwaWireHtml(htmlA,
  { manifestHref: "manifest.json",
    themeColor: "#171a21",
    swPath: "service-worker.js" });
ck("PWA generate A: the wiring adds exactly the "
   + "three insertions",
   JSON.stringify(wiredA.added) === JSON.stringify(
     ["manifest link", "theme-color meta",
      "service worker registration"]) &&
   wiredA.html.includes(
     "<link rel=\"manifest\" href=\"manifest.json\">")
   && wiredA.html.includes(
     "<meta name=\"theme-color\" "
     + "content=\"#171a21\">")
   && wiredA.html.includes(
     "navigator.serviceWorker.register("
     + "\"service-worker.js\")"));
const diffA = PW.pwaDiffLines(htmlA, wiredA.html);
const plusA = diffA.filter((l) => l.t === "+");
const minusA = diffA.filter((l) => l.t === "-");
ck("PWA generate A: the wiring diff is additions "
   + "only - 2 head lines + the 5-line script",
   minusA.length === 0 && plusA.length === 7 &&
   plusA[0].s.includes("rel=\"manifest\"") &&
   plusA[6].s.includes("</script>"));
const metaA2 = PW.pwaExtractMeta(wiredA.html);
const itemsA2 = PW.pwaAudit({
  entryFound: true, entryPath: "index.html",
  manifestFound: true,
  manifestPath: "manifest.json", manifestError: "",
  manifest: manA.manifest, swFound: true,
  swPath: "service-worker.js", swHasFetch: true,
  wiringManifest: metaA2.hasManifestLink,
  wiringTheme: metaA2.hasThemeMeta,
  wiringSw: metaA2.hasSwRegister,
  swRegWhere: "the entry page", scannedJs: 0 });
ck("PWA verify A: after generating, the re-audit "
   + "is all pass",
   itemsA2.every((it) => it.status === "pass") &&
   PW.pwaSummaryLine(itemsA2)
     === "11 pass · 0 missing · 0 invalid");

/* ---------- fixture B: hand-written files ------ */
const manTextB = "{\n  \"name\": \"Hand App\",\n"
  + "  \"start_url\": \"./\",\n"
  + "  \"display\": \"browser\",\n"
  + "  \"icons\": [],\n"
  + "  \"custom_key\": 7\n}\n";
const manB = PW.pwaManifestParse(manTextB);
const itemsB = PW.pwaAudit({
  entryFound: true, entryPath: "index.html",
  manifestFound: true,
  manifestPath: "manifest.json", manifestError: "",
  manifest: manB.manifest, swFound: true,
  swPath: "sw.js", swHasFetch: true,
  wiringManifest: true, wiringTheme: true,
  wiringSw: true, swRegWhere: "the entry page",
  scannedJs: 0 });
const byIdB = {};
for (const it of itemsB) byIdB[it.id] = it.status;
ck("PWA audit B: a present-but-wrong manifest "
   + "grades invalid on display and icons, pass "
   + "elsewhere",
   manB.ok && byIdB.manifest === "pass" &&
   byIdB.name === "pass" && byIdB.start === "pass"
   && byIdB.display === "invalid" &&
   byIdB.icons === "invalid" &&
   byIdB.sw === "pass" && byIdB.swfetch === "pass");
const improvedB = PW.pwaManifestImprove(
  manB.manifest,
  { name: "Hand App", shortName: "Hand",
    description: "", startUrl: "./",
    scope: "./", display: "standalone",
    themeColor: "#171a21",
    backgroundColor: "#ffffff" },
  PW.pwaIconEntries("icons/"));
ck("PWA improve B: the wizard's fields win, the "
   + "author's other keys survive",
   improvedB.display === "standalone" &&
   improvedB.custom_key === 7 &&
   improvedB.icons.length === 3 &&
   improvedB.start_url === "./");
ck("PWA glue: an existing manifest or service "
   + "worker is left byte-identical when the user "
   + "chooses leave-mine-alone (the plan builder "
   + "gates both on the mode selects)",
   src.includes("pwaManifestMode") &&
   src.includes("pwaSwMode") &&
   src.includes("$(\"pwaManifestMode\").value "
     + "=== \"leave\"") &&
   src.includes("$(\"pwaSwMode\").value "
     + "=== \"leave\"") &&
   src.includes("Leave mine alone"));
const badMan = PW.pwaManifestParse("{not json");
ck("PWA audit B: an unparseable manifest is "
   + "invalid with the parse error as evidence",
   !badMan.ok && badMan.error.length > 0 &&
   PW.pwaAudit({ entryFound: true,
     entryPath: "index.html", manifestFound: true,
     manifestPath: "manifest.json",
     manifestError: badMan.error, manifest: null,
     swFound: false, swPath: "", swHasFetch: false,
     wiringManifest: true, wiringTheme: false,
     wiringSw: false, swRegWhere: "",
     scannedJs: 0 })
     .find((i) => i.id === "manifest").status
     === "invalid");

/* ---------- fixture D: the icons --------------- */
function solidImg(w, h, rgba) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = rgba[0]; data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2]; data[i * 4 + 3] = rgba[3];
  }
  return { width: w, height: h, data };
}
function px(img, x, y) {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1],
    img.data[i + 2], img.data[i + 3]];
}
const srcRed = solidImg(100, 100, [255, 0, 0, 255]);
const bgD = [23, 26, 33];
const geoD = PW.pwaIconGeometry(100, 100, 512, true);
ck("PWA icons D: maskable geometry is the 80% "
   + "safe zone, centred",
   geoD.box === 409 && geoD.dw === 409 &&
   geoD.dh === 409 && geoD.dx === 51 &&
   geoD.dy === 51);
const maskD = PW.pwaRenderIcon(srcRed, 512, bgD, true);
ck("PWA icons D: the maskable corners are the "
   + "background and the centre is the source",
   JSON.stringify(px(maskD, 0, 0))
     === JSON.stringify([23, 26, 33, 255]) &&
   JSON.stringify(px(maskD, 50, 50))
     === JSON.stringify([23, 26, 33, 255]) &&
   JSON.stringify(px(maskD, 256, 256))
     === JSON.stringify([255, 0, 0, 255]) &&
   JSON.stringify(px(maskD, 51, 51))
     === JSON.stringify([255, 0, 0, 255]));
const fullD = PW.pwaRenderIcon(srcRed, 512, bgD,
  false);
ck("PWA icons D: a plain icon is covered edge to "
   + "edge; a wide source letterboxes centred",
   JSON.stringify(px(fullD, 0, 0))
     === JSON.stringify([255, 0, 0, 255]) &&
   PW.pwaIconGeometry(200, 100, 192, false).dh
     === 96 &&
   PW.pwaIconGeometry(200, 100, 192, false).dy
     === 48);
/* A real PNG round trip: encode the pure renders
   with a minimal stored-filter PNG writer (the
   app encodes through the canvas; the pixels are
   what is ours), then decode the headers back. */
const CRC_TABLE = (() => {
  const t = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++)
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf)
    c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat(
    [Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(img) {
  const raw = Buffer.alloc(
    img.height * (1 + img.width * 4));
  for (let y = 0; y < img.height; y++) {
    raw[y * (1 + img.width * 4)] = 0;
    Buffer.from(img.data.buffer, y * img.width * 4,
      img.width * 4).copy(raw,
      y * (1 + img.width * 4) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0))]);
}
function pngSize(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47)
    return null;
  return { w: buf.readUInt32BE(16),
    h: buf.readUInt32BE(20) };
}
const png192 = encodePng(
  PW.pwaRenderIcon(srcRed, 192, bgD, false));
const png512 = encodePng(
  PW.pwaRenderIcon(srcRed, 512, bgD, false));
const sz192 = pngSize(png192);
const sz512 = pngSize(png512);
ck("PWA icons D: the renders encode to real PNGs "
   + "at exactly 192x192 and 512x512",
   sz192 && sz192.w === 192 && sz192.h === 192 &&
   sz512 && sz512.w === 512 && sz512.h === 512);
const idatAt = png512.indexOf("IDAT") - 4;
const idatLen = png512.readUInt32BE(idatAt);
const rawBack = inflateSync(png512.subarray(
  idatAt + 8, idatAt + 8 + idatLen));
ck("PWA icons D: the 512 PNG's pixels survive the "
   + "round trip (centre red, corner background "
   + "for the maskable render)",
   rawBack[(256 * (1 + 512 * 4)) + 1 + 256 * 4]
     === 255 &&
   (() => {
     const mp = encodePng(maskD);
     const at = mp.indexOf("IDAT") - 4;
     const ln = mp.readUInt32BE(at);
     const rb = inflateSync(
       mp.subarray(at + 8, at + 8 + ln));
     return rb[1] === 23 && rb[2] === 26
       && rb[3] === 33;
   })());
ck("PWA icons: candidates rank icon-named files "
   + "first, then the largest",
   PW.pwaIconCandidates([
     { path: "photo.jpg", type: "file", size: 9000 },
     { path: "favicon.png", type: "file", size: 800 },
     { path: "app.js", type: "file", size: 5000 }])
     .map((c) => c.path).join(",")
     === "favicon.png,photo.jpg" &&
   PW.pwaTileColors("#171a21").fg.join(",")
     === "255,255,255" &&
   PW.pwaTileColors("#ffffff").fg.join(",")
     === "23,26,33");

/* ---------- copy honesty + glue + servers ------ */
ck("PWA copy: the serving truth names the LAN "
   + "link as not a secure context, never oversold",
   PW.pwaServingLines().join(" ").includes(
     "NOT a secure context") &&
   PW.pwaServingLines().join(" ").includes(
     "plain http://") &&
   PW.pwaServingLines().join(" ").includes(
     "localhost") &&
   PW.pwaIntroLines().join(" ").includes(
     "never overwritten silently"));
ck("PWA glue: Tools button + palette + i18n + "
   + "SSH refusal first",
   html.includes('id="toolPwa"') &&
   src.includes('$("toolPwa").onclick = openPwaWizard')
   && src.includes('{ title: "Make it a PWA", run: '
     + '() => $("toolPwa").click() }') &&
   src.includes('toolPwa: { en: "Make it a PWA"') &&
   src.includes("async function openPwaWizard() {\n"
     + "  if (sshRefuse()) return;"));
ck("PWA glue: writes ride the normal save path "
   + "and the binary route; the re-check runs "
   + "after writing",
   src.includes('postJson("/api/file"') &&
   src.includes('fetch("/api/file64"') &&
   src.includes('"/api/raw?path="') &&
   src.includes("After generating") &&
   src.includes("pwaRenderIcon(src, size, bg"));
ck("PWA servers: zero new routes - census stays "
   + "219 desktop / 168 Java",
   (serverPy.match(/parsed\.path ==/g) || []).length
     === 219 &&
   (ideServer.match(/path\.equals\("\/api/g) || [])
     .length === 168);

console.log("PWA: " + passed + " passed, "
  + failed + " failed");
if (failed) process.exit(1);
