// v3.53.0 Agent checkpoints (whole-tree snapshots).
//
// Static pins over the web sources and both servers,
// plus a live drive of the extracted @@TREECHKPT@@
// block. The server behavior itself (create / diff /
// restore / retention / oversize skip / SSH refusal)
// is proven against a real server subprocess by
// tests/test_checkpoints_server.py.
//
// What shipped: before every agent run and plan run
// the client asks the server to snapshot the whole
// workspace tree. The store lives in the app-data
// area (desktop DATA_DIR/checkpoints/<ws-key>/,
// phone filesDir/checkpoints/<ws-key>/) - never
// inside the workspace, so it cannot appear in the
// file tree, the LAN-sync file set, or a project
// backup. A checkpoint is a manifest (path, size,
// SHA-256 per file) plus a byte copy of every file;
// .git internals, the app's own in-workspace state
// (.ghostide, .ghostide-history) and the established
// junk dirs are excluded, and symlinks are never
// followed. Restore is all-or-nothing in the release
// wizard's discipline: stored bytes are hash-verified
// first, a "pre-restore" safety checkpoint of the
// current tree is taken, the apply rewrites the tree
// (changed reverted, created DELETED, deleted brought
// back), and a failure mid-apply rolls back from the
// safety checkpoint. Retention: newest 10 plus the
// last 48 hours, whichever keeps more. A tree over
// the 200 MB cap is skipped - the run proceeds and
// the skip is recorded on the run record. The routes
// are absent from both servers' SSH allowlists, so
// they refuse while a remote workspace is active.
import { readFileSync } from "node:fs";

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
ck("CKPT web: @@TREECHKPT@@ block + test hook, exactly once",
   count(src, "/*@@TREECHKPT@@*/") === 1 &&
   src.includes("window.__ghostTreeChkpt"));
ck("CKPT web: Tools gains the Tree checkpoints button, wired",
   html.includes('id="toolTreeCkpts"') &&
   src.includes('$("toolTreeCkpts").onclick') &&
   src.includes("openTreeCheckpointsPanel()"));
ck("CKPT web: command palette entry rides the same button",
   src.includes('{ title: "Tree checkpoints", run: () => ' +
     '$("toolTreeCkpts").click() }'));
ck("CKPT web: runAgent takes a tree checkpoint before the " +
   "run, keyed by the run id, and notes an oversize skip",
   src.includes("const treeCkpt = await takeTreeCheckpoint" +
     "(runId,") &&
   src.includes("treeChkptSkippedNote(treeCkpt)"));
ck("CKPT web: runPlan takes one too, keyed by the plan run id",
   src.includes("const planTreeCkpt = await " +
     "takeTreeCheckpoint(") &&
   src.includes("planTreeCkpt.skipped"));
ck("CKPT web: the checkpoint hook can never block a run " +
   "(catch-all inside takeTreeCheckpoint)",
   src.includes("async function takeTreeCheckpoint(runId, " +
     "task)") &&
   src.includes("/* no checkpoint; the run proceeds */"));
ck("CKPT web: run records carry treeCheckpoint + the skip",
   src.includes("treeCheckpoint: f.treeCheckpoint || null") &&
   src.includes("treeCheckpoint: treeCkpt && treeCkpt.id") &&
   src.includes("treeCheckpointSkipped: planTreeCkpt &&"));
ck("CKPT web: restore goes through the diff + confirm with " +
   "the pure confirm text, then reloads tree and editor",
   src.includes('fetch("/api/checkpoints/diff?id=" +') &&
   src.includes("confirm(treeChkptConfirmText(diff))") &&
   src.includes('postJson("/api/checkpoints/restore"'));
ck("CKPT web: the panel lists server checkpoints with a " +
   "restore row each",
   src.includes('fetch("/api/checkpoints")') &&
   src.includes("treeChkptEntryLine(ck)") &&
   src.includes("restoreTreeCheckpointById(ck.id)"));
ck("CKPT web: a run record row offers restoring its own " +
   "tree checkpoint, and shows the skip when there is none",
   src.includes("run.treeCheckpoint") &&
   src.includes("restoreTreeCheckpointById(" +
     "\n              run.treeCheckpoint)") &&
   src.includes("run.treeCheckpointSkipped"));

/* ---------- desktop server ---------- */
ck("CKPT py: store lives under DATA_DIR/checkpoints, " +
   "keyed by the workspace path hash",
   serverPy.includes('DATA_DIR / "checkpoints"') &&
   serverPy.includes("def _tree_ckpt_wskey():") &&
   serverPy.includes("def _tree_ckpt_root():"));
ck("CKPT py: cap, retention and exclusions are the " +
   "documented constants",
   serverPy.includes("TREE_CKPT_CAP_BYTES = 200 * 1024 * 1024") &&
   serverPy.includes("TREE_CKPT_KEEP = 10") &&
   serverPy.includes("TREE_CKPT_KEEP_HOURS = 48") &&
   serverPy.includes('".ghostide-history"') &&
   serverPy.includes('"node_modules"'));
ck("CKPT py: all four routes exist (list, diff, create, " +
   "restore)",
   serverPy.includes('"/api/checkpoints"') &&
   serverPy.includes('"/api/checkpoints/diff"') &&
   serverPy.includes('"/api/checkpoints/restore"') &&
   serverPy.includes("def _tree_ckpt_create(") &&
   serverPy.includes("def _tree_ckpt_restore("));
ck("CKPT py: restore verifies hashes and takes the " +
   "pre-restore safety checkpoint before applying",
   serverPy.includes('"pre-restore"') &&
   serverPy.includes("checkpoint is damaged (hash mismatch ") &&
   serverPy.includes("rolled back from the pre-restore"));
ck("CKPT py: checkpoint routes are NOT in the SSH " +
   "allowlists (local workspaces only)",
   !/SSH_ALLOWED_GET = frozenset\(\{[^}]*checkpoints/
     .test(serverPy) &&
   !/SSH_ALLOWED_POST = frozenset\(\{[^}]*checkpoints/
     .test(serverPy));
ck("CKPT py: run list surfaces treeCheckpoint + skip",
   serverPy.includes('"treeCheckpoint": rec.get(' +
     '"treeCheckpoint")') &&
   serverPy.includes('"treeCheckpointSkipped":'));

/* ---------- phone server ---------- */
ck("CKPT java: routes mirror the desktop set",
   ideServer.includes('path.equals("/api/checkpoints")') &&
   ideServer.includes('path.equals("/api/checkpoints/diff")') &&
   ideServer.includes('path.equals("/api/checkpoints/restore")'));
ck("CKPT java: store lives in filesDir/checkpoints, " +
   "outside the workspace",
   ideServer.includes('new File(ctx.getFilesDir(),') &&
   ideServer.includes('"checkpoints")') &&
   ideServer.includes("treeCkptCreate(") &&
   ideServer.includes("treeCkptRestore("));
ck("CKPT java: same cap, retention and skip set",
   ideServer.includes("200L * 1024 * 1024") &&
   ideServer.includes("TREE_CKPT_KEEP = 10") &&
   ideServer.includes('".ghostide-history"'));
ck("CKPT java: checkpoint routes are NOT in sshAllowed",
   !/sshAllowed\(String path[\s\S]*?checkpoints/
     .test(ideServer.split("private static boolean "
       + "sshAllowed")[1].split("private static String "
       + "sshErrorJson")[0]));

/* ---------- census ---------- */
ck("CKPT census: 220 desktop / 169 Java route occurrences " +
   "(v3.52 +4 desktop checkpoint branches - list/diff in " +
   "do_GET, create/restore in do_POST; +3 Java branches)",
   (serverPy.match(/parsed\.path ==/g) || []).length === 220 &&
   (ideServer.match(/path\.equals\("\/api/g) || [])
     .length === 169);

/* ---------- live drive of the @@TREECHKPT@@ block ---------- */
const blkStart = src.indexOf("/*@@TREECHKPT@@*/");
const blkEnd = src.indexOf("async function takeTreeCheckpoint");
const block = src.slice(blkStart, blkEnd);
const window = {};
new Function("window", block)(window);
const T = window.__ghostTreeChkpt;
ck("CKPT drive: hook exports the pure helpers + constants",
   !!T && typeof T.treeChkptConfirmText === "function" &&
   typeof T.treeChkptSkippedNote === "function" &&
   typeof T.treeChkptEntryLine === "function" &&
   T.TREE_CKPT_CAP_BYTES === 200 * 1024 * 1024 &&
   T.TREE_CKPT_KEEP === 10 &&
   T.TREE_CKPT_KEEP_HOURS === 48);
ck("CKPT drive: confirm text states reverts and deletions " +
   "exactly, with the bring-back clause when files are gone",
   T.treeChkptConfirmText({ counts: { changed: 2,
     created: 3, deleted: 1 } }) ===
     "Restore will revert 2 changed file(s) and delete 3 " +
     "file(s) created after this checkpoint, and bring " +
     "back 1 deleted file(s). A safety checkpoint of the " +
     "current state is taken first, so this restore can " +
     "itself be undone.");
ck("CKPT drive: confirm text omits the bring-back clause " +
   "when nothing was deleted, and tolerates a null diff",
   T.treeChkptConfirmText({ counts: { changed: 0,
     created: 1, deleted: 0 } }).startsWith(
       "Restore will revert 0 changed file(s) and delete " +
       "1 file(s) created after this checkpoint.") &&
   !T.treeChkptConfirmText({ counts: { changed: 0,
     created: 1, deleted: 0 } }).includes("bring back") &&
   T.treeChkptConfirmText(null).includes(
     "Restore will revert 0 changed file(s)"));
ck("CKPT drive: the oversize note is the recorded words, " +
   "and only for the too-large skip",
   T.treeChkptSkippedNote({ skipped: "too-large",
     totalBytes: 250 * 1048576 }) ===
     "checkpoint skipped: workspace too large (250 MB, " +
     "over the 200 MB checkpoint cap)" &&
   T.treeChkptSkippedNote({ skipped: "other" }) === "" &&
   T.treeChkptSkippedNote(null) === "");
ck("CKPT drive: entry lines name pre-restore checkpoints " +
   "as safety checkpoints and tasks otherwise",
   T.treeChkptEntryLine({ createdAt: "2026-12-08T05:00:00Z",
     label: "pre-restore", files: 4, bytes: 2048 })
     .includes("pre-restore safety checkpoint") &&
   T.treeChkptEntryLine({ createdAt: "2026-12-08T05:00:00Z",
     task: "fix the bug", files: 4, bytes: 2048 })
     .includes("fix the bug"));

console.log("CHECKPOINTS (v3.52): " + passed + " passed, " +
  failed + " failed");
process.exit(failed ? 1 : 0);
