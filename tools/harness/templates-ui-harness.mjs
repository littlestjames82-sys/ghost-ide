// v3.70.0 Template gallery (living).
//
// Static pins over the web sources + the shell, live
// drives of the extracted @@TEMPLATES@@ pure block, the
// bundled set pinned byte-for-byte against the on-disk
// template-samples/ folders (the v3.46 plugin-samples
// precedent), and the remote machinery driven
// hermetically against a LOCAL fixture server - never
// the live GitHub (the live repo is seeded and read
// back at build time, not from here).
//
// What shipped: Tools -> Templates renders bundled
// cards plus a studio catalog section. The catalog is
// fetched only on panel open, through the house
// /api/http proxy, cached with its fetch time; files
// are fetched only on install, every size verified
// before anything is written, so a mismatch aborts
// with nothing on disk. Installs confirm first with
// every file and size listed, refuse a non-empty
// target folder, substitute the declared variables
// ({{project_name}} / {{date}} plus the legacy G14
// names), and never execute anything.
import { readFileSync, readdirSync, existsSync }
  from "node:fs";
import { createServer } from "node:http";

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
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- extraction ---------- */
function seg(startMark, endMark) {
  const a = src.indexOf(startMark);
  const b = src.indexOf(endMark);
  if (a < 0 || b < a) throw new Error(
    "segment not found: " + startMark);
  return src.slice(a, b + endMark.length);
}
const block = seg("/*@@TEMPLATES@@*/",
  "/*@@TEMPLATES-END@@*/");
const window = {};
new Function("window", block)(window);
const T = window.__ghostTemplates;
const glue = seg(
  "/* ---------------- v3.70.0: template gallery glue",
  "$(\"toolTemplates\").onclick");
const tplA = src.indexOf("const TEMPLATES = [");
const tplB = src.lastIndexOf("];",
  src.indexOf("/* ---------------- v3.70.0: template " +
    "gallery glue"));
const TEMPLATES = new Function(
  src.slice(tplA, tplB + 2) + "\nreturn TEMPLATES;")();

/* ---------- static pins ---------- */
ck("TG web: @@TEMPLATES@@ block + test hook, exactly " +
   "once, machinery exposed",
   count(src, "/*@@TEMPLATES@@*/") === 1 &&
   count(src, "/*@@TEMPLATES-END@@*/") === 1 &&
   !!T && typeof T.tgParseCatalog === "function" &&
   typeof T.tgFetchCatalog === "function" &&
   typeof T.tgFetchTemplateFiles === "function" &&
   typeof T.tgScaffoldPlan === "function" &&
   typeof T.tgEntryFromLegacy === "function" &&
   typeof T.tgFindClash === "function");
ck("TG web: the default catalog URL is the studio " +
   "repo's raw catalog.json",
   T.TG_DEFAULT_CATALOG_URL ===
   "https://raw.githubusercontent.com/" +
   "littlestjames82-sys/ghostide-templates/main/" +
   "catalog.json");
ck("TG web: source labels are the shipped wording",
   T.TG_REMOTE_LABEL ===
     "from the studio catalog (downloaded)" &&
   T.TG_BUNDLED_LABEL === "Bundled with GhostIDE");
ck("TG glue: the fetch rides the /api/http proxy and " +
   "the catalog loads on panel open only",
   glue.includes('fetch("/api/http"') &&
   glue.includes("tgFetchCatalog(tgFetchText, url") &&
   glue.includes("function openTemplates()") &&
   glue.includes("tgLoadCatalog();") &&
   !src.slice(src.lastIndexOf("/* ---------------- " +
     "boot ---------------- */")).includes(
       "tgLoadCatalog"));
ck("TG glue: install confirms with every file + size " +
   "and the source label before writing",
   glue.includes("tgShowInstallConfirm(entry, name, " +
     "contents)") &&
   glue.includes("tgInstallPlan(entry)") &&
   glue.includes("TG_REMOTE_LABEL") &&
   glue.includes("TG_BUNDLED_LABEL") &&
   glue.includes('"Create project"'));
ck("TG glue: writes ride the normal save path and a " +
   "mid-scaffold failure reports the partial state",
   glue.includes('postJson("/api/file"') &&
   glue.includes("partially installed") &&
   glue.includes("files were written to"));
ck("TG glue: installs refuse under SSH workspaces " +
   "like the other write panels",
   glue.includes("if (sshRefuse()) return;"));
ck("TG census: the raw-HTML census in main.js is " +
   "unchanged at 101",
   (src.match(/innerHTML/g) || []).length === 101);
ck("TG census: no new routes - 220 desktop / 169 " +
   "Java route occurrences",
   (serverPy.match(/parsed\.path ==/g) || []).length
     === 220 &&
   (ideServer.match(/path\.equals\("\/api/g) || [])
     .length === 169);
ck("TG train: version sources at 3.71.0 / 270, " +
   "permissions still exactly 8",
   serverPy.includes('APP_VERSION = "3.71.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.71.0";') &&
   manifestXml.includes(
     'android:versionName="3.71.0"') &&
   manifestXml.includes('android:versionCode="270"') &&
   count(manifestXml, "<uses-permission") === 8);

/* ---------- (a) bundled set: parse + on-disk pin ---------- */
const samplesRoot = ide + "template-samples";
let bundledOk = existsSync(samplesRoot);
const bundledEntries = [];
for (const t of TEMPLATES) {
  const e = T.tgEntryFromLegacy(t);
  bundledEntries.push(e);
  const dir = samplesRoot + "/" + t.id;
  if (!existsSync(dir + "/template.json"))
    { bundledOk = false; continue; }
  const man = JSON.parse(readFileSync(
    dir + "/template.json", "utf8"));
  if (man.id !== t.id || man.label !== t.label ||
      man.blurb !== t.blurb || man.main !== t.main ||
      man.starter !== t.starter ||
      JSON.stringify(man.files) !== JSON.stringify(
        t.files.map(([p]) => p))) bundledOk = false;
  for (const [p, c] of t.files) {
    const fp = dir + "/" + p;
    if (!existsSync(fp) ||
        readFileSync(fp, "utf8") !== c) bundledOk = false;
    const f = e.files.find((x) => x.path === p);
    if (!f || f.size !== T.tgByteSize(c)) bundledOk = false;
  }
  if (e.source !== "bundled" ||
      e.totalSize !== e.files.reduce(
        (a, f) => a + f.size, 0)) bundledOk = false;
}
ck("TG drive (a): every bundled template converts " +
   "to a catalog entry and matches template-samples/ " +
   "on disk byte-for-byte (manifest + files + sizes)",
   bundledOk && bundledEntries.length >= 7 &&
   bundledEntries.some((e) => e.id === "pwa-starter"));

/* ---------- (a) scaffold byte-exactness ---------- */
const vars = T.tgVarsFor("demo-app", "2026-12-09");
ck("TG drive (a): tgVarsFor maps the brief's " +
   "{{project_name}} / {{date}} plus the legacy names",
   vars.project_name === "demo-app" &&
   vars.date === "2026-12-09" &&
   vars.name === "demo-app" && vars.pkg === "demo_app" &&
   vars.year === "2026");
const lib = TEMPLATES.find((t) => t.id === "python-lib");
const libContents = {};
for (const [p, c] of lib.files) libContents[p] = c;
const plan = T.tgScaffoldPlan(
  T.tgEntryFromLegacy(lib), libContents, vars);
const planPaths = plan.files.map((f) => f.path);
ck("TG drive (a): the python-lib scaffold substitutes " +
   "{{pkg}} in paths and bodies, byte-exact",
   plan.ok &&
   planPaths.join(",") ===
     "demo_app/__init__.py,demo_app/core.py," +
     "tests/test_core.py,README.md" &&
   plan.files[0].content ===
     "\"\"\"demo-app package.\"\"\"\n\n" +
     "from .core import greet\n\n" +
     "__all__ = [\"greet\"]\n" &&
   plan.files[2].content.includes(
     "from demo_app.core import greet") &&
   plan.unknownVars.length === 0);
const synth = { id: "synth", name: "Synth",
  description: "", source: "bundled", main: "",
  starter: "", variables: ["project_name"],
  files: [{ path: "a.txt", size: 0 }], totalSize: 0 };
const synthPlan = T.tgScaffoldPlan(synth,
  { "a.txt": "Hi {{project_name}} on {{date}} - " +
    "keep {{mystery}} as-is" }, vars);
ck("TG drive (a): {{project_name}} / {{date}} are " +
   "substituted and an unknown {{mystery}} is left " +
   "untouched and noted",
   synthPlan.ok &&
   synthPlan.files[0].content ===
     "Hi demo-app on 2026-12-09 - keep {{mystery}} " +
     "as-is" &&
   synthPlan.unknownVars.join(",") === "mystery");

/* ---------- (b) non-empty target refusal ---------- */
ck("TG drive (b): tgFindClash refuses a target folder " +
   "that already has files, and clears an empty one",
   T.tgFindClash(["demo-app/main.py", "other/x.txt"],
     "demo-app") === "demo-app/main.py" &&
   T.tgFindClash(["other/x.txt"], "demo-app") === null &&
   T.tgFindClash([], "demo-app") === null &&
   glue.includes("tgFindClash(") &&
   glue.includes("already has"));

/* ---------- catalog validation ---------- */
const badCat = T.tgParseCatalog(JSON.stringify({
  templates: [{ id: "evil", name: "Evil",
    files: [{ path: "../escape.txt", size: 3 }] }] }));
const badJson = T.tgParseCatalog("{nope");
ck("TG drive: the catalog parser rejects traversal " +
   "paths and invalid JSON with the reason",
   !badCat.ok && badCat.error.includes("safe relative") &&
   !badJson.ok && badJson.error.includes("not valid JSON"));

/* ---------- (c) hermetic remote machinery ---------- */
const fxCatalog = { version: 1, templates: [
  { id: "fx-good", name: "Fixture Good",
    description: "hermetic fixture", version: "1.0.0",
    main: "main.txt", starter: "",
    variables: ["project_name"],
    files: [{ path: "main.txt", size: 24 },
            { path: "sub/f.txt", size: 5 }] },
  { id: "fx-bad", name: "Fixture Bad",
    description: "size lies", version: "1.0.0",
    main: "a.txt", starter: "", variables: [],
    files: [{ path: "a.txt", size: 999 }] }] };
const fxBodies = {
  "/catalog.json": JSON.stringify(fxCatalog),
  "/templates/fx-good/main.txt":
    "hello {{project_name}}!\n",
  "/templates/fx-good/sub/f.txt": "sub!\n",
  "/templates/fx-bad/a.txt": "short\n",
};
const fxServer = createServer((req, res) => {
  const p = decodeURIComponent(
    (req.url || "").split("?")[0]);
  if (Object.prototype.hasOwnProperty.call(fxBodies, p)) {
    res.writeHead(200,
      { "Content-Type": "text/plain" });
    res.end(fxBodies[p]);
  } else { res.writeHead(404); res.end("nope"); }
});
await new Promise((r) => fxServer.listen(0, "127.0.0.1", r));
const fxBase = "http://127.0.0.1:" +
  fxServer.address().port + "/";
const fxFetchText = async (url) => {
  const r = await fetch(url);
  return { status: r.status, text: await r.text() };
};
const catRes = await T.tgFetchCatalog(fxFetchText,
  fxBase + "catalog.json", 1765392000000);
ck("TG drive (c): the fixture catalog fetches and " +
   "parses through the real machinery",
   catRes.ok && catRes.entries.length === 2 &&
   catRes.entries[0].source === "remote" &&
   catRes.entries[0].totalSize === 29 &&
   catRes.fetchedAt === 1765392000000);
ck("TG drive (c): the status line names the fetch " +
   "time and the catalog host",
   T.tgStatusLine(catRes.fetchedAt, fxBase +
     "catalog.json").includes("from 127.0.0.1") &&
   T.tgStatusLine(catRes.fetchedAt, fxBase +
     "catalog.json").startsWith("Catalog updated "));
const good = catRes.entries.find(
  (e) => e.id === "fx-good");
const dl = await T.tgFetchTemplateFiles(fxFetchText,
  fxBase + "catalog.json", good);
const dlPlan = dl.ok ? T.tgScaffoldPlan(good, dl.contents,
  T.tgVarsFor("demo-app", "2026-12-09")) : { ok: false };
ck("TG drive (c): a fixture-catalog install downloads, " +
   "verifies and scaffolds byte-exact",
   dl.ok && dlPlan.ok &&
   dlPlan.files[0].content === "hello demo-app!\n" &&
   dlPlan.files[1].path === "sub/f.txt" &&
   dlPlan.files[1].content === "sub!\n");
const bad = catRes.entries.find((e) => e.id === "fx-bad");
const dlBad = await T.tgFetchTemplateFiles(fxFetchText,
  fxBase + "catalog.json", bad);
ck("TG drive (c): a size mismatch aborts the install " +
   "with the file named and NO contents returned",
   !dlBad.ok && dlBad.file === "a.txt" &&
   dlBad.expected === 999 && dlBad.actual === 6 &&
   dlBad.error.includes("install aborted, " +
     "nothing written") && !dlBad.contents);
fxServer.close();

/* ---------- (d) offline honesty ---------- */
const offRes = await T.tgFetchCatalog(async () => {
  throw new Error("network down");
}, fxBase + "catalog.json", 0);
ck("TG drive (d): a failed fetch is an honest error, " +
   "and the panel's offline copy is the pinned line",
   !offRes.ok &&
   offRes.error.includes("network down") &&
   T.TG_OFFLINE_TEXT ===
     "Studio catalog unavailable - showing the " +
     "bundled templates only. Reopen this panel " +
     "to retry." &&
   glue.includes("TG_OFFLINE_TEXT"));

console.log("TEMPLATES (v3.70): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
