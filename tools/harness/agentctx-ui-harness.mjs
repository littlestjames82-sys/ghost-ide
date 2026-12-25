// Agent context budget (2026-12-18): phone agent sends
// hard-fit the 4096-token window; desktop caps unchanged.
//
// Live pins: the @@AGENTCTX@@ block is extracted from
// main.js and driven directly - desktop (8192+) caps are
// byte-identical to the historical constants, phone
// (4096) caps sum inside the prompt budget, the fit
// preserves system+task+newest, drops oldest middle
// first, truncates under the marker, never mutates the
// live history, and is a no-op under the cap / at cap 0.
// Static pins: runAgent/runPlan/explore/fix-loop wire
// the budget, getRepoMap keys its cache on budget, and
// no new route or innerHTML site appeared.
import { readFileSync } from "node:fs";
const home = process.env.HOME;
const src = readFileSync(home +
  "/workspace/ghost-ide/web/src/main.js", "utf8");
const block = src.split("/*@@AGENTCTX@@*/")[1]
  .split("/*@@AGENTCTX-END@@*/")[0];
const { agentCtxBudget, fitAgentMessages, agentCtxCut } =
  new Function(block +
    "; return { agentCtxBudget, fitAgentMessages," +
    " agentCtxCut };")();
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const total = (ms) => ms.reduce(
  (a, m) => a + m.content.length, 0);

/* ---- desktop caps: historical constants, exact ---- */
for (const ctx of [8192, 16384, 0, undefined]) {
  const b = agentCtxBudget(ctx);
  ck("desktop caps unchanged ctx=" + ctx,
    b.mapChars === 6000 && b.memChars === 8000 &&
    b.readChars === 12000 && b.batchChars === 16000 &&
    b.compactChars === 56000 && b.promptChars === 0 &&
    b.maxOutTokens === 2048);
}

/* ---- phone caps ---- */
const ph = agentCtxBudget(4096);
ck("phone caps are the slim set",
  ph.mapChars === 1600 && ph.memChars === 1500 &&
  ph.readChars === 4000 && ph.batchChars === 5000 &&
  ph.compactChars === 10000 && ph.promptChars === 11000 &&
  ph.maxOutTokens === 1024);
/* Briefing arithmetic: rules ~2615 + behaviour ~110 +
   map + mem + task headroom must fit the prompt cap
   with room for at least one full READ result. */
ck("phone briefing + one READ fits prompt cap",
  2615 + 110 + ph.mapChars + ph.memChars + 300 +
    ph.readChars <= ph.promptChars + ph.readChars &&
  2615 + 110 + ph.mapChars + ph.memChars + 300 <=
    ph.promptChars);
ck("phone prompt + output reserve fits 4096 window",
  ph.promptChars / 4 + ph.maxOutTokens <= 4096);
ck("mid window interpolates with a hard fit",
  (() => { const b = agentCtxBudget(6144);
    return b.readChars > 4000 && b.readChars < 12000 &&
      b.promptChars > 0 &&
      b.promptChars / 4 + b.maxOutTokens <= 6144; })());
ck("tiny window scales down with floors",
  (() => { const b = agentCtxBudget(2048);
    return b.promptChars < 11000 &&
      b.promptChars >= 400 &&
      b.maxOutTokens >= 256; })());

/* ---- agentCtxCut ---- */
ck("cut is a no-op under cap",
  agentCtxCut("abc", 10) === "abc");
ck("cut marks truncation honestly",
  agentCtxCut("x".repeat(50), 10) ===
    "x".repeat(10) +
    "\n(truncated to fit the context window)");
ck("cut tolerates null", agentCtxCut(null, 10) === "");

/* ---- fitAgentMessages ---- */
const small = [
  { role: "system", content: "sys" },
  { role: "user", content: "task" },
  { role: "user", content: "result" }];
ck("fit no-op under cap returns same array",
  fitAgentMessages(small, 11000) === small);
ck("fit no-op at cap 0 (desktop)",
  fitAgentMessages(small, 0) === small);

const big = [
  { role: "system", content: "S".repeat(5700) },
  { role: "user", content: "Task: build it" },
  { role: "assistant", content: "READ a.js" },
  { role: "user", content: "A".repeat(4000) },
  { role: "assistant", content: "READ b.js" },
  { role: "user", content: "B".repeat(4000) },
  { role: "assistant", content: "READ c.js" },
  { role: "user", content: "C".repeat(4000) }];
const snapshot = JSON.stringify(big);
const fitted = fitAgentMessages(big, ph.promptChars);
ck("fit lands at or under the phone cap",
  total(fitted) <= ph.promptChars);
ck("fit preserves system briefing intact",
  fitted[0].content === "S".repeat(5700));
ck("fit preserves task intact",
  fitted[1].content === "Task: build it");
ck("fit preserves newest result",
  fitted[fitted.length - 1].content.includes("C"));
ck("fit drops oldest middle first",
  !fitted.some((m) => m.content.includes("AAAA")));
ck("fit says steps were dropped",
  fitted.some((m) =>
    m.content.includes("dropped to fit")));
ck("fit never mutates live history",
  JSON.stringify(big) === snapshot);

/* One giant newest result: truncate, don't drop. */
const giant = [
  { role: "system", content: "S".repeat(5700) },
  { role: "user", content: "Task: x" },
  { role: "user", content: "Z".repeat(20000) }];
const gf = fitAgentMessages(giant, ph.promptChars);
ck("giant result truncates under cap with marker",
  total(gf) <= ph.promptChars &&
  gf[2].content.endsWith(
    "(truncated to fit the context window)") &&
  gf[0].content.length === 5700);

/* Briefing alone over cap: last-resort truncation
   still lands under cap (approved-plan bloat case). */
const bloated = [
  { role: "system", content: "S".repeat(20000) },
  { role: "user", content: "Task: x" },
  { role: "user", content: "go" }];
const bf = fitAgentMessages(bloated, ph.promptChars);
ck("bloated briefing still fits",
  total(bf) <= ph.promptChars &&
  bf[1].content === "Task: x");

/* ---- static wiring pins ---- */
ck("runAgent/plan/fix/appbuilder compute ctxB from " +
  "active model",
  (src.match(/agentCtxBudget\(activeModelCtxTokens\(\)\)/g)
    || []).length === 4);
ck("agent sends hard-fit before collectChat",
  (src.match(/fitAgentMessages\(/g) || []).length >= 5);
ck("compaction takes the budget limit",
  src.includes("ctxB.compactChars"));
ck("briefing map/mem use budget caps",
  src.includes("getRepoMap(ctxB.mapChars)") &&
  src.includes("memText.slice(0, ctxB.memChars)"));
ck("repo map cache keys on budget",
  src.includes("repoMapCache.budget === budget"));
ck("no silent 12k/16k agent slices remain",
  !src.includes("content.slice(0, 12000)") &&
  !src.includes("out.slice(0, 16000)"));
ck("collectChat default temp 0.3, agent passes 0.15",
  src.includes(
    "temperature: temperature == null ? 0.3 : temperature") &&
  src.includes("const AGENT_TEMPERATURE = 0.15;"));

console.log(`RESULT ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
