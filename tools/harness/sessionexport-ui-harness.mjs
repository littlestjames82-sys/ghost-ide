// v3.69.0 Export chat/agent session as a
// self-contained HTML page.
//
// Static pins over the web sources + the shell,
// plus live drives of the extracted
// @@SESSIONEXPORT@@ pure block (composed with the
// real REVIEW_RULES segment, so redaction runs the
// G26 detector's own secret rules).
//
// What shipped: a pure generator, session -> one
// HTML document with inline CSS, NO script and NO
// external resource, so the file reads anywhere
// and nothing in it can execute. Every piece of
// session text is escaped before insertion and
// redacted first (credential-shaped strings masked
// with the ship check's rules and skip patterns).
// Attachments ride only as strictly validated data
// URLs; anything else becomes a labelled
// placeholder. The glue offers the sessions list
// (current + stored) and the project's agent run
// records - which are per-project, not per chat,
// and are exported as their own pages, never
// claimed to belong to a chat. Delivery is the two
// flows that exist in this app: a blob download
// and a save into the project. The chat export's
// Web page format rides the same generator.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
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
function seg(startMark, endMark) {
  const a = src.indexOf(startMark);
  const b = src.indexOf(endMark);
  if (a < 0 || b < a) throw new Error(
    "segment not found: " + startMark);
  return src.slice(a, b + endMark.length);
}
const code = [
  seg("const REVIEW_RULES =", "/*@@REVIEW-END@@*/"),
  seg("/*@@SESSIONEXPORT@@*/",
      "/*@@SESSIONEXPORT-END@@*/"),
].join("\n");
const window = {};
new Function("window", code)(window);
const S = window.__ghostSessionExport;
const glue = seg(
  "/* ---------------- Session HTML export (v3.69.0)",
  "/* ---------------- Slash commands (v1.64)");

/* ---------- static pins ---------- */
ck("SX web: @@SESSIONEXPORT@@ block + test hook, " +
   "exactly once, all rules exposed",
   count(src, "/*@@SESSIONEXPORT@@*/") === 1 &&
   !!S && typeof S.sxSessionToHtml === "function" &&
   typeof S.sxEntryHtml === "function" &&
   typeof S.sxRunHtml === "function" &&
   typeof S.sxRedact === "function" &&
   typeof S.sxFilename === "function" &&
   S.SX_ARG_CAP === 200 && S.SX_SUMMARY_CAP === 500);
ck("SX web: Tools gains the Export session button, " +
   "wired to the panel",
   html.includes('id="toolSessionExport"') &&
   src.includes('$("toolSessionExport").onclick') &&
   src.includes("openSessionExport()"));
ck("SX web: i18n + command palette entries ride " +
   "the button",
   src.includes("toolSessionExport: { en: " +
     "\"🌐 Export session as HTML\"") &&
   src.includes('{ title: "Export session as HTML", ' +
     'run: () => $("toolSessionExport").click() }'));
ck("SX web: the chat export's Web page format " +
   "rides the new generator",
   glue.includes('if (format === "html")') &&
   glue.includes("sxBuildHtml(title, history, [])"));
ck("SX web: delivery is the two existing flows - " +
   "blob download and save into the project",
   glue.includes("URL.createObjectURL(new Blob(" +
     "[htmlText]") &&
   glue.includes('postJson("/api/file"') &&
   glue.includes("sxSaveToProject("));
ck("SX web: panel reads stored sessions and the " +
   "run store; no new endpoint is called",
   glue.includes("sessionHistoryKey(historyScope, " +
     "sid)") &&
   glue.includes('fetch("/api/agent-runs")') &&
   !/["']\/api\/[a-z-]+/.test(glue.replace(
     /\/api\/agent-runs|\/api\/file/g, "")));
ck("SX web: the generator emits no script element " +
   "and no external reference of its own",
   !seg("/*@@SESSIONEXPORT@@*/",
        "/*@@SESSIONEXPORT-END@@*/")
     .includes("<script") &&
   !seg("/*@@SESSIONEXPORT@@*/",
        "/*@@SESSIONEXPORT-END@@*/")
     .includes("http"));
ck("SX census: the raw-HTML census in main.js is " +
   "unchanged at 101",
   (src.match(/innerHTML/g) || []).length === 101);
ck("SX train: version sources at 3.72.0 / 271, " +
   "permissions still exactly 8",
   serverPy.includes('APP_VERSION = "3.72.0"') &&
   ideServer.includes(
     'static final String VERSION = "3.72.0";') &&
   manifestXml.includes(
     'android:versionName="3.72.0"') &&
   manifestXml.includes(
     'android:versionCode="271"') &&
   count(manifestXml, "uses-permission") === 8);

/* ---------- live drives ---------- */
ck("SX drive: block + REVIEW_RULES extracted and live",
   !!S && S.sxRedact("x") === "x");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAAN" +
  "SUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQ" +
  "DwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const fixture = {
  title: "Fix the parser",
  appVersion: "3.69.0",
  exportedAt: "2026-12-09T12:00:00.000Z",
  entries: [
    { role: "user",
      content: "Why does parse() drop the last token?" },
    { role: "assistant",
      content: "It reads ahead:\n\n```js\n" +
        "function parse() { return toks[i + 1]; }\n" +
        "```\n\nThe index is off by one." },
    { role: "divider",
      content: "Model switched to Qwen2.5-Coder 7B" },
    { role: "user", duck: true,
      content: "Let me think out loud about the loop." },
    { role: "assistant", duck: "note",
      content: "Summary: the loop bound is wrong." },
    { role: "user", content: "Here is the screen:",
      images: [{ data: PNG },
               { data: "https://bad.example/x.png" },
               {}] },
  ],
  runs: [{
    task: "Fix parser tests", mode: "act",
    outcome: "done",
    startedAt: "2026-12-09T10:00:00.000Z",
    endedAt: "2026-12-09T10:05:00.000Z",
    summary: "Fixed the off-by-one and re-ran tests.",
    steps: [
      { step: 1, type: "READ", target: "src/parse.js" },
      { step: 2, type: "EDIT", target: "src/parse.js" }],
    approvals: [{ kind: "edit", target: "src/parse.js",
      verdict: "approved" }],
    filesChanged: [{ path: "src/parse.js",
      kind: "edited" }],
  }],
};
const doc = S.sxSessionToHtml(fixture);
const at = (sub) => doc.indexOf(sub);
ck("SX drive (a): every entry kind renders once, " +
   "in order",
   at("Why does parse() drop the last token?") >= 0 &&
   at("Why does parse() drop the last token?") <
     at("function parse()") &&
   at("function parse()") <
     at("Model switched to Qwen2.5-Coder 7B") &&
   at("Model switched to Qwen2.5-Coder 7B") <
     at("Let me think out loud about the loop.") &&
   at("Let me think out loud about the loop.") <
     at("Summary: the loop bound is wrong.") &&
   at("Summary: the loop bound is wrong.") <
     at("Here is the screen:") &&
   at("Here is the screen:") <
     at("🤖 Agent run: Fix parser tests"));
ck("SX drive (a): code block carries its language " +
   "label and escaped code",
   doc.includes("<div class=\"codelang\">js</div>") &&
   doc.includes("function parse() { return " +
     "toks[i + 1]; }") &&
   count(doc, "<pre><code>") === 1);
ck("SX drive (a): divider, duck badge and duck " +
   "summary labels render",
   doc.includes("<div class=\"divider\">Model " +
     "switched to Qwen2.5-Coder 7B</div>") &&
   doc.includes("You 🦆") &&
   doc.includes("Ghost · 🦆 summary"));
ck("SX drive (a): a valid data-URL image embeds; " +
   "a remote URL and an empty attachment become " +
   "placeholders, never references",
   count(doc, "<img class=\"att\"") === 1 &&
   doc.includes("src=\"" + PNG + "\"") &&
   count(doc, "class=\"att-missing\"") === 2 &&
   !doc.includes("bad.example"));
ck("SX drive (a): the run section lists steps, " +
   "approvals and files changed with the recorded " +
   "times",
   doc.includes("outcome: done") &&
   doc.includes("<span class=\"steptype\">READ" +
     "</span>") &&
   doc.includes("<code>src/parse.js</code>") &&
   doc.includes("approved") &&
   doc.includes("Agent runs span " +
     "2026-12-09T10:00:00.000Z"));

/* (b) XSS: payloads in message text, a step target
   and the session title itself. */
const XSS = "</title><script>alert(1)</script>";
const xdoc = S.sxSessionToHtml({
  title: XSS, appVersion: "3.69.0",
  exportedAt: "2026-12-09T12:00:00.000Z",
  entries: [{ role: "user",
    content: "look: " + XSS + " &amp; <b>bold</b>" }],
  runs: [{ task: "t", steps: [
    { step: 1, type: "READ", target: XSS }] }],
});
ck("SX drive (b): no script element survives " +
   "anywhere in the document",
   !xdoc.toLowerCase().includes("<script") &&
   !xdoc.includes(XSS));
ck("SX drive (b): payloads appear only in escaped " +
   "form, in body, target and title alike",
   count(xdoc, "&lt;script&gt;alert(1)" +
     "&lt;/script&gt;") === 4 &&
   xdoc.includes("&lt;b&gt;bold&lt;/b&gt;") &&
   xdoc.includes("&amp;amp;"));
ck("SX drive (b): the filename sanitizer strips " +
   "path and markup characters from the title",
   S.sxFilename(XSS, "2026-12-09") ===
     "--title--script-alert(1)--script- - " +
     "2026-12-09.html" &&
   !S.sxFilename("a/b\\c:d", "2026-12-09")
     .includes("/") &&
   S.sxFilename("", "2026-12-09") ===
     "chat-session - 2026-12-09.html");

/* (c) Redaction: the G26 rules mask, the raw
   strings never appear, placeholders are honoured,
   long targets truncate at the cap. */
const GHP = "ghp_" + "A".repeat(36);
const AKIA = "AKIAIOSFODNN7EXAMPLE";
const rdoc = S.sxSessionToHtml({
  title: "secrets", appVersion: "3.69.0",
  exportedAt: "2026-12-09T12:00:00.000Z",
  entries: [{ role: "user",
    content: "my key is " + AKIA + " ok" }],
  runs: [{ task: "t", steps: [
    { step: 1, type: "READ", target: "tok " + GHP },
    { step: 2, type: "EDIT",
      target: "x".repeat(300) }] }],
});
ck("SX drive (c): credential-shaped strings are " +
   "masked and the raw values are absent",
   !rdoc.includes(GHP) && !rdoc.includes(AKIA) &&
   rdoc.includes("[masked: GitHub token]") &&
   rdoc.includes("[masked: AWS access key ID]"));
ck("SX drive (c): a step target truncates at the " +
   "200-char cap with the marker",
   S.sxSummarize("x".repeat(300), S.SX_ARG_CAP)
     .text.length === 201 &&
   S.sxSummarize("x".repeat(300), S.SX_ARG_CAP)
     .text.endsWith("…") &&
   S.sxSummarize("x".repeat(300), S.SX_ARG_CAP)
     .truncated === true);
ck("SX drive (c): the detector's skip patterns " +
   "are honoured - a documented placeholder is " +
   "not masked",
   S.sxRedact('api_key = "your-api-key-here"') ===
     'api_key = "your-api-key-here"' &&
   S.sxRedact('api_key = "realvalue123"')
     .includes("[masked: Hardcoded credential]"));
ck("SX drive (c): a private-key block masks " +
   "whole, header through END line",
   (() => {
     const out = S.sxRedact("-----BEGIN PRIVATE " +
       "KEY-----\nMIIBODYLINE\n-----END PRIVATE " +
       "KEY-----");
     return !out.includes("MIIBODYLINE") &&
       count(out, "[masked: Private key]") === 3;
   })());

/* (d) Self-containment. */
ck("SX drive (d): no script, no link, no external " +
   "src/href, no CSS url(); the style is inline",
   !doc.toLowerCase().includes("<script") &&
   !doc.includes("<link") &&
   !/src="http/.test(doc) && !/href="http/.test(doc) &&
   !doc.includes("url(") &&
   count(doc, "<style>") === 1 &&
   doc.startsWith("<!doctype html>"));

/* (e) System prompts are not exported. */
const sdoc = S.sxSessionToHtml({
  title: "s", appVersion: "3.69.0",
  exportedAt: "2026-12-09T12:00:00.000Z",
  entries: [
    { role: "system", content: "SECRET_SYSTEM_PROMPT" },
    { role: "user", content: "hi" }],
  runs: [] });
ck("SX drive (e): a system entry never reaches " +
   "the page, and the header note says prompts " +
   "are not included",
   !sdoc.includes("SECRET_SYSTEM_PROMPT") &&
   sdoc.includes("System prompts are not " +
     "included") &&
   sdoc.includes("static snapshot") &&
   sdoc.includes("truncated at 200 characters"));

console.log("SESSIONEXPORT (v3.69): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
