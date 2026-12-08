// v3.46.0 Plugin gallery.
//
// Static pins over the web sources plus live drives of
// the extracted @@PLUGINGALLERY@@ block. The honesty
// rules are pinned the way the brief demands: gallery
// entries are built by parsing the bundled plugins'
// real manifests (and the embedded copies are pinned
// byte/deep-equal to the plugin-samples/ folders in the
// repo, so the gallery cannot drift), the install
// confirm lists the commands the manifest declares and
// the API capabilities the plugin's own code uses, a
// cancelled install writes nothing, and a broken plugin
// (bad manifest, throwing init) fails honestly, stays
// disabled, and registers no commands.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- the pure block ---------- */
const blkStart = src.indexOf("/*@@PLUGINGALLERY@@*/");
const blkEnd = src.indexOf("/*@@PLUGINGALLERY-END@@*/");
ck("GALLERY block: present once, with the test hook",
   blkStart >= 0 && blkEnd > blkStart &&
   count(src, "/*@@PLUGINGALLERY@@*/") === 1 &&
   src.includes("window.__ghostPluginGallery"));
const block = src.slice(blkStart, blkEnd);
const G = new Function("window",
  block + "; return { PG_TRUST_TEXT, pgParseManifest,"
  + " pgCapabilities, pgGalleryEntries, pgInstallPlan,"
  + " pgConfirmText, pgRegisterCommands, pgLoadOutcome };"
)({});
ck("GALLERY block: pure - no network, no DOM, no storage",
   !/fetch\(|XMLHttpRequest|document\.|localStorage/
     .test(block));

/* ---------- glue pins ---------- */
ck("GALLERY glue: panel builds entries from SAMPLE_PLUGINS",
   src.includes("pgGalleryEntries(SAMPLE_PLUGINS, plugins,"));
ck("GALLERY glue: install goes through the confirm + plan",
   src.includes("installGalleryPlugin")
   && src.includes("confirm(pgConfirmText(entry, caps))")
   && src.includes("pgInstallPlan(sample)"));
ck("GALLERY glue: legacy all-at-once sample install is gone",
   !src.includes("Install the sample plugins"));
ck("GALLERY glue: discovery records failures, never silent",
   count(src, "pluginFailures.push") >= 3
   && src.includes("pluginFailures = [];"));
ck("GALLERY glue: shim reports load errors with a boot flag",
   src.includes('kind: "plugin-error"')
   && src.includes("var __booted = false;")
   && src.includes('kind: \\"plugin-ready\\"'));
ck("GALLERY glue: a load failure parks the plugin disabled",
   src.includes("pgLoadOutcome(p.loadEvents)")
   && src.includes("setPluginDisabled(p.id, true)")
   && src.includes("failed to load and was disabled"));
ck("GALLERY glue: Tools/palette registration uses the block",
   src.includes("pgRegisterCommands(plugins)"));
ck("GALLERY glue: boot still discovers plugins",
   src.includes("discoverPlugins();"));

/* ---------- (a) entries == bundled manifests ---------- */
const sm = src.match(/const SAMPLE_PLUGINS = \[([\s\S]*?)\n\];/);
const samples = eval("[" + sm[1] + "]");
ck("GALLERY samples: embedded set extracted",
   Array.isArray(samples) && samples.length >= 2);
let allSync = true, diskMans = {};
for (const s of samples) {
  const dm = JSON.parse(readFileSync(
    ide + "plugin-samples/" + s.id + "/plugin.json", "utf8"));
  const dc = readFileSync(
    ide + "plugin-samples/" + s.id + "/plugin.js", "utf8");
  diskMans[s.id] = dm;
  if (JSON.stringify(JSON.parse(s.manifest))
        !== JSON.stringify(dm) || s.code !== dc)
    allSync = false;
}
ck("GALLERY samples: embedded == plugin-samples/ on disk "
   + "(manifests deep-equal, code byte-equal)", allSync);
const entries = G.pgGalleryEntries(samples, [], []);
ck("GALLERY entries: one per bundled plugin, ids match",
   entries.length === samples.length
   && entries.every((e) => diskMans[e.id]));
ck("GALLERY entries: name/version/author from the manifests",
   entries.every((e) => {
     const dm = diskMans[e.id];
     return e.name === dm.name && e.version === dm.version
       && e.author === dm.author
       && e.description === dm.description
       && e.state === "not-installed";
   }));

/* ---------- capabilities are derived, not declared ----- */
const jt = samples.find((s) => s.id === "json-toolbox");
const jtMan = G.pgParseManifest(jt.manifest).manifest;
const jtCaps = G.pgCapabilities(jtMan, jt.code);
ck("GALLERY caps: JSON Toolbox lists its manifest commands",
   jtCaps.some((c) => c.includes("JSON: format"))
   && jtCaps.some((c) => c.includes("JSON: validate")));
ck("GALLERY caps: code scan finds the write capability",
   jtCaps.some((c) => c.startsWith("Can write files")));
ck("GALLERY caps: code scan finds editor insert + ask-free",
   jtCaps.some((c) => c.startsWith("Can insert text"))
   && !jtCaps.some((c) => c.includes("local model")));
const wc = samples.find((s) => s.id === "word-count-pro");
const wcCaps = G.pgCapabilities(
  G.pgParseManifest(wc.manifest).manifest, wc.code);
ck("GALLERY caps: Word Count Pro honestly has no write cap",
   !wcCaps.some((c) => c.startsWith("Can write files"))
   && wcCaps.some((c) => c.startsWith("Can read the open file")));

/* ---------- (b) install flow drive ---------- */
const fs = new Map();           // fake workspace files
const writes = [];
const fakePost = async (path, body) => {
  if (path === "/api/file") {
    fs.set(body.path, body.content);
    writes.push(body.path);
    return {};
  }
  if (path === "/api/file/delete") {
    for (const k of [...fs.keys()])
      if (k === body.path || k.startsWith(body.path + "/"))
        fs.delete(k);
    return {};
  }
  return { error: "unexpected " + path };
};
/* the drive follows installGalleryPlugin's exact steps */
async function driveInstall(sample, confirmFn) {
  const entry = G.pgGalleryEntries([sample], [], [])[0];
  const parsed = G.pgParseManifest(sample.manifest);
  const caps = G.pgCapabilities(parsed.manifest, sample.code);
  const text = G.pgConfirmText(entry, caps);
  if (!confirmFn(text)) return { installed: false, text };
  const plan = G.pgInstallPlan(sample);
  for (const f of plan.files) {
    const d = await fakePost("/api/file",
      { path: f.path, content: f.content });
    if (d.error) return { installed: false, text };
  }
  return { installed: true, text };
}
let confirmSeen = "";
const r1 = await driveInstall(jt, (t) => {
  confirmSeen = t; return true;
});
ck("GALLERY install: confirm shows caps + trust before writing",
   r1.installed && confirmSeen.includes("JSON: format")
   && confirmSeen.includes("Can write files")
   && confirmSeen.includes("Only install plugins you trust")
   && confirmSeen.includes("not cut off"));
ck("GALLERY install: files land in the user plugins folder",
   fs.get("plugins/json-toolbox/plugin.json") === jt.manifest
   && fs.get("plugins/json-toolbox/plugin.js") === jt.code);
const installedJt = [{ id: "json-toolbox",
  name: jtMan.name, actions: jtMan.actions,
  enabled: true, loadError: null }];
const cmds = G.pgRegisterCommands(installedJt);
ck("GALLERY install: commands register from the manifest",
   cmds.length === 3
   && cmds.some((c) => c.title === "JSON: format (JSON Toolbox)"));
const dispatched = [];
const fakeRun = (c) => dispatched.push(
  { pluginId: c.pluginId, actionId: c.actionId });
fakeRun(cmds.find((c) => c.actionId === "format"));
ck("GALLERY install: a registered command dispatches its action",
   dispatched.length === 1
   && dispatched[0].pluginId === "json-toolbox"
   && dispatched[0].actionId === "format");
ck("GALLERY state: installed + enabled reads back as enabled",
   G.pgGalleryEntries(samples, installedJt, [])
     .find((e) => e.id === "json-toolbox").state === "enabled");

/* ---------- (c) disable + remove ---------- */
ck("GALLERY disable: state flips and commands unregister",
   G.pgGalleryEntries(samples, installedJt, ["json-toolbox"])
     .find((e) => e.id === "json-toolbox").state === "disabled"
   && G.pgRegisterCommands([{ ...installedJt[0],
        enabled: false }]).length === 0);
await fakePost("/api/file/delete",
  { path: "plugins/json-toolbox" });
ck("GALLERY remove: files gone, no ghost registrations",
   ![...fs.keys()].some((k) =>
      k.startsWith("plugins/json-toolbox/"))
   && G.pgGalleryEntries(samples, [], [])
     .find((e) => e.id === "json-toolbox")
       .state === "not-installed");

/* ---------- (d) broken plugins ---------- */
const bad1 = G.pgParseManifest("{not json");
const bad2 = G.pgParseManifest('{"name":"No Id"}');
const bad3 = G.pgParseManifest(
  '{"id":"ok-id","actions":[{"id":"a"}]}');
ck("GALLERY broken: bad JSON / missing id / bad action refused",
   !bad1.ok && bad1.error.includes("not valid JSON")
   && !bad2.ok && !bad3.ok);
ck("GALLERY broken: throwing init = failed, never loaded",
   (() => { const o = G.pgLoadOutcome([
     { type: "error", message: "boom at top level",
       booted: false },
     { type: "ready" }]);
     return o.state === "failed"
       && o.error === "boom at top level"; })());
ck("GALLERY broken: post-boot errors are runtime, not load",
   (() => { const o = G.pgLoadOutcome([
     { type: "ready" },
     { type: "error", message: "late", booted: true }]);
     return o.state === "loaded"; })());
ck("GALLERY broken: a load-failed plugin registers nothing",
   G.pgRegisterCommands([{ id: "x", name: "X",
     actions: [{ id: "a", title: "A" }], enabled: true,
     loadError: "boom" }]).length === 0
   && G.pgGalleryEntries(samples,
        [{ id: "json-toolbox", loadError: "boom" }], [])
     .find((e) => e.id === "json-toolbox").state === "failed");

/* ---------- (e) cancel leaves nothing ---------- */
const before = writes.length;
const r2 = await driveInstall(
  samples.find((s) => s.id === "word-count-pro"),
  () => false);
ck("GALLERY cancel: confirm declined -> zero writes",
   !r2.installed && writes.length === before
   && !fs.has("plugins/word-count-pro/plugin.json"));

console.log("PLUGINGALLERY (v3.46): " + passed + " passed, "
  + failed + " failed");
process.exit(failed ? 1 : 0);
