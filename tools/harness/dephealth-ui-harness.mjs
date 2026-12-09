// v3.42.0 Dependency health check.
//
// Static pins over the web sources, the snapshot
// data file, build.sh staging and the version
// train, plus live drives of the extracted
// @@DEPHEALTH@@ block against manifest fixtures
// and the REAL bundled snapshot.
//
// The honesty rules are the feature, so the drive
// negative-asserts them: no output the block can
// produce (row text, detail text, report text,
// header text) may carry a verdict word the data
// cannot back ("secure", "safe", "up to date"),
// the snapshot date must render, and the block
// itself must contain no network primitive at
// all - the glue may only read same-origin local
// files (the manifests through /api/files +
// /api/file, the snapshot as a bundled asset).
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const snapText = readFileSync(ide + "web/dep-snapshot.json", "utf8");
const buildSh = readFileSync(apk + "build.sh", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(shell + "IdeServer.java", "utf8");
const manifestXml = readFileSync(apk + "app/src/main/AndroidManifest.xml", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- snapshot data file ---------- */
const snap = JSON.parse(snapText);
ck("DEPHEALTH snapshot: parses, dated, starter-sized, fully formed",
   snap.kind === "ghostide-dep-snapshot" &&
   snap.snapshotDate === "2026-12-08" &&
   Array.isArray(snap.entries) &&
   snap.entries.length >= 20 && snap.entries.length <= 60 &&
   snap.entries.every((e) => e.ecosystem && e.name && e.bad &&
     e.kind && e.note && e.ref) &&
   typeof snap.formatDoc === "string" && snap.formatDoc.length > 40 &&
   /not a live feed/i.test(snap.note || ""));
ck("DEPHEALTH snapshot: no verdict words in the data file either",
   !/\bsecure\b/i.test(snapText) && !/\bsafe\b/i.test(snapText) &&
   !/up[ -]to[ -]date/i.test(snapText));

/* ---------- web wiring ---------- */
const blkStart = src.indexOf("/*@@DEPHEALTH@@*/");
const blkEnd = src.indexOf("/*@@DEPHEALTH-END@@*/");
ck("DEPHEALTH web: @@DEPHEALTH@@ block + test hook, exactly once",
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostDepHealth") &&
   count(src, "/*@@DEPHEALTH@@*/") === 1);
ck("DEPHEALTH web: Tools button, wiring, panel reuse",
   html.includes('id="toolDepHealth"') &&
   src.includes('$("toolDepHealth").onclick = openDepHealth;') &&
   src.includes("function openDepHealth()") &&
   src.includes('$("todoTitle").textContent = "Dependency health"'));
const blk = src.slice(blkStart, blkEnd);
ck("DEPHEALTH web: the pure block performs no I/O (no fetch, no XHR)",
   !blk.includes("fetch(") && !blk.includes("XMLHttpRequest") &&
   !blk.includes("http://") && !blk.includes("https://"));
const glueStart = src.indexOf("Dependency health glue");
const glueEnd = src.indexOf('$("toolDepHealth").onclick');
const glue = src.slice(glueStart, glueEnd);
ck("DEPHEALTH web: the glue reads only same-origin local files",
   glueStart >= 0 && glueEnd > glueStart &&
   glue.includes('fetch("dep-snapshot.json")') &&
   glue.includes('fetch("/api/files")') &&
   glue.includes('fetch("/api/file?path="') &&
   !glue.includes("http://") && !glue.includes("https://"));

/* ---------- live drive of the block ---------- */
const fakeWindow = {};
const hook = new Function("window",
  blk + "\nreturn window.__ghostDepHealth;")(fakeWindow);

ck("DEPHEALTH drive: version math",
   hook.depParseVersion("v1.2.3").join(".") === "1.2.3" &&
   hook.depParseVersion("1.2") .join(".") === "1.2" &&
   hook.depParseVersion("abc") === null &&
   hook.depCmpVer(hook.depParseVersion("1.2"),
     hook.depParseVersion("1.10")) < 0 &&
   hook.depBadHit("3.3.6", "3.3.6") === true &&
   hook.depBadHit("3.3.7", "3.3.6") === false &&
   hook.depBadHit("4.17.5", "<4.17.12") === true &&
   hook.depBadHit("4.17.21", "<4.17.12") === false &&
   hook.depBadHit(null, "*") === true &&
   hook.depBadHit(null, "<5.4") === false);
ck("DEPHEALTH drive: npm constraint shapes",
   hook.depNpmConstraint("*").kind === "floating" &&
   hook.depNpmConstraint("").kind === "floating" &&
   hook.depNpmConstraint("1.2.3").kind === "exact" &&
   hook.depNpmConstraint("^1.2.3").kind === "range" &&
   hook.depNpmConstraint("^1.2.3").check === "1.2.3" &&
   hook.depNpmConstraint("~2.0").check === "2.0" &&
   hook.depNpmConstraint("1.2.x").check === "1.2.0" &&
   hook.depNpmConstraint("file:../local").kind === "external");
ck("DEPHEALTH drive: pip constraint shapes",
   hook.depPipConstraint("").kind === "floating" &&
   hook.depPipConstraint("==1.2.3").kind === "exact" &&
   hook.depPipConstraint(">=1.0,<2").kind === "range" &&
   hook.depPipConstraint(">=1.0,<2").check === "1.0" &&
   hook.depPipConstraint("<5.3").check === "5.3" &&
   hook.depPipConstraint("@ https://x/y.whl").kind === "external");

/* (a) package.json: one flagged, one unpinned, two unchecked */
const pkgA = JSON.stringify({
  name: "fixture-a",
  dependencies: {
    "ua-parser-js": "0.7.29",
    "left-pad": "*",
    "lodash": "^4.17.21" },
  devDependencies: { "semver": "7.5.4" } });
const scanA = hook.depScanProject(
  [{ file: "package.json", text: pkgA }], snap);
const statesA = {};
for (const d of scanA.manifests[0].deps) statesA[d.name] = d.state;
ck("DEPHEALTH drive (a): package.json states are exactly right",
   scanA.counts.total === 4 && scanA.counts.flagged === 1 &&
   scanA.counts.unpinned === 1 && scanA.counts.unchecked === 2 &&
   statesA["ua-parser-js"] === "flagged" &&
   statesA["left-pad"] === "unpinned" &&
   statesA["lodash"] === "unchecked" &&
   statesA["semver"] === "unchecked");
const flagA = scanA.manifests[0].deps
  .find((d) => d.name === "ua-parser-js");
ck("DEPHEALTH drive (a): the flag carries the real snapshot entry",
   !!flagA.entry && flagA.entry.ref === "npm incident, Oct 2021" &&
   flagA.entry.kind === "compromised");

/* (b) requirements.txt: floating + pinned + duplicate/conflict */
const reqB = ["# a comment",
  "requests>=2.28",
  "flask",
  "eventlet==0.33.3",
  "requests==2.31.0",
  "pyyaml<5.3",
  "-r other.txt",
  ""].join("\n");
const scanB = hook.depScanProject(
  [{ file: "requirements.txt", text: reqB }], snap);
ck("DEPHEALTH drive (b): requirements states + the conflict",
   scanB.counts.total === 5 && scanB.counts.flagged === 1 &&
   scanB.counts.unpinned === 1 && scanB.counts.unchecked === 3 &&
   scanB.conflicts.length === 1 &&
   scanB.conflicts[0].name === "requests" &&
   scanB.conflicts[0].constraints.length === 2 &&
   scanB.manifests[0].deps
     .find((d) => d.name === "pyyaml").state === "flagged");

/* pyproject.toml: PEP 621 array + poetry table (python skipped) */
const pyproj = ["[project]",
  'name = "demo"',
  "dependencies = [",
  '  "requests>=2.28",',
  '  "ctx==0.1.2",',
  "]",
  "[tool.poetry.dependencies]",
  'python = "^3.11"',
  'pyyaml = "^5.3"',
  ""].join("\n");
const scanP = hook.depScanProject(
  [{ file: "pyproject.toml", text: pyproj }], snap);
ck("DEPHEALTH drive: pyproject PEP 621 + poetry, python skipped",
   scanP.counts.total === 3 && scanP.counts.flagged === 2 &&
   scanP.counts.unchecked === 1 &&
   !scanP.manifests[0].deps.some((d) => d.name === "python"));

/* Pipfile: packages + dev-packages */
const pipfile = ["[packages]",
  'requests = "==2.31.0"',
  'faker = "*"',
  "[dev-packages]",
  'pytest = ">=7"',
  ""].join("\n");
const scanF = hook.depScanProject(
  [{ file: "Pipfile", text: pipfile }], snap);
ck("DEPHEALTH drive: Pipfile sections parse (pypi faker is not the npm entry)",
   scanF.counts.total === 3 && scanF.counts.unpinned === 1 &&
   scanF.counts.unchecked === 2 && scanF.counts.flagged === 0);

/* (c) no manifests at all */
const scanC = hook.depScanProject([], snap);
const reportC = hook.depReportText(scanC, "demo", "2026-12-08");
ck("DEPHEALTH drive (c): no manifests - an honest nothing-to-scan",
   scanC.manifests.length === 0 && scanC.counts.total === 0 &&
   reportC.includes("No dependency manifests found"));

/* (d) malformed manifest: error recorded, scan survives */
const scanD = hook.depScanProject([
  { file: "package.json", text: "{ not json" },
  { file: "requirements.txt", text: "requests>=2.28\n" }], snap);
ck("DEPHEALTH drive (d): malformed package.json errors, the rest stands",
   !!scanD.manifests[0].error &&
   scanD.manifests[0].deps.length === 0 &&
   scanD.manifests[1].deps.length === 1 &&
   scanD.counts.total === 1);

/* (e) the honesty negative assertions over everything rendered */
const rendered = [
  hook.depScanHeaderText(scanA),
  hook.depReportText(scanA, "fixture-a", "2026-12-08"),
  hook.depReportText(scanB, "fixture-b", "2026-12-08"),
  reportC,
  ...scanA.manifests[0].deps.map((d) => hook.depRowText(d)),
  ...scanA.manifests[0].deps.map((d) =>
    hook.depDetailText(d, scanA.snapshotDate)),
  ...scanB.manifests[0].deps.map((d) => hook.depRowText(d)),
].join("\n");
ck("DEPHEALTH drive (e): no verdict word the data cannot back",
   !/\bsecure\b/i.test(rendered) && !/\bsafe\b/i.test(rendered) &&
   !/up[ -]to[ -]date/i.test(rendered) &&
   !/\bclean\b/i.test(rendered));
ck("DEPHEALTH drive (e): the snapshot date is rendered, states are named",
   hook.depScanHeaderText(scanA).includes("2026-12-08") &&
   rendered.includes("not a live feed") &&
   rendered.includes("no snapshot entry; not checked against live data") &&
   rendered.includes("no version pinned (hygiene note)"));

/* ---------- build train ---------- */
ck("DEPHEALTH train: build.sh stages the snapshot into the APK + self-checks it",
   buildSh.includes("web/dep-snapshot.json") &&
   buildSh.includes('for f in app.js changelog.json index.html style.css dep-snapshot.json'));
ck("DEPHEALTH train: versions on 3.64.0 / 259",
   serverPy.includes('APP_VERSION = "3.68.0"') &&
   ideServer.includes('static final String VERSION = "3.68.0";') &&
   manifestXml.includes('android:versionCode="267"') &&
   manifestXml.includes('android:versionName="3.68.0"'));

console.log("DEPHEALTH (v3.42): " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
