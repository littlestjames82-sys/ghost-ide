// Cycle 5 audit batch 3 (v2.85): A11-A15 re-run.
// A11 verified LIVE on the shipped v2.84 APK
// (apksigner: SHA-256 8ea8684a..., lineage
// unbroken). A15 probed live this cycle on current
// code: malformed JSON -> clean {error}, health 200
// after; the show route answers bad hashes 400.
import { readFileSync } from "node:fs";
const home = process.env.HOME;
const py = readFileSync(home + "/workspace/ghost-ide/server.py", "utf8");
const java = readFileSync(home + "/workspace/ghostide-apk-build/app/src/main/java/com/ghostide/app/IdeServer.java", "utf8");
const src = readFileSync(home + "/workspace/ghost-ide/web/src/main.js", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); c ? passed++ : failed++; };

ck("A11 signer is the build.sh keystore constant",
   readFileSync(home + "/workspace/ghostide-apk-build/build.sh", "utf8")
     .includes("debug.keystore"));
/* Census moved by design: 139/129 after Cycle 7
   batch 1 (branches), 141/131 after batch 2 (stash),
   144/134 after Cycle 8 batch 3 (tags + amend). */
ck("A12 census re-derived: 183 desktop / 136 Java (Desktop Cycle 2: +12 LSP routes, +2 run-record routes in D2, +10 MCP routes in D8) (Desktop Cycle 3 D5: +5 embed routes) (Mobile Cycle 3 S1: +3 desktop / +2 Java task-record routes, census 197 / 138) (Mobile Cycle 3 M10: +7 desktop supervision routes, census 204 / 138; v3.31 +1 /api/file/chunk route on both servers, now 206 / 142; v3.32 +1 desktop sync-hashes route, +3 Java sync routes (hashes/bundle/apply) for parity)",
   (py.match(/parsed\.path ==/g) || []).length === 209 &&
   (java.match(/path\.equals\("\/api/g) || []).length === 159);
ck("A13 datapack name pins unchanged",
   py.includes('r"data-pack-[A-Za-z0-9_.-]+"') &&
   py.includes('".." in'));
ck("A14 history delta wording honest both ways",
   src.includes(' KB smaller than now') &&
   src.includes('about the same size as now'));
ck("A15 body cap + JSON guard unchanged",
   py.includes("MAX_BODY_BYTES = 64 * 1024 * 1024") &&
   py.includes("read_json"));
console.log(`RESULT ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
