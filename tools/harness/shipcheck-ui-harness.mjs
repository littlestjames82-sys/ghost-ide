// v3.61.0 Ship-readiness audit.
//
// Static pins over the web sources, plus live
// drives of the extracted @@SHIPCHECK@@ block
// (with its real dependencies - the @@DEPHEALTH@@
// scan, the @@RELEASEWIZ@@ detectors and the G26
// REVIEW_RULES secret subset - extracted from the
// same source, not re-typed here).
//
// The two hard rules are asserted, not assumed:
// (1) the summary is counts only - no "%", no
// letter grade anywhere in the summary or report
// header; (2) a secrets finding carries file +
// line + KIND only - the planted secret strings
// are negative-asserted out of the findings, the
// item and the copied report text.
// The tests-item drives use the RECORDED-result
// path (ghostide.lastTests records, the shape
// noteTestRun writes); the panel's Run-now goes
// through the real /api/tests/run and is pinned
// statically in the glue checks below.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(shell + "IdeServer.java", "utf8");
const manifestXml = readFileSync(
  apk + "app/src/main/AndroidManifest.xml", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- static pins ---------- */
const blkStart = src.indexOf("/*@@SHIPCHECK@@*/");
const blkEnd = src.indexOf("/*@@SHIPCHECK-END@@*/");
const blk = src.slice(blkStart, blkEnd);
ck("SHIPCHECK web: @@SHIPCHECK@@ block + test hook, exactly once",
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostShipCheck") &&
   count(src, "/*@@SHIPCHECK@@*/") === 1);
const blkCode = blk.replace(/\/\*[\s\S]*?\*\//g, "");
ck("SHIPCHECK web: block is pure (no fetch, no writes, no storage)",
   !blkCode.includes("fetch(") &&
   !blkCode.includes("postJson") &&
   !blkCode.includes("localStorage") &&
   !blkCode.includes("/api/"));
ck("SHIPCHECK web: block reuses, never re-implements (wizard + dephealth + G26)",
   blk.includes("rwDetectSources") &&
   blk.includes("rwSourcesAgree") &&
   blk.includes("rwParseSemver") &&
   blk.includes("rwDetectJsonStyle") &&
   blk.includes("REVIEW_RULES") &&
   blk.includes("DEP_MANIFESTS"));
ck("SHIPCHECK web: no blended score machinery in the block's code",
   !/percent|grade|score/i.test(blkCode));
const glueStart = src.indexOf("Ship check glue");
const glueEnd = src.indexOf('$("toolShipCheck").onclick');
const glue = src.slice(glueStart, glueEnd);
ck("SHIPCHECK web: glue rides the existing endpoints only",
   glueStart >= 0 && glueEnd > glueStart &&
   glue.includes('fetch("/api/files")') &&
   glue.includes('fetch("/api/git/status")') &&
   glue.includes('fetch("/api/git/remote")') &&
   glue.includes('fetch(\n        "/api/tests/discover")') &&
   glue.includes('postJson("/api/tests/run"'));
ck("SHIPCHECK web: the audit writes no file and pushes nothing",
   !glue.includes('postJson("/api/file"') &&
   !glue.includes("/api/git/push") &&
   !glue.includes("/api/git/commit") &&
   !glue.includes("/api/git/tag"));
ck("SHIPCHECK web: Run-now records through the runner's own noteTestRun",
   glue.includes("noteTestRun(d)") &&
   glue.includes("openShipCheck()"));
ck("SHIPCHECK web: panel, button, i18n, palette",
   html.includes('id="toolShipCheck"') &&
   src.includes('toolShipCheck: { en: "Ship check"') &&
   src.includes('{ title: "Ship check"') &&
   glue.includes('$("todoTitle").textContent = "Ship check"'));
ck("SHIPCHECK train: versions on 3.61.0 / 259, permissions still exactly 8",
   serverPy.includes('APP_VERSION = "3.61.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.61.0";') &&
   manifestXml.includes('android:versionName="3.61.0"') &&
   manifestXml.includes('android:versionCode="260"') &&
   count(manifestXml, "uses-permission") === 8);

/* ---------- live drives ---------- */
function seg(startMark, endMark) {
  const a = src.indexOf(startMark);
  const b = src.indexOf(endMark);
  if (a < 0 || b < a) throw new Error(
    "segment not found: " + startMark);
  return src.slice(a, b + endMark.length);
}
const code = [
  seg("/*@@DEPHEALTH@@*/", "/*@@DEPHEALTH-END@@*/"),
  seg("/*@@RELEASEWIZ@@*/", "/*@@RELEASEWIZ-END@@*/"),
  seg("const REVIEW_RULES =", "/*@@REVIEW-END@@*/"),
  seg("/*@@SHIPCHECK@@*/", "/*@@SHIPCHECK-END@@*/"),
].join("\n");
const factory = new Function("window",
  code + "\n;return { sc: window.__ghostShipCheck," +
  " dep: window.__ghostDepHealth," +
  " rw: window.__ghostReleaseWiz };");
const { sc, dep, rw } = factory({});
ck("SHIPCHECK drive: block + dependencies extracted and live",
   !!sc && !!dep && !!rw &&
   typeof sc.scAssemble === "function" &&
   typeof sc.scScanSecrets === "function");

const SNAP = { snapshotDate: "2026-12-08",
  entries: [{ ecosystem: "npm", name: "badpkg",
    kind: "compromised", bad: "1.0.0",
    ref: "fixture", note: "fixture note" }] };
function audit(o) {
  const root = sc.scRootFiles(o.entries);
  const sources = rw.rwDetectSources(o.rootTexts);
  const version = sc.scCurrentVersion(sources);
  const depScan = dep.depScanProject(o.depFiles,
    SNAP);
  const findings = sc.scScanSecrets(o.scanTexts);
  return sc.scAssemble([
    sc.scTestsItem(o.testsRec, o.sessionStart,
      o.discovered),
    sc.scReadmeItem(root),
    sc.scLicenseItem(root),
    sc.scSecretsItem(findings, o.scanTexts.length,
      o.skipped || 0),
    sc.scVersionsItem(sources),
    sc.scGitTreeItem(o.status),
    sc.scUnpushedItem(o.status, o.remotes),
    sc.scChangelogItem(o.clTarget, o.clText,
      version),
    sc.scDepsItem(depScan)]);
}
const byId = (items, id) =>
  items.find((i) => i.id === id);
const NOW = Date.now();
const READY = {
  entries: [
    { path: "README.md", type: "file", size: 640 },
    { path: "LICENSE", type: "file", size: 1100 },
    { path: "package.json", type: "file",
      size: 300 },
    { path: "CHANGELOG.md", type: "file",
      size: 900 },
    { path: "src/index.js", type: "file",
      size: 120 }],
  rootTexts: [{ path: "package.json",
    text: JSON.stringify({ name: "demo",
      version: "1.2.3",
      dependencies: { leftpad: "1.0.0" } }) }],
  depFiles: [{ file: "package.json",
    text: JSON.stringify({ name: "demo",
      version: "1.2.3",
      dependencies: { leftpad: "1.0.0" } }) }],
  scanTexts: [{ path: "src/index.js",
    text: "const x = 1;\nconsole.log(x);\n" }],
  testsRec: { passed: 5, failed: 0, ms: 42,
    at: NOW },
  sessionStart: NOW - 60000, discovered: 2,
  status: { repo: true, branch: "main", ahead: 0,
    behind: 0, changes: [], conflicts: [] },
  remotes: [{ name: "origin",
    url: "https://example.invalid/x.git" }],
  clTarget: { path: "CHANGELOG.md", kind: "md",
    exists: true },
  clText: "# Changelog\n\n## [1.2.3] - " +
    "2026-12-01\n\n- A thing shipped\n" };
const readyItems = audit(READY);
ck("SHIPCHECK (a) fully-ready fixture: all 9 items PASS",
   readyItems.length === 9 &&
   readyItems.every((i) => i.status === "pass"));
ck("SHIPCHECK (a) summary is the counts line, no % or grade",
   sc.scSummaryLine(readyItems) ===
     "9 pass · 0 warn · 0 fail · 0 not checked" &&
   !sc.scSummaryLine(readyItems).includes("%"));

const badItems = audit({ ...READY,
  entries: READY.entries.filter(
    (e) => e.path !== "LICENSE"),
  rootTexts: [
    { path: "package.json",
      text: JSON.stringify({ name: "demo",
        version: "1.2.3",
        dependencies: { leftpad: "1.0.0" } }) },
    { path: "VERSION.json",
      text: JSON.stringify(
        { version: "1.2.4" }) }],
  clText: "# Changelog\n\n## [1.2.2] - " +
    "2026-11-01\n\n- Older thing\n" });
ck("SHIPCHECK (b) missing LICENSE + stale changelog + disagreeing versions: exactly those FAIL",
   byId(badItems, "license").status === "fail" &&
   byId(badItems, "versions").status === "fail" &&
   byId(badItems, "changelog").status === "fail" &&
   badItems.filter((i) => i.status === "fail")
     .length === 3 &&
   badItems.filter((i) => i.status === "pass")
     .length === 6);
ck("SHIPCHECK (b) disagreement is itemised per source, fix is the wizard",
   byId(badItems, "versions").details.some(
     (d) => d.includes("package.json") &&
       d.includes("1.2.3")) &&
   byId(badItems, "versions").details.some(
     (d) => d.includes("VERSION.json") &&
       d.includes("1.2.4")) &&
   byId(badItems, "versions").fix.kind ===
     "wizard" &&
   byId(badItems, "changelog").fix.kind ===
     "wizard");

const TOKEN = "ghp_" + "A".repeat(36);
const AWS = "AKIA" + "B".repeat(16);
const PLANTED = [
  "// demo config", "",
  "const GH = \"" + TOKEN + "\";",
  "const region = \"us-east-1\";",
  "const AWS_ID = \"" + AWS + "\";",
  "const note = \"nothing to see\";",
  "api_key = \"your-api-key-here\"",
  "const x = 1;",
  "password = \"hunter2secret\"",
].join("\n");
const secFindings = sc.scScanSecrets(
  [{ path: "config.js", text: PLANTED }]);
ck("SHIPCHECK (c) planted secrets flagged by file + line + kind",
   secFindings.length === 3 &&
   secFindings[0].file === "config.js" &&
   secFindings[0].line === 3 &&
   secFindings[0].kind === "GitHub token" &&
   secFindings[1].line === 5 &&
   secFindings[1].kind === "AWS access key ID" &&
   secFindings[2].line === 9 &&
   secFindings[2].kind ===
     "Hardcoded credential");
ck("SHIPCHECK (c) findings carry exactly file/line/kind - no text, no snippet",
   secFindings.every((f) =>
     Object.keys(f).sort().join(",") ===
       "file,kind,line"));
const secItems = audit({ ...READY,
  scanTexts: [{ path: "config.js",
    text: PLANTED }] });
const secReport = sc.scReportText(secItems,
  "demo", "2026-12-08");
ck("SHIPCHECK (c) NEGATIVE: the secret values appear NOWHERE in findings, item or report",
   !JSON.stringify(secFindings).includes(TOKEN) &&
   !JSON.stringify(secFindings).includes(AWS) &&
   !JSON.stringify(secFindings)
     .includes("hunter2secret") &&
   !secReport.includes(TOKEN) &&
   !secReport.includes(AWS) &&
   !secReport.includes("hunter2secret") &&
   byId(secItems, "secrets").status === "fail");

ck("SHIPCHECK (d) recorded tests verdicts: failing FAIL, passing PASS, stale WARN, none NOT CHECKED",
   sc.scTestsItem({ passed: 3, failed: 2,
       ms: 9, at: NOW }, NOW - 1000, 2)
     .status === "fail" &&
   sc.scTestsItem({ passed: 5, failed: 0,
       ms: 9, at: NOW }, NOW - 1000, 2)
     .status === "pass" &&
   sc.scTestsItem({ passed: 5, failed: 0,
       ms: 9, at: NOW - 10000000 }, NOW - 1000,
       2).status === "warn" &&
   sc.scTestsItem(null, NOW - 1000, 2)
     .status === "na" &&
   sc.scTestsItem(null, NOW - 1000, 0)
     .status === "na");

ck("SHIPCHECK (e) no-remote repo: unpushed is NOT CHECKED with the reason",
   sc.scUnpushedItem(READY.status, [])
     .status === "na" &&
   sc.scUnpushedItem(READY.status, [])
     .evidence.includes("no remote") &&
   sc.scUnpushedItem(
     { ...READY.status, ahead: 2 },
     READY.remotes).status === "warn");

const report = sc.scReportText(readyItems,
  "demo", "2026-12-08");
ck("SHIPCHECK (f) copy-report text matches the panel's verdicts line for line",
   readyItems.every((it) => report.includes(
     "[" + sc.SC_STATUS_WORD[it.status] + "] " +
     it.label + " - " + it.evidence)) &&
   report.includes("Summary: " +
     sc.scSummaryLine(readyItems)) &&
   !report.includes("%"));
ck("SHIPCHECK drive: JSON changelog entry detection (wizard convention)",
   sc.scChangelogHas(JSON.stringify(
     { entries: [{ version: "1.2.3" }] }),
     "json", "1.2.3") === true &&
   sc.scChangelogHas(JSON.stringify(
     { entries: [{ version: "1.2.2" }] }),
     "json", "1.2.3") === false &&
   sc.scChangelogItem(
     { path: "CHANGELOG.md", kind: "md",
       exists: false }, "", "1.2.3")
     .status === "fail");

console.log("SHIPCHECK (v3.50): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
