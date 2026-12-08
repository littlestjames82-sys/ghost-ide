# Changelog

GhostIDE desktop and Android ship on one version train. The
in-app changelog (Settings, then About) carries the full
199-entry history; this file covers the current run.

## 3.32.0 — Dec 7, 2026 — Conflict-safe LAN sync

- LAN sync no longer overwrites by filename. Both servers
  (desktop server.py and Android IdeServer.java) now serve
  GET /api/sync/hashes - SHA-256 per file for the sync set -
  and /api/sync/apply learned an optional guard map: a file
  whose destination hash moved since the plan is held back
  and reported, never clobbered. The phone's server also
  gains the sync bundle route, so both sides can serve the
  same protocol.
- Every sync is planned first from the recorded base
  hashes: only-on-one-side and one-side-changed files
  copy, identical files skip, both-sides-changed files
  are conflicts. Conflicts are resolved per file - keep
  mine, keep theirs, or keep both (theirs preserved as a
  <name>.conflict-<date> copy). No overwrite-all. The
  native Android flow and the new Tools "LAN sync" panel
  run the same algorithm; the agreed hashes are stored
  by the initiating device only, never as a workspace
  file.
- Still honest: no three-way text merge yet - a conflict
  is resolved by choosing a side or keeping both - and
  sync never deletes files.

## 3.31.0 — Dec 7, 2026 — Mega File Viewer: read-only chunked viewing

- Files at or over 2,000,000 bytes open in a read-only
  chunked viewer instead of the editor: one 128 KiB chunk
  at a time, Start / Prev / Next / End paging, honest
  byte-range labels, and find that searches the loaded
  chunk only (and says so). No tab state, no diagnostics,
  LSP or autocomplete, and no save path - the whole file
  never enters the WebView.
- New GET /api/file/chunk on both servers (desktop
  server.py and Android IdeServer.java, same contract):
  byte-ranged reads capped at 128 KiB, offsets adjusted
  back to UTF-8 character boundaries so paging never
  splits or skips a character, and binary / non-UTF-8
  content refused honestly instead of served corrupted.
- Files from 200K to 2M keep Large File Mode editing;
  smaller files are unchanged. A mega file that shrinks
  under the threshold on disk opens normally again.
- No permission changes (still 8). Not published: code
  push only.

## 3.30.0 — Dec 7, 2026 — Android UX pass: keyboard, landscape, touch

- Keyboard: the editor now listens to visualViewport
  (the signal that actually moves when the Android soft
  keyboard opens). On a keyboard-open transition at
  phone widths, the cursor is scrolled back into view
  in the editor, and the chat composer is kept visible
  when it's focused. Phone widths also get a CodeMirror
  bottom scroll margin (88px), so the cursor line is
  never flush against the keyboard edge. Desktop is
  untouched.
- Landscape: viewports 500px tall or less (a phone in
  landscape) get compact chrome - slimmer header, tab
  bar and status bar - so the editor keeps the screen.
  Split panes keep usable minimum sizes (140px tall
  stacked, 180px wide side-by-side); the split
  orientation already followed the viewport and still
  does.
- Touch: the update/trust banner buttons, status-bar
  buttons and split-head buttons (the last measured
  ~20px) join the 40px phone touch pass. Symbol row
  and tab close were already there.
- No permission changes (still 8), no Large File Mode
  or update-flow changes. Not published: code push only.

## 3.29.0 — Dec 7, 2026 — In-app update download + verified install

- The update banner's Download now fetches the new APK
  inside the app, with progress and Cancel in the banner,
  instead of handing it to the browser.
- Before Install is offered, the download is verified
  against the update manifest: exact size AND SHA-256.
  A mismatch discards the file and no install is offered;
  the banner says what failed, and the browser route is
  offered as a fallback.
- Install hands the verified file to the Android
  installer. This adds one permission,
  REQUEST_INSTALL_PACKAGES (8 total), and Android's
  per-app "install unknown apps" setting still gates it:
  when it is off, the flow opens that settings screen and
  the verified download waits for a second tap.
- Snooze (Later), the daily check, the Settings manual
  check, and silent up-to-date/offline behaviour are
  unchanged. Not published: code push only.

## 3.28.0 — Dec 7, 2026 — Large File Mode (performance pass)

- Files at or over 200,000 characters now open in Large
  File Mode instead of slowing the whole editor down.
  The open-file warning names the mode and what it does.
- In Large File Mode, syntax checks (no /api/check-content
  calls), LSP (no didOpen/didChange/hover/completion) and
  infill autocomplete are off for that file; the editor is
  built without the lint gutter, fold gutter and
  whitespace highlighting, and line wrapping is forced
  off regardless of the setting. The split pane follows
  the same mode.
- Editing essentials stay: line numbers, history, search,
  the keymaps including Save and the VS Code pack, the
  theme, and syntax highlighting (CodeMirror/Lezer only
  paints the visible range). Draft save and autosave are
  unchanged - data safety is not a performance feature.
- The mode is per file: switching back to a small tab
  restores full features, and a small file edited past
  the threshold mid-session stops diagnostics, LSP and
  infill at once via runtime length guards. A chip in
  the status bar - "Large file mode: checks, LSP +
  autocomplete off" - shows whenever the current file
  is in the mode.
- Honest limit: extremely large files are still bounded
  by WebView memory; see KNOWN_ISSUES.md.

## 3.27.0 — Nov 23, 2026 — In-app update check (Android)

- The Android app now checks for its own updates. A
  sideloaded app gets no store updates, so once a day,
  and whenever you press the check button in Settings,
  it reads the small android-latest.json manifest on
  the downloads host and compares version codes with
  the installed build.
- A newer build raises a banner in the app: Download
  opens the new APK in your browser (install it over
  this build to update), Later snoozes that one
  version, Dismiss closes the banner. The app itself
  never downloads or installs anything.
- Every failure is silent on the automatic check and
  plainly spoken on a manual one ("You are up to
  date", "Update available", or "Could not reach the
  update server"). The desktop train is unchanged: it
  keeps its own update check and never shows APK
  notices. This release closes Mobile Cycle 1 (M1
  viewport gate, M3 symbol row, M5 update check).

## 3.26.0 — Nov 18, 2026 — Desktop pairing

- A phone can now pair with a desktop as its supervisor:
  the desktop's Pair panel gains an "Allow phone pairing"
  switch (off by default) and shows a one-time pairing
  code; the phone enters the code once and holds a
  pairing token in its secure store. The desktop stores
  only the token's hash.
- In pair mode, Tools then Desktop supervision lists the
  desktop's tasks with their live state, a task detail
  with the changes a run made (with diffs), and the
  approvals waiting on the desktop. Approving there
  records the decision on the desktop, and the desktop
  does the work; the phone never runs anything itself.
- Follow-ups: the phone can leave a note on a task. It
  lands on the task record, shows in the desktop's Tasks
  panel, and if that task's run is live, the run reads
  it at its next step.
- The pairing screens say plainly what protects the
  connection in each case (the desktop's HTTPS
  certificate, a Tailscale address, or a trusted home
  network). Nothing leaves the two devices: no account,
  no cloud relay. Unpairing on either side revokes at
  once.

## 3.25.0 — Nov 18, 2026 — On-device supervision

- Agent runs on the phone are now supervised: the run
  writes its task record as it goes (created at start,
  updated at step boundaries and approval waits) and
  saves a resumable context beside it on the checkpoint
  rails.
- A run the app loses (closed, or Android stops it) is
  shown in the Tasks panel as Interrupted with its last
  update time, and offers Resume: a new segment briefed
  from the record's summary, never a replay, counting
  against the same per-task step budget. A missing or
  damaged context is refused by name.
- When a run waits for an approval while the app is in
  the background, a notification names the task and the
  waiting approval (no commands, no file contents);
  tapping it opens the app at the pending approval,
  decided by the same in-app buttons as always.
- A foreground service runs while a run is active, and
  the copy says plainly that no run is promised to
  survive the app being killed: resume is the answer.
  Desktop runs are unchanged.

## 3.24.0 — Nov 18, 2026 — Portable task format

- One record format for agent work on both platforms:
  ghostide.task, defined in docs/TASK_FORMAT.md and
  validated strictly and identically by the desktop and
  phone servers. Every agent or plan run now leaves a
  task record beside its run record, written by the same
  code from the same run.
- Records carry the goal, the status, the step budget in
  force, the approvals summary, the step summary and the
  checkpoint link. A record written by a newer format
  version is refused by name, never mangled.
- Export is the record itself, one JSON file. Importing
  on the other platform changes only the id, and keeps
  the mapping in the record's provenance.
- A Tasks panel (Tools, Task records) lists, views,
  exports and imports the workspace's records, and says
  plainly that a record is data: resuming a run from a
  record arrives with supervision (M2).

## 3.23.0 — Nov 18, 2026 — Voice-to-prompt

- The chat composer's mic now dictates into the prompt
  box itself: words appear while you speak, and the
  finished transcript lands as ordinary text you edit
  and send yourself. Voice never sends a message, runs
  the agent, or acts as a command in the composer.
- A status line under the composer says which
  recognition is in use: the on-device recogniser
  (Android 12 and up, where the phone offers one), or
  the system speech service, which may use the network.
  It also names every way a session can end, including
  microphone permission off, with the Settings path to
  grant it.
- Cleanup is light: whitespace tidied, a missing space
  after a full stop restored. Words are never
  rewritten.
- The editor's dictation button keeps the older
  behaviour, spoken commands included.

## 3.22.0 — Nov 18, 2026 — Phone model guards

- The phone's model store now reads the device it is on:
  real RAM and free storage on the store and download
  screens, a fit mark per model, and a recommended model
  that is the largest one fitting this phone's RAM. The
  first-run default follows it (the 1.5B on a 4 GB phone,
  the 3B on 6 GB and up), never the 7B; an install that
  already has a model keeps it.
- The 7B stays in the store with a plain caution: "Large
  for a phone: expect heat and fast battery drain."
- Before a model download starts, and before the 7B
  loads, a hot phone or a low, unplugged battery draws a
  warning with a go-ahead choice. Nothing is blocked.
- Agent runs on the phone default to 25 steps instead
  of 50; a budget picked in Chat options wins on both
  platforms. The web model store panel on the phone now
  points at the native store instead of showing an error.

## 3.21.0 — Nov 18, 2026 — Git phone pack

- GitHub tokens now live in the Android Keystore: encrypted,
  never readable back by the app, never written to a repo
  config, a remote URL, or a log. An older plaintext-stored
  token migrates into the vault on first run.
- Clone is shallow by default (depth 1, single branch) on
  desktop and phone, with a Full clone option.
- Merge conflicts on the phone resolve one card at a time
  (ours, base, theirs, your pick per block). The phone also
  gained the conflict endpoints it was missing entirely.

## 3.20.0 — Nov 17, 2026 — In-app update check

- The Android app checks for its own updates at most once a
  day against a manifest on the downloads host and shows a
  quiet banner when a newer build exists. Download opens in
  the browser; nothing installs itself.

## 3.19.0 — Nov 17, 2026 — Symbol row

- A slim, configurable symbol row at phone widths: brackets,
  quotes, operators, Tab, Undo, and cursor keys, inserting
  exactly the way typing does. Touch targets across the
  phone UI raised to 40px.

## 3.18.0 — Nov 17, 2026 — Phone layout gate

- A viewport-matrix gate now proves the layout at seven
  screen sizes before any build ships, and the phone layout
  was hardened against everything it found (panel overflow,
  stacked panels, clipped rows).

## 3.17.0 — Nov 17, 2026 — Git depth

- Stage individual hunks instead of whole files, with a
  stale-selection guard, and a three-pane merge conflict
  editor (base, ours, theirs, editable result).

## 3.16.0 — Nov 17, 2026 — Model store

- All four Qwen2.5-Coder sizes plus the embedding model as
  cards with machine-fit marks from real RAM, pause and
  resume downloads, and custom GGUF import.

## 3.15.0 — Nov 17, 2026 — Neural code search

- An on-device embeddings index (nomic-embed-text) powers
  semantic search across the workspace, with the lexical
  search kept and labelled as what it is.

## 3.14.0 — Nov 17, 2026 — MCP polish

- Per-tool policy for MCP servers, annotations passed
  through, header auth fixed end to end, and OAuth 2.0 with
  PKCE for remote servers.

## 3.13.0 — Nov 17, 2026 — Agent trust layer

- The agent writes a plan file you can edit before it acts,
  checkpoints every run, and offers a post-run review with
  per-file and per-hunk undo.

## 3.12.0 — Nov 17, 2026 — Language servers

- LSP for Python and TypeScript: diagnostics, hover,
  go-to-definition, and completion inside the editor.

## 3.11.0 — Nov 17, 2026 — Portable mode and auto-update

- Portable mode keeps all app data beside the executable.
  Desktop auto-update checks a signed-off manifest, verifies
  SHA-256 and size, applies on restart, and rolls back on
  an unconfirmed boot. Workspaces gained trust enforcement
  and AGENTS.md support.
