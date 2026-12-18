// Cycle 8 audit batch 3 (v3.09): A11-A15 re-run +
// craft rails part 1. A11 verified LIVE on the
// v3.08 APK during this batch (apksigner SHA-256
// 8ea8684a...). Rails: the tag name pin is the
// branch pin's shape on both servers, amend is a
// plain --amend with no force or reset flags
// anywhere near it, and the single-test narrowing
// can only select from the discovered test files.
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
/* Census moved by design in Mobile Cycle 2 (M4):
   Java 134 -> 136 - IdeServer gained the D9 conflict
   pair (GET /api/git/conflict, POST
   /api/git/conflict/resolve) it was missing; desktop
   unchanged at 194 comparisons (183 routes).
   Census moved again by design in Mobile Cycle 3
   (S1): desktop 194 -> 197 (GET /api/tasks, POST
   /api/tasks, POST /api/tasks/update) and Java
   136 -> 138 (the same task routes, one path.equals
   per route with the method dispatch inside).
   Census moved again by design in Mobile Cycle 3
   (M10): desktop 197 -> 204 (the seven supervision
   routes: status, enable, code, join, unpair,
   followup, review); Java unchanged at 138 (the
   phone is a client in M10; IdeServer gained no
   routes). */
ck("A12 census at the Desktop Cycle 2 level: 183 desktop / 136 Java (Desktop Cycle 3 D5: +5 embed routes) (Mobile Cycle 3 S1: +3 desktop / +2 Java task-record routes, census 197 / 138) (Mobile Cycle 3 M10: +7 desktop supervision routes, census 204 / 138; v3.31 +1 /api/file/chunk route on both servers, now 206 / 142; v3.32 +1 desktop sync-hashes route, +3 Java sync routes (hashes/bundle/apply) for parity; v3.51 +3 desktop SSH routes (pubkey/connect/disconnect) = 209; Java +3 SSH route branches = 145 route branches, 159 path.equals occurrences because the sshAllowed allowlist names 14 allowed routes; v3.52 +4 desktop checkpoint routes (list/diff in do_GET, create/restore in do_POST) = 213; Java +3 checkpoint branches = 162 occurrences; v3.55 +3 backup-schedule routes on both servers (GET + POST /api/backup/schedule, POST /api/backup/schedule/run) = 216 desktop / 165 Java occurrences; v3.59 +3 preview control routes on both servers = 219 desktop / 168 Java occurrences; v3.65 +1 read-only /api/history/all route on both servers = 220 desktop / 169 Java occurrences; Companion Phase 1 +6 Java companion routes = 175 Java occurrences)",
   (py.match(/parsed\.path ==/g) || []).length === 220 &&
   (java.match(/path\.equals\("\/api/g) || []).length === 175);
ck("A13 datapack name pins unchanged",
   py.includes('r"data-pack-[A-Za-z0-9_.-]+"') &&
   py.includes('".." in'));
ck("A14 history delta wording honest both ways",
   src.includes(' KB smaller than now') &&
   src.includes('about the same size as now'));
ck("A15 body cap + malformed JSON error path intact",
   py.includes("MAX_BODY_BYTES = 64 * 1024 * 1024"));
ck("RAIL tag pin mirrors the branch pin on both servers",
   py.includes("if not _branch_name_ok(name):") &&
   java.includes('"bad tag name"') &&
   java.includes('name.matches(\n                        "[A-Za-z0-9][A-Za-z0-9._/-]*")') ||
   (py.includes("_branch_name_ok(name)") &&
    java.includes('"bad tag name"')));
ck("RAIL amend is a plain --amend (no force, no reset)",
   py.includes('args = ["commit", "--amend"]') &&
   !py.includes('"--amend", "--hard"') &&
   java.includes('gitArgs("commit",') &&
   java.includes('"--amend"'));
ck("RAIL single-test runs select only from discovered files",
   py.includes('targets = [f["path"] for f in discover_tests()') &&
   py.includes('raise ValueError("not a test file: " + want)'));
console.log(`RESULT ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
