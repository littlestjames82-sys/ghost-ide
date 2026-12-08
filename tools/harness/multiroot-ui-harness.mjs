// v3.62.0 Multi-root workspaces + global search.
//
// Static pins over the web sources and both servers,
// plus a live drive of the extracted @@MULTIROOT@@
// block (root-qualified file identity).
//
// What shipped (the truthful subset, NOT VS Code-style
// simultaneous multi-root): a workspace has a primary
// root plus named extra roots, persisted per primary
// (desktop: app-data roots.json; phone: mroots.json +
// folders under filesDir/mroots/). The tree shows all
// roots grouped; opening / editing / renaming /
// deleting extra-root files works through the EXISTING
// file routes carrying a root field (zero new route
// paths - the census stays 219 desktop / 168 Java),
// each root confined by the servers' single safe-path
// choke point (safe_path_in / safeIn). Find-in-project
// (text) searches across all roots, grouped by root.
// Git, run, the agent, checkpoints, backups, preview,
// health and language features stay PRIMARY-root scoped
// and are labelled as such. SSH workspaces are
// unchanged (a single remote root, no roots field).
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(shell + "IdeServer.java", "utf8");
const rootsStore = readFileSync(shell + "RootsStore.java", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- pure block drive ---------- */
const mBlock = src.match(
  /\/\*@@MULTIROOT@@\*\/([\s\S]*?)\/\*@@MULTIROOT-END@@\*\//);
ck("MR web: @@MULTIROOT@@ block present, exactly once",
   !!mBlock && count(src, "/*@@MULTIROOT@@*/") === 1);
const M = new Function(mBlock[1] +
  "\nreturn { mrQualify, mrSplit, mrGroupMatches };")();

ck("MR drive: qualify joins id + separator + relpath",
   M.mrQualify("r2", "docs/guide.txt") ===
     "r2::docs/guide.txt");
ck("MR drive: split recovers a registered root",
   (() => { const s = M.mrSplit("r2::a/b.txt", ["r2"]);
     return s.qualified && s.root === "r2" &&
       s.rel === "a/b.txt"; })());
ck("MR drive: a primary path never splits",
   (() => { const s = M.mrSplit("src/main.js", ["r2"]);
     return !s.qualified && s.root === "primary" &&
       s.rel === "src/main.js"; })());
ck("MR drive: an UNREGISTERED id never splits (a file " +
   "literally named r9::x in the primary stays primary)",
   (() => { const s = M.mrSplit("r9::x.txt", ["r2"]);
     return !s.qualified && s.rel === "r9::x.txt"; })());
ck("MR drive: a lookalike name (no ::) never splits",
   (() => { const s = M.mrSplit("r2-notes.txt", ["r2"]);
     return !s.qualified && s.rel === "r2-notes.txt"; })());
ck("MR drive: malformed ids never split (r1, r02, x2)",
   !M.mrSplit("r1::a.txt", ["r1"]).qualified &&
   !M.mrSplit("r02::a.txt", ["r02"]).qualified &&
   !M.mrSplit("x2::a.txt", ["x2"]).qualified);
ck("MR drive: groupMatches buckets by root in scan " +
   "order, primary group first when scanned first",
   (() => {
     const g = M.mrGroupMatches([
       { root: "primary", path: "a" },
       { root: "r2", path: "b" },
       { root: "primary", path: "c" },
       { root: "r3", path: "d" },
       { root: "r2", path: "e" }]);
     return g.length === 3 &&
       g[0].root === "primary" && g[0].matches.length === 2 &&
       g[1].root === "r2" && g[1].matches.length === 2 &&
       g[2].root === "r3" && g[2].matches.length === 1;
   })());
ck("MR drive: groupMatches treats a missing root as " +
   "primary (the historic single-root shape)",
   (() => { const g = M.mrGroupMatches([{ path: "a" }]);
     return g.length === 1 && g[0].root === "primary"; })());

/* ---------- web glue pins ---------- */
ck("MR web: openFile reads through fileGetUrl (root " +
   "rides the query), and mega uses fileChunkUrl",
   src.includes('await fetch(fileGetUrl(path))') &&
   src.includes("await fetch(fileChunkUrl("));
ck("MR web: saveFile sends the rel path + root field, " +
   "never the qualified form",
   src.includes("const saveParts = pathParts(currentFile)") &&
   src.includes("path: saveParts.rel") &&
   src.includes("root: saveParts.root"));
ck("MR web: the server formatter is skipped for " +
   "qualified files (the built-in one formats them)",
   src.includes("? { formatted: false }"));
ck("MR web: LSP never receives a qualified path",
   src.includes("if (isQualifiedPath(path)) return;"));
ck("MR web: the tree renders grouped root headers and " +
   "qualifies extra-root entries",
   src.includes("function renderFileTree(lists)") &&
   src.includes('className = "rootHead"') &&
   src.includes("mrQualify(rid, raw.path)"));
ck("MR web: find-in-project asks for all roots only " +
   "when extra roots exist, and groups by root",
   src.includes('multi ? { roots: "all" } : {}') &&
   src.includes("extraRootIds().length > 0") &&
   src.includes("mrGroupMatches(findMatches)") &&
   src.includes("mrQualify(m.root, m.path)"));
ck("MR web: the git panel labels its primary-only " +
   "scope, and the panel element exists",
   html.includes('id="gitRootScope"') &&
   src.includes('$("gitRootScope")') &&
   src.includes("checkpoints and"));
ck("MR web: agent + plan runs state their root when " +
   "extra roots exist",
   count(src, "This run works on the primary") === 2);
ck("MR web: the AST note labels project scope " +
   "primary-only when extra roots exist",
   src.includes("Project scope covers the primary root"));
ck("MR web: the roots panel exists, is in the a11y " +
   "keeper list (18 panels), and the wsMenu opens it",
   html.includes('id="rootsPanel"') &&
   src.includes('"tmPanel", "rootsPanel"]') &&
   src.includes("Workspace roots…") &&
   src.includes("function openRootsPanel()"));
ck("MR web: removing a root closes its tabs first and " +
   "unregisters only - the panel copy says files stay",
   src.includes("function rootsRemove(root)") &&
   html.includes("the folder and its files are never deleted"));
ck("MR web: roots state resets on a workspace switch " +
   "and is refused for remote workspaces",
   src.includes("rootsLoaded = false") &&
   src.includes("if (d.remote) {"));

/* ---------- desktop server pins ---------- */
ck("MR py: containment generalizes to any base and " +
   "safe_path still guards the primary",
   serverPy.includes("def safe_path_in(base, rel):") &&
   serverPy.includes("return safe_path_in(WORKSPACE, rel)"));
ck("MR py: the registry persists per primary in the " +
   "app-data dir and validates nesting both ways",
   serverPy.includes('"roots.json"') &&
   serverPy.includes("def roots_add(name, path):") &&
   serverPy.includes("roots may not nest inside each other"));
ck("MR py: roots ride the workspace route - add/remove " +
   "are loopback-only and refused under SSH",
   serverPy.includes('"rootsAction" in data') &&
   serverPy.includes("managed on the host") &&
   count(serverPy, 'parsed.path ==') === 219);
ck("MR py: search scans all roots only on request and " +
   "tags matches with their root",
   serverPy.includes('data.get("roots") == "all"') &&
   serverPy.includes('m["root"] = rid') &&
   serverPy.includes("iter_text_files(rbase)"));
ck("MR py: the workspace answer carries the root set; " +
   "the SSH branch carries none",
   serverPy.includes('"roots": roots_public()') &&
   !serverPy.includes('"roots": []'));

/* ---------- phone server pins ---------- */
ck("MR java: containment generalizes (safeIn) and the " +
   "primary safe() delegates to it",
   ideServer.includes("File safeIn(File base, String rel)") &&
   ideServer.includes("return safeIn(workspace, rel);"));
ck("MR java: the registry store exists with r2+ id " +
   "allocation and name rules",
   rootsStore.includes("class RootsStore") &&
   rootsStore.includes("static String nextId(") &&
   rootsStore.includes("mroots.json"));
ck("MR java: roots ride the workspace route ahead of " +
   "the historic fixed-workspace refusal; census 168",
   ideServer.includes('rd.containsKey("rootsAction")') &&
   ideServer.indexOf('rd.containsKey("rootsAction")') <
     ideServer.indexOf("The workspace is fixed") &&
   count(ideServer, 'path.equals("/api') === 168);
ck("MR java: search scans all roots on request; the " +
   "workspace answer carries the root set",
   ideServer.includes('"all".equals(Json.str(d, "roots", ""))') &&
   ideServer.includes("+ rootsJson()"));

console.log("MULTIROOT HARNESS: " + passed + " passed, " +
  failed + " failed");
process.exit(failed ? 1 : 0);
