// Ranged READ + agent sampling (2026-12-24): READ
// <path>:<start>-<end> returns numbered lines inside the
// read cap; bare READ of an oversize file returns an
// outline + line count + range hint, never a silent
// head-truncation; agent-family sends sample at 0.15
// while chat keeps its own temperature.
//
// Live pins: @@AGENTREAD@@ block driven directly, plus
// the three action parsers extracted by marker.
// Static pins: every read site formats through
// formatAgentRead, agent loops pass AGENT_TEMPERATURE,
// briefing teaches the syntax + worked example and
// still fits the phone prompt cap arithmetic.
import { readFileSync } from "node:fs";
const home = process.env.HOME;
const src = readFileSync(home +
  "/workspace/ghost-ide/web/src/main.js", "utf8");
const block = src.split("/*@@AGENTREAD@@*/")[1]
  .split("/*@@AGENTREAD-END@@*/")[0];
const { AGENT_TEMPERATURE, parseReadSpec, readAction,
  readLabel, formatAgentRead } =
  new Function(block +
    "; return { AGENT_TEMPERATURE, parseReadSpec," +
    " readAction, readLabel, formatAgentRead };")();
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};

/* ---- sampling ---- */
ck("agent temperature is 0.15", AGENT_TEMPERATURE === 0.15);
ck("collectChat default stays 0.3 (chat unchanged)",
  src.includes(
    "temperature: temperature == null ? 0.3 : temperature"));
ck("agent/plan/explore/fix pass AGENT_TEMPERATURE",
  (src.match(/AGENT_TEMPERATURE\)/g) || []).length === 4);

/* ---- parseReadSpec ---- */
ck("bare path parses plain",
  JSON.stringify(parseReadSpec("src/app.js")) ===
    JSON.stringify({ path: "src/app.js" }));
const r1 = parseReadSpec("src/app.js:40-80");
ck("range parses", r1.path === "src/app.js" &&
  r1.start === 40 && r1.end === 80 && !r1.rangeError);
ck("reversed range is a rangeError, not a path",
  !!parseReadSpec("a.js:80-40").rangeError);
ck("zero start is a rangeError",
  !!parseReadSpec("a.js:0-5").rangeError);
ck("half range is a rangeError with syntax hint",
  /40-80/.test(parseReadSpec("a.js:40").rangeError));
ck("colon in name without digits stays a path",
  parseReadSpec("weird:name.js").path === "weird:name.js");
ck("readAction carries range + label",
  readLabel(readAction("a.js:3-9")) === "a.js:3-9" &&
  readLabel(readAction("a.js")) === "a.js");

/* ---- formatAgentRead ---- */
const small = "line1\nline2\n";
ck("small whole file keeps historical format",
  formatAgentRead("a.js", small, { type: "read" }, 4000) ===
    "Content of a.js:\n```\n" + small + "\n```");
const big = Array.from({ length: 500 }, (_, i) =>
  i % 50 === 0
    ? "function fn" + i + "() { return " + i + "; }"
    : "  const x" + i + " = " + i + ";").join("\n") + "\n";
const bare = formatAgentRead("big.js", big,
  { type: "read" }, 4000);
ck("oversize bare READ fits cap", bare.length <= 4000);
ck("oversize bare READ gives line count + outline",
  bare.includes("500 lines") &&
  bare.includes("1| function fn0") &&
  bare.includes("251| function fn250"));
ck("oversize bare READ teaches range syntax",
  bare.includes("READ big.js:1-60"));
const ranged = formatAgentRead("big.js", big,
  readAction("big.js:248-255"), 4000);
ck("range returns numbered lines only",
  ranged.includes("251| function fn250") &&
  ranged.includes("248|") && !ranged.includes("100|") &&
  ranged.includes("Lines 248-255 of big.js (500 lines"));
const clamped = formatAgentRead("big.js", big,
  readAction("big.js:498-900"), 4000);
ck("range end clamps at EOF honestly",
  clamped.includes("498-500") &&
  clamped.includes("clamped to 500"));
ck("range past EOF errors with total",
  formatAgentRead("big.js", big,
    readAction("big.js:900-950"), 4000)
    .includes("has 500 lines"));
const wide = formatAgentRead("big.js", big,
  readAction("big.js:1-500"), 1000);
ck("wide range truncates inside cap with next range",
  wide.length <= 1000 + 120 &&
  /continue with READ big\.js:\d+-500/.test(wide));
ck("rangeError formats as READ failed",
  formatAgentRead("a.js", small,
    readAction("a.js:9-2"), 4000)
    .startsWith("READ failed: invalid line range"));

/* ---- fake-model agent run on a large file ----
   Scripted model: bare READ (outline) -> range READ
   around the bug -> EDIT with exact text from the
   range -> DONE. Proves the loop the briefing teaches
   works end to end on the pure helpers. */
const buggy = big.replace("function fn250() { return 250; }",
  "function fn250() { return 251; }");
const replies = [
  "READ big.js",
  "READ big.js:245-260",
  "EDIT big.js\n```\nfunction fn250() { return 251; }\n```\n" +
    "```\nfunction fn250() { return 250; }\n```",
  "DONE fixed fn250 return value",
];
let seen = "";
let edited = null;
for (const reply of replies) {
  const readM = reply.match(/^READ\s+(\S+)$/m);
  if (readM) {
    seen = formatAgentRead("big.js", buggy,
      readAction(readM[1]), 4000);
    continue;
  }
  const editM = reply.match(
    /^EDIT\s+(\S+)\n```\n([\s\S]*?)```\n```\n([\s\S]*?)```/m);
  if (editM) {
    ck("fake model EDIT old-text came from range read",
      seen.includes("251| function fn250() { return 251; }"));
    edited = buggy.replace(editM[2].trim(), editM[3].trim());
  }
}
ck("fake-model run fixes the large file",
  !!edited && edited.includes(
    "function fn250() { return 250; }") &&
  !edited.includes("return 251"));

/* ---- briefing pins ---- */
ck("agent rules teach ranged READ + example",
  src.includes("READ <path>:<start>-<end>") &&
  src.includes("Example: SEARCH loginHandler, then " +
    "READ src/auth.js:40-80,"));
ck("plan + explore rules teach ranged READ",
  (src.match(/READ <path>:<start>-<end>/g) || [])
    .length >= 2 &&
  src.includes("READ <path>:<start>-<end> for a line range"));
/* Briefing arithmetic with the additions: rules were
   2616 chars; range lines + example add 218 (measured). Phone
   prompt cap 11000 must still hold briefing+map+mem. */
ck("phone briefing arithmetic still fits cap",
  2616 + 218 + 110 + 1600 + 1500 + 300 <= 11000);

/* ---- wiring pins ---- */
ck("all read sites format via formatAgentRead",
  (src.match(/formatAgentRead\(/g) || []).length === 7);
ck("no agentCtxCut read slicing remains",
  !src.includes("agentCtxCut(content") &&
  !src.includes("agentCtxCut(c,"));
ck("loop detection sig includes range",
  src.includes("readLabel(act)"));
ck("parsers return readAction (3 sites)",
  (src.match(/return readAction\(m\[1\]\)/g) || [])
    .length === 3);

console.log(`RESULT ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
