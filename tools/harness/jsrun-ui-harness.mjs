// v3.36.0 On-device JavaScript run.
//
// The phone runs .js/.mjs files on the bundled
// QuickJS-NG 0.18.0 interpreter: IdeServer's /api/run
// spawns qjs as a child process (libqjsbin.so in
// nativeLibraryDir, LD_LIBRARY_PATH pointed there),
// cwd = workspace, stdin closed, 20 s timeout, output
// capped like the Python run. No WebView, no
// GhostNative bridge, no IDE page context - user code
// runs in a separate OS process whose engine has no
// network APIs at all.
//
// Pins:
//  - IdeServer: the JS branch (qjsBin, --std, the
//    engine label, the same 20 s timeout and output
//    caps as the Python branch), the honest stub text
//    for the file types that still cannot run.
//  - Runtime staging: assemble_js.py stages
//    libqjsbin.so + libqjs.so; both files are in
//    stage/lib and the staged binary's DT_NEEDED
//    closure is libqjs.so + system libraries only.
//  - Desktop server.py: .js/.mjs runs carry the
//    "JavaScript \u00b7 node" engine label.
//  - Web: the @@JSRUN@@ block composes the run-pane
//    title and the Run button uses it.
//  - REAL ENGINE RUNS: fixtures execute through the
//    official QuickJS-NG 0.18.0 qjs binary for this
//    host (the exact engine and version the APK
//    bundles for arm64; the bundled binary itself is
//    bionic/aarch64 and cannot execute in this
//    sandbox). Binary: $GHOST_QJS_HOST or
//    ~/workspace/downloads/qjs-host. The invocation
//    mirrors IdeServer exactly: qjs --std <file>,
//    cwd = the fixture workspace, stdin closed.
import { readFileSync, existsSync, mkdtempSync,
  writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const ideServer = readFileSync(apk +
  "app/src/main/java/com/ghostide/app/IdeServer.java",
  "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const src = readFileSync(ide + "web/src/main.js", "utf8");
const assembleJs = readFileSync(apk +
  "python-runtime/assemble_js.py", "utf8");
let passed = 0, failed = 0, skipped = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
// Loud, counted skip for checks that need build staging
// or host binaries a fresh CI checkout does not have.
// Present-but-wrong artifacts still fail via ck().
const skip = (n, why) => {
  console.log("SKIP " + n + " (" + why + ")");
  skipped++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- IdeServer pins ---------- */
const runIdx = ideServer.indexOf(
  'path.equals("/api/run") && method.equals("POST")');
const runSeg = ideServer.slice(runIdx, runIdx + 9000);
ck("JSRUN server: /api/run has a .js/.mjs branch",
   runSeg.includes('rel.endsWith(".js")') &&
   runSeg.includes('rel.endsWith(".mjs")'));
ck("JSRUN server: JS branch spawns the bundled qjs",
   runSeg.includes("cmd.add(qjsBin());") &&
   runSeg.includes('cmd.add("--std");') &&
   runSeg.includes("cmd.add(f.getAbsolutePath());"));
ck("JSRUN server: JS branch uses the shared runProcess " +
   "with the Python run's 20 s timeout",
   runSeg.includes("runProcess(cmd, workspace, 20,") &&
   runSeg.includes("jsEnv()"));
ck("JSRUN server: JS branch caps output like Python " +
   "(32768 stdout / 8192 stderr)",
   count(runSeg, "runOut.length() > 32768") >= 2 &&
   count(runSeg, "runErr.length() > 8192") >= 2);
ck("JSRUN server: response names the built-in engine",
   runSeg.includes('\\"engine\\":') &&
   runSeg.includes("built-in ") &&
   runSeg.includes("engine (QuickJS-NG 0.18.0)"));
ck("JSRUN server: qjsBin resolves libqjsbin.so in " +
   "nativeLibraryDir; jsEnv sets LD_LIBRARY_PATH there",
   ideServer.includes('"libqjsbin.so"') &&
   ideServer.includes('env.put("LD_LIBRARY_PATH", nl);'));
ck("JSRUN server: stub no longer claims JS is " +
   "desktop-only",
   ideServer.includes("Python and JavaScript files ") &&
   !ideServer.includes(
     "(Python files run on-device)."));

/* ---------- runtime staging pins ---------- */
ck("JSRUN stage: assemble_js.py stages libqjsbin.so " +
   "and libqjs.so from the rootfs qjs",
   assembleJs.includes('"libqjsbin.so"') &&
   assembleJs.includes('USR / "bin/qjs"'));
const stageLib = apk + "python-runtime/stage/lib/";
const staged = existsSync(stageLib + "libqjsbin.so") &&
  existsSync(stageLib + "libqjs.so");
if (!staged) {
  // stage/ is build output, not in git: CI cannot have
  // it. The assemble_js.py pin above still asserts the
  // staging recipe; these two assert the staged result
  // and run in full in a release tree.
  skip("JSRUN stage: stage/lib holds libqjsbin.so + libqjs.so",
       "python-runtime/stage absent in CI checkout");
  skip("JSRUN stage: staged qjs needs only libqjs.so + " +
       "system libraries",
       "python-runtime/stage absent in CI checkout");
} else {
  ck("JSRUN stage: stage/lib holds libqjsbin.so + libqjs.so",
     staged);
  const needed = spawnSync("readelf",
    ["-d", stageLib + "libqjsbin.so"],
    { encoding: "utf8" }).stdout || "";
  ck("JSRUN stage: staged qjs needs only libqjs.so + " +
     "system libraries",
     needed.includes("[libqjs.so]") &&
     !/NEEDED.*\[(?!libqjs\.so|libc\.so|libm\.so|libdl\.so|liblog\.so|libandroid\.so)/.test(needed));
}

/* ---------- desktop + web pins ---------- */
ck("JSRUN desktop: server.py labels node runs",
   serverPy.includes('"JavaScript \\u00b7 node"') ||
   serverPy.includes("JavaScript \u00b7 node"));
const blkStart = src.indexOf("/*@@JSRUN@@*/");
const blkEnd = src.indexOf("/*@@JSRUN-END@@*/");
ck("JSRUN web: @@JSRUN@@ block present",
   blkStart >= 0 && blkEnd > blkStart);
const blk = src.slice(blkStart, blkEnd);
let jsRunTitle = null;
try {
  jsRunTitle = new Function(blk +
    "\nreturn jsRunTitle;")();
} catch (e) {}
ck("JSRUN web: jsRunTitle composes cmd/exit/ms and " +
   "appends the engine label when present",
   typeof jsRunTitle === "function" &&
   jsRunTitle({ cmd: "qjs a.js", code: 0, ms: 12,
     engine: "JavaScript \u00b7 built-in engine " +
       "(QuickJS-NG 0.18.0)" }) ===
     "$ qjs a.js  \u00b7  exit 0  \u00b7  12 ms  \u00b7  " +
     "JavaScript \u00b7 built-in engine " +
     "(QuickJS-NG 0.18.0)" &&
   jsRunTitle({ cmd: "node a.js", code: 1, ms: 3,
     engine: "JavaScript \u00b7 node" }) ===
     "$ node a.js  \u00b7  exit 1  \u00b7  3 ms  \u00b7  " +
     "JavaScript \u00b7 node" &&
   jsRunTitle({ cmd: "python3 a.py", code: 0, ms: 9 }) ===
     "$ python3 a.py  \u00b7  exit 0  \u00b7  9 ms");
ck("JSRUN web: the Run button renders through jsRunTitle",
   src.includes('$("runTitle").textContent = ' +
     "jsRunTitle(d);"));

/* ---------- real engine runs ---------- */
const qjs = process.env.GHOST_QJS_HOST ||
  home + "/workspace/downloads/qjs-host";
if (!existsSync(qjs)) {
  // Host qjs is a local download, not in git: CI has no
  // engine to run. Count every engine check as skipped
  // (presence, version, runs a/b/c/d/f) so the total
  // stays honest; with the binary present all assert.
  for (const n of [
    "JSRUN engine: host QuickJS-NG binary present " +
      "(exact engine + version the APK bundles)",
    "JSRUN engine: version is 0.18.0",
    "JSRUN run (a): console output + values, exit 0",
    "JSRUN run (b): thrown error surfaces on stderr, " +
      "exit non-zero (run marked failed)",
    "JSRUN run (c): infinite loop is killed by the " +
      "timeout, never exits 0",
    "JSRUN run (d): multi-file ES-module entry runs " +
      "(relative import resolved)",
    "JSRUN run (f): isolation - no window/document, " +
      "no IDE bridge, no fetch/require in the engine",
  ]) skip(n, "host qjs binary absent in CI checkout");
} else {
  ck("JSRUN engine: host QuickJS-NG binary present " +
     "(exact engine + version the APK bundles)",
     existsSync(qjs));
  const ver = spawnSync(qjs, ["-v"],
    { encoding: "utf8", input: "" });
  ck("JSRUN engine: version is 0.18.0",
     (ver.stdout || "").trim() === "0.18.0");

  const ws = mkdtempSync(tmpdir() + "/ghost-jsrun-");
  const put = (name, text) =>
    writeFileSync(ws + "/" + name, text);
  const run = (file, timeoutMs) => spawnSync(qjs,
    ["--std", ws + "/" + file],
    { cwd: ws, encoding: "utf8", input: "",
      timeout: timeoutMs || 10000 });

  put("hello.js",
    'console.log("hello from js");\n' +
    'console.log("sum", [1,2,3].reduce((a,b)=>a+b,0));\n' +
    'console.log("cls", new (class { hi(){ ' +
    'return "class ok"; } })().hi());\n');
  const a = run("hello.js");
  ck("JSRUN run (a): console output + values, exit 0",
     a.status === 0 &&
     a.stdout.includes("hello from js") &&
     a.stdout.includes("sum 6") &&
     a.stdout.includes("cls class ok"));

  put("err.js", 'throw new Error("boom fixture");\n');
  const b = run("err.js");
  ck("JSRUN run (b): thrown error surfaces on stderr, " +
     "exit non-zero (run marked failed)",
     b.status !== 0 &&
     (b.stderr || "").includes("boom fixture"));

  put("loop.js", "while (true) {}\n");
  const t0 = Date.now();
  const c = run("loop.js", 3000);
  ck("JSRUN run (c): infinite loop is killed by the " +
     "timeout, never exits 0",
     c.status !== 0 &&
     (c.error && c.error.code === "ETIMEDOUT" ||
      c.signal === "SIGTERM") &&
     Date.now() - t0 < 9000);

  put("lib.js",
    'export const answer = 42;\n' +
    'export function greet(n) { return "hello " + n; }\n');
  put("main.js",
    'import { answer, greet } from "./lib.js";\n' +
    'console.log(greet("world"), answer);\n');
  const d = run("main.js");
  ck("JSRUN run (d): multi-file ES-module entry runs " +
     "(relative import resolved)",
     d.status === 0 &&
     d.stdout.includes("hello world 42"));

  put("probe.js",
    'console.log("window", typeof window);\n' +
    'console.log("document", typeof document);\n' +
    'console.log("GhostNative", typeof GhostNative);\n' +
    'console.log("fetch", typeof fetch);\n' +
    'console.log("require", typeof require);\n' +
    'try { GhostNative.anything(); ' +
    'console.log("bridge REACHABLE"); } catch (e) {\n' +
    '  console.log("bridge unreachable:", ' +
    'e.constructor.name); }\n');
  const f = run("probe.js");
  ck("JSRUN run (f): isolation - no window/document, " +
     "no IDE bridge, no fetch/require in the engine",
     f.status === 0 &&
     f.stdout.includes("window undefined") &&
     f.stdout.includes("document undefined") &&
     f.stdout.includes("GhostNative undefined") &&
     f.stdout.includes("fetch undefined") &&
     f.stdout.includes("require undefined") &&
     f.stdout.includes("bridge unreachable") &&
     !f.stdout.includes("bridge REACHABLE"));
}

console.log("RESULT " + passed + " passed, " +
  failed + " failed, " + skipped + " skipped");
process.exit(failed ? 1 : 0);
