// v3.33.0 Built-in formatter (phone format-on-save).
//
// Static pins: the FORMAT block exists with its pure
// test hook; formatCurrentFile and saveFile both try
// the server's external formatter FIRST and fall back
// to ghostFormatText; the status line names what ran
// (the external tool from the server response, or
// BUILTIN_FORMAT_TOOL); the built-in apply is ONE
// full-document dispatch (one undo step) followed by
// a write-back; the settings label no longer claims
// formatting is desktop-only.
//
// Live pins: the FORMAT block is extracted and driven
// directly - JSON pretty-prints exactly, JS/CSS/HTML
// re-indent from structure with string / template /
// comment / regex contents byte-preserved, Python
// gets the safe subset only, unhandleable inputs are
// refused with the document untouched, formatting is
// idempotent, and a real CodeMirror history proves a
// single transaction undoes the whole format in one
// step.
import { readFileSync } from "node:fs";
import { EditorState } from "@codemirror/state";
import { history, undo } from "@codemirror/commands";

const home = process.env.HOME;
const root = home + "/workspace/ghost-ide/";
const src = readFileSync(root + "web/src/main.js", "utf8");
const app = readFileSync(root + "web/app.js", "utf8");
const html = readFileSync(root + "web/index.html", "utf8");
const java = readFileSync(home + "/workspace/" +
  "ghostide-apk-build/app/src/main/java/com/ghostide/" +
  "app/IdeServer.java", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};

/* ---------- static pins ---------- */
ck("BF src: block markers and the pure test hook",
   src.includes("/*@@FORMAT@@*/") &&
   src.includes("/*@@FORMAT-END@@*/") &&
   src.includes("window.__ghostFormat"));
ck("BF src: the tool names itself honestly",
   src.includes('const BUILTIN_FORMAT_TOOL = ' +
     '"Built-in formatter";'));

const fmtSeg = src.split("async function formatCurrentFile()")[1]
  .split("/* Problems panel")[0];
ck("BF wiring: Format Document tries the external " +
   "formatter first, then the built-in",
   fmtSeg.indexOf('postJson("/api/format"') >= 0 &&
   fmtSeg.indexOf('postJson("/api/format"') <
     fmtSeg.indexOf("ghostFormatText(currentFile") &&
   fmtSeg.includes("insert: res.text"));
ck("BF wiring: Format Document names what ran in " +
   "the status line (built-in or the server's tool)",
   fmtSeg.includes('BUILTIN_FORMAT_TOOL') &&
   fmtSeg.includes('(d.tool || "external tool")'));
ck("BF wiring: a built-in refusal surfaces the " +
   "reason and never dispatches",
   fmtSeg.includes("alert(res.reason || d.reason") &&
   fmtSeg.indexOf("alert(res.reason") <
     fmtSeg.indexOf("insert: res.text"));

const saveSeg = src.split("async function saveFile()")[1]
  .split('$("saveBtn").onclick')[0];
ck("BF wiring (h): format-on-save tries external " +
   "first, built-in second, same pipeline",
   saveSeg.indexOf('postJson("/api/format"') >= 0 &&
   saveSeg.indexOf('postJson("/api/format"') <
     saveSeg.indexOf("ghostFormatText(currentFile") &&
   saveSeg.includes("insert: res.text"));
ck("BF wiring (h): format-on-save status names the " +
   "built-in vs the external tool",
   saveSeg.includes('"saved + formatted ✓ "') &&
   saveSeg.includes("BUILTIN_FORMAT_TOOL") &&
   saveSeg.includes('(d.tool || "external tool")'));
ck("BF wiring: the built-in apply persists the " +
   "formatted text back to the file (both flows)",
   fmtSeg.includes('body: JSON.stringify({\n' +
     '        path: currentFile, content: res.text })') &&
   saveSeg.includes("path: currentFile, content: res.text"));

ck("BF html: settings label describes the built-in " +
   "and the desktop preference honestly",
   html.includes("Format on save (built-in formatter") &&
   html.includes("desktop prefers black/ruff/prettier"));
ck("BF android: the phone server still answers " +
   "formatted:false - the built-in client fallback " +
   "is the Android path, no route change",
   java.includes('\\"formatted\\":false') &&
   java.includes("aren't available in the phone build"));
ck("BF bundle: built app.js carries the formatter",
   app.includes("ghostFormatText") &&
   app.includes("Built-in formatter"));

/* ---------- live block ---------- */
const block = src.split("/*@@FORMAT@@*/")[1]
  .split("/*@@FORMAT-END@@*/")[0];
const fakeWindow = {};
const api = new Function("window",
  block + "; return { BUILTIN_FORMAT_TOOL, " +
  "builtinFormatLang, builtinFormat, ghostFormatText };"
  )(fakeWindow);
const { BUILTIN_FORMAT_TOOL, builtinFormatLang,
  ghostFormatText } = api;

ck("BF live: hook carries the same functions and " +
   "the language map is exactly the promised scope",
   fakeWindow.__ghostFormat &&
   fakeWindow.__ghostFormat.ghostFormatText ===
     ghostFormatText &&
   BUILTIN_FORMAT_TOOL === "Built-in formatter" &&
   builtinFormatLang("a.json") === "json" &&
   builtinFormatLang("a.js") === "javascript" &&
   builtinFormatLang("a.mjs") === "javascript" &&
   builtinFormatLang("a.css") === "css" &&
   builtinFormatLang("a.html") === "html" &&
   builtinFormatLang("a.py") === "python" &&
   builtinFormatLang("a.ts") === null &&
   builtinFormatLang("a.md") === null &&
   builtinFormatLang("Makefile") === null);

/* (a) JSON: messy input, exact pretty output. */
const jsonIn = '{"a":1,  "b":[1,2,{"c":  true}],"d":"x"}';
const jsonWant = [
  "{",
  '  "a": 1,',
  '  "b": [',
  "    1,",
  "    2,",
  "    {",
  '      "c": true',
  "    }",
  "  ],",
  '  "d": "x"',
  "}",
  "",
].join("\n");
const rJson = ghostFormatText("x.json", jsonIn, 2);
ck("BF live (a): messy JSON pretty-prints exactly " +
   "at the project indent, tool + lang reported",
   rJson.ok && rJson.text === jsonWant &&
   rJson.tool === "Built-in formatter" &&
   rJson.lang === "json");
ck("BF live (a): indent setting 4 is honoured",
   ghostFormatText("x.json", '{"a":{"b":1}}', 4).text ===
     '{\n    "a": {\n        "b": 1\n    }\n}\n');

/* (b) JS: nested blocks; braces inside strings,
   templates, comments and a regex must not move the
   structure; literals byte-preserved. */
const jsIn = [
  "function greet(name) {",
  'const s = "braces { } and \\" quote";',
  "const t = `tpl ${name} } end`;",
  "if (name) {",
  "// comment with } brace",
  "return s + t;",
  "} else {",
  'return "none";',
  "}",
  "}",
  "const re = /a{2,3}/g;",
  "const obj = { a: 1, b: { c: 2 } };",
  "const q = a / b / c;",
  "",
].join("\n");
const jsWant = [
  "function greet(name) {",
  '  const s = "braces { } and \\" quote";',
  "  const t = `tpl ${name} } end`;",
  "  if (name) {",
  "    // comment with } brace",
  "    return s + t;",
  "  } else {",
  '    return "none";',
  "  }",
  "}",
  "const re = /a{2,3}/g;",
  "const obj = { a: 1, b: { c: 2 } };",
  "const q = a / b / c;",
  "",
].join("\n");
const rJs = ghostFormatText("x.js", jsIn, 2);
ck("BF live (b): JS re-indents exactly, literals " +
   "and the regex byte-preserved, division not a regex",
   rJs.ok && rJs.text === jsWant);
const tplIn = "const msg = `first\n   second ${x}\nthird`;\n";
const rTpl = ghostFormatText("x.js", tplIn, 2);
ck("BF live (b): lines inside a multiline template " +
   "literal are preserved byte for byte",
   rTpl.ok && rTpl.text === tplIn);
const bcIn = "function f() {\n/* one\n     two */\n" +
  "return 1;\n}\n";
const rBc = ghostFormatText("x.js", bcIn, 2);
ck("BF live (b): block-comment interior preserved, " +
   "code around it re-indented",
   rBc.ok && rBc.text ===
     "function f() {\n  /* one\n     two */\n" +
     "  return 1;\n}\n");

/* (c) CSS blocks. */
const cssIn = "a { color: red; }\n" +
  "@media (max-width: 600px) {\nb {\nmargin: 0;\n}\n}\n";
const rCss = ghostFormatText("x.css", cssIn, 2);
ck("BF live (c): CSS re-indents by block structure",
   rCss.ok && rCss.text ===
     "a { color: red; }\n@media (max-width: 600px) {\n" +
     "  b {\n    margin: 0;\n  }\n}\n");

/* (d) HTML nesting; void elements don't nest; pre
   content is byte-preserved. */
const htmlIn = [
  "<!DOCTYPE html>", "<html>",
  "<head><title>T</title></head>", "<body>",
  '<div class="a">', "<p>Hello</p>",
  '<img src="x.png">', "<pre>  keep", "   this</pre>",
  "</div>", "</body>", "</html>", "",
].join("\n");
const htmlWant = [
  "<!DOCTYPE html>", "<html>",
  "  <head><title>T</title></head>", "  <body>",
  '    <div class="a">', "      <p>Hello</p>",
  '      <img src="x.png">', "      <pre>  keep",
  "   this</pre>", "    </div>", "  </body>",
  "</html>", "",
].join("\n");
const rHtml = ghostFormatText("x.html", htmlIn, 2);
ck("BF live (d): HTML re-indents by tag nesting, " +
   "pre content byte-preserved",
   rHtml.ok && rHtml.text === htmlWant);

/* (e) Python safe subset: leading tabs to the
   project indent, trailing whitespace off code
   lines, 3+ blank lines fold to 2, one trailing
   newline; string contents byte-preserved. */
const pyIn = [
  "def f():",
  "\treturn 1   ",
  "", "", "", "",
  "def g():",
  '    x = "keep   "   ',
  '    s = """',
  "        indented   ",
  "          ",
  '    """',
  "    return x",
].join("\n");
const pyWant = [
  "def f():",
  "  return 1",
  "", "",
  "def g():",
  '    x = "keep   "',
  '    s = """',
  "        indented   ",
  "          ",
  '    """',
  "    return x",
  "",
].join("\n");
const rPy = ghostFormatText("x.py", pyIn, 2);
ck("BF live (e): Python safe subset exact - tabs, " +
   "trailing ws, blank folding, string lines kept",
   rPy.ok && rPy.text === pyWant);

/* (f) Refusals: result not ok, reason names the
   problem; the wiring pin above proves the caller
   leaves the document untouched on refusal. */
const badJson = ghostFormatText("x.json", '{"a": }', 2);
const badJs = ghostFormatText("x.js",
  'const s = "abc\nconst t = 1;', 2);
const unbJs = ghostFormatText("x.js",
  "function f() {\nreturn 1;\n", 2);
const badHtml = ghostFormatText("x.html",
  "<div>\n<p>x</p>\n", 2);
const badPy = ghostFormatText("x.py", 'x = "abc\n', 2);
ck("BF live (f): invalid JSON refused as invalid",
   !badJson.ok && /Invalid JSON/.test(badJson.reason));
ck("BF live (f): unterminated JS string refused",
   !badJs.ok && /unterminated string/.test(badJs.reason));
ck("BF live (f): unbalanced JS braces refused",
   !unbJs.ok && /unbalanced/.test(unbJs.reason));
ck("BF live (f): unclosed HTML tag refused",
   !badHtml.ok && /unclosed/.test(badHtml.reason));
ck("BF live (f): unterminated Python string refused",
   !badPy.ok && /unterminated string/.test(badPy.reason));
ck("BF live (f): an uncovered type is refused, " +
   "not silently passed through",
   !ghostFormatText("x.rs", "fn main() {}", 2).ok);

/* Idempotency: formatting the output again is a
   no-op for every language. */
ck("BF live: formatting is idempotent (js/css/html/py)",
   ghostFormatText("x.js", jsWant, 2).text === jsWant &&
   ghostFormatText("x.css", rCss.text, 2).text === rCss.text &&
   ghostFormatText("x.html", htmlWant, 2).text === htmlWant &&
   ghostFormatText("x.py", pyWant, 2).text === pyWant);

/* (g) One transaction, one undo: a real CodeMirror
   state applies the formatted text as a single
   full-document change - exactly what the wiring
   dispatches - and a single undo restores the
   pre-format document byte for byte. */
let st = EditorState.create({
  doc: jsIn, extensions: [history()] });
const target = { state: st,
  dispatch(tr) { st = tr.state; target.state = st; } };
target.dispatch(st.update({ changes: {
  from: 0, to: st.doc.length, insert: jsWant } }));
const afterFormat = st.doc.toString() === jsWant;
const undone = undo(target);
ck("BF live (g): the format lands as one change " +
   "and ONE undo restores the original exactly",
   afterFormat && undone === true &&
   st.doc.toString() === jsIn);

console.log("BUILTINFORMAT (v3.33): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
