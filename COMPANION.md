# DevDen Companion Phase 1 (read-only): emitter contract

GhostIDE Companion lets a paired DevDen TV watch an agent session
on the big screen. Phase 1 is **read-only**: the TV shows the task,
tool calls, files touched, build/test results, and approval
requests; every approval is still decided on the phone. There is
no approval-decision channel in Phase 1 (signed TV approvals are
Phase 2), and the frontend never calls one.

## Sharing rules

- Companion is **off by default** (Settings -> PHONE -> DevDen
  Companion). While off, the frontend emits nothing and the phone
  buffers nothing for later sharing.
- **Diff bodies** and **log lines** have their own toggles, both
  default off, stated per session in `session.started`
  (`sharing: {diffs, logs}`). With a toggle off, no diff/log
  bytes are put on the wire by the emitter.
- Summaries never carry file contents or MCP arguments. Commands
  do ride (they are the action being approved), with
  secret-shaped values redacted first (bearer tokens, credential
  assignments, URL passwords, common API-key shapes). The hub
  strips secret-shaped keys again on ingest.
- Emission is fire-and-forget through a bounded queue (200
  events, batches of 50, one retry, then drop). A dead server, a
  disabled hub (403), or a full queue drops events; the agent
  loop never waits on the TV path. A 403 also clears the queue
  and reflects Companion off in Settings.
- Turning Companion on mid-run restates `session.started` +
  `task.updated` so the hub has the session whole.

## Ingest contract (frontend -> IdeServer, loopback only)

```
POST /api/companion/ingest
Content-Type: application/json

{"events": [ <event>, ... ]}        // batches of up to 50

200 {"ok": true, "accepted": <n>, "nextSeq": <n>}
400 {"error": "...", "code": "invalid_event"}
403 {"error": "...", "code": "companion_disabled" | "host_only"}
```

Each event is protocol v1:

```json
{
  "protocolVersion": 1,
  "seq": 7,
  "sessionId": "<agent run id>",
  "ts": "2026-12-16T23:45:00.000Z",
  "type": "tool.executed",
  "payload": {"tool": "read", "summary": "Read src/a.js",
              "ok": true, "durationMs": 41},
  "diff": {"path": "src/a.js", "additions": 2, "deletions": 1,
           "lines": ["@@ staged src/a.js (not saved yet) @@",
                     "-old", "+new"]},
  "logLines": ["..."]
}
```

- `seq` is monotonic per session from the emitter; the hub
  reassigns its own authoritative sequence on ingest.
- `diff` (sibling of `payload`, only on `file.changed`, only
  while diff sharing is on) is the staged diff computed from the
  run's captured originals: LCS line diff, hunks with 3 context
  lines, capped at 200 lines (`truncated` flags the cap). Files
  whose original was skipped (large/binary) emit
  `diffUnavailable: true` with 0/0 stats instead of invented
  numbers. Staged means staged: nothing is on disk until the
  user approves the review.
- `logLines` (sibling, only while log sharing is on) is a
  redacted tail (max 20 lines) of run output or build/test
  result text.
- Event types: `session.started`, `task.updated`,
  `tool.proposed`, `tool.executed`, `approval.requested`,
  `approval.resolved`, `file.changed`, `build.result`,
  `test.result`, `agent.message` (<= 280 chars),
  `session.ended`, `heartbeat` (every 15 s while a session is
  live). Required payload keys match the DevDen protocol v1
  table; additive fields (`staged`, `kind`, `queued`,
  `outcome`, `expiryIsDisplayOnly`) may be ignored by older
  peers.
- `approval.requested` payload: `approvalId`, `actionSummary`,
  `exactAction` (the same text the phone prompt shows),
  `actionHash` = SHA-256 of `"devden-companion-v1\n" +
  exactAction`, `risk` (derived: read-only low, staged
  write/edit medium, delete/destructive-command high, other
  run/MCP medium; queued approvals keep the queue's hardcoded
  high), `expiresAt`, `queued`. `expiresAt` is a **display**
  countdown only (`expiryIsDisplayOnly: true`): the inline
  phone approval has no timeout today and stays decidable on
  the phone past that instant.
- Inline approvals use ids `cp-<sessionId>-<n>` and resolve
  when the phone prompt is answered. Queued approvals use the
  Approve-queue id, stay pending while the agent continues,
  and resolve when decided in the Approve queue panel (even
  after the run ended). Auto-approved actions emit no approval
  events, because none were requested.
- `session.started` may be restated for the same session when
  the git branch lands, or when Companion is turned on mid-run;
  the hub updates in place.
- Build/test results are parsed from the exact result text the
  agent received (`verify` -> `build.result`, `test` ->
  `test.result`); unparseable/error text emits `tool.executed`
  only, never invented counts. On the phone, verify reports
  tests 0/0 and there is no test runner route, so phone
  build/test events are correspondingly thin.

## Phone-local control contract (Settings UI -> IdeServer)

Loopback only, for the Settings -> PHONE section:

```
GET  /api/companion/status
  -> {protocolVersion, readOnly, phase, enabled, shareDiffs,
      shareLogs, pairingCode, codeExpiresAt, port, lanBound,
      bindError, persistent, sessionId,
      devices: [{deviceId, deviceName, pairedAt, lastSeen}],
      ips: [...]}
POST /api/companion/control
  {enabled?, shareDiffs?, shareLogs?, regenerateCode?,
   revokeDeviceId?, revokeAll?}
  -> same shape as status
```

The paired-backend surface (`POST /api/companion/pair`,
`GET /api/companion/session`, `.../events`, `.../diff`,
`.../log` with `X-Companion-Token`) is owned by CompanionHub on
the phone; see the DevDen TV README Phase 1 section.

## Desktop

Desktop `server.py` deliberately has **no** companion route
(route census stays 220): Companion is a phone feature. The
frontend is shared, so on desktop the status read fails, the
Settings section says Companion is phone-only, and any emit
attempt drops fire-and-forget. Plan-mode runs do not emit;
agent (act) runs do.
