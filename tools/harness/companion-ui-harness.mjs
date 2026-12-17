// DevDen Companion Phase 1 (read-only) frontend
// emitter.
//
// Static pins over the web sources plus live drives
// of the extracted @@COMPANION@@ pure block and the
// glue (stubbed settings/DOM/fetch).
//
// What shipped: while Companion is enabled in
// Settings -> PHONE, the agent loop mirrors
// protocol v1 events (session/task/tool/file/
// message/build/test/heartbeat, approval
// requested/resolved as events only) in batches to
// the loopback ingest route
// POST /api/companion/ingest {events: [...]}, where
// CompanionHub owns the ring buffer and serves a
// paired DevDen backend over the LAN. Phase 1 is
// read-only: no approval-decision endpoint is
// called from the frontend, ever. Companion off
// (the default) emits nothing; diff bodies and log
// lines ride only while their own toggles are on
// (both default off). Emission is fire-and-forget
// through a bounded queue: failures drop events,
// never block or break the run. Desktop server.py
// deliberately has no companion route (phone-only;
// route census stays 220 desktop).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const src = readFileSync(ide + "web/src/main.js",
  "utf8");
const html = readFileSync(ide + "web/index.html",
  "utf8");
const serverPy = readFileSync(ide + "server.py",
  "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- extraction + static pins ---------- */
const blkStart = src.indexOf("/*@@COMPANION@@*/");
const blkEnd = src.indexOf("/*@@COMPANION-END@@*/");
const block = src.slice(blkStart,
  src.indexOf("\n", blkEnd) + 1);
const glueStart = src.indexOf("/* Companion glue:");
const glueEnd = src.indexOf(
  "/*@@COMPANION-GLUE-END@@*/");
const glue = src.slice(glueStart, glueEnd);
ck("DC block + glue present exactly once",
  count(src, "/*@@COMPANION@@*/") === 1 &&
  count(src, "/*@@COMPANION-END@@*/") === 1 &&
  glueStart > blkEnd && glueEnd > glueStart);
ck("DC pure block is pure (no DOM, no storage, " +
   "no network, no clock reads)",
  !/document\.|localStorage|fetch\(|postJson\(|Date\.now|new Date/
    .test(block));
ck("DC no new innerHTML in block or glue " +
   "(census discipline)",
  !block.includes("innerHTML") &&
  !glue.includes("innerHTML"));
ck("DC ingest/status/control routes are the " +
   "loopback companion contract",
  src.includes('"/api/companion/ingest"') &&
  src.includes('"/api/companion/status"') &&
  src.includes('"/api/companion/control"'));
ck("DC read-only: frontend never calls an " +
   "approval-decision endpoint",
  !src.includes("/api/companion/approvals"));
ck("DC desktop parity: server.py has no " +
   "companion route, census stays 220",
  !serverPy.includes("/api/companion") &&
  (serverPy.match(/parsed\.path ==/g) || [])
    .length === 220);
ck("DC settings defaults are all off " +
   "(events/diffs/logs)",
  src.includes("companionEnabled: false") &&
  src.includes("companionShareDiffs: false") &&
  src.includes("companionShareLogs: false"));
ck("DC Settings -> PHONE controls present",
  html.includes('id="companionSettings"') &&
  html.includes('id="setCompanion"') &&
  html.includes('id="setCompanionDiffs"') &&
  html.includes('id="setCompanionLogs"') &&
  html.includes('id="setCompanionStatus"') &&
  html.includes('id="setCompanionRegen"') &&
  html.includes('id="setCompanionRevoke"') &&
  html.includes("approvals stay on this phone"));
ck("DC runAgent hooks: session start/end, " +
   "proposed, approvals, queue resolved",
  src.includes("companionSessionStarted(runId, task)") &&
  src.includes("companionSessionEnded(outcome, summary)") &&
  src.includes("companionToolProposed(act)") &&
  src.includes('companionApprovalRequested("run", act)') &&
  src.includes('companionApprovalRequested("mcp", act)') &&
  src.includes('companionApprovalRequested("run", act, q.id)') &&
  src.includes('companionApprovalRequested("delete", act, q.id)') &&
  src.includes('companionApprovalRequested("mcp", act, q.id)') &&
  count(src, "companionQueueResolved(it.id") === 3 &&
  src.includes("companionFileChanged(act.path,") &&
  src.includes("companionResult(act.type, t, cpT0)"));

/* ---------- pure drives ---------- */
const window = {};
new Function("window", block)(window);
const DC = window.__ghostCompanion;
ck("DC hook exports the pure API",
  !!DC && typeof DC.dcConfig === "function" &&
  typeof DC.dcSha256Hex === "function" &&
  typeof DC.dcDiff === "function" &&
  DC.DC_PROTOCOL_VERSION === 1 &&
  DC.DC_INGEST_PATH === "/api/companion/ingest" &&
  DC.DC_MAX_QUEUE === 200 && DC.DC_BATCH_MAX === 50 &&
  DC.DC_HEARTBEAT_MS === 15000);
ck("DC event types are exactly protocol v1",
  JSON.stringify(DC.DC_EVENT_TYPES) ===
  JSON.stringify(["session.started", "task.updated",
    "tool.proposed", "tool.executed",
    "approval.requested", "approval.resolved",
    "file.changed", "build.result", "test.result",
    "agent.message", "session.ended", "heartbeat"]));
ck("DC config: defaults off, only true enables",
  (() => {
    const a = DC.dcConfig({});
    const b = DC.dcConfig({ companionEnabled: true,
      companionShareDiffs: "yes",
      companionShareLogs: true });
    return !a.enabled && !a.shareDiffs && !a.shareLogs &&
      b.enabled && !b.shareDiffs && b.shareLogs;
  })());
ck("DC redact: assignments, bearer, URL password, " +
   "key shapes",
  DC.dcRedact("token=abc123 run") ===
    "token=[redacted] run" &&
  DC.dcRedact("Authorization: Bearer xyz") ===
    "Authorization: Bearer [redacted]" &&
  DC.dcRedact("https://user:pw@host/x") ===
    "https://user:[redacted]@host/x" &&
  !DC.dcRedact("ghp_" + "a".repeat(30))
    .includes("ghp_") &&
  DC.dcRedact("cargo test --workspace") ===
    "cargo test --workspace");
const sha = (t) => createHash("sha256")
  .update(t, "utf8").digest("hex");
ck("DC sha256 matches node crypto (empty, ascii, " +
   "unicode, multi-block)",
  DC.dcSha256Hex("") === sha("") &&
  DC.dcSha256Hex("abc") === sha("abc") &&
  DC.dcSha256Hex("héllo 🤖") === sha("héllo 🤖") &&
  DC.dcSha256Hex("x".repeat(5000)) ===
    sha("x".repeat(5000)));
ck("DC actionHash is the protocol hash",
  DC.dcActionHash("cargo test") ===
  sha("devden-companion-v1\ncargo test"));
ck("DC risk derivation",
  DC.dcRiskForAction({ type: "read" }) === "low" &&
  DC.dcRiskForAction({ type: "write" }) === "medium" &&
  DC.dcRiskForAction({ type: "delete" }) === "high" &&
  DC.dcRiskForAction({ type: "run",
    command: "cargo test" }) === "medium" &&
  DC.dcRiskForAction({ type: "run",
    command: "rm -rf build" }) === "high" &&
  DC.dcRiskForAction({ type: "run",
    command: "git push origin main" }) === "high" &&
  DC.dcRiskForAction({ type: "mcp", tool: "read" }) ===
    "medium" &&
  DC.dcRiskForAction({ type: "mcp",
    tool: "delete_record" }) === "high");
ck("DC summaries never carry file content or " +
   "MCP arguments",
  DC.dcToolSummary({ type: "write", path: "a.js",
    content: "SECRET BODY" }) === "Stage write a.js" &&
  DC.dcToolSummary({ type: "mcp", server: "s",
    tool: "t", args: { q: "SECRET" } }) === "MCP s.t" &&
  DC.dcToolName({ type: "mcp", server: "s",
    tool: "t" }) === "mcp:s.t");
ck("DC exact action mirrors the phone prompt, " +
   "redacted",
  DC.dcExactAction("run",
    { command: "deploy token=abc123" }) ===
    "deploy token=[redacted]" &&
  DC.dcExactAction("delete", { path: "a.js" }) ===
    "DELETE a.js" &&
  DC.dcExactAction("mcp", { server: "s", tool: "t",
    args: { a: 1 } }) === 'MCP s.t {"a":1}');
ck("DC approval payload is protocol-shaped",
  (() => {
    const p = DC.dcApprovalPayload({
      approvalId: "cp-1", actionSummary: "Run tests",
      exactAction: "cargo test", risk: "bogus",
      expiresAt: "2026-12-16T00:00:00.000Z",
      queued: true });
    return p.risk === "medium" && p.queued === true &&
      p.expiryIsDisplayOnly === true &&
      p.actionHash === DC.dcActionHash("cargo test");
  })());
ck("DC event builder refuses unknown types, " +
   "carries diff/log siblings only when given",
  DC.dcEvent("s", 1, "t", "nope", {}) === null &&
  (() => {
    const a = DC.dcEvent("s", 1, "t", "heartbeat",
      { state: "running" });
    const b = DC.dcEvent("s", 2, "t", "file.changed",
      { path: "a" }, { diff: { path: "a" },
        logLines: ["x"] });
    return a.protocolVersion === 1 && !("diff" in a) &&
      b.diff.path === "a" && b.logLines[0] === "x";
  })());
ck("DC bounded queue drops oldest, counts drops",
  (() => {
    let q = [], dropped = 0;
    for (let i = 0; i < 250; i++) {
      const r = DC.dcQueuePush(q, i, 200);
      q = r.queue; dropped += r.dropped;
    }
    return q.length === 200 && q[0] === 50 &&
      q[199] === 249 && dropped === 50;
  })());
ck("DC outcome states",
  DC.dcOutcomeState("done") === "done" &&
  DC.dcOutcomeState("failed") === "failed" &&
  DC.dcOutcomeState("looping") === "failed" &&
  DC.dcOutcomeState("asked") === "waiting" &&
  DC.dcOutcomeState("stopped") === "idle" &&
  DC.dcOutcomeState("cap") === "idle");
ck("DC diff stats + lines from originals",
  (() => {
    const d = DC.dcDiff("a\nb\nc\nd", "a\nB\nc\nd\ne",
      "f.js");
    return d.additions === 2 && d.deletions === 1 &&
      d.lines[0].includes("staged f.js") &&
      d.lines.includes("-b") && d.lines.includes("+B") &&
      d.lines.includes("+e") && !d.truncated;
  })());
ck("DC diff of a new file and a deletion",
  DC.dcDiff(null, "x\ny", "n.js").additions === 2 &&
  DC.dcDiff("x\ny", null, "n.js").deletions === 2);
ck("DC diff lines are capped and flagged",
  (() => {
    const big = Array.from({ length: 500 },
      (_, i) => "line" + i).join("\n");
    const d = DC.dcDiff("", big, "big.js");
    return d.lines.length === 200 && d.truncated &&
      d.additions === 500;
  })());
ck("DC test/verify result parsers use the run's " +
   "own numbers, null on other shapes",
  (() => {
    const t = DC.dcParseTestResult(
      "Tests: 12 passed, 1 failed (40 ms).");
    const v = DC.dcParseVerifyResult(
      "Verify pipeline: evidence level strong; " +
      "9 checked, 0 problem(s); tests 3/3 passed.");
    return t.ok === false && t.counts.total === 13 &&
      v.ok === true && v.counts.checked === 9 &&
      DC.dcParseTestResult("TEST failed: no route") ===
        null &&
      DC.dcParseVerifyResult("VERIFY failed: x") ===
        null;
  })());
ck("DC log lines redacted, capped, tail kept",
  (() => {
    const lines = DC.dcLogLines(
      "a\ntoken=abc\n\n" +
      Array.from({ length: 30 },
        (_, i) => "l" + i).join("\n"));
    return lines.length === 20 &&
      lines[19] === "l29" &&
      !lines.join(" ").includes("abc");
  })());
ck("DC status line: off / on with code+IP / " +
   "unavailable",
  DC.dcStatusLine(null).includes("phone only") &&
  DC.dcStatusLine({ enabled: false })
    .includes("off") &&
  DC.dcStatusLine({ enabled: true,
    pairingCode: "123456", ips: ["192.168.1.20"],
    port: 18763, devices: [{}, {}] })
    .includes("123456") &&
  DC.dcStatusLine({ enabled: true,
    pairingCode: "123456", ips: ["192.168.1.20"],
    port: 18763, devices: [] })
    .includes("192.168.1.20:18763"));

/* ---------- glue drive ---------- */
const REQUIRED = {
  "session.started": ["repo", "branch",
    "taskSummary", "sharing"],
  "task.updated": ["headline", "state"],
  "tool.proposed": ["tool", "summary", "risk"],
  "tool.executed": ["tool", "summary", "ok",
    "durationMs"],
  "approval.requested": ["approvalId",
    "actionSummary", "exactAction", "actionHash",
    "risk", "expiresAt"],
  "approval.resolved": ["approvalId", "decision",
    "resolvedBy"],
  "file.changed": ["path", "additions", "deletions"],
  "build.result": ["ok", "summary", "counts"],
  "test.result": ["ok", "summary", "counts"],
  "agent.message": ["text"],
  "session.ended": ["summary"],
  "heartbeat": ["state"],
};
const validEvent = (e) =>
  e.protocolVersion === 1 &&
  Number.isInteger(e.seq) && e.seq >= 1 &&
  typeof e.sessionId === "string" && e.sessionId &&
  !isNaN(Date.parse(e.ts)) &&
  REQUIRED[e.type] &&
  REQUIRED[e.type].every((k) => k in e.payload) &&
  (e.type !== "agent.message" ||
    e.payload.text.length <= 280) &&
  (e.type !== "approval.requested" ||
    e.payload.actionHash ===
      sha("devden-companion-v1\n" +
        e.payload.exactAction));

const sleep = (ms) =>
  new Promise((r) => setTimeout(r, ms));
async function driveGlue() {
  const calls = [];
  let ingestStatus = 200;
  const fetchStub = async (url, init) => {
    calls.push({ url, init });
    if (url === "/api/git/status")
      return { ok: true, status: 200,
        json: async () => ({ repo: true,
          branch: "feat/companion-phase1" }) };
    if (url === DC.DC_STATUS_PATH)
      return { ok: true, status: 200,
        json: async () => ({ enabled: false,
          shareDiffs: false, shareLogs: false,
          devices: [] }) };
    if (url === DC.DC_CONTROL_PATH) {
      const body = JSON.parse(init.body);
      return { ok: true, status: 200,
        json: async () => ({
          enabled: body.enabled === true,
          shareDiffs: body.shareDiffs === true,
          shareLogs: body.shareLogs === true,
          pairingCode: "123456",
          ips: ["192.168.1.20"], port: 18763,
          devices: [] }) };
    }
    return { ok: ingestStatus === 200,
      status: ingestStatus,
      json: async () => ({ ok: true }) };
  };
  const els = {};
  const mkEl = () => ({ checked: false,
    textContent: "", onchange: null, onclick: null });
  const dollar = (id) => {
    if (id === "gitBranch")
      return { textContent: "main" };
    if (!els[id]) els[id] = mkEl();
    return els[id];
  };
  const settings = {};
  const factory = new Function("window", "settings",
    "saveSettings", "$", "fetch", "primaryRootName",
    "historyScope",
    block + "\n" + glue + "\nreturn {" +
    "companionEmit, companionSessionStarted," +
    "companionTaskUpdated, companionToolProposed," +
    "companionToolExecuted, companionFileChanged," +
    "companionApprovalRequested," +
    "companionApprovalResolved, companionMessage," +
    "companionResult, companionSessionEnded," +
    "companionFlush, dcState };");
  const G = factory({}, settings, () => {}, dollar,
    fetchStub, () => "ghost-ide", "ghost-ide");
  await sleep(10);
  ck("DC glue: status sync on load, off by default",
    G.dcState.cfg.enabled === false &&
    calls.some((c) => c.url === DC.DC_STATUS_PATH));

  /* Disabled: a whole session emits nothing. */
  G.companionSessionStarted("run-off", "secret task");
  G.companionToolProposed({ type: "run",
    command: "cargo test" });
  G.companionSessionEnded("done", "done");
  await G.companionFlush();
  ck("DC glue: disabled emits nothing, no ingest",
    !calls.some((c) => c.url === DC.DC_INGEST_PATH) &&
    G.dcState.queue.length === 0);

  /* Enable via the settings toggle (control route),
     then drive a session. */
  els.setCompanion.onchange({ target: { checked: true } });
  await sleep(10);
  ck("DC glue: toggle enables via control route, " +
     "status line shows pairing code",
    G.dcState.cfg.enabled === true &&
    settings.companionEnabled === true &&
    els.setCompanionStatus.textContent
      .includes("123456"));

  calls.length = 0;
  G.companionSessionStarted("run-1", "Fix the test");
  await sleep(10); /* git branch restate lands */
  G.companionTaskUpdated("Fix the test", "thinking");
  G.companionToolProposed({ type: "write",
    path: "a.js", content: "BODY" });
  G.companionFileChanged("a.js", "a\nb", "a\nB",
    "write");
  const approvalId = G.companionApprovalRequested(
    "run", { type: "run", command: "cargo test" });
  G.companionApprovalResolved(approvalId, "approve");
  G.companionToolExecuted({ type: "run",
    command: "cargo test" }, true, Date.now());
  G.companionResult("test",
    "Tests: 12 passed, 0 failed (40 ms).", Date.now());
  G.companionMessage("x".repeat(500));
  G.companionSessionEnded("done", "All green");
  await sleep(30);
  await G.companionFlush();
  const batches = calls
    .filter((c) => c.url === DC.DC_INGEST_PATH)
    .map((c) => JSON.parse(c.init.body));
  const events = batches.flatMap((b) => b.events);
  ck("DC glue: batches POST {events:[...]} to ingest",
    batches.length >= 1 &&
    batches.every((b) => Array.isArray(b.events) &&
      b.events.length <= 50));
  ck("DC glue: every emitted event is " +
     "protocol-valid (DevDen required keys + hash)",
    events.length >= 9 && events.every(validEvent));
  ck("DC glue: seq monotonic, session id stable",
    events.every((e, i) => i === 0 ||
      e.seq > events[i - 1].seq) &&
    events.every((e) => e.sessionId === "run-1"));
  ck("DC glue: session.started sharing defaults " +
     "off, branch restated from git",
    events[0].type === "session.started" &&
    events[0].payload.sharing.diffs === false &&
    events[0].payload.sharing.logs === false &&
    events.some((e) => e.type === "session.started" &&
      e.payload.branch === "feat/companion-phase1"));
  ck("DC glue: diffs off = no diff body on the wire",
    events.every((e) => !("diff" in e)) &&
    events.some((e) => e.type === "file.changed" &&
      e.payload.staged === true &&
      e.payload.additions === 1));
  ck("DC glue: logs off = no log lines on the wire",
    events.every((e) => !("logLines" in e)));
  ck("DC glue: approval requested/resolved pair, " +
     "phone-resolved",
    (() => {
      const req = events.find((e) =>
        e.type === "approval.requested");
      const res = events.find((e) =>
        e.type === "approval.resolved");
      return req && res &&
        req.payload.approvalId ===
          res.payload.approvalId &&
        res.payload.decision === "approve" &&
        res.payload.resolvedBy === "phone" &&
        req.payload.queued === false;
    })());
  ck("DC glue: test.result + capped message + ended",
    events.some((e) => e.type === "test.result" &&
      e.payload.ok === true &&
      e.payload.counts.passed === 12) &&
    events.some((e) => e.type === "agent.message" &&
      e.payload.text.length === 280) &&
    events[events.length - 1].type ===
      "session.ended");

  /* Diffs/logs on: bodies ride. */
  G.dcState.cfg.shareDiffs = true;
  G.dcState.cfg.shareLogs = true;
  calls.length = 0;
  G.companionSessionStarted("run-2", "Second");
  G.companionFileChanged("a.js", "a", "b", "edit");
  G.companionResult("test",
    "Tests: 1 passed, 1 failed (5 ms).\n" +
    "FAIL token=abc", Date.now());
  G.companionSessionEnded("failed", "Red");
  await sleep(30);
  await G.companionFlush();
  const events2 = calls
    .filter((c) => c.url === DC.DC_INGEST_PATH)
    .flatMap((c) => JSON.parse(c.init.body).events);
  ck("DC glue: diffs/logs on = bodies ride, " +
     "redacted",
    events2.some((e) => e.diff &&
      e.diff.lines.includes("+b")) &&
    events2.some((e) => e.logLines &&
      e.logLines.join(" ").includes("[redacted]") &&
      !e.logLines.join(" ").includes("token=abc")));

  /* Hub disabled (403): queue dropped, cfg off,
     nothing buffered for later. */
  ingestStatus = 403;
  G.companionSessionStarted("run-3", "Third");
  await sleep(30);
  await G.companionFlush();
  ck("DC glue: 403 drops queue and reflects off",
    G.dcState.cfg.enabled === false &&
    G.dcState.queue.length === 0 &&
    settings.companionEnabled === false);

  /* Network failure: one retry, then drop; emit
     never throws into the caller. */
  G.dcState.cfg.enabled = true;
  ingestStatus = 500;
  let threw = false;
  try {
    G.companionSessionStarted("run-4", "Fourth");
    await sleep(30);
    await G.companionFlush();
  } catch (e) { threw = true; }
  ck("DC glue: ingest failure never throws, " +
     "batch dropped after retry budget",
    !threw && G.dcState.dropped > 0);
  G.companionSessionEnded("done", "end");
  await sleep(300);
}

driveGlue().then(() => {
  console.log("companion harness: " + passed +
    " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
}).catch((e) => {
  console.log("FAIL harness error: " + e.stack);
  console.log("companion harness: " + passed +
    " passed, " + (failed + 1) + " failed");
  process.exit(1);
});
