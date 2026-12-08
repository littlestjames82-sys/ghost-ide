// v3.28.0 Large File Mode (Performance pass).
//
// Static pins: a file at/above 200,000 chars opens in
// Large File Mode - baseExtensions(path, large) omits
// the explicit lintGutter / highlightWhitespace /
// foldGutter extensions, forces wrapping off, and does
// not install the LSP hover/completion/F12 extensions;
// the split pane follows the same mode; openFile and
// openSplit pass the size decision from the content
// length and their confirm dialogs name Large File
// Mode; the status bar carries the largeChip indicator
// driven by updateLargeChip() from activateTab and the
// docChanged listener; draft save and autosave stay
// unconditional (data safety is not cut).
//
// Live pins: the LARGEFILE block is extracted from
// main.js and driven directly - the threshold is
// exactly 200,000, the boundary is inclusive, and the
// three runtime guards (diagnostics / LSP / infill)
// allow a small doc and refuse a large one. A simulated
// edit session using those same guards shows: a large
// fixture file triggers zero check-content / LSP /
// infill invocations, a small file keeps all three
// live, and a doc grown past the threshold mid-session
// stops further check-content calls.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const root = home + "/workspace/ghost-ide/";
const src = readFileSync(root + "web/src/main.js", "utf8");
const app = readFileSync(root + "web/app.js", "utf8");
const html = readFileSync(root + "web/index.html", "utf8");
const css = readFileSync(root + "web/style.css", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};

/* ---------- static pins ---------- */
ck("LF src: block markers and the pure test hook",
   src.includes("/*@@LARGEFILE@@*/") &&
   src.includes("/*@@LARGEFILE-END@@*/") &&
   src.includes("window.__ghostLargeFile"));
ck("LF src: threshold constant is exactly 200000",
   src.includes("const LARGE_FILE_THRESHOLD = 200000;"));
ck("LF src: baseExtensions takes the large flag and " +
   "omits the heavy extensions in large mode",
   src.includes("function baseExtensions(path, large)") &&
   src.includes("wrapComp.of(large ? [] : wrapExt())") &&
   src.includes("wsComp.of(large ? [] : wsExt())") &&
   src.includes("diagComp.of(large ? [] : diagExt())") &&
   src.includes("foldComp.of(large ? codeFolding() : foldExt())") &&
   src.includes("...(large ? [] : [") &&
   src.includes("lspHoverExt(),") &&
   src.includes("lspCompletionExt(),"));
ck("LF src: syntax highlighting is kept in large " +
   "mode (viewport-incremental Lezer highlighting)",
   // v3.45.0: highlighting rides the hlComp
   // compartment (current theme's style - the
   // literal ghostHighlight on the built-in theme);
   // it is NOT among the compartments large mode
   // empties. Pin moved by design.
   src.includes("hlComp.of(syntaxHighlighting(currentThemeExt().hl))"));
ck("LF src: openFile decides from content length, " +
   "confirm names Large File Mode",
   src.includes("isLargeFileSize(d.content.length)") &&
   src.includes("extensions: baseExtensions(path, isLargeFileSize(d.content.length))") &&
   src.includes("it will open in Large File Mode"));
ck("LF src: split pane follows large mode",
   src.includes("function splitExtensions(path, large)") &&
   src.includes("extensions: splitExtensions(path, isLargeFileSize(docText.length))") &&
   src.includes("isLargeFileSize(splitView.state.doc.length)"));
ck("LF src: runtime guards at every expensive call site",
   src.includes("!diagnosticsAllowedForLength(view.state.doc.length, settings.diag)") &&
   src.includes("!lspAllowedForLength(view.state.doc.length)") &&
   src.includes("!infillAllowedForLength(v.state.doc.length)") &&
   src.includes("!lspAllowedForLength(content.length)") &&
   src.includes("!lspAllowedForLength(viewArg.state.doc.length)") &&
   src.includes("!lspAllowedForLength(context.state.doc.length)"));
ck("LF src: settings reconfigures respect large mode per view",
   src.includes("isLargeFileSize(view.state.doc.length) ? [] : wrapExt()") &&
   src.includes("isLargeFileSize(splitView.state.doc.length) ? [] : wrapExt()"));
ck("LF indicator: chip in the status bar, updated " +
   "on activation and on doc change",
   html.includes('id="largeChip" class="hidden"') &&
   src.includes("function updateLargeChip()") &&
   src.includes('"Large file mode: checks, LSP + autocomplete off"') &&
   (src.match(/updateLargeChip\(\);/g) || []).length >= 3 &&
   css.includes("#largeChip"));
ck("LF src: draft save and autosave are NOT cut",
   src.includes("if (currentFile) queueDraftSave();") &&
   src.includes("if (currentFile) queueAutosave();"));
ck("LF bundle: built app.js carries the mode and " +
   "the innerHTML census stays 101",
   app.includes("Large file mode: checks, LSP + autocomplete off") &&
   app.includes("LARGE_FILE_THRESHOLD") &&
   (src.match(/innerHTML/g) || []).length === 101 &&
   (app.match(/innerHTML/g) || []).length === 101);

/* ---------- live block ---------- */
const block = src.split("/*@@LARGEFILE@@*/")[1]
  .split("/*@@LARGEFILE-END@@*/")[0];
const fakeWindow = {};
const api = new Function("window",
  block + "; return { LARGE_FILE_THRESHOLD, " +
  "isLargeFileSize, diagnosticsAllowedForLength, " +
  "lspAllowedForLength, infillAllowedForLength };")(fakeWindow);
const { LARGE_FILE_THRESHOLD, isLargeFileSize,
  diagnosticsAllowedForLength, lspAllowedForLength,
  infillAllowedForLength } = api;

ck("LF live: threshold exported is 200000 and the " +
   "test hook carries the same functions",
   LARGE_FILE_THRESHOLD === 200000 &&
   fakeWindow.__ghostLargeFile &&
   fakeWindow.__ghostLargeFile.isLargeFileSize === isLargeFileSize);
ck("LF live: boundary is inclusive - 199999 small, " +
   "200000 and 200001 large",
   !isLargeFileSize(199999) && isLargeFileSize(200000) &&
   isLargeFileSize(200001) && !isLargeFileSize(0) &&
   !isLargeFileSize("200000"));

/* Simulated edit session driven by the same guards
   the real call sites use (queueDiagnostics /
   refreshDiagnostics, lspOpenFile / queueLspChange,
   scheduleInfill). Counters stand in for the network
   and model calls those sites would make. */
function makeSession() {
  const calls = { checkContent: 0, lsp: 0, infill: 0 };
  return {
    calls,
    edit(len) { // one docChanged at doc length `len`
      if (diagnosticsAllowedForLength(len, true)) calls.checkContent++;
      if (lspAllowedForLength(len)) calls.lsp++;
      if (infillAllowedForLength(len)) calls.infill++;
    },
    open(len) { // openFile -> diagnostics + LSP open
      if (diagnosticsAllowedForLength(len, true)) calls.checkContent++;
      if (lspAllowedForLength(len)) calls.lsp++;
    },
  };
}

const big = makeSession();
big.open(250000); // a >=200K fixture file opens
big.edit(250010); big.edit(260000);
ck("LF live (a): a >=200K file opens in large mode - " +
   "zero diagnostics / LSP / infill invocations",
   big.calls.checkContent === 0 && big.calls.lsp === 0 &&
   big.calls.infill === 0);

const small = makeSession();
small.open(5000);
small.edit(5100); small.edit(5200);
ck("LF live (b): a small file keeps diagnostics, " +
   "LSP and infill paths live",
   small.calls.checkContent === 3 && small.calls.lsp === 3 &&
   small.calls.infill === 2);

const grown = makeSession();
grown.open(1000);
grown.edit(150000);            // still small: checks run
const beforeCross = grown.calls.checkContent;
grown.edit(200000);            // crosses the threshold
grown.edit(200500); grown.edit(300000);
ck("LF live (c): growing past the threshold stops " +
   "further check-content calls",
   beforeCross === 2 &&
   grown.calls.checkContent === beforeCross &&
   grown.calls.lsp === 2 && grown.calls.infill === 1);

ck("LF live: diagnostics guard also honours the " +
   "user's diag-off setting for small files",
   !diagnosticsAllowedForLength(100, false) &&
   diagnosticsAllowedForLength(100, true));

console.log("LARGEFILE (v3.28): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
