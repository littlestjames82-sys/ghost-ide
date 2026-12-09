// v3.49.0 Release wizard.
//
// Static pins over the web sources and both
// servers, plus live drives of the extracted
// @@RELEASEWIZ@@ block against a REAL temp git
// repo fixture (real files on disk, real commits,
// a real tag), with the batch applied and undone
// through a filesystem io.
//
// The hard rule is negative-asserted: neither the
// block nor its glue may contain a push or publish
// call of any shape - the wizard ends at a local
// tag and its final screen says so. (The word
// "publishing" appears in that honest final text;
// the assertion targets call shapes, not words.)
import { readFileSync, mkdtempSync, writeFileSync,
         readFileSync as readFs, rmSync,
         existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
const serverPy = readFileSync(ide + "server.py", "utf8");
const ideServer = readFileSync(shell + "IdeServer.java", "utf8");
const manifestXml = readFileSync(
  apk + "app/src/main/AndroidManifest.xml", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- static pins ---------- */
const blkStart = src.indexOf("/*@@RELEASEWIZ@@*/");
const blkEnd = src.indexOf("/*@@RELEASEWIZ-END@@*/");
const blk = src.slice(blkStart, blkEnd);
ck("RELEASEWIZ web: @@RELEASEWIZ@@ block + test hook, exactly once",
   blkStart >= 0 && blkEnd > blkStart &&
   src.includes("window.__ghostReleaseWiz") &&
   count(src, "/*@@RELEASEWIZ@@*/") === 1);
const glueStart = src.indexOf("Release wizard glue");
const glueEnd = src.indexOf('$("toolRelease").onclick');
const glue = src.slice(glueStart, glueEnd);
ck("RELEASEWIZ web: glue rides the existing endpoints only",
   glueStart >= 0 && glueEnd > glueStart &&
   glue.includes('fetch("/api/files")') &&
   glue.includes('fetch("/api/git/status")') &&
   glue.includes('fetch("/api/git/tags")') &&
   glue.includes('"/api/git/log?since="') &&
   glue.includes('postJson("/api/git/tag"') &&
   glue.includes("rwTagMessage"));
ck("RELEASEWIZ HARD RULE: no push/publish call in block or glue",
   !blk.includes("/api/git/push") &&
   !glue.includes("/api/git/push") &&
   !blk.includes("git/push") && !glue.includes("git/push") &&
   !glue.includes("gh_release") &&
   !glue.includes("/api/git/pull") &&
   !glue.includes("/api/git/fetch"));
ck("RELEASEWIZ web: panel, button, close, a11y keeper, palette, i18n",
   html.includes('id="toolRelease"') &&
   html.includes('id="releasePanel"') &&
   html.includes('id="releaseClose"') &&
   html.includes('id="releaseBody"') &&
   src.includes('"releasePanel"') &&
   src.includes('toolRelease: { en: "Release wizard"') &&
   src.includes('{ title: "Release wizard"'));
ck("RELEASEWIZ css: releasePanel rides the panel rule + hidden rule",
   css.includes("#utilsPanel, #releasePanel {") &&
   css.includes("#releasePanel.hidden"));
ck("RELEASEWIZ servers: log since-range on both, branch-pinned",
   serverPy.includes('since + "..HEAD"') &&
   serverPy.includes("_branch_name_ok(since)") &&
   ideServer.includes('since + "..HEAD"') &&
   ideServer.includes('"bad since "'));
ck("RELEASEWIZ servers: annotated tag message + tag dates on both",
   serverPy.includes('"tag", "-a", name, "-m"') &&
   serverPy.includes("creatordate:unix") &&
   ideServer.includes('"tag", "-a", name,') &&
   ideServer.includes('"-m", tmsg') &&
   ideServer.includes("creatordate:unix"));
ck("RELEASEWIZ train: versions on 3.63.0 / 259, permissions still exactly 8",
   serverPy.includes('APP_VERSION = "3.63.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.63.0";') &&
   manifestXml.includes('android:versionName="3.63.0"') &&
   manifestXml.includes('android:versionCode="262"') &&
   (manifestXml.match(/uses-permission/g) || []).length === 8);

/* ---------- live drive of the block ---------- */
const fakeWindow = {};
const H = new Function("window",
  blk + "\nreturn window.__ghostReleaseWiz;")(fakeWindow);

ck("RELEASEWIZ drive: semver parse/bump/compare",
   H.rwParseSemver("v1.2.3").str === "1.2.3" &&
   H.rwParseSemver("1.2") === null &&
   H.rwParseSemver("abc") === null &&
   H.rwBumpVersion("1.2.3", "patch") === "1.2.4" &&
   H.rwBumpVersion("1.2.3", "minor") === "1.3.0" &&
   H.rwBumpVersion("1.2.3", "major") === "2.0.0" &&
   H.rwBumpVersion("1.2.3-beta.1", "patch") === "1.2.4" &&
   H.rwCmpSemver("1.10.0", "1.9.9") > 0 &&
   H.rwCmpSemver("v2.0.0", "2.0.0") === 0);

/* ---------- the real git fixture ---------- */
const td = mkdtempSync(join(tmpdir(), "ghostide-rw-"));
const git = (args) => execFileSync("git", args,
  { cwd: td, encoding: "utf8" });
try {
  git(["init", "-q"]);
  git(["config", "user.email", "wiz@example.com"]);
  git(["config", "user.name", "Wizard Fixture"]);
  const pkg = '{\n  "name": "fixture",\n' +
    '  "version": "1.2.3",\n  "private": true\n}\n';
  const ver = "1.2.3\n";
  const pyproj = '[project]\nname = "fixture"\n' +
    'version = "1.2.4"\n';
  const pubspec = "name: fixture\n" +
    "version: 1.2.3+7\n";
  const clog = "# Changelog\n\n## [1.2.3] - " +
    "2026-11-01\n\n### Added\n- Old feature\n\n" +
    "### Fixed\n- Old fix\n";
  writeFileSync(join(td, "package.json"), pkg);
  writeFileSync(join(td, "VERSION"), ver);
  writeFileSync(join(td, "pyproject.toml"), pyproj);
  writeFileSync(join(td, "pubspec.yaml"), pubspec);
  writeFileSync(join(td, "CHANGELOG.md"), clog);
  git(["add", "-A"]);
  git(["commit", "-qm", "chore: initial import"]);
  git(["tag", "v1.2.3"]);
  const subjects = ["feat: add export",
    "fix(parser): handle empty file",
    "docs: update readme", "chore: bump deps"];
  for (const s of subjects) {
    writeFileSync(join(td, "work.txt"), s + "\n",
      { flag: "a" });
    git(["add", "-A"]);
    git(["commit", "-qm", s]);
  }
  /* The commit list exactly as the server's
     /api/git/log?since=v1.2.3 returns it. */
  const logOut = git(["log", "--oneline", "-200",
    "v1.2.3..HEAD"]);
  const commits = logOut.split("\n").filter(Boolean)
    .map((ln) => {
      const sp = ln.indexOf(" ");
      return { hash: ln.slice(0, sp),
               subject: ln.slice(sp + 1) };
    }).reverse();
  const read = (p) => readFs(join(td, p), "utf8");
  const files = ["package.json", "VERSION",
    "pyproject.toml", "pubspec.yaml"]
    .map((p) => ({ path: p, text: read(p) }));

  /* (a) detection + disagreement */
  const sources = H.rwDetectSources(files);
  ck("RELEASEWIZ drive (a): all four sources detected",
     sources.length === 4 &&
     sources.map((s) => s.path).join(",") ===
       "package.json,VERSION,pyproject.toml," +
       "pubspec.yaml" &&
     sources[0].version === "1.2.3" &&
     sources[3].version === "1.2.3");
  ck("RELEASEWIZ drive (a): disagreement flagged (pyproject 1.2.4)",
     H.rwSourcesAgree(sources) === false &&
     sources[2].version === "1.2.4");
  const tags = [{ name: "v1.2.3", target: "abc1234",
                  date: 1762000000 },
                { name: "v1.10.0", target: "def5678",
                  date: 1761000000 },
                { name: "random", target: "9999999",
                  date: 1763000000 }];
  ck("RELEASEWIZ drive: latest tag is the highest semver, not the newest noise",
     H.rwLatestTag(tags).name === "v1.10.0" &&
     H.rwLatestTag([]) === null &&
     H.rwLatestTag([{ name: "x", date: 5 },
                     { name: "y", date: 9 }]).name === "y");

  /* (c) grouping from the real fixture history */
  const groups = H.rwGroupCommits(commits);
  const byKey = {};
  for (const g of groups) byKey[g.key] = g.items;
  ck("RELEASEWIZ drive (c): commits grouped feat/fix/other from the real log",
     commits.length === 4 &&
     JSON.stringify(byKey.features) ===
       JSON.stringify(["add export"]) &&
     JSON.stringify(byKey.fixes) ===
       JSON.stringify(["handle empty file"]) &&
     JSON.stringify(byKey.other) ===
       JSON.stringify(["update readme",
                       "bump deps"]));

  /* (c) the draft mirrors the fixture's format */
  const style = H.rwDetectMdStyle(clog);
  const entry = H.rwRenderMdEntry(style, "1.3.0",
    "2026-12-08", groups);
  const merged = H.rwInsertMdEntry(clog, entry);
  ck("RELEASEWIZ drive (c): entry mirrors bracket heading + Added/Fixed groups",
     entry.startsWith("## [1.3.0] - 2026-12-08") &&
     entry.includes("### Added") &&
     entry.includes("### Fixed") &&
     entry.includes("- add export") &&
     entry.includes("- handle empty file"));
  ck("RELEASEWIZ drive (c): entry inserted above the old one, title kept",
     merged.startsWith("# Changelog\n\n## [1.3.0]") &&
     merged.indexOf("## [1.3.0]") <
       merged.indexOf("## [1.2.3]") &&
     merged.includes("- Old feature"));
  const clTarget = H.rwChangelogTarget(
    ["package.json", "CHANGELOG.md"]);
  ck("RELEASEWIZ drive: changelog target follows the project convention",
     clTarget.path === "CHANGELOG.md" &&
     clTarget.kind === "md" && clTarget.exists &&
     H.rwChangelogTarget(["changelog.json"]).kind ===
       "json" &&
     H.rwChangelogTarget([]).exists === false);
  const jText = JSON.stringify({ entries: [
    { version: "1.2.3", date: "2026-11-01",
      notes: ["old note"] }] }, null, 1);
  const jStyle = H.rwDetectJsonStyle(jText);
  const jEntry = H.rwRenderJsonEntry(jStyle, "1.3.0",
    "2026-12-08", groups);
  const jMerged = JSON.parse(
    H.rwInsertJsonEntry(jText, jEntry));
  ck("RELEASEWIZ drive (c): JSON changelog entry mirrors the previous entry's keys",
     jMerged.entries.length === 2 &&
     jMerged.entries[0].version === "1.3.0" &&
     jMerged.entries[0].date === "2026-12-08" &&
     JSON.stringify(jMerged.entries[0].notes) ===
       JSON.stringify(["add export",
         "handle empty file", "update readme",
         "bump deps"]) &&
     jMerged.entries[1].version === "1.2.3");

  /* (b) the bump plan: exact before -> after */
  const plan = H.rwPlanEdits(sources, "1.3.0");
  ck("RELEASEWIZ drive (b): plan carries exact before/after per source",
     plan.length === 4 && plan.every((p) => !p.error) &&
     plan[0].before === "1.2.3" &&
     plan[0].after === "1.3.0" &&
     plan[0].afterText.includes('"version": "1.3.0"') &&
     plan[1].afterText === "1.3.0\n" &&
     plan[2].afterText.includes('version = "1.3.0"') &&
     plan[3].afterText.includes("version: 1.3.0+7"));
  const fsIo = { write: async (p, t) =>
    writeFileSync(join(td, p), t) };
  const applied = await H.rwApplyBatch(plan, fsIo);
  ck("RELEASEWIZ drive (b): batch applied to disk, all sources aligned",
     applied.ok && applied.applied.length === 4 &&
     H.rwSourcesAgree(H.rwDetectSources(
       files.map((f) => ({ path: f.path,
         text: read(f.path) })))) &&
     read("VERSION") === "1.3.0\n" &&
     read("pubspec.yaml").includes("version: 1.3.0+7"));
  /* (b) batch undo restores every file byte-for-byte */
  const undoPlan = plan.map((p) => ({
    path: p.path, kind: p.kind, before: p.after,
    after: p.before, beforeText: p.afterText,
    afterText: p.beforeText, error: "" }));
  const undone = await H.rwApplyBatch(undoPlan, fsIo);
  ck("RELEASEWIZ drive (b): batch undo restores all files byte-for-byte",
     undone.ok &&
     read("package.json") === pkg &&
     read("VERSION") === ver &&
     read("pyproject.toml") === pyproj &&
     read("pubspec.yaml") === pubspec);

  /* (f) a mid-batch failure aborts, all unchanged */
  const store = new Map(files.map((f) =>
    [f.path, f.text]));
  let writeN = 0;
  const flakyIo = { write: async (p, t) => {
    writeN++;
    if (writeN === 2)
      throw new Error("read-only file");
    store.set(p, t);
  } };
  const failedRes = await H.rwApplyBatch(plan, flakyIo);
  ck("RELEASEWIZ drive (f): mid-batch failure rolls back, nothing half-applied",
     failedRes.ok === false &&
     failedRes.phase === "write" &&
     failedRes.failedPath === "VERSION" &&
     failedRes.rolledBack === true &&
     files.every((f) => store.get(f.path) === f.text));
  const errPlan = H.rwPlanEdits(
    [{ path: "package.json", kind: "package.json",
       version: "1.2.3",
       text: '{"name":"x"}' }], "1.3.0");
  let errWrites = 0;
  const errRes = await H.rwApplyBatch(errPlan,
    { write: async () => { errWrites++; } });
  ck("RELEASEWIZ drive (f): an unverifiable rewrite aborts before any write",
     errPlan[0].error !== "" &&
     errRes.ok === false &&
     errRes.phase === "plan" && errWrites === 0);

  /* (e) warnings */
  const wAll = H.rwWarnings({
    sourcesDisagree: true, dirty: true,
    changesCount: 3, hasTag: true,
    tagName: "v1.2.3", commitsSince: 0,
    testsKnown: true, testsRun: false });
  const wClean = H.rwWarnings({
    sourcesDisagree: false, dirty: false,
    changesCount: 0, hasTag: true,
    tagName: "v1.2.3", commitsSince: 5,
    testsKnown: true, testsRun: true });
  ck("RELEASEWIZ drive (e): dirty / no-commits / disagree / tests warnings all surface",
     wAll.length === 4 &&
     wAll.some((w) => /uncommitted changes/.test(w)) &&
     wAll.some((w) => /No commits since v1\.2\.3/.test(w)) &&
     wAll.some((w) => /disagree/.test(w)) &&
     wAll.some((w) => /Tests have not been run/.test(w)) &&
     wClean.length === 0);

  /* (d) the tag contract + the honest final text */
  ck("RELEASEWIZ drive (d): tag name/message + final lines carry the no-push truth",
     H.rwTagName("1.3.0") === "v1.3.0" &&
     H.rwTagMessage("1.3.0", "2026-12-08") ===
       "v1.3.0 - 2026-12-08" &&
     H.rwFinalLines("v1.3.0", "main").join("\n")
       .includes("Tag created locally: v1.3.0.") &&
     H.rwFinalLines("v1.3.0", "main").join("\n")
       .includes("the wizard never pushes") &&
     H.rwFinalLines("v1.3.0", "main").join("\n")
       .includes("git push origin v1.3.0"));
} finally {
  rmSync(td, { recursive: true, force: true });
}
ck("RELEASEWIZ fixture: temp repo cleaned up",
   !existsSync(td));

console.log("RELEASEWIZ (v3.49): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
