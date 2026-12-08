// v3.60.0 Code health scan.
//
// Static pins over the web sources and both servers,
// plus a live drive of the extracted @@HEALTHSCAN@@
// block with the REAL Lezer grammars (the same
// @lezer/javascript + @lezer/python modules the
// editor's boot packs bundle). The hard fixtures
// are the threshold boundaries: a function built to
// exactly 85 lines / depth 6 / 7 params must appear
// in exactly the right sections with exact numbers,
// and its 79-line / depth-5 / 6-param sibling must
// appear in NONE; a whitespace-only reformat must
// not move any number (the metrics come from the
// parse tree, not the text).
//
// What shipped: a Tools panel (the shared todoPanel,
// the ship-check arrangement) reporting measured
// facts in counts and lists only - long functions,
// deep nesting, many parameters, decision points
// (all parse-based, JS/TS + Python), duplicated
// blocks and a TODO/FIXME/HACK/XXX census (both
// text methods, labelled as such). Files in other
// languages are counted as not parsed, by type.
// Dead files are deliberately NOT reported: no
// import graph honest enough to accuse a file of
// being unused can be built here (dynamic imports,
// path aliases, files loaded by name). Client-side
// only: zero new server routes, census unchanged.
import { readFileSync } from "node:fs";
import { parser as jsParser } from "@lezer/javascript";
import { parser as pyParser } from "@lezer/python";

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
const blkStart = src.indexOf("/*@@HEALTHSCAN@@*/");
const blkEnd = src.indexOf("/*@@HEALTHSCAN-END@@*/");
const blk = src.slice(blkStart, blkEnd);
ck("HEALTH web: @@HEALTHSCAN@@ block + test hook, exactly once",
   count(src, "/*@@HEALTHSCAN@@*/") === 1 &&
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostHealthScan"));
ck("HEALTH web: block is pure (no fetch, no DOM, no storage)",
   !blk.includes("fetch(") &&
   !blk.includes("document.") &&
   !blk.includes("localStorage"));
ck("HEALTH web: no blended verdict machinery anywhere in block or glue",
   !/score|grade/i.test(blk));
const glueStart = src.indexOf("Code health glue");
const glueEnd = src.indexOf('$("toolHealth").onclick');
const glue = src.slice(glueStart, glueEnd);
ck("HEALTH web: glue injects the boot Lezer parsers with the AST dialects",
   glueStart >= 0 && glueEnd > glueStart &&
   glue.includes('"js:jsx": lezerJsParser.configure(') &&
   glue.includes('"js:ts": lezerJsParser.configure(') &&
   glue.includes("python: lezerPythonParser"));
ck("HEALTH web: glue refuses on SSH workspaces like the other search entry points",
   glue.includes("async function openHealthScan() {\n" +
     "  if (sshRefuse()) return;"));
ck("HEALTH web: glue gathers through the existing files APIs only, writes nothing",
   glue.includes('fetch("/api/files")') &&
   glue.includes('fetch("/api/file?path=" +') &&
   !glue.includes('postJson("/api/file"') &&
   glue.includes(".filter(hsProjectEligible)"));
ck("HEALTH web: panel, button, i18n, palette, thresholds kept locally",
   html.includes('id="toolHealth"') &&
   src.includes('toolHealth: { en: "Code health"') &&
   src.includes('{ title: "Code health"') &&
   glue.includes('$("todoTitle").textContent = "Code health"') &&
   glue.includes('"ghostide.healthThresholds"') &&
   glue.includes("hsReportText(res,"));

/* ---------- servers: no new routes, census unchanged ---------- */
ck("HEALTH servers: no /api/healthscan route exists on either server (the feature is client-side by design)",
   !serverPy.includes("/api/healthscan") &&
   !ideServer.includes("/api/healthscan"));
ck("HEALTH census: 219 desktop / 168 Java route occurrences (v3.59: +3 preview control routes)",
   (serverPy.match(/parsed\.path ==/g) || []).length === 219 &&
   (ideServer.match(/path\.equals\("\/api/g) || [])
     .length === 168);
ck("HEALTH train: versions on 3.60.0 / 259, permissions still exactly 8",
   serverPy.includes('APP_VERSION = "3.60.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.60.0";') &&
   manifestXml.includes('android:versionName="3.60.0"') &&
   manifestXml.includes('android:versionCode="259"') &&
   count(manifestXml, "<uses-permission") === 8);

/* ---------- live drive of the @@HEALTHSCAN@@ block ---------- */
const window = {};
new Function("window", blk)(window);
const H = window.__ghostHealthScan;
const PARSERS = {
  "js:jsx": jsParser.configure({ dialect: "jsx" }),
  "js:ts": jsParser.configure({ dialect: "ts" }),
  js: jsParser,
  python: pyParser,
};
ck("HEALTH drive: hook exports the pure API + the caps",
   !!H && typeof H.hsScanProject === "function" &&
   typeof H.hsAnalyseFile === "function" &&
   typeof H.hsFindDuplicates === "function" &&
   typeof H.hsReportText === "function" &&
   H.HS_MAX_FILES === 300 &&
   H.HS_FILE_MAX_BYTES === 512 * 1024 &&
   H.HS_DEFAULTS.lines === 80 &&
   H.HS_DEFAULTS.depth === 5 &&
   H.HS_DEFAULTS.params === 6 &&
   H.HS_DEFAULTS.dupLines === 8);

/* Fixture builder: a function with an exact line
   count, exact nesting depth (for > if > while >
   if > switch > try) and exact parameter count,
   by construction. */
function nestOpen(d) {
  return ["for (let i = 0; i < 3; i++) {",
    "if (a) {", "while (b) {", "if (c) {",
    "switch (d) {", "try {"].slice(0, d);
}
function makeFn(name, totalLines, depth, nParams) {
  const params = Array.from({ length: nParams },
    (_, i) => "p" + (i + 1)).join(", ");
  const opens = nestOpen(depth);
  const fixed = 1 + opens.length + 1 +
    opens.length + 1;
  const pads = Array.from(
    { length: totalLines - fixed },
    (_, i) => "pad" + i + "();");
  return ["function " + name + "(" + params + ") {",
    ...pads, ...opens, "core();",
    ...opens.map(() => "}"), "}"].join("\n");
}
const big = makeFn("bigFn", 85, 6, 7);
const small = makeFn("smallFn", 79, 5, 6);
const resA = H.hsScanProject(
  [{ path: "src/a.js",
     text: big + "\n" + small + "\n" }],
  PARSERS, {});
const bigFn = resA.functions.find(
  (f) => f.name === "bigFn");
const smallFn = resA.functions.find(
  (f) => f.name === "smallFn");
ck("HEALTH drive (a): the 85-line / depth-6 / 7-param function measures exact",
   !!bigFn && bigFn.lines === 85 &&
   bigFn.depth === 6 && bigFn.params === 7 &&
   bigFn.line === 1);
ck("HEALTH drive (a): it appears in exactly the long, deep and params sections",
   resA.longFunctions.length === 1 &&
   resA.longFunctions[0] === bigFn &&
   resA.deepFunctions.length === 1 &&
   resA.deepFunctions[0] === bigFn &&
   resA.manyParams.length === 1 &&
   resA.manyParams[0] === bigFn);
ck("HEALTH drive (a): the 79-line / depth-5 / 6-param function measures exact and appears in NO section",
   !!smallFn && smallFn.lines === 79 &&
   smallFn.depth === 5 && smallFn.params === 6 &&
   !resA.longFunctions.includes(smallFn) &&
   !resA.deepFunctions.includes(smallFn) &&
   !resA.manyParams.includes(smallFn) &&
   !resA.branchyFunctions.includes(smallFn) &&
   !resA.branchyFunctions.includes(bigFn));

function branchFn(name, n) {
  const lines = ["function " + name + "() {"];
  for (let i = 0; i < n; i++)
    lines.push("if (x" + i + ") { y(); }");
  lines.push("}");
  return lines.join("\n");
}
const resBr = H.hsScanProject(
  [{ path: "b.js",
     text: branchFn("b11", 11) + "\n" +
       branchFn("b10", 10) }], PARSERS, {});
ck("HEALTH drive (a2): decision points are exact - 11 branches listed, 10 not",
   resBr.functions.find((f) => f.name === "b11")
     .branches === 11 &&
   resBr.functions.find((f) => f.name === "b10")
     .branches === 10 &&
   resBr.branchyFunctions.length === 1 &&
   resBr.branchyFunctions[0].name === "b11");

/* (b) duplication: a 12-line block planted in two
   files is one group with both exact locations; a
   10-line near-twin differing in its middle line
   is NOT grouped. */
const dupBlock = [
  "const alpha = computeAlpha(input);",
  "const beta = alpha * 2 + 1;",
  "validate(beta, limits);",
  "const gamma = beta.toString(16);",
  "logStep('gamma', gamma);",
  "const delta = gamma.split('');",
  "delta.reverse();",
  "const joined = delta.join('-');",
  "store(joined, 'cache-key');",
  "emit('stored', joined);",
  "trackMetric('joined-length', joined.length);",
  "return joined;"];
const fileA = ["// header a", "function fa() {",
  ...dupBlock, "}", ""].join("\n");
const fileB = ["// header b", "// more",
  "function fb() {", ...dupBlock, "}", ""]
  .join("\n");
const simC = ["let total = 0;",
  "for (const row of rows) {",
  "total += row.amount;", "countItems(row);",
  "total += row.tax;", "applyDiscount(total);",
  "roundTotal(total);", "printReceipt(total);",
  "archiveReceipt(total);",
  "notifyCustomer(total);"];
const simD = simC.slice();
simD[4] = "total += row.fee;";
const resB = H.hsScanProject([
  { path: "src/a.js", text: fileA },
  { path: "src/b.js", text: fileB },
  { path: "src/c.js", text: simC.join("\n") + "\n" },
  { path: "src/d.js", text: simD.join("\n") + "\n" }],
  PARSERS, {});
ck("HEALTH drive (b): the planted 12-line block is exactly one group with both locations",
   resB.duplicates.length === 1 &&
   resB.duplicates[0].length === 12 &&
   resB.duplicates[0].locations.length === 2 &&
   resB.duplicates[0].locations.some((l) =>
     l.path === "src/a.js" && l.fromLine === 3 &&
     l.toLine === 14) &&
   resB.duplicates[0].locations.some((l) =>
     l.path === "src/b.js" && l.fromLine === 4 &&
     l.toLine === 15));
ck("HEALTH drive (b): the near-twin blocks (one line different) form no group",
   !resB.duplicates.some((g) => g.locations.some(
     (l) => l.path === "src/c.js" ||
            l.path === "src/d.js")));

/* (c) marker census: exact counts by tag, whole
   word, case-sensitive, one count per line, and
   markers in unparsed languages still count. */
const resC = H.hsScanProject([
  { path: "x.js", text: "// TODO: first\n" +
    "const a = 1; // FIXME later\n" +
    "// TODOS not a marker\n" +
    "// todo lowercase no\n" +
    "/* HACK: workaround */\n" },
  { path: "y.py", text: "# TODO: py one\n" +
    "# XXX: watch out\n" +
    "x = 1  # TODO and FIXME on one line\n" },
  { path: "z.rs", text: "// TODO: rust marker\n" +
    "fn main() {}\n" },
  { path: "notes.md", text: "# Notes\n" +
    "Some text.\n" }], PARSERS, {});
ck("HEALTH drive (c): marker counts exact by tag (TODO 4, FIXME 1, HACK 1, XXX 1)",
   resC.markers.counts.TODO === 4 &&
   resC.markers.counts.FIXME === 1 &&
   resC.markers.counts.HACK === 1 &&
   resC.markers.counts.XXX === 1 &&
   resC.markers.total === 7 &&
   resC.markers.rows.some((r) => r.tag === "TODO" &&
     r.path === "y.py" && r.line === 3));

/* (d) whitespace-only reformat moves no number. */
const wfOrig = ["function wf(a, b) {",
  "  if (a) {",
  "    for (let i = 0; i < 2; i++) {",
  "      if (b && a) { use(a + b); }",
  "    }", "  }", "  return a;", "}"].join("\n");
const wfRe = ["function wf( a , b ) {",
  "        if( a ) {",
  "            for( let i = 0 ; i < 2 ; i++ ) {",
  "                if( b&&a ) { use( a+b ); }",
  "            }", "        }",
  "        return a;", "}"].join("\n");
const m1 = H.hsAnalyseFile("w.js", wfOrig,
  PARSERS).functions[0];
const m2 = H.hsAnalyseFile("w.js", wfRe,
  PARSERS).functions[0];
ck("HEALTH drive (d): reformatting whitespace changes no metric (parse-based proof)",
   !!m1 && !!m2 && m1.name === m2.name &&
   m1.lines === m2.lines &&
   m1.depth === m2.depth &&
   m1.params === m2.params &&
   m1.branches === m2.branches &&
   m1.branches === 4);

/* Python metrics: defaults and *args/**kwargs
   count once each, the bare * marker counts
   none; depth and and/or decisions exact. */
const pySrc = ["def pyf(a, b=1, *args, c, **kw):",
  "    if a:", "        for i in b:",
  "            while c:",
  "                if a and b or c:",
  "                    deep()",
  "    return a", "",
  "def bare(a, *, b):", "    return a"]
  .join("\n");
const pyFns = H.hsAnalyseFile("m.py", pySrc,
  PARSERS).functions;
const pyf = pyFns.find((f) => f.name === "pyf");
const bare = pyFns.find((f) => f.name === "bare");
ck("HEALTH drive (py): Python params/depth/decisions exact, bare * is not a parameter",
   !!pyf && pyf.params === 5 &&
   pyf.depth === 4 && pyf.branches === 6 &&
   !!bare && bare.params === 2);

/* Names: class method, object method shorthand,
   arrow via property, function expression via
   variable - all found and named. */
const misc = ["class A {",
  "  methodOne(x) { return x; }", "}",
  "const obj = {", "  runIt(q) { return q; },",
  "  arrow: (z) => z,", "};",
  "const lone = function (w) { return w; };"]
  .join("\n");
const miscNames = H.hsAnalyseFile("m.js", misc,
  PARSERS).functions.map((f) => f.name);
ck("HEALTH drive (names): method, object method, arrow and function expression all named",
   ["methodOne", "runIt", "arrow", "lone"]
     .every((n) => miscNames.includes(n)));

/* (e) unsupported languages: counted as not
   parsed by type, never silently skipped. */
ck("HEALTH drive (e): Rust + Markdown files are counted as not parsed, by type",
   resC.filesScanned === 4 &&
   resC.filesParsed === 2 &&
   JSON.stringify(H.hsNotParsedSummary(resC)) ===
   JSON.stringify([{ label: "Rust", count: 1 },
     { label: "Markdown", count: 1 }]) &&
   resC.markers.counts.TODO === 4);

/* (f) the copied report carries the same numbers
   as the scan, and no blended verdict words. */
const report = H.hsReportText(resA, "Fixture", 
  "2026-12-08");
ck("HEALTH drive (f): report numbers match the scan exactly",
   report.includes("Long functions (over 80 " +
     "lines): 1") &&
   report.includes("bigFn - src/a.js:1 - " +
     "85 lines") &&
   report.includes("Deep nesting (over 5 " +
     "levels): 1") &&
   report.includes("Many parameters (over 6): 1") &&
   !report.includes("smallFn") &&
   !/score|grade/i.test(report));
const reportC = H.hsReportText(resC, "Fixture",
  "2026-12-08");
ck("HEALTH drive (f2): report carries the marker counts and the not-parsed line",
   reportC.includes("Marker census (text " +
     "scan): 7 marker(s)") &&
   reportC.includes("TODO: 4") &&
   reportC.includes("1 x Rust"));

console.log("HEALTHSCAN HARNESS: " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
