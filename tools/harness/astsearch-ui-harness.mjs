// v3.53.0 Structural (AST) search.
//
// Static pins over the web sources and both servers,
// plus a live drive of the extracted @@ASTSEARCH@@
// block with the REAL Lezer grammars (the same
// @lezer/javascript + @lezer/python modules the
// editor's boot packs bundle). The matcher is proven
// against parse trees, never regex: the hard fixtures
// are the comment/string non-matches.
//
// What shipped: a third mode in the find panel. The
// pattern is a code snippet with metavariables
// ($NAME = any single node, $$$ = any sequence),
// parsed with the same grammar as the target language
// and matched against the target's parse tree.
// JavaScript/TypeScript (jsx + ts dialects, mirroring
// langFor) and Python ship; Python patterns are
// rewritten to placeholder identifiers first because
// Python has no $ identifiers. Every other language
// reports "structural search not available for X yet"
// and is skipped - never served by the text search.
// Client-side only: zero new server routes, so the
// route census stays 216 desktop / 165 Java and both
// servers' SSH allowlists refuse it like all search.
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
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- web sources ---------- */
ck("AST web: @@ASTSEARCH@@ block + test hook, exactly once",
   count(src, "/*@@ASTSEARCH@@*/") === 1 &&
   src.includes("window.__ghostAstSearch"));
ck("AST web: the glue injects the boot Lezer parsers, " +
   "dialects mirroring langFor (jsx for .js/.jsx, ts for .ts/.tsx)",
   src.includes('import { parser as lezerJsParser } ' +
     'from "@lezer/javascript"') &&
   src.includes('import { parser as lezerPythonParser } ' +
     'from "@lezer/python"') &&
   src.includes('"js:jsx": lezerJsParser.configure(' +
     '{ dialect: "jsx" })') &&
   src.includes('"js:ts": lezerJsParser.configure(' +
     '{ dialect: "ts" })'));
ck("AST web: find panel gains the pattern input, the " +
   "scope select and the AST button",
   html.includes('id="findAstPattern"') &&
   html.includes('id="findAstScope"') &&
   html.includes('id="findAst"') &&
   html.includes('id="findAstLang"'));
ck("AST web: the AST button refuses on SSH workspaces " +
   "like every other search entry point",
   src.includes('$("findAst").onclick = async () => {\n' +
     '  if (sshRefuse()) return;'));
ck("AST web: results are labelled by engine in the " +
   "summary line, and rows jump to the exact range",
   src.includes('"🧩 Structural search (Lezer AST, "') &&
   src.includes("astJumpToRange(path, m.from, m.to)") &&
   src.includes("selection: { anchor: from, head: to }"));
ck("AST web: project scope fetches through the existing " +
   "files APIs and filters with the pure eligibility rule",
   src.includes('fetch("/api/files")') &&
   src.includes('fetch("/api/file?path=" +') &&
   src.includes(".filter(astProjectEligible)"));
ck("AST web: no structural-replace UI exists in this " +
   "build (the bindings are the seam, stated in the block)",
   !html.includes('id="findAstReplace"') &&
   src.includes("Structural replace is deliberately " +
     "NOT in this"));

/* ---------- servers: no new routes, census unchanged ---------- */
ck("AST servers: no /api/ast route exists on either " +
   "server (the feature is client-side by design)",
   !serverPy.includes("/api/ast") &&
   !ideServer.includes("/api/ast"));
ck("AST census: 216 desktop / 165 Java route occurrences " +
   "(unchanged from v3.52 - zero new routes)",
   (serverPy.match(/parsed\.path ==/g) || []).length === 216 &&
   (ideServer.match(/path\.equals\("\/api/g) || [])
     .length === 165);

/* ---------- live drive of the @@ASTSEARCH@@ block ---------- */
const blkStart = src.indexOf("/*@@ASTSEARCH@@*/");
const blkEnd = src.indexOf("/*@@ASTSEARCH-END@@*/");
const block = src.slice(blkStart, blkEnd);
const window = {};
new Function("window", block)(window);
const A = window.__ghostAstSearch;
const PARSERS = {
  "js:jsx": jsParser.configure({ dialect: "jsx" }),
  "js:ts": jsParser.configure({ dialect: "ts" }),
  js: jsParser,
  python: pyParser,
};
ck("AST drive: hook exports the pure API + the caps",
   !!A && typeof A.astSearchFiles === "function" &&
   typeof A.astCompile === "function" &&
   typeof A.astLangForPath === "function" &&
   A.AST_MAX_MATCHES === 200 &&
   A.AST_PROJECT_MAX_FILES === 300 &&
   A.AST_FILE_MAX_BYTES === 512 * 1024);

const JS_CODE = [
  '// console.log("in comment")',
  'const s = "console.log(x)";',
  "console.log(foo(bar(1), 2));",
  "myconsole.log(3);",
  "console.log(42);",
  "",
].join("\n");
const ra = A.astSearchFiles("console.log($X)",
  [{ path: "a.js", text: JS_CODE }], PARSERS);
ck("AST drive (a): console.log($X) matches real calls " +
   "with any argument incl. nested expressions",
   ra.matches.length === 2 &&
   ra.matches[0].text === "console.log(foo(bar(1), 2))" &&
   ra.matches[0].binds.X === "foo(bar(1), 2)" &&
   ra.matches[1].text === "console.log(42)");
ck("AST drive (a): the comment, the string and " +
   "myconsole.log never match (leaves hold no subtree)",
   !ra.matches.some((m) => m.text.includes("in comment")) &&
   !ra.matches.some((m) => m.text.includes('"console')) &&
   !ra.matches.some((m) => m.text.startsWith("myconsole")));

const BODY = [
  "function run() { setup(); step(1); step(2); teardown(); }",
  "function idle() { rest(); }",
  "",
].join("\n");
const rb1 = A.astSearchFiles(
  "function run() { $$$; step($X); $$$; }",
  [{ path: "b.js", text: BODY }], PARSERS);
ck("AST drive (b): $$$ consumes statement runs around " +
   "a pinned statement in a function body",
   rb1.matches.length === 1 &&
   rb1.matches[0].text.startsWith("function run()") &&
   rb1.matches[0].binds.X === "1");
const rb2 = A.astSearchFiles("step($$$)",
  [{ path: "b.js", text: BODY }], PARSERS);
ck("AST drive (b): $$$ consumes a whole argument list",
   rb2.matches.length === 2 &&
   rb2.matches[0].text === "step(1)" &&
   rb2.matches[1].text === "step(2)");
const rb3 = A.astSearchFiles("setup(); step($X);",
  [{ path: "b.js", text: BODY }], PARSERS);
ck("AST drive (b): a multi-statement pattern matches " +
   "as a contiguous sibling sequence",
   rb3.matches.length === 1 &&
   rb3.matches[0].text === "setup(); step(1);" &&
   rb3.matches[0].binds.X === "1");

const PRETTY = "function calc() {\n  return alpha(1) +\n" +
  "    beta(2);\n}\n";
const MINIFIED = "function calc(){return alpha(1)+beta(2);}";
const squash = (ms) => ms.map((m) =>
  m.text.replace(/\s+/g, "")).sort();
const rcP = A.astSearchFiles("alpha($X) + beta($Y)",
  [{ path: "c.js", text: PRETTY }], PARSERS);
const rcM = A.astSearchFiles("alpha($X) + beta($Y)",
  [{ path: "c.js", text: MINIFIED }], PARSERS);
ck("AST drive (c): formatting never matters - the same " +
   "code pretty and minified matches identically",
   squash(rcP.matches).join() === squash(rcM.matches).join() &&
   rcP.matches.length === 1 &&
   rcP.matches[0].binds.X === "1" &&
   rcP.matches[0].binds.Y === "2");
const rcOp = A.astSearchFiles("alpha($X) - beta($Y)",
  [{ path: "c.js", text: PRETTY }], PARSERS);
ck("AST drive (c): operators ARE matched - the minus " +
   "pattern does not match the plus code",
   rcOp.matches.length === 0);

const PY_CODE = [
  '# print("in comment")',
  's = "print(x)"',
  "print(foo(1), 2)",
  "myprint(3)",
  "print(42)",
  "",
].join("\n");
const rd = A.astSearchFiles("print($X)",
  [{ path: "d.py", text: PY_CODE }], PARSERS);
ck("AST drive (d): Python print($X) matches the one " +
   "single-argument call (real ast-shaped Lezer tree)",
   rd.matches.length === 1 &&
   rd.matches[0].text === "print(42)" &&
   rd.matches[0].binds.X === "42");
const rd2 = A.astSearchFiles("print($X, $Y)",
  [{ path: "d.py", text: PY_CODE }], PARSERS);
ck("AST drive (d): the two-metavariable pattern matches " +
   "the two-argument call, not the comment or the string",
   rd2.matches.length === 1 &&
   rd2.matches[0].text === "print(foo(1), 2)" &&
   rd2.matches[0].binds.X === "foo(1)" &&
   rd2.matches[0].binds.Y === "2");
const PY_BODY = "def run():\n    setup()\n    step(1)\n" +
  "    step(2)\n    teardown()\n";
const rd3 = A.astSearchFiles(
  "def run():\n    $$$\n    step($X)\n    $$$",
  [{ path: "d.py", text: PY_BODY }], PARSERS);
ck("AST drive (d): $$$ sequences work in Python bodies " +
   "through the placeholder rewrite",
   rd3.matches.length === 1 &&
   rd3.matches[0].binds.X === "1" &&
   A.astPreparePattern("python", "print($X)").text ===
     "print(__ghostMeta_X)");

const re = A.astSearchFiles("console.log(",
  [{ path: "a.js", text: JS_CODE }], PARSERS);
ck("AST drive (e): a broken pattern is an honest parse " +
   "error naming the language, never an empty result set",
   re.ok === false &&
   re.error.indexOf("pattern doesn't parse as " +
     "JavaScript:") === 0 &&
   re.matches.length === 0);
const rePy = A.astSearchFiles("print($X",
  [{ path: "d.py", text: PY_CODE }], PARSERS);
ck("AST drive (e): the same honesty for a broken " +
   "Python pattern",
   rePy.ok === false &&
   rePy.error.indexOf("pattern doesn't parse as " +
     "Python:") === 0);

const rf = A.astSearchFiles("fn main() { $X }",
  [{ path: "e.rs", text: "fn main() { go(); }" }], PARSERS);
ck("AST drive (f): an unaudited grammar (Rust) is " +
   "honestly unavailable and searched zero files",
   rf.searched === 0 && rf.matches.length === 0 &&
   rf.skipped.length === 1 &&
   rf.skipped[0].reason === "structural search not " +
     "available for Rust yet" &&
   A.astLangForPath("x.go").ok === false &&
   A.astLangForPath("x.md").ok === false &&
   A.astLangForPath("x.ts").ok === true &&
   A.astLangForPath("x.tsx").dialect === "ts" &&
   A.astLangForPath("x.jsx").dialect === "jsx");
ck("AST drive (f): every result carries engine " +
   "\"structural\" - no text-search fallback masquerades",
   ra.matches.every((m) => m.engine === "structural") &&
   rd.matches.every((m) => m.engine === "structural") &&
   rf.engine === "structural");

const many = [{ path: "big.js",
  text: "go(1);" + "x".repeat(A.AST_FILE_MAX_BYTES) }];
for (let i = 0; i < A.AST_PROJECT_MAX_FILES + 5; i++)
  many.push({ path: "f" + i + ".js", text: "stop(" + i + ");" });
const rg = A.astSearchFiles("go($X)", many, PARSERS);
ck("AST drive (g): the 300-file project cap is enforced " +
   "and the over-cap files are reported as skipped",
   rg.searched === A.AST_PROJECT_MAX_FILES &&
   rg.skipped.filter((s) =>
     s.reason.indexOf("project cap") >= 0).length === 5);
ck("AST drive (g): a file over the 512 KB cap is " +
   "skipped with the cap as the stated reason",
   rg.skipped.some((s) => s.path === "big.js" &&
     s.reason.indexOf("512 KB") >= 0));
ck("AST drive (g): the project eligibility rule skips " +
   "dot paths and the established junk dirs",
   A.astProjectEligible("src/app.js") === true &&
   A.astProjectEligible("node_modules/x/y.js") === false &&
   A.astProjectEligible(".git/config.js") === false &&
   A.astProjectEligible("src/.hidden.js") === false &&
   A.astProjectEligible("dist/bundle.js") === false);

const rRep = A.astSearchFiles("dup($X, $X)",
  [{ path: "g.js", text: "dup(1, 1); dup(1, 2);" }], PARSERS);
ck("AST drive: a repeated $NAME must bind the same " +
   "text - dup(1, 1) matches dup($X, $X), dup(1, 2) not",
   rRep.matches.length === 1 &&
   rRep.matches[0].text === "dup(1, 1)");
const rKw = A.astSearchFiles("const $X = $Y",
  [{ path: "g.js", text: "let a = 1; const b = 2;" }], PARSERS);
ck("AST drive: keywords are matched - const $X = $Y " +
   "finds the const declaration only",
   rKw.matches.length === 1 &&
   rKw.matches[0].text === "const b = 2;");
const rTs = A.astSearchFiles("mk($X)",
  [{ path: "h.ts",
     text: "interface P { x: number }\nconst p = mk(1);\n" }],
  PARSERS);
ck("AST drive: TypeScript files parse with the ts " +
   "dialect (an interface does not break the search)",
   rTs.matches.length === 1 &&
   rTs.matches[0].text === "mk(1)");

console.log("ASTSEARCH HARNESS: " + passed + " passed, " +
  failed + " failed");
process.exit(failed ? 1 : 0);
