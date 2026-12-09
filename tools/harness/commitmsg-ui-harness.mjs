// v3.67.0 Ambient AI commit messages.
//
// Static pins over the web sources + both servers,
// plus a live drive of the extracted @@COMMITMSG@@
// pure block (prompt construction + the draft state
// machine).
//
// What shipped: the git panel's old manual ✨ AI
// button described the whole working-tree diff and
// wrote its answer straight into the commit box.
// Now the draft comes from the STAGED diff only
// (/api/git/diff-all?staged=1, a parameter extension
// on both servers - no new routes), is styled on the
// project's own recent commit subjects, and appears
// as ghost text (the input's placeholder, never its
// value). Typing, accepting, and dismissing are
// state-machine transitions; generation is one
// collectChat completion - no agent machinery.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
const manifestXml = readFileSync(apk +
  "app/src/main/AndroidManifest.xml", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(apk +
  "app/src/main/java/com/ghostide/app/" +
  "IdeServer.java", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- extraction ---------- */
const blkStart = src.indexOf("/*@@COMMITMSG@@*/");
const blkEnd = src.indexOf("/*@@COMMITMSG-END@@*/");
const block = src.slice(blkStart,
  src.indexOf("\n", blkEnd) + 1);
const window = {};
new Function("window", block)(window);
const C = window.__ghostCommitMsg;
const glue = src.slice(
  src.indexOf("/* v3.67.0 glue: the ambient commit draft."),
  src.indexOf("/* Inline AI edit"));

/* ---------- static pins ---------- */
ck("CM web: @@COMMITMSG@@ block + test hook, exactly once",
   count(src, "/*@@COMMITMSG@@*/") === 1 &&
   !!C && typeof C.cmBuildPrompt === "function" &&
   typeof C.cmReduce === "function");
ck("CM web: stated constants - 1200 ms debounce, " +
   "12000-char diff budget, 60000-char ceiling, " +
   "4000-char body threshold",
   C.CM_DEBOUNCE_MS === 1200 &&
   C.CM_DIFF_BUDGET === 12000 &&
   C.CM_DIFF_CEILING === 60000 &&
   C.CM_BODY_MIN === 4000);
ck("CM web: the draft row exists in the git panel " +
   "(note + Use draft / Regenerate / Dismiss)",
   html.includes('id="gitAiRow"') &&
   html.includes('id="gitAiNote"') &&
   html.includes('id="gitAiUse"') &&
   html.includes('id="gitAiRegen"') &&
   html.includes('id="gitAiDismiss"'));
ck("CM css: ghost placeholder is visually distinct",
   css.includes("#commitMsg.cmGhost::placeholder"));
ck("CM web: the ghost is the PLACEHOLDER, never the " +
   "value - render sets placeholder from the draft " +
   "and the only value write in the glue is Accept",
   glue.includes("box.placeholder = s.draft.split(") &&
   count(glue, '.value =') === 1 &&
   glue.includes('$("commitMsg").value = s.draft;') &&
   glue.includes('box.placeholder = "Commit message"'));
ck("CM web: Tab accepts and Esc dismisses, scoped " +
   "to the ghost phase",
   glue.includes('if (e.key === "Tab") ' +
     '{ e.preventDefault(); cmAccept(); }') &&
   glue.includes('else if (e.key === "Escape")') &&
   glue.includes('if (cmS().phase !== "ghost") return;'));
ck("CM web: typing dispatches typed / boxEmpty " +
   "from the input event",
   glue.includes('$("commitMsg").addEventListener(' +
     '"input"') &&
   glue.includes('cmDispatch({ t: "typed" })') &&
   glue.includes('cmDispatch({ t: "boxEmpty" })'));
ck("CM web: refreshGit is the ambient trigger " +
   "(hooked with the fresh status, and reset on the " +
   "SSH branch)",
   src.includes("cmOnGitRefresh(d);") &&
   src.includes("cmOnGitRefresh(null);") &&
   glue.includes("setTimeout(() => " +
     "cmFetchStaged(false),") &&
   glue.includes("CM_DEBOUNCE_MS);"));
ck("CM web: generation reads the STAGED diff and " +
   "the recent subjects, then one collectChat call",
   glue.includes('fetch("/api/git/diff-all?staged=1")') &&
   glue.includes('fetch("/api/git/log")') &&
   glue.includes("collectChat(p.messages, " +
     "p.body ? 220 : 80)"));
ck("CM web: model-down is checked before the model " +
   "call and the hint line is the exact shape",
   glue.includes('if (!modelUp) ' +
     '{ fail("model is not running"); return; }') &&
   glue.includes('note.textContent = "AI draft ' +
     'unavailable: " +'));
ck("CM web: SSH workspaces - the fetch path and " +
   "the manual trigger both refuse on wsRemote",
   glue.includes("async function cmFetchStaged" ) &&
   glue.includes("if (wsRemote) return;") &&
   glue.includes("function cmManual() {\n" +
     "  if (wsRemote) return;"));
ck("CM web: a landed commit retires the draft state",
   src.includes('cmDispatch({ t: "reset" });'));
ck("CM negative: the glue contains NO agent " +
   "machinery - no agent run, no run record, no " +
   "checkpoint, no agent/checkpoint endpoints",
   !glue.includes("runAgent") &&
   !glue.includes("runPlan(") &&
   !glue.includes("postRunRecord") &&
   !glue.includes("takeTreeCheckpoint") &&
   !glue.includes("/api/agent") &&
   !glue.includes("/api/checkpoints"));
ck("CM negative: the glue adds NO commit and NO " +
   "stage call - committing stays the user's own " +
   "existing action",
   !glue.includes("/api/git/commit") &&
   !glue.includes("/api/git/stage") &&
   src.includes('const d = await postJson(' +
     '"/api/git/commit", { message: msg });'));
ck("CM servers: ?staged=1 is a parameter extension " +
   "of diff-all on BOTH servers (git diff --cached), " +
   "no new route",
   serverPy.includes('if (qs_da.get("staged")') &&
   serverPy.includes('["diff", "--cached", ' +
     '"--no-color"]') &&
   ideServer.includes('"1".equals(queryParam(query, ' +
     '"staged"))') &&
   ideServer.includes('"--cached", "--no-color"'));
ck("CM train: version sources at 3.67.0 / 266",
   manifestXml.includes('android:versionName="3.70.0"') &&
   manifestXml.includes('android:versionCode="269"') &&
   serverPy.includes('APP_VERSION = "3.70.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.70.0";'));

/* ---------- (a) prompt construction ---------- */
const conv = ["feat: add export button",
  "fix(api): retry on 502", "feat(core): staged drafts",
  "chore: bump deps"];
const plain = ["Add export button", "Retry on 502",
  "Tidy the readme", "Fix the thing"];
const smallDiff = "diff --git a/a.js b/a.js\n" +
  "+const x = 1;\n";
const pConv = C.cmBuildPrompt(smallDiff, conv);
ck("CM drive: conventional history -> the prompt " +
   "carries the diff + the conventional-style " +
   "instruction + recent subjects, subject-only ask",
   pConv.ok === true && pConv.body === false &&
   pConv.truncated === false &&
   pConv.messages[1].content.includes(smallDiff) &&
   pConv.messages[0].content.includes(
     "Conventional Commits prefixes") &&
   pConv.messages[1].content.includes(
     "Give one subject line only.") &&
   pConv.messages[1].content.includes(
     "- feat: add export button"));
const pPlain = C.cmBuildPrompt(smallDiff, plain);
ck("CM drive: plain history -> the instruction " +
   "differs (plain lines, no prefix allowed)",
   pPlain.ok === true &&
   pPlain.messages[0].content.includes(
     "plain descriptive subject lines") &&
   pPlain.messages[0].content.includes(
     "do not add a Conventional Commits prefix") &&
   !pPlain.messages[0].content.includes(
     "use the fitting prefix"));
const bigDiff = "x".repeat(13000);
const pBig = C.cmBuildPrompt(bigDiff, conv);
ck("CM drive: a 13000-char diff is truncated to " +
   "the budget with the note IN the prompt, and a " +
   "large diff asks for subject + body",
   pBig.ok === true && pBig.truncated === true &&
   pBig.body === true &&
   pBig.messages[1].content.includes(
     "[diff truncated: showing the first 12000 of " +
     "13000 characters]") &&
   pBig.messages[1].content.includes(
     "then a short body") &&
   !pBig.messages[1].content.includes("x".repeat(12001)));
ck("CM drive: over the 60000-char ceiling and " +
   "empty diffs refuse with honest reasons",
   C.cmBuildPrompt("x".repeat(60001), conv).ok ===
     false &&
   C.cmBuildPrompt("x".repeat(60001), conv).reason
     .includes("too large to summarize (60001") &&
   C.cmBuildPrompt("  \n", conv).reason ===
     "nothing is staged");
ck("CM drive: draft cleaning strips fences, " +
   "labels and quotes; body kept only when allowed",
   C.cmCleanDraft("```\nfeat: add x\n```", false)
     .text === "feat: add x" &&
   C.cmCleanDraft('"fix: y"', false).subject ===
     "fix: y" &&
   C.cmCleanDraft("Commit message: feat: z", false)
     .subject === "feat: z" &&
   C.cmCleanDraft("feat: big\n\nBody line.", true)
     .text === "feat: big\n\nBody line." &&
   C.cmCleanDraft("feat: big\n\nBody line.", false)
     .text === "feat: big" &&
   C.cmCleanDraft("  \n ", true) === null);

/* ---------- staged signature ---------- */
const stFixture = { changes: [
  { index: "M", worktree: " ", path: "a.js" },
  { index: " ", worktree: "M", path: "b.js" },
  { index: "A", worktree: " ", path: "c.js" },
  { index: "?", worktree: "?", path: "d.js" }] };
ck("CM drive: staged signature covers staged " +
   "entries only (index code), sorted, with the " +
   "worktree code riding along",
   C.cmStagedSig(stFixture) === "a.js:M |c.js:A " &&
   C.cmStagedEntries(stFixture).length === 2 &&
   C.cmFingerprint("abc") === C.cmFnv("abc") &&
   C.cmFingerprint("abc") !== C.cmFingerprint("abd"));

/* ---------- (b)+(c) the state machine ---------- */
const R = C.cmReduce;
let s = C.cmInit();
s = R(s, { t: "staged", fp: "fp1", has: true });
ck("CM drive: staged + empty + untouched -> waiting",
   s.phase === "waiting");
s = R(s, { t: "genstart" });
s = R(s, { t: "generated", text: "feat: one" });
ck("CM drive: generation lands as a ghost draft",
   s.phase === "ghost" && s.draft === "feat: one");
s = R(s, { t: "typed" });
ck("CM drive: typing kills the ghost and parks " +
   "the machine in off (no generation can fire)",
   s.phase === "off" && s.draft === "");
s = R(s, { t: "staged", fp: "fp2", has: true });
ck("CM drive: staging changes while the user owns " +
   "the box change the fingerprint but NEVER leave " +
   "off (no regeneration over user text)",
   s.phase === "off" && s.fp === "fp2");
s = R(s, { t: "boxEmpty" });
ck("CM drive: emptying the box by hand re-arms " +
   "the draft for the current staged set",
   s.phase === "waiting");
s = R(s, { t: "genstart" });
s = R(s, { t: "generated", text: "feat: two" });
s = R(s, { t: "accept" });
ck("CM drive: accepting the draft lands in off - " +
   "the text is the user's now",
   s.phase === "off" && s.draft === "");
s = R(s, { t: "staged", fp: "fp3", has: true });
ck("CM drive: staging changes after acceptance " +
   "do NOT regenerate over the accepted text",
   s.phase === "off");
let d = C.cmInit();
d = R(d, { t: "staged", fp: "fpA", has: true });
d = R(d, { t: "genstart" });
d = R(d, { t: "generated", text: "fix: a" });
d = R(d, { t: "dismiss" });
ck("CM drive: Esc dismisses and remembers the " +
   "staged fingerprint",
   d.phase === "dismissed" && d.dismissedFp === "fpA");
d = R(d, { t: "staged", fp: "fpA", has: true });
ck("CM drive: re-staging the SAME set does not " +
   "resurrect the draft",
   d.phase === "dismissed");
d = R(d, { t: "staged", fp: "fpB", has: true });
ck("CM drive: a DIFFERENT staged set may draft again",
   d.phase === "waiting");
d = R(d, { t: "genstart" });
d = R(d, { t: "genfail",
  reason: "model is not running" });
ck("CM drive: (c) a failed generation lands in " +
   "unavailable with the exact reason (the hint)",
   d.phase === "unavailable" &&
   d.reason === "model is not running");
d = R(d, { t: "regen" });
ck("CM drive: Regenerate from unavailable re-arms",
   d.phase === "waiting" && d.reason === "");
let g = C.cmInit();
g = R(g, { t: "generated", text: "feat: stray" });
ck("CM drive: a late generation result outside " +
   "the generating phase is ignored (no ghost " +
   "over whatever happened since)",
   g.phase === "idle" && g.draft === "");
g = R(g, { t: "staged", fp: "fpX", has: true });
g = R(g, { t: "staged", has: false });
ck("CM drive: unstaging everything resets to idle",
   g.phase === "idle" && g.fp === "");

console.log("COMMITMSG (v3.67): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
