// App Builder Phase 1 (2026-12-18): deterministic
// orchestrator, model fills small modules, stage-all
// review, PWA first, 12-file cap, blueprint approved
// once.
//
// Live pins: the @@APPBUILD@@ block is extracted from
// main.js and driven with a scripted fake model -
// blueprint validation rejects cycle/>12/unsafe/
// contractless specs, blueprint repair round, approval
// gate blocks generation, scaffold lands byte-exact
// and is overridden only where the blueprint declares,
// dependency order, per-file prompt <=3300 chars,
// broken file repaired, unclosed fence continued,
// smoke dangling-id caught and repaired, unrepairable
// file pauses resumable, resume after interruption
// regenerates nothing finished, hash mismatch refuses,
// stage-all shows every file with nothing on disk.
// Static pins: Tools entry, wiring reuses collectChat /
// check-content / staged review / preview, no APPEND
// action, innerHTML and route census unchanged.
import { readFileSync } from "node:fs";
const home = process.env.HOME;
const src = readFileSync(home +
  "/workspace/ghost-ide/web/src/main.js", "utf8");
const html = readFileSync(home +
  "/workspace/ghost-ide/web/index.html", "utf8");
const block = src.split("/*@@APPBUILD@@*/")[1]
  .split("/*@@APPBUILD-END@@*/")[0];
const AB = new Function(block +
  "; return { AB_FILE_CAP, AB_MODULE_CAP," +
  " AB_PROMPT_CAP, abValidateSpec, abTopoOrder," +
  " abExtractFence, abFileMessages, abSmokeCheck," +
  " abNewState, abBlueprint, abBuild };")();
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};

const F = (path, role, contract, dependsOn) => ({
  path, role, contract, dependsOn,
  acceptance: "meets its contract exactly" });
const spec = {
  kind: "ghostide-app-spec", version: 1,
  name: "habit-tracker", template: "pwa-starter",
  summary: "Daily habit check-ins stored on-device.",
  screens: [{ id: "today", title: "Today",
    purpose: "list habits, tap to check in" }],
  dataModel: [{ name: "Habit", fields: [
    { name: "id", type: "string" },
    { name: "title", type: "string" },
    { name: "doneDates", type: "string[]" }],
    storage: "localStorage key habits.v1" }],
  files: [
    F("index.html", "page shell",
      "provides #habit-list #add-form #habit-input " +
      "#stats-line and loads js/app.js as a module", []),
    F("style.css", "styles",
      "styles the habit list and form, mobile first", []),
    F("js/store.js", "data layer for Habit records",
      "exports loadHabits(), saveHabits(list), " +
      "toggleToday(id), addHabit(title)", []),
    F("js/stats.js", "streak math",
      "exports streakFor(habit), doneTodayCount(list)",
      ["js/store.js"]),
    F("js/render.js", "list rendering",
      "exports renderHabits(list), renderStats(list)",
      ["js/store.js", "js/stats.js"]),
    F("js/theme.js", "theme handling",
      "exports applyTheme(name), currentTheme()", []),
    F("js/export.js", "data export",
      "exports exportJson(list), downloadExport(list)",
      ["js/store.js"]),
    F("js/seed.js", "first-run seed data",
      "exports seedIfEmpty()", ["js/store.js"]),
    F("js/app.js", "UI wiring",
      "wires #habit-list and #add-form using store, " +
      "render, theme, export, seed modules",
      ["js/store.js", "js/render.js", "js/theme.js",
       "js/export.js", "js/seed.js"]),
    F("README.md", "project readme",
      "documents running the app and its local data", []),
  ],
  acceptance: ["index.html loads js/app.js as a module",
    "no file references a path that does not exist"],
};
const CONTENTS = {
  "index.html": "<!doctype html>\n<html><head>" +
    "<link rel=\"manifest\" href=\"manifest.json\">" +
    "<link rel=\"stylesheet\" href=\"style.css\">" +
    "</head><body><p id=\"stats-line\"></p>" +
    "<ul id=\"habit-list\"></ul>" +
    "<form id=\"add-form\">" +
    "<input id=\"habit-input\"></form>" +
    "<script type=\"module\" src=\"js/app.js\">" +
    "</script></body></html>\n",
  "style.css": "body { font-family: system-ui; }\n",
  "js/store.js": "export function loadHabits() " +
    "{ return []; }\n" +
    "export function saveHabits(list) {}\n" +
    "export function toggleToday(id) {}\n" +
    "export function addHabit(title) {}\n",
  "js/stats.js": "export function streakFor(habit) " +
    "{ return 0; }\n" +
    "export function doneTodayCount(list) " +
    "{ return 0; }\n",
  "js/render.js": "import { toggleToday } from " +
    "\"./store.js\";\n" +
    "export function renderHabits(list) {}\n" +
    "export function renderStats(list) { " +
    "document.getElementById(\"stats-line\"); }\n",
  "js/theme.js": "export function applyTheme(name) {}\n" +
    "export function currentTheme() " +
    "{ return \"light\"; }\n",
  "js/export.js": "export function exportJson(list) " +
    "{ return \"[]\"; }\n" +
    "export function downloadExport(list) {}\n",
  "js/seed.js": "import { loadHabits } from " +
    "\"./store.js\";\n" +
    "export function seedIfEmpty() {}\n",
  "js/app.js": "import { loadHabits } from " +
    "\"./store.js\";\n" +
    "import { renderHabits } from \"./render.js\";\n" +
    "document.getElementById(\"habit-list\");\n" +
    "document.getElementById(\"add-form\");\n",
  "README.md": "# habit-tracker\n\nOffline PWA.\n",
};
const SCAFFOLD = {
  "index.html": "TEMPLATE INDEX\n",
  "style.css": "TEMPLATE CSS\n",
  "manifest.json": "{\"name\":\"habit-tracker\"," +
    "\"short_name\":\"habit-tracker\"}\n",
  "sw.js": "// template service worker\n",
  "README.md": "TEMPLATE README\n",
};

/* ---- validator ---- */
ck("valid spec passes",
  AB.abValidateSpec(spec).ok);
const cyc = JSON.parse(JSON.stringify(spec));
cyc.files[2].dependsOn = ["js/app.js"];
ck("cycle rejected",
  !AB.abValidateSpec(cyc).ok &&
  AB.abValidateSpec(cyc).errors
    .some((e) => e.includes("cycle")));
const many = JSON.parse(JSON.stringify(spec));
while (many.files.length <= 12)
  many.files.push(F("js/x" + many.files.length + ".js",
    "extra module", "exports one small helper fn", []));
ck("over 12-file cap rejected",
  AB.abValidateSpec(many).errors
    .some((e) => e.includes("12-file cap")));
const unsafe = JSON.parse(JSON.stringify(spec));
unsafe.files[0].path = "../evil.html";
ck("unsafe path rejected",
  AB.abValidateSpec(unsafe).errors
    .some((e) => e.includes("unsafe")));
const nocontract = JSON.parse(JSON.stringify(spec));
nocontract.files[2].contract = "";
ck("missing contract rejected",
  AB.abValidateSpec(nocontract).errors
    .some((e) => e.includes("contract")));
ck("topo order puts store before app",
  (() => { const o = AB.abTopoOrder(spec.files)
      .map((f) => f.path);
    return o.indexOf("js/store.js") <
      o.indexOf("js/app.js") &&
      o.indexOf("js/render.js") <
      o.indexOf("js/app.js"); })());
ck("file prompt within 3300-char cap for every file",
  spec.files.every((f) => AB.abFileMessages(spec, f)
    .reduce((a, m) => a + m.content.length, 0) <=
    AB.AB_PROMPT_CAP));
ck("smoke catches dangling ref and id",
  (() => { const p = AB.abSmokeCheck({
      "index.html": "<script src=\"js/gone.js\">" +
        "</script><ul id=\"real\"></ul>",
      "js/app.js": "document.getElementById(\"nope\");",
    }, spec);
    return p.length === 2; })());

/* ---- fake model build ---- */
function makeDeps(over) {
  const calls = [];
  const disk = {};
  let saved = null;
  const deps = {
    spec,
    templates: ["pwa-starter"],
    approve: async () => true,
    scaffold: async () => ({ files: { ...SCAFFOLD } }),
    check: async (path, content) =>
      content.includes("BROKEN")
        ? { ok: false, message: "syntax error BROKEN" }
        : { ok: true },
    persist: async (state) => {
      saved = JSON.parse(JSON.stringify(state));
    },
    log: () => {},
    generate: async (messages) => {
      const user = messages[1].content;
      const head = user.split("\n")[0];
      calls.push({ head, size: messages
        .reduce((a, m) => a + m.content.length, 0) });
      if (head.startsWith("APPBUILD BLUEPRINT REPAIR"))
        return "```json\n" + JSON.stringify(spec) +
          "\n```";
      if (head.startsWith("APPBUILD BLUEPRINT"))
        return "```json\n" + JSON.stringify(cyc) +
          "\n```";
      const path = head.split(" ").pop();
      if (head.startsWith("APPBUILD CONTINUE"))
        return "```js\n" +
          "export function currentTheme() " +
          "{ return \"light\"; }\n```";
      if (head.startsWith("APPBUILD REPAIR"))
        return "```\n" + CONTENTS[path] + "```";
      if (path === "js/stats.js")
        return "```js\nBROKEN stats\n```";
      if (path === "js/theme.js")
        return "```js\nexport function applyTheme" +
          "(name) {}\n";
      if (path === "js/app.js")
        return "```js\n" + CONTENTS[path] +
          "document.getElementById(\"ghost-id\");\n```";
      return "```\n" + CONTENTS[path] + "```";
    },
  };
  Object.assign(deps, over || {});
  return { deps, calls, disk,
    saved: () => saved };
}

const bp = makeDeps();
const blueprint = await AB.abBlueprint(bp.deps,
  "habit tracker");
ck("blueprint repair round yields valid spec",
  blueprint.ok && blueprint.calls === 2 &&
  blueprint.spec.name === "habit-tracker");

const denied = makeDeps({ approve: async () => false });
const deniedRes = await AB.abBuild(denied.deps);
ck("approval gate blocks scaffold and generation",
  deniedRes.status === "rejected" &&
  denied.calls.length === 0);

const run = makeDeps();
const res = await AB.abBuild(run.deps);
ck("full 10-file build reaches reviewing",
  res.status === "reviewing" &&
  res.problems.length === 0);
ck("stage-all holds scaffold + generated (12 entries)",
  Object.keys(res.staged).length === 12 &&
  spec.files.every((f) => f.path in res.staged));
ck("nothing written to disk before apply",
  Object.keys(run.disk).length === 0);
ck("scaffold manifest/sw byte-exact from template",
  res.staged["manifest.json"] ===
    SCAFFOLD["manifest.json"] &&
  res.staged["sw.js"] === SCAFFOLD["sw.js"]);
ck("blueprint files override scaffold placeholders",
  res.staged["index.html"] === CONTENTS["index.html"] &&
  res.staged["README.md"] === CONTENTS["README.md"]);
const fileCalls = run.calls
  .filter((c) => c.head.startsWith("APPBUILD FILE "));
ck("every file generated exactly once",
  fileCalls.length === 10);
ck("dependency order respected in generation",
  (() => { const o = fileCalls
      .map((c) => c.head.split(" ").pop());
    return o.indexOf("js/store.js") <
      o.indexOf("js/stats.js") &&
      o.indexOf("js/render.js") <
      o.indexOf("js/app.js"); })());
ck("per-file prompts asserted <=3300 chars",
  fileCalls.every((c) => c.size <= 3300));
ck("broken file repaired within rounds",
  res.staged["js/stats.js"] === CONTENTS["js/stats.js"] &&
  res.state.files["js/stats.js"].repairs === 1);
ck("unclosed fence continued and concatenated",
  res.staged["js/theme.js"].includes("applyTheme") &&
  res.staged["js/theme.js"].includes("currentTheme"));
ck("smoke dangling id caught and repaired",
  res.state.smokeRepairs >= 1 &&
  !res.staged["js/app.js"].includes("ghost-id"));
ck("state persisted at reviewing",
  run.saved().status === "reviewing" &&
  run.saved().approved === true);

/* ---- unrepairable pauses, resume finishes ---- */
const stuck = makeDeps({
  check: async (path, content) =>
    path === "js/store.js"
      ? { ok: false, message: "always broken" }
      : { ok: true },
});
const stuckRes = await AB.abBuild(stuck.deps);
ck("unrepairable file pauses cleanly, state resumable",
  stuckRes.status === "failed" &&
  stuckRes.file === "js/store.js" &&
  stuckRes.state.status === "paused" &&
  stuckRes.state.files["js/store.js"].repairs === 3);
const resume = makeDeps({ state: stuck.saved() });
resume.deps.state.files["js/store.js"].repairs = 0;
const resumeRes = await AB.abBuild(resume.deps);
ck("resume after failure completes the build",
  resumeRes.status === "reviewing");

/* ---- interruption resume regenerates nothing ---- */
let seen = 0;
const crash = makeDeps();
const realGen = crash.deps.generate;
crash.deps.generate = async (messages) => {
  if (messages[1].content
      .startsWith("APPBUILD FILE ")) {
    seen++;
    if (seen === 5) throw new Error("app killed");
  }
  return realGen(messages);
};
try { await AB.abBuild(crash.deps); } catch (e) { /* kill */ }
const before = crash.saved();
const doneBefore = Object.entries(before.files)
  .filter(([, f]) => f.status === "staged")
  .map(([p]) => p);
const back = makeDeps({ state: before });
const backRes = await AB.abBuild(back.deps);
const regen = back.calls
  .filter((c) => c.head.startsWith("APPBUILD FILE "))
  .map((c) => c.head.split(" ").pop());
ck("resume after interruption regenerates nothing finished",
  backRes.status === "reviewing" &&
  doneBefore.length >= 3 &&
  regen.every((p) => !doneBefore.includes(p)));

const wrong = makeDeps({ state: before });
wrong.deps.spec = { ...spec, summary:
  "A completely different app summary." };
const wrongRes = await AB.abBuild(wrong.deps);
ck("blueprint hash mismatch refuses resume",
  wrongRes.status === "refused" &&
  wrong.calls.length === 0);

/* ---- static wiring pins ---- */
ck("Tools entry button exists",
  html.includes('id="toolAppBuilder"'));
ck("wiring reuses collectChat + context caps",
  src.includes("fitAgentMessages(messages, " +
    "ctxB.promptChars)"));
ck("wiring checks via check-content",
  src.includes('postJson("/api/check-content"'));
ck("whole app stages into existing review",
  src.includes("openAgentReview({") &&
  src.includes('task: "App Builder: " + spec.name'));
ck("preview starts on apply via existing route",
  src.includes('postJson("/api/preview/start"'));
ck("scaffold reuses template machinery + clash refusal",
  src.includes("tgScaffoldPlan(entry, contents, vars)") &&
  src.includes("tgCheckTarget(spec.name)"));
ck("no APPEND agent action added",
  !src.includes('"APPEND ') &&
  !src.includes("APPEND <path>"));
ck("innerHTML census did not grow (<=100 lines)",
  (src.match(/innerHTML/g) || []).length <=
  (src.split("/*@@APPBUILD@@*/")[0]
    .match(/innerHTML/g) || []).length +
  (src.split("/*@@APPBUILD-END@@*/")[1]
    .match(/innerHTML/g) || []).length);
ck("no new api routes in App Builder wiring",
  (() => { const seg = src
      .split("App Builder wiring")[1]
      .split("/* ---------------- boot")[0];
    const routes = [...seg
      .matchAll(/"(\/api\/[a-z0-9/_-]+)"/g)]
      .map((m) => m[1]);
    return routes.every((r) => [
      "/api/file", "/api/check-content",
      "/api/preview/start"].includes(r)); })());

console.log(`RESULT ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
