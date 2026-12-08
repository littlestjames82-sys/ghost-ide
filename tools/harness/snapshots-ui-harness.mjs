// v3.60.0 Visual regression snapshots.
//
// Static pins over the web sources, both servers and
// the Android shell, plus live drives of the extracted
// @@SNAPSHOTS@@ pure block with synthetic pixels:
// the diff math is exact (a 100x100 pair with exactly
// 250 pixels changed beyond the threshold reads
// exactly 2.50%), the alpha rule is the stated one
// (composite over white), and the manifest bookkeeping
// (capture -> check -> accept) is driven end to end at
// the pure level. The phone's WebView render itself
// needs a device; the bridge's pure rules are pinned
// by SnTest on the JVM side.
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
const pvSupport = readFileSync(
  apk + "app/src/main/java/com/ghostide/app/PreviewSupport.java",
  "utf8");
const snapSupport = readFileSync(
  apk + "app/src/main/java/com/ghostide/app/SnapshotSupport.java",
  "utf8");
const mainActivity = readFileSync(
  apk + "app/src/main/java/com/ghostide/app/MainActivity.java",
  "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- web: pure block ---------- */
ck("SNAP web: @@SNAPSHOTS@@ block + test hook, exactly once",
   count(src, "/*@@SNAPSHOTS@@*/") === 1 &&
   count(src, "/*@@SNAPSHOTS-END@@*/") === 1 &&
   src.includes("window.__ghostSnapshots"));
const block = src.slice(src.indexOf("/*@@SNAPSHOTS@@*/"),
  src.indexOf("/*@@SNAPSHOTS-END@@*/"));
ck("SNAP web: the block is pure (no network, no DOM, " +
   "no storage, no clock reads)",
   !block.includes("fetch(") &&
   !block.includes("document.") &&
   !block.includes("localStorage") &&
   !block.includes("Date.now()") &&
   !block.includes("new Date"));
const window = {};
new Function("window", block)(window);
const SN = window.__ghostSnapshots;

ck("SNAP web: the viewport set is the stated three",
   JSON.stringify(SN.SNAP_VIEWPORTS.map((v) => [v.w, v.h]))
   === JSON.stringify([[360, 640], [768, 1024],
     [1280, 800]]) &&
   SN.SNAP_DIR === "ghostide-snapshots" &&
   SN.SNAP_MANIFEST_PATH
     === "ghostide-snapshots/manifest.json" &&
   SN.SNAP_THRESHOLD_DEFAULT === 16);
ck("SNAP web: baseline file names are sanitized + sized",
   SN.snapFileName("index.html", 360, 640)
     === "index.html__360x640.png" &&
   SN.snapFileName("pages/about us.html", 768, 1024)
     === "pages_about_us.html__768x1024.png" &&
   SN.snapFileName("a/b/c.html", 1280, 800)
     === "a_b_c.html__1280x800.png" &&
   !SN.snapFileName("../evil.html", 360, 640)
     .includes("/"));

/* ---------- manifest bookkeeping ---------- */
let m = SN.snapManifestParse("not json at all");
ck("SNAP manifest: garbage parses to the empty manifest",
   m.version === 1 && m.entries.length === 0);
const e1 = { page: "index.html", w: 360, h: 640,
  file: SN.snapFileName("index.html", 360, 640),
  capturedAt: "2026-12-08T10:00:00.000Z", gen: 3,
  bytes: 1000 };
const e2 = { page: "about.html", w: 360, h: 640,
  file: SN.snapFileName("about.html", 360, 640),
  capturedAt: "2026-12-08T10:00:00.000Z", gen: 3,
  bytes: 2000 };
m = SN.snapManifestUpsert(m, e1);
m = SN.snapManifestUpsert(m, e2);
ck("SNAP manifest: upserts accumulate and sort by page",
   m.entries.length === 2 &&
   m.entries[0].page === "about.html" &&
   m.entries[1].page === "index.html");
const e1b = { ...e1,
  capturedAt: "2026-12-08T11:00:00.000Z", gen: 4 };
const m2 = SN.snapManifestUpsert(m, e1b);
ck("SNAP manifest: an accept replaces exactly its entry",
   m2.entries.length === 2 &&
   SN.snapManifestFind(m2, "index.html", 360, 640)
     .capturedAt === "2026-12-08T11:00:00.000Z" &&
   SN.snapManifestFind(m2, "about.html", 360, 640)
     .capturedAt === "2026-12-08T10:00:00.000Z");
const m3 = SN.snapManifestRemove(m2, "about.html",
  360, 640);
ck("SNAP manifest: remove drops exactly its entry",
   m3.entries.length === 1 &&
   m3.entries[0].page === "index.html" &&
   SN.snapManifestFind(m3, "about.html", 360, 640)
     === null);
ck("SNAP manifest: a saved manifest parses back intact",
   JSON.stringify(SN.snapManifestParse(
     JSON.stringify(m2))) === JSON.stringify(m2));

/* ---------- the diff math ---------- */
function img(w, h, fill) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = fill[0]; data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2]; data[i * 4 + 3] = fill[3];
  }
  return { width: w, height: h, data };
}
const base = img(100, 100, [120, 130, 140, 255]);
let d = SN.snapDiff(base, img(100, 100,
  [120, 130, 140, 255]), 16);
ck("SNAP diff: identical images read 0 changed, 0%",
   d.changed === 0 && d.total === 10000 &&
   d.pct === 0 && d.identical && !d.sizeChanged);
const mut = img(100, 100, [120, 130, 140, 255]);
for (let i = 0; i < 250; i++)
  mut.data[i * 4] = 220; // +100 on red, beyond 16
d = SN.snapDiff(base, mut, 16);
ck("SNAP diff: 250 of 10000 pixels beyond threshold " +
   "is exactly 2.50%",
   d.changed === 250 &&
   Math.abs(d.pct - 2.5) < 1e-9 &&
   SN.snapPctText(d.pct) === "2.50%" &&
   !d.identical);
const atThr = img(100, 100, [120, 130, 140, 255]);
for (let i = 0; i < 250; i++)
  atThr.data[i * 4] = 136; // exactly +16: not beyond
ck("SNAP diff: a change AT the threshold does not count",
   SN.snapDiff(base, atThr, 16).changed === 0);
const overThr = img(100, 100, [120, 130, 140, 255]);
for (let i = 0; i < 250; i++)
  overThr.data[i * 4] = 137; // +17: beyond
ck("SNAP diff: a change one past the threshold counts",
   SN.snapDiff(base, overThr, 16).changed === 250);
const alphaA = { width: 2, height: 1,
  data: new Uint8ClampedArray(
    [255, 0, 0, 0, 0, 0, 0, 255]) };
const alphaB = { width: 2, height: 1,
  data: new Uint8ClampedArray(
    [0, 0, 255, 0, 0, 0, 0, 0]) };
d = SN.snapDiff(alphaA, alphaB, 16);
ck("SNAP diff: alpha composites over white (transparent "
   + "red equals transparent blue; opaque black differs "
   + "from transparent black)",
   d.changed === 1 && d.total === 2 && d.pct === 50);
const wide = img(2, 3, [255, 255, 255, 255]);
d = SN.snapDiff(img(2, 2, [255, 255, 255, 255]), wide,
  16);
ck("SNAP diff: a size change counts the one-sided "
   + "pixels and says so",
   d.sizeChanged && d.total === 6 && d.changed === 2);
const pair = { width: 2, height: 1,
  data: new Uint8ClampedArray(
    [200, 100, 50, 255, 10, 20, 30, 255]) };
const pairB = { width: 2, height: 1,
  data: new Uint8ClampedArray(
    [200, 100, 50, 255, 200, 220, 240, 255]) };
const di = SN.snapDiffImage(pair, pairB, 16);
ck("SNAP diff image: changed pixels are red, unchanged "
   + "are the dimmed source",
   di.data[0] === 90 && di.data[1] === 45 &&
   di.data[2] === 23 && di.data[3] === 255 &&
   di.data[4] === 255 && di.data[5] === 0 &&
   di.data[6] === 0 && di.data[7] === 255);

/* ---------- compare bookkeeping (capture->check) --- */
const entry = SN.snapManifestFind(m2, "index.html",
  360, 640);
let cmp = SN.snapCompareEntry(entry,
  img(4, 4, [10, 20, 30, 255]),
  img(4, 4, [10, 20, 30, 255]), 16);
ck("SNAP check: unchanged content reads identical "
   + "under its own key",
   cmp.verdict === "identical" &&
   cmp.key === "index.html|360x640" &&
   SN.snapResultLine(cmp)
     === "index.html @ 360x640: identical");
const cur2 = img(4, 4, [10, 20, 30, 255]);
cur2.data[0] = 200;
cmp = SN.snapCompareEntry(entry,
  img(4, 4, [10, 20, 30, 255]), cur2, 16);
ck("SNAP check: changed content reads changed with "
   + "the measured count",
   cmp.verdict === "changed" &&
   cmp.result.changed === 1 &&
   SN.snapResultLine(cmp).includes(
     "changed - 1 of 16 pixels differ (6.25%)"));

/* ---------- copy honesty ---------- */
ck("SNAP copy: the intro states where baselines live "
   + "and that the preview never serves them",
   SN.snapIntroLines().join(" ").includes(
     "ghostide-snapshots/") &&
   SN.snapIntroLines().join(" ").includes(
     "never serves them") &&
   SN.snapIntroLines().join(" ").includes(
     "never that a design is broken"));
ck("SNAP copy: the noise lines name animations and "
   + "web fonts, and state the 1x capture",
   SN.snapNoiseLines().join(" ").includes("animations")
   && SN.snapNoiseLines().join(" ").includes(
     "web fonts")
   && SN.snapNoiseLines().join(" ").includes("1x"));
ck("SNAP copy: no capture bridge reads as the honest "
   + "desktop state",
   SN.snapCaptureLines(false).join(" ").includes(
     "phone app") &&
   SN.snapCaptureLines(false).join(" ").includes(
     "no honest way to capture") &&
   SN.snapCaptureLines(true).join(" ").includes(
     "hidden WebView"));

/* ---------- web: glue pins ---------- */
ck("SNAP glue: Tools button + palette + i18n + wiring",
   html.includes('id="toolSnapshots"') &&
   src.includes('$("toolSnapshots").onclick = openSnapshots') &&
   src.includes('{ title: "Visual snapshots", run: () => '
     + '$("toolSnapshots").click() }') &&
   src.includes('toolSnapshots: { en: "Visual snapshots"'));
ck("SNAP glue: the panel refuses on SSH workspaces first",
   src.includes("async function openSnapshots() {\n"
     + "  if (sshRefuse()) return;"));
ck("SNAP glue: capture goes through the bridge ticket "
   + "poll, baselines through the binary file route",
   src.includes("window.GhostNative.captureSnapshot(") &&
   src.includes("window.GhostNative\n          .takeSnapshotResult(ticket)")
   && src.includes('fetch("/api/file64"') &&
   src.includes("base64: pngB64") &&
   src.includes('"/api/raw?path="'));
ck("SNAP glue: no bridge means the capture buttons "
   + "start disabled",
   src.includes("capBtn.disabled = !canCap") &&
   src.includes("checkBtn.disabled = !canCap") &&
   src.includes("function snapCanCapture()"));

/* ---------- servers ---------- */
ck("SNAP server: census unchanged at 219 desktop / "
   + "168 Java route occurrences (param extension, "
   + "no new routes)",
   (serverPy.match(/parsed\.path ==/g) || []).length
     === 219 &&
   (ideServer.match(/path\.equals\("\/api/g) || [])
     .length === 168);
ck("SNAP server: baselines ride the existing binary "
   + "file route (G25 /api/file64) on both servers, "
   + "with its 8 MB cap",
   serverPy.includes('"/api/file64"') &&
   serverPy.includes("file too large (8 MB cap)") &&
   ideServer.includes('"/api/file64"') &&
   ideServer.includes("file too large (8 MB cap)"));
const sshAllowBlock = ideServer.slice(
  ideServer.indexOf("private static boolean sshAllowed"),
  ideServer.indexOf("private static String sshErrorJson"));
ck("SNAP server: the binary route is outside the "
   + "phone's SSH allowlist, so it refuses on SSH "
   + "workspaces there (the panel refuses first on "
   + "both platforms)",
   sshAllowBlock.length > 0 &&
   !sshAllowBlock.includes("file64"));
ck("SNAP server: the preview refuses snapshot paths "
   + "on both servers",
   serverPy.includes("visual snapshots are not ") &&
   serverPy.includes("def _preview_is_snapshot_path(") &&
   ideServer.includes("visual "
     + "") && pvSupport.includes(
     "static boolean isSnapshotPath(") &&
   ideServer.includes(
     "PreviewSupport.isSnapshotPath(rel)"));
ck("SNAP server: the snapshot folder is skipped by "
   + "the preview poller and tree checkpoints on "
   + "both servers",
   serverPy.includes('"ghostide-snapshots"}') &&
   serverPy.includes('"ghostide-snapshots"})') &&
   ideServer.includes('"ghostide-snapshots"));') &&
   ideServer.includes('"ghostide-snapshots"))'));

/* ---------- the shell ---------- */
ck("SNAP shell: the bridge offers ticket + poll, and "
   + "the pure rules exist",
   mainActivity.includes(
     "public int captureSnapshot(final String url,") &&
   mainActivity.includes(
     "public String takeSnapshotResult(int ticket)") &&
   mainActivity.includes("new WebView(this)") &&
   snapSupport.includes("static boolean urlAllowed(") &&
   snapSupport.includes("MAX_PNG_BYTES"));
ck("SNAP shell: the capture WebView is never attached "
   + "to the window (no addView of a capture view)",
   !mainActivity.includes("addView(snapView)") &&
   !mainActivity.includes("addView(wv)"));

console.log("SNAPSHOTS: " + passed + " passed, "
  + failed + " failed");
if (failed) process.exit(1);
