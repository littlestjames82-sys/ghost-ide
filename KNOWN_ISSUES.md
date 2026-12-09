# Known issues and honest limits

GhostIDE is a small, local, single-user tool. These are the limits
we know about, stated plainly - most are trade-offs, not surprises.

## Startup crash budget (Roadmap G40, audited at v1.48.0)
- Budget: zero known startup crashers. Status: met.
  The two historical startup killers (a const used in
  its temporal dead zone during editor construction,
  v1.5.0/v1.6.0, and the missing WebView dialog bridge)
  are fixed, and every build now passes an execution
  gate that runs the real bundle in a DOM stub and
  requires it to get past editor construction before
  the APK ships. An in-page error banner also surfaces
  any boot failure instead of a silent dead screen.
- Cold start: the bundle parses and reaches editor
  construction in about 0.42 s in the harness, and the
  desktop server answers health in about 0.19 s. The
  remaining on-device WebView cost is the phone's own.
- Bundle diet (v3.34.0): the web bundle is code-split
  ES modules. Boot loads the entry plus the shared
  CodeMirror chunks - 1,864,087 bytes of JS, down from
  the 2,223,157-byte single file at v3.33 (total JS
  also shrank, to 2,117,140 bytes). The Markdown, SQL,
  Rust and Go grammars (253,053 bytes together) are
  separate chunks that load on demand the first time a
  file of that language is opened; JavaScript,
  TypeScript, Python, HTML, CSS and JSON stay in the
  boot set. If a grammar chunk fails to load, the file
  still opens unhighlighted, the status line says so,
  and the next open retries. The panels inside the
  main bundle (SQLite studio, API client, asset tools,
  supervision, eco) are functions in one module and
  cannot be split without rewriting them as separate
  modules; they cost parse time at boot but no network
  or server work until opened.

## Model strength
- The phone models (1.5B / 3B) are small. They write good small
  functions and decent autocomplete; multi-step reasoning is where
  they run out of road. The desktop 7B is the reference experience.
- Answers can be wrong with confidence. There is no cloud model
  checking the work. Run panel + your eyes are the safety net.

## Editor
- Split view exists (Phase 6): the split pane is a plain editor;
  autocomplete stays in the main pane.
- Large files (v3.28.0): a file at or over 200,000 characters
  opens in Large File Mode. Syntax checks, LSP and autocomplete
  are off for that file, the lint/fold/whitespace gutters are
  not built, and line wrapping is forced off; a chip in the
  status bar says the mode is on. Editing, search, save, draft
  save and autosave stay fully on, and syntax highlighting
  stays (it only paints the visible range). A file edited past
  the threshold mid-session stops the expensive paths at once.
- Mega files (v3.31.0): a file at or over 2,000,000 bytes
  never loads into the editor at all. It opens in the
  read-only Mega File Viewer, which pages through the file
  in 128 KiB chunks served by /api/file/chunk (both
  servers; byte ranges, UTF-8 boundary-safe, binary files
  refused honestly). Only the current chunk is in memory;
  ranges are labelled by byte offset, and find searches
  the loaded chunk only. The honest limits that remain:
  editing is still capped - a mega file cannot be edited
  in the app, only viewed - and a single chunk is bounded
  at 128 KiB, so a file with enormous single lines pages
  by bytes, not by lines.
- Formatting: Format Document and format on save shell out to
  black/ruff/prettier on the desktop when one is installed. Since
  3.33 a built-in formatter in the web bundle covers JSON (parse +
  pretty-print), JavaScript/CSS/HTML (a conservative structure
  re-indent that never touches string/template/comment contents
  and refuses files it cannot tokenize confidently) and Python
  (basic cleanup only: trailing whitespace, leading tabs to
  spaces, blank-line folding - no re-indentation), so formatting
  works on Android too, and the status line names which formatter
  actually ran. The built-in is a re-indenter, not prettier: it
  does not rewrap lines, split or join lines, or sort anything,
  and embedded JS/CSS inside an HTML file is left as-is.
- Themes and fonts (v3.45.0): Settings can import a VS Code
  theme from a local .json file (file picker only; nothing is
  fetched, and imported themes are stored locally in the app's
  settings, never uploaded). The conversion is a subset by
  design: colors{} land only on the app's thirteen CSS
  variables where a clear counterpart exists, and tokenColors
  scopes map to the editor's token keys through a prefix
  table (keyword/string/number/comment/function/type/tag/
  attribute and friends). Everything else - most of VS Code's
  hundreds of color keys, scopes like markup.* beyond
  heading/bold/italic/underline/raw, bare `emphasis` - is
  skipped, and the settings line counts the skips. Where two
  imported entries set the same token, the later one wins
  (VS Code itself resolves by specificity; order is the
  documented approximation here). A theme with no tokenColors
  keeps the built-in Ghost syntax colors while its UI colors
  apply. The contrast guard measures an imported theme's
  editor foreground/background with the WCAG formula and
  badges anything under 4.5:1 as "low contrast" in the theme
  list; it never adjusts the theme's colors - a murky theme
  is the user's choice, labelled. Bundled fonts are latin
  subsets (JetBrains Mono and Fira Code as variable woff2,
  Atkinson Hyperlegible 400/700; SIL OFL 1.1, licenses in
  web/fonts/), so glyphs outside latin fall back to the
  system stack behind them. The prose font pick restyles
  the docs/markdown preview only; chat keeps its own font
  setting.
- Plugin gallery (v3.46.0): Tools → Plugins now opens with
  a gallery of the plugins bundled with the app (today:
  Word Count Pro and JSON Toolbox, the samples that ship
  in plugin-samples/). Entries are built by parsing the
  bundled plugins' real manifests, and each Install asks
  first, listing the commands the manifest declares and
  the GhostIDE API capabilities the plugin's own code
  actually uses (derived by scanning plugin.js for its
  ghost.* calls), plus the trust lines below. The gallery
  is bundled and offline in this build - nothing is
  fetched from anywhere; remote gallery sources are a
  future item, not a hidden feature. The trust model is
  the plugin system's own, unchanged: a plugin runs in a
  sandboxed iframe (opaque origin, no access to the IDE
  page) and can act only through the ghost API (workspace
  files, the open file, the local model, its own panel);
  file writes go through the normal save path. It is NOT
  a network sandbox - a plugin could still load remote
  content - so only install plugins you trust. Two failure
  behaviours changed for the better: a plugin whose
  manifest is malformed is now listed as failed with the
  real reason instead of being skipped in silence, and a
  plugin that throws while loading is shown the error,
  parked disabled, and registers no commands; the IDE and
  other plugins are unaffected either way. Hand-copied
  plugins in plugins/<name>/ keep working exactly as
  before and are managed in the same panel.
- Dev utilities (v3.47.0): Tools → Dev utilities is a
  panel of five offline tools - a regex tester, a JWT
  decoder, base64 / URL encode-decode, color conversion
  with a WCAG contrast checker, and a JSON → types
  generator (TypeScript interfaces + Python
  dataclasses). The honest limits: the JWT tool decodes
  only - it never verifies the signature, and the panel
  says so in those words; the regex tester caps test
  text at 100,000 characters and stops at 1,000
  matches, and it flags nested-quantifier patterns as
  a backtracking risk, but a pathological pattern can
  still stall the tab on bounded input because JS
  regex evaluation is synchronous - keep test text
  small on flagged patterns. The contrast checker
  treats colors as opaque (alpha is ignored). The
  types generator's naming is deterministic (Root,
  PascalCase property names, singularized array
  element names) and documented in the @@DEVUTILS@@
  block; exotic JSON shapes (deeply mixed unions)
  degrade to union types or unknown/Any rather than
  failing. Nothing in the pack makes a network call,
  and tool inputs live only in the open panel.

## Context
- Project slices come from GhostSlice estimates (calibrated, not an
  exact tokenizer count). The meter is honest about being an
  estimate; the ctx hard stop uses the same number.
- Slices cover text files up to 512 KB each; binaries and dotfiles
  are skipped.

## Sync and LAN
- LAN sync is conflict-safe since v3.32: every sync is planned
  first from SHA-256 hashes on both sides (new /api/sync/hashes
  on both servers). Files changed on only one side copy over;
  identical files skip; a file that changed on BOTH sides since
  the last sync is a conflict and is never overwritten - you
  choose per file (keep mine / keep theirs / keep both, theirs
  preserved as a <name>.conflict-<date> copy). Writes are
  guarded against the plan, so a file that changes between the
  plan and the execution is held back, not clobbered. The
  agreed hashes are kept by the initiating device (browser
  local storage / app preferences), never as a workspace file.
  What remains: there is still no three-way TEXT merge -
  conflicts are resolved by choosing a side or keeping both,
  not by merging hunks (a merge editor is a separate future
  item), and sync never deletes: a file removed on one side
  stays on the other until you remove it there too.
- LAN guests authenticate with the pairing code: tokens
  expire after 12 hours, viewers are read-only (writes are
  refused), and host-only controls stay on loopback
  (audited again in the v2.51 campaign round). The static
  app shell itself is served without a token, so treat the
  IDE's *data* as gated, not its existence; trusted
  networks only, and LAN serving is off by default.

## Agent checkpoints (v3.52.0)
- Before every agent run and plan run the server snapshots the
  whole workspace tree into the app-data area
  (checkpoints/<workspace-key>/ beside the app's other data,
  never inside the workspace, so the store never appears in
  the file tree, the LAN-sync file set, or a project backup).
  A checkpoint is a manifest (path, size, SHA-256 per file)
  plus a byte copy of every file. Restoring one - from
  Tools -> Tree checkpoints, or from the run's record in the
  Checkpoints panel - reverts changed files, DELETES files
  created after the checkpoint, and brings back deleted
  files; the confirm states the counts before anything is
  touched, the stored bytes are hash-verified first, and a
  "pre-restore" safety checkpoint of the current state is
  taken before the apply, so a restore is itself undoable
  (a failed apply rolls back from it).
- Exclusions: .git internals (the working tree is
  snapshotted, not the repository), the app's own
  in-workspace state (.ghostide, .ghostide-history), and
  the junk dirs (node_modules, __pycache__, .venv, venv,
  dist, build). Symlinks are never followed. Binary and
  large files are included like any other.
- Limits, honestly: retention keeps the newest 10
  checkpoints plus everything from the last 48 hours,
  whichever is more generous, and older ones are pruned
  automatically. A workspace whose snapshot would exceed
  200 MB is skipped - the run proceeds, the chat shows
  "checkpoint skipped: workspace too large", and the skip
  is recorded on the run record. A checkpoint is taken
  when the run STARTS; edits you make by hand while a
  run is in flight are part of the tree a later restore
  would revert, so restoring is a deliberate act, not a
  per-run undo (the D2 per-file run checkpoints remain
  the fine-grained undo). Checkpoints are local-workspace
  only: the routes refuse while an SSH remote workspace
  is open, where agent runs already refuse.

## Vision (v3.48.0)
- Desktop vision is real; phone vision is not in this build,
  and the app says so instead of pretending. The desktop
  llama-server (pinned b11429) ships llama.cpp's multimodal
  (mtmd) library: with the store's Qwen2.5-VL-3B model and
  its mmproj projector installed and active, llama-server
  starts with --mmproj and chat image attachments reach the
  model as image parts.
- The phone's llama.cpp (pinned b11382) was built without
  its multimodal library: there is no libmtmd in the APK
  and the JNI bridge (ghost_llama.cpp) exposes only text
  generation, so no model the phone can load can be fed an
  image. The exact remediation: rebuild the pinned
  llama.cpp Android tree with the mtmd library
  (tools/mtmd -> libmtmd.so), extend ghost_llama.cpp with
  the mtmd calls (mtmd_init_from_file, bitmap loading,
  mtmd_tokenize / eval chunks) behind a nativeGenerateVision
  JNI entry, add a vision load path in LlamaBrain, ship
  libmtmd.so with the other native libraries, and route
  image parts through it in IdeServer's chat handler.
  Until then the phone implements everything up to that
  boundary: the attach UI and preprocessing, the message
  format, a store descriptor for the vision model (not a
  download - the phone store does not offer ~2.6 GB it
  cannot use), and a chat endpoint that refuses image
  parts in-stream with the reason stated.
- The vision store entry is NOT pin-verified. Its download
  URLs follow the official Qwen Hugging Face repo pattern
  the existing catalog uses, but they were not confirmed
  live from the build sandbox (Hugging Face was
  unreachable through it), and its sizes (about 1.93 GB
  model + 0.67 GB projector) are estimates until a download
  lands. Like imported models, its SHA-256 checksums are
  recorded at download time rather than pinned in advance;
  the store card says all of this.
- Attached images are stored with the chat session as
  downscaled copies (max 1024 px long edge, max 256 KB
  JPEG each, max 3 per message; history itself is capped
  at 60 entries and persistence is best-effort - a session
  whose image data exceeds the browser storage quota keeps
  working, it just may not all survive a restart). An
  image's context cost is estimated at ceil(w/28) x
  ceil(h/28) patch tokens (Qwen2.5-VL accounting); it is
  an estimate, used only for fitting.
- No real VL inference has been run under GhostIDE yet:
  the payload format is proven against a fake inference
  endpoint, and the first real desktop vision session is
  still owed by reality (it needs the ~2.6 GB download).

## Release wizard (v3.49.0)
- The wizard detects version sources only at the
  project root, and only the kinds it knows
  (package.json, VERSION.json, VERSION/version.txt,
  pyproject.toml, Cargo.toml, pubspec.yaml,
  build.gradle/.kts). A version declared anywhere
  else (a source file constant, a CI config) is not
  seen and not bumped - the detect screen lists
  exactly what was found, so the gap is visible.
- pyproject.toml / Cargo.toml detection takes the
  first bare `version = "..."` line; a project whose
  first such line is a dependency pin would be
  misread - the plan screen shows the exact
  before -> after per file before anything is
  applied, and the batch is all-or-nothing.
- The wizard does not commit. The tag marks HEAD;
  when the version/changelog edits are uncommitted
  the tag step says so, because a tag on HEAD does
  not contain uncommitted work.
- The wizard never pushes or publishes, by design:
  it ends at a local annotated tag and shows the
  push commands for the user to run.

## Ship check (v3.50.0)
- The audit is a checklist of counts (pass / warn /
  fail / not checked), never a percentage or a
  letter grade - the numbers it cannot back stay
  "not checked" instead of being averaged away.
- Tests: the verdict is the test runner's own
  recorded result (ghostide.lastTests). A run from
  an earlier session reads WARN ("not run this
  session") even when it passed; the panel's
  Run-tests-now goes through /api/tests/run for a
  current verdict.
- Secrets scan: reuses the G26 pre-commit rules
  over text files read through /api/file, capped
  at 400 files of 256 KB, binary extensions and
  node_modules skipped - the skipped count rides
  the verdict, so a capped scan never poses as
  complete. Findings are file + line + kind only:
  the matched text is never shown or copied.
- Unpushed commits: judged from /api/git/status
  (ahead count against the tracked upstream). No
  remote configured reads NOT CHECKED, by design;
  a branch with a remote but no upstream set
  reports 0 ahead, which the evidence line words
  as "per git status".
- README asks for more than 200 bytes at the root
  (LICENSE presence is name-only); the changelog
  item reuses the wizard's conventions, so a
  changelog shape neither tool can read reads
  WARN, not a guessed verdict.

## Phone build
- Phone UX (v3.30.0): the editor reacts to the soft
  keyboard through visualViewport - when the keyboard
  opens at phone widths, the cursor (or the focused
  chat composer) is scrolled back into view, and a
  bottom scroll margin keeps the cursor line off the
  keyboard edge. Short viewports (landscape phones)
  get compact chrome, split panes keep minimum sizes,
  and the banner / status-bar / split-head buttons
  meet the 40px touch minimum like the rest of the
  phone chrome. These are WebView-level behaviours
  proven by harness pins, not on a physical phone yet.
- External keyboard + mouse (v3.43.0): a hardware
  keyboard gets the full shortcut map (the Shortcuts
  panel renders from the same KEYMAP table the key
  dispatcher consumes, so the list cannot drift),
  Tab indents in both editor panes and never walks
  focus out while editing (F6 moves focus instead),
  and right-click opens real context menus (tree,
  tabs, editor). Once a hardware keyboard has been
  used, the soft-keyboard viewport assist ignores
  window resizes (DeX, split-screen). All of this is
  proven by harness drives of the decision layer and
  wiring pins - no Bluetooth keyboard, mouse or DeX
  dock has been near the sandbox, so the first real
  hardware session is still owed by reality. Editor
  Paste in the right-click menu depends on WebView
  clipboard permission; when it is refused the menu
  item quietly does nothing and Ctrl+V still works.
- Wide layouts (v3.44.0): at 1100px and up the file
  tree, editor and chat form a tri-pane layout - each
  side pane collapses (its width returns to the
  editor), widths and collapse state are remembered
  per orientation, the pane resizers work from the
  keyboard as well as by drag, and chat can float as
  an overlay instead of docking. Below 1100px the
  layout is exactly what it was before this build.
  Foldable hinges: the layout uses the CSS viewport
  segments API when the browser reports two
  horizontal segments (the tree/editor seam is then
  pinned to the segment boundary). This WebView does
  not report segments, so on current hardware the
  panes simply flex across the fold - nothing detects
  or dodges a hinge it cannot see. All of it is
  proven by harness drives and CSS pins, not on a
  physical tablet or foldable yet.
- Updates (v3.29.0): the update banner downloads the new APK
  inside the app and verifies its size and SHA-256 against the
  update manifest before offering Install; a mismatch discards
  the file and no install is offered. Installing needs the
  REQUEST_INSTALL_PACKAGES permission (the app's 8th) and
  Android's per-app "install unknown apps" setting - when that
  setting is off, the flow opens its settings screen and the
  verified download waits for you to come back and tap Install
  again. The browser hand-off remains as a fallback.
- Platform pass (v3.35.0): the launcher icon is now an
  adaptive icon - the ghost glyph on the icons' dark
  background, plus a monochrome layer Android 13+ tints
  with the wallpaper palette for themed icons (the legacy
  PNG icons are unchanged for older launchers). The app
  draws edge-to-edge: native screens pad for the system
  bars, and the IDE page takes the status-bar inset
  through CSS safe-area. Back uses Android's predictive
  back on Android 13+ (the framework's own dispatcher,
  no AndroidX): in-app steps still happen first - help,
  then page history - and the app exits only at the root;
  older Android keeps the classic back path. What is NOT
  proven: themed-icon tinting, the predictive-back
  animation, and inset rendering are shell behaviours
  pinned by harness + compiled-resource checks, not yet
  eyeballed on a physical phone.
- JavaScript run (v3.36.0): .js/.mjs files run on the
  phone on the bundled QuickJS-NG 0.18.0 interpreter -
  a separate child process (no IDE bridge, no page
  context), workspace as cwd, stdin closed, 20 s
  timeout, output capped like the Python run. The run
  pane names the engine that ran (built-in on the
  phone, node on the desktop). Real limits: it is not
  Node - no require, no npm modules, no fs/path/Buffer
  or process APIs, no setTimeout; the system surface
  is the qjs std/os globals (exposed via --std), ES
  modules with relative imports work, and the engine
  has no network APIs at all. Scripts get the os
  module's file access as the app user - the same
  exposure the Python run has always had.
- Home-screen shortcuts + widget (v3.37.0): long-press
  the launcher icon for a static New file shortcut plus
  up to four dynamic shortcuts for the most recent
  projects (published from the web layer's own
  recent-workspaces list; dynamic shortcuts need
  Android 8.0 / API 25+, so they never appear on the
  oldest supported phones). The widget shows the most
  recent project, when it was last opened, and the
  on-device model status from the model store's own
  records. Real limits: the phone's own workspace is
  fixed, so a shortcut naming a workspace the on-device
  server cannot switch to (for example one remembered
  from a paired desktop session) opens the usual home
  with a note in the chat and is taken off the shortcut
  list; the widget's project line is only as fresh as
  the last time the app reported its state (it refreshes
  on boot, on every workspace switch and on the widget
  framework's 30-minute period - there is no background
  service watching for changes).
- Background completion alerts (v3.38.0): when an
  agent, plan or fix-my-tests run finishes while the
  app is in the background, a notification names the
  run and its outcome (never code or chat text) and
  tapping it opens the finished run's chat; model
  download notifications tap through to the models
  panel. Real limits: alerts follow the completion
  ping's rules - the shared notify switch must be on
  and the run must have lasted at least 20 seconds,
  so short runs never alert; nothing posts while the
  app is on screen or when Android notifications are
  off for GhostIDE (the Settings background-alerts
  row reports that state and opens the system
  settings; the alert path never asks for the
  permission itself); if Android killed the app
  during a run, the run stopped with it and there is
  nothing to alert about - the saved task record is
  the resume path, as before. Delivery, grouping and
  tap routing are pinned by harness + JVM decision
  tests, not yet exercised on a physical phone.
- Mid-chat model switching (v3.39.0): the chat
  header's picker switches between the installed
  local models without losing the conversation - the
  history, project context, open files and the saved
  session record carry over, and a divider in the
  chat names each switch. Real limits: a switch is
  refused while an agent run or a streaming reply is
  active (never swapped under a run); sending is
  locked only for the swap itself, which on the
  phone means a full unload + load of the model, so
  it takes as long as a model load takes; sends are
  fitted to the active model's served context window
  (4096 tokens on the phone, 8192 on desktop) - the
  turns setting applies first, then the oldest
  messages are left out of a send that cannot fit,
  which the context meter says out loud (the full
  conversation is always kept; only what is sent is
  fitted), and a switch to a smaller window notes
  the trim on its divider; a llama-server started
  outside GhostIDE (desktop) owns its model and
  cannot be swapped from here. On the phone the app
  menu's Models screen still switches the old way
  (it reloads the IDE page; the conversation
  restores from its saved record).
- Crash catcher (v3.41.0): if the app's own Java code
  crashes (in the main activity, the IDE server threads
  or the download service), the exception is written to
  a report in the app's private storage, and the next
  launch opens on a crash screen showing what happened
  - app and Android version, device, the full stack
  trace - with Share, Copy and Dismiss. The report is
  claimed when the screen shows it, so the same report
  can never appear twice or loop. Nothing is sent
  anywhere automatically: the report leaves the phone
  only if you share or copy it yourself (it can
  contain file paths from your workspace, which is
  exactly why sharing is your tap, not the app's).
  Real limits: this catches Java exceptions only - a
  native fault that kills the process without one (a
  segfault inside a bundled library such as llama.cpp)
  leaves nothing for a Java handler to write, and the
  OS killing the app under memory pressure is not a
  crash and leaves no report either. The handler and
  screen are proven by JVM tests and harness pins;
  a real crash has not yet been driven on a phone.
- Dependency health (v3.42.0): the Tools panel scans the
  workspace root's package.json, requirements.txt, Pipfile
  and pyproject.toml against a small bundled snapshot
  (web/dep-snapshot.json, dated 2026-12-08, 27 entries) of
  well-known compromised, sabotaged, yanked and
  critical-vulnerability versions. It is fully offline and
  report-only - it never edits a manifest. Real limits,
  stated in the panel itself: the snapshot is a curated
  starter set, not a live feed, so a dependency with no
  entry has NOT been checked against current data and the
  panel says exactly that - it never calls a dependency
  problem-free or current. A ranged constraint (^, ~, >=)
  is checked at the lowest version it allows, and an
  upper-bound-only constraint (<x) at its bound; whether
  the version actually installed in node_modules or a
  virtualenv is in a listed range is not checked (the scan
  reads manifests, not installed trees, and there may be
  no installed tree on the phone). The pyproject reader
  is deliberately small: the PEP 621 [project] dependencies
  array and the poetry dependency tables only.
- arm64-v8a only. Older 32-bit phones cannot load the engine.
- The 3B model wants a phone with ~6 GB RAM or more; on smaller
  phones it may load slowly or be killed by the OS under pressure.
- Android may throttle long generations when the phone gets hot;
  that is the OS protecting the hardware, not a crash.
- SSH remote workspaces (v3.51.0): browsing, opening, editing
  and saving work; run, git, the agent, search and language
  features are local-only and refuse with a plain message
  while a remote workspace is open. Saves are direct SFTP
  writes (upload to a temp name, then rename over the
  target) with NO locking - if the same file is edited in
  two places, last writer wins, and the LAN-sync conflict
  guards do not apply to remote files. On servers that
  refuse rename-over-existing, the fallback removes the
  target before renaming, which has one brief non-atomic
  window. Listings cap at 4,000 entries (dotfiles are not
  listed). Remote mtimes come from `ls -l` text and are
  approximations (a HH:MM stamp carries no year) - the
  watch feed may misjudge a remote file's age. The chunk
  (mega-file) viewer downloads the remote file into the
  session cache, one file at a time, capped at 64 MiB.
  A password-auth master connection persists for up to
  30 minutes of inactivity (OpenSSH ControlPersist); the
  password itself is never stored, but the live master
  socket is a credential equivalent while it lasts -
  Disconnect ends it immediately. If the app process dies
  with a session up, the master exits on its own when the
  persist window lapses.

## Structural (AST) search (v3.53.0)
- The find panel's AST mode parses the pattern and the code
  with the Lezer grammars the editor ships (@lezer/javascript,
  @lezer/python) and matches parse trees. It ships for
  JavaScript/TypeScript and Python only. Other languages
  (Rust, Go, Markdown, SQL, HTML, CSS, JSON, ...) have
  highlighting grammars whose node vocabularies were not
  audited for matching; their files are reported as
  "structural search not available for X yet" and skipped -
  the text search never silently serves them.
- Python has no $ identifiers, so Python patterns are
  rewritten before parsing ($NAME -> __ghostMeta_NAME,
  $$$ -> __ghostMetaSeq) and then parsed by the real Python
  grammar. Code that literally names a variable
  __ghostMeta_X would collide with a metavariable; the
  prefix was chosen to make that vanishingly unlikely.
- Leaf nodes compare by exact source text: 'a' and "a" are
  different leaves, and 1 does not match 1.0. Structural
  punctuation (parentheses, braces, brackets, commas,
  semicolons) is implied by the tree and not matched;
  keywords and operators are matched.
- Comments are not part of the matched tree: a pattern
  cannot look for a comment, and a comment sitting inside
  an otherwise matching region does not block the match.
- .tsx files are parsed with the ts dialect, mirroring the
  editor's own langFor choice; JSX regions in a .tsx file
  parse as error nodes and simply never match (the rest of
  the file still searches). A file with syntax errors is
  searched the same way - error regions hold no matchable
  structure.
- Project scope caps: 300 files searched, 512 KB per file,
  dot paths and the established junk dirs skipped; the
  summary line states when a cap was hit. There is no
  structural replace yet; matches carry their $NAME
  bindings, which is the seam a replace would build on.

## Code health scan (v3.54.0)
- Tools -> Code health measures the current project and
  reports counts and lists only; there is no combined
  verdict. Long functions, deep nesting, many parameters
  and decision points come from the Lezer parse trees
  (JavaScript/TypeScript and Python only - the same
  audited grammars as the AST search). Other languages
  are counted as not parsed, by type; their files still
  take part in the two text methods (duplicated blocks,
  marker census).
- Metric definitions are printed in the panel next to
  the numbers. Nesting counts control structures around
  the deepest statement (a try counts once - its catch
  body sits inside the try's level); a nested function
  is measured on its own. Decision points in a default
  parameter value count toward the function that owns
  the parameter list.
- Duplication is a normalized-text method: lines are
  trimmed and whitespace-collapsed, blank, comment-only
  (single-line // or #) and brace-only lines are
  dropped, and runs of 8+ identical normalized lines in
  2+ places are reported. Block comments are not
  stripped, so two blocks differing only inside a block
  comment will not group. Windows occurring more than
  100 times are not reported, groups are capped at 50,
  and files past the 8 MB total input budget are left
  out of the duplication scan (stated in the panel).
- Dead files are deliberately not reported: dynamic
  imports, computed requires, bundler/tsconfig path
  aliases, Python package re-exports and files loaded
  by name (entry points, tests, templates) would all
  read as dead, and a wrong accusation is worse than
  none.
- Caps: 300 files, 512 KB per file (stated in the
  summary when hit). The scan refuses on SSH
  workspaces, like the other search entry points.

## Scheduled backups (v3.55.0)
- Schedules run only while the scheduler can: on
  desktop, while GhostIDE is open (a daemon thread in
  the server); on the phone, from an Android alarm
  that does not survive a reboot or a force-stop -
  this build takes no BOOT_COMPLETED permission, so
  after a reboot the alarm is re-armed when GhostIDE
  is next opened. A slot that passed meanwhile is
  marked missed in the backup panel and offered as
  Run now; it is never run late and never back-dated.
- Scheduled backups inherit the manual backup's
  limits: the whole workspace is zipped, so a
  workspace over the 50 MB backup cap cannot be
  backed up, manually or on a schedule (the failure
  is recorded in the schedule history with its
  reason). The backups land in the workspace's own
  backups/ folder, like manual ones - moving them
  somewhere safe is still the user's job.
- The schedule passphrase is stored so unattended
  runs can encrypt: in the Android Keystore token
  store on the phone, wrapped in GhostIDE's app-data
  folder on desktop. Anyone who can read the app's
  private storage AND its key material can recover
  it - the same trust boundary as the git token
  store. Restoring asks for the passphrase as usual;
  a forgotten schedule passphrase means scheduled
  backups cannot be restored (manual backups are
  unaffected - their passphrases are never saved).
  The token store trims values, so the passphrase is
  stored and used in its trimmed form.
- Retention prunes scheduled backups only
  (ghostide-backup-sched-* names), after successful
  runs, and never below one. A scheduled backup
  renamed by hand stops matching the pattern: it
  will list as a manual backup and never be pruned.
- The phone's on-charge option defers a run when
  the phone is not charging: the slot is recorded
  as deferred (shown as missed, with the reason)
  rather than retried later that day.
- Slot times are local wall-clock; a slot inside a
  DST spring-forward gap fires at the next tick
  after the gap on desktop and is delivered late by
  Android on the phone - in both cases the backup
  is stamped with the actual time it was made.

## Coding streaks + session digest (v3.56.0)
- Activity is recorded by the web layer into its
  own local store, so it follows the browser /
  WebView profile, not the person: using GhostIDE
  from a different browser or a fresh WebView
  profile starts a new, empty history. It is never
  synced between phone and desktop.
- Only what the web layer observes is recorded:
  saves (including autosaves), file runs, test
  runs, agent/plan runs, git commits made from the
  git panel, tree checkpoints, and manual backups
  created from the backup panel. Work done outside
  those paths - terminal git commits, edits in
  another editor, scheduled backups firing on the
  server - leaves no activity record, by design:
  the log never claims what it did not see.
- Active time is an estimate by construction:
  gaps between recorded actions are summed with
  each gap capped at 10 minutes. Reading, thinking
  and work in other apps are invisible to it.
- Raw events are kept 14 days, then folded into
  per-day count rollups; digests for sessions older
  than the raw window no longer exist (their days
  still count toward streaks and the heatmap).
- A "session" is one app launch. The previous
  session's digest is built at the next launch from
  that launch's recorded events; if the app was
  never reopened, no digest is generated.

## Visual merge-conflict editor (v3.57.0)
- The resolver's panes and blocks come from two sources and the panel says which: git stages (the index's base/ours/theirs, read by /api/git/conflict) with blocks parsed from the working file's markers, or - when no stages exist - the markers alone, with the panes reconstructed per side. If the working file's markers were hand-edited after the merge, the blocks reflect the file as it stands, not the stages; the stage panes remain the record of what git stored.
- Mark resolved has NO override: a result that still contains marker-shaped lines (seven <, |, = or > at line start) cannot be saved through the resolver, even when the file is meant to contain such text (documentation about conflicts, say). Edit and save such files in the normal editor instead. The older D9 endpoint /api/git/conflict/resolve (save + stage in one call, with the client's confirm override) still exists for its original callers; the v3.57 panel does not use it.
- Binary conflicts are detected by a NUL byte in the first 8,000 bytes of a stage blob or the working file. A binary file without an early NUL would be treated as text; git's own binary call is not consulted. The resolver offers no in-app keep-ours/keep-theirs for binaries - it shows the terminal commands and never runs checkout itself.
- Delete/modify and other state conflicts have stages but no marker blocks: the resolver shows the stage panes and says so; resolving them stays a file-level decision (keep or remove the file, then stage) outside the block picker.
- Saving a resolution writes the file but does not stage it until "Stage resolved file" is tapped; closing the panel mid-resolution keeps the edits only in the result box - reopening re-reads the working file from disk.

## Git time machine (v3.58.0)
- The time machine reads git history only; uncommitted work is Local History's job and the two stay separate in the UI. A file must have at least one commit to have a timeline - an untracked or never-committed file gets an honest empty state, not a synthesized history.
- Renames are followed with `git log --follow`, and each timeline entry carries the file's name at that commit so revision reads stay exact. --follow is a heuristic: a rename combined with a heavy rewrite in the same commit can fall below git's similarity bar, and the history then ends at that commit. The panel states this instead of hiding it.
- Revision previews are capped at 2 MB (truncated flag from both servers); Restore is disabled for a truncated preview so a partial copy can never be written. Binary revisions are flagged from a NUL in the first 8,000 bytes (desktop, byte read) or in the decoded text (phone); Restore is not offered for them - the save path is a text path.
- Restore writes the revision's content into the file's CURRENT path and name. Restoring a pre-rename revision therefore puts the old content under the new name, as an ordinary uncommitted change; it never renames the file back, checks anything out, or commits.
- Blame is whole-file at HEAD only (the committed version), capped at 5,000 lines with a truncated flag; it does not follow the stepper - the label "Blame (at HEAD)" says exactly which version it describes. The phone's revision size is the UTF-8 byte length of the decoded text (the desktop counts raw blob bytes); for valid UTF-8 they agree, for invalid bytes the phone's number can differ slightly - the binary flag, not the size, is the load-bearing signal there.
- The repo timeline lists the newest 100 commits and a file's timeline the newest 100 of its own commits; older history is reachable from the terminal's git, not from this panel.

## Web preview (v3.59.0)
- The preview serves the project to a browser; there is still no in-app HTML preview pane. The Markdown preview panel is a separate, older surface and renders Markdown from the editor buffer - it is not the web preview and does not serve files.
- External edits (another editor, a build tool) are detected by a stat poller every 1.5 seconds over (size, mtime), capped at 8,000 files, skipping .git, node_modules, .ghostide, .ghostide-history and __pycache__. A change that keeps the same size and mtime is invisible to it; edits made through the IDE itself are instant because the save path bumps the generation directly.
- Sharing on the phone is plain HTTP on the LAN, protected by the preview token (a long random credential in the link). That is the pair-mode transport on the phone too; anyone who obtains the full link while sharing is on can open the preview, and stopping the preview kills the token. The desktop's LAN mode is HTTPS with its persistent self-signed certificate (browsers warn once); a desktop bound to loopback only cannot be reached from the LAN until it is restarted in LAN mode - the panel says so instead of pretending the shown link works.
- The injected reload client is small by design: it long-polls for the generation, swaps stylesheets on CSS-only changes, and reloads otherwise. It does not preserve scroll position or page state across a reload. The snippet is inserted before the last closing body tag, or appended at the end when the page has none; a page whose own Content-Security-Policy meta tag forbids inline scripts will block it, and such a page does not live-reload.
- The QR encoder covers byte mode at ECC level M, versions 1-10 (up to 213 payload characters), which fits the preview URLs it exists for. A longer URL (a very deep entry path plus the token) still shows as a copyable link; the panel then says the link is too long for a QR code instead of drawing a wrong one.
## Make it a PWA (v3.61.0)
- Installability is the browser's call, and it needs a secure context. The wizard makes the project's files installable-shaped; whether a given browser offers install still depends on where the project is served from. GhostIDE's on-device preview is localhost (a secure context, installable there); the LAN preview link is plain http:// to another device and is NOT a secure context, so the same project will not be installable from that link. The panel prints this rather than promising install. Testing the way a visitor gets it means HTTPS or a deploy.
- The audit reads the entry page and up to 50 script files (256 KB each) for a service-worker registration; a registration hidden in a larger bundle or built at runtime by a framework can be missed, in which case the wiring item reports missing and the wizard offers to add a plain registration snippet. The audit grades the manifest's declared icon sizes - it does not open the icon files to check the images inside match their declared sizes.
- Generated icons are rendered from the decoded source with nearest-neighbour scaling (deliberate: the exact pixels are what the harness checks). A photographic source makes a softer icon than a designed one; the maskable variant keeps the source inside the 80% safe zone on the background colour. An SVG source is rasterized by the platform image decoder at its natural size.
- The generated service worker precaches only static files under its own folder (files elsewhere in the workspace are outside its scope and are named as excluded), skips the established junk folders, and excludes files over 2 MB individually or past a 25 MB total budget - each exclusion is named in the review step. Runtime caching then covers same-origin GETs as they are fetched.

## Visual snapshots (v3.60.0)
- Desktop cannot capture. The desktop web UI runs in the user's browser, and the web platform offers no API to copy a live iframe document's rendered pixels into an image; server.py bundles no browser. The desktop snapshots panel therefore reviews, views and deletes baselines and accepts new ones only where a capture exists (captures made on the phone, or files placed in ghostide-snapshots/ by hand) - it says "capture isn't available here" in plain words rather than faking a screenshot. Phone capture is a real render: a hidden WebView draws the preview page to a PNG.
- Phone capture is at 1x: the initial scale is set to 100/density percent so one CSS pixel lands on about one image pixel, which keeps baselines comparable across devices but means captures are not retina-sharp. The WebView render itself is device-only - it is not exercised by any sandbox test (no Android runtime exists here); the capture rules (loopback-only URL, size bounds, settle clamp, scale math) are JVM-tested, and the pixel diff and bookkeeping are proven exactly in the web harness.
- A changed verdict means pixels differ, nothing more. Known noise: animations caught mid-frame, web fonts still loading (the settle delay mitigates, never eliminates), live or random content, anti-aliasing differences between engines, and pages whose height depends on timing. Baselines taken on the phone should be checked on the phone; a baseline rendered by one engine compared against another engine's capture will differ for rendering reasons alone.
- Baselines live in the project (ghostide-snapshots/), so they travel with it: git carries them if committed, and the LAN sync's text-file set skips the PNG binaries. The preview never serves the folder and baseline writes never trigger preview reloads; tree checkpoints skip the folder on both servers. On desktop, the binary write route (/api/file64, a pre-existing route) has no SSH-workspace branch, so the panel's own SSH refusal is what keeps baselines off remote workspaces there; on the phone the route is outside the SSH allowlist and refuses at the server as well.

## Multi-root workspaces (v3.62.0)
- Multi-root is deliberately NOT simultaneous multi-root in the VS Code sense. Only the file tree, the editor, Local History and find-in-project (text) work across roots. Git, run, the agent, checkpoints, scheduled backups, the web preview, ship check, the release wizard, the health scan, structural (AST) project search and language features operate on the PRIMARY root only - the git panel and the agent say so in words whenever extra roots exist, and the AST note labels its project scope. Nothing silently pretends to cover roots it does not.
- Phone roots live in the app's own storage (filesDir/mroots/<id>) because the phone build has no broad file access and this build adds no permissions and no SAF picker. Getting existing files into a phone root means creating them there or using the app's Import; a phone root is a fresh folder, not a view of an existing device folder. Desktop roots are any folder the user names, registered per primary workspace in the app-data roots.json.
- Removing a root only unregisters it: the folder and its files are never deleted. On the phone the removed root's folder stays in app storage under its id name, but the panel offers no re-attach - adding a root always creates a fresh folder, so a removed phone root's files are not reachable again through the roots UI (they are not deleted, just unregistered). On desktop, re-adding the same folder path restores the root (with a fresh id; open tabs from before the removal were already closed). If a root folder is deleted or moved outside the app, the tree lists the root as "folder missing" and its file operations fail with an error rather than falling back to the primary.
- Roots may not nest: a root cannot be the primary folder, inside it, contain it, or duplicate another root (the servers refuse at registration). Two roots also cannot see each other's files - every file operation is confined to its own root by the servers' containment check, and rename works only within one root.
- Recents, launcher shortcuts, the home-screen widget and deep links keep pointing at the primary root, as before. Drafts and open tabs for extra-root files are keyed by their qualified identity in the web layer, so they restore like primary tabs while the root stays registered; if a root is removed, its tabs are closed first (the panel refuses to strand them).

## Rubber-duck voice mode (v3.63.0)
- The duck's no-code rule is a persona contract (its system prompt), not a filter: a model that ignores it can still emit a code block, which then renders like any chat code block. What IS hard-enforced is the plumbing: while duck mode is on, sends route only to the duck (the Agent/Plan/slash paths cannot fire), the duck send carries no project context or attachments, and the mode has no file or tool endpoints at all.
- Voice input is the phone's speech recogniser, with the same limits as composer dictation: on-device only where the phone offers an on-device recogniser; otherwise the system speech service hears you and may use the network. The duck bar always names which is live, from the phone's own report. There is no recogniser on desktop, so there the duck is text-only and says so.
- A duck final transcript sends immediately (no review step) - that is what makes the voice loop a conversation. The trade-off is stated here plainly: a mis-heard sentence goes to the duck as-is; it lands in the transcript like any message, badged 🦆, and can be re-said. Composer dictation keeps its review-before-send contract unchanged.
- Spoken replies use the platform speech synthesis (the same path as the per-message Speak buttons): in the phone's WebView that is the device's TTS engine; in a desktop browser it is the browser/OS voices, whose provenance is the browser's, not the app's. Duck mode claims on-device only for recognition, and only when the phone reports the on-device recogniser.
- Duck mode is per app session, not per chat session: flipping it on affects the open conversation (with dividers marking the stretch), and it is off again after an app restart, though the badged history and dividers persist. Switching chat sessions does not switch the duck.
- Hands-free loops can chase their own tail on a noisy device: the spoken reply can be picked up by the next listening window. The Stop button and turning Hands-free off are the brakes; there is no echo cancellation in the recogniser path.
## Demo maker (v3.64.0)
- Recording uses a demo SESSION, not repeated snapshot captures: the 3.60 path builds a fresh WebView per capture (cache off, load + settle, one draw, destroy), so repeated calls would restart the page's loads and animations on every frame and the 10 s settle clamp sits under the 30 s maximum duration. A demo session extends the same bridge discipline (ticket + pulled results, the snapshot validation rules, a hidden never-attached WebView, the same settings and scale) but keeps ONE page open and draws it repeatedly. The trade is stated plainly: the page is loaded once and evolves on its own; anything the page only does on reload will not repeat per frame.
- The frame rates are the honest ones for still capture: 4 / 2 / 1 / 0.5 fps. Draws run on the UI thread, so a heavy page can slip a frame past its interval; the GIF keeps the REAL inter-frame times (delays are computed from the capture timestamps, floored at 2 centiseconds, the GIF format's own floor), so playback timing stays truthful even when capture slipped.
- There is no MP4, and the panel says so: muxing one from frames is not in this app, and recording the screen would need MediaProjection - a new permission plus the system consent prompt - which this build deliberately does not add. The exports are the animated GIF and the PNG-frames ZIP.
- The GIF is capped at 6,000,000 bytes because the binary file route refuses decoded writes over 8 MB; an over-cap GIF is not saved (the frames ZIP still is) and the panel names the computed smaller settings instead. A session's frames are capped natively at 7,000,000 PNG bytes total for the same reason; hitting it ends the session with the reason kept and the frames exported as a partial.
- Capture is phone-only, the same verdict as visual snapshots: the desktop has no honest way to copy a live preview's pixels, so the desktop panel manages existing demo files and says recording isn't available there. A real on-device recording (WebView draw timing on hardware) has not been exercised - no Android runtime exists in the build sandbox.
## Activity timeline (v3.65.0)
- The timeline is a VIEW over the records the app already keeps, not a new store: Local History snapshots, tree checkpoints (with pre-restore safeties shown as the restore kind), agent run records, git commits and encrypted backups. Its one new server route is read-only - GET /api/history/all lists Local History snapshots across one root (the per-file routes could never enumerate them); it is refused on SSH workspaces, like the other history routes.
- Rollback is routed, never reimplemented: an edit loads the snapshot into the editor (nothing is written until Save), a checkpoint restores through the v3.52 transactional flow, a commit opens the time machine (view only - the timeline never rewrites git history), a backup runs the backup restore. There is deliberately NO cross-store "rewind to here" that stitches file versions from different times into one tree - mixed-time trees are incoherent; checkpoints are the only coherent whole-tree rollback.
- Agent run records exist only in the desktop server's store, so on the phone that source is absent and the panel's source line says so. Editor undo (per buffer, session-only) is not a record and never appears.

## Project switcher (v3.66.0)
- The switcher (Ctrl+P) lists only workspaces this device has opened before - the current one, the recents list, and anything pinned. No server endpoint can enumerate folders the app has never opened, so there is no browse-the-disk discovery; open a folder once (workspace menu → Open folder…) and it joins the list.
- "Folder missing" is a recorded fact, not a live check: the web layer cannot stat an arbitrary folder, so a project is marked missing when an open attempt fails (the server said it is not a folder). If the folder comes back, opening it again clears the mark. Marked projects are never deleted automatically - Remove is a deliberate tap.
- Last-opened times are recorded from v3.66.0 onward, at the moment of the switch. Projects last opened before this build show no time until they are opened again - the switcher never invents a timestamp.
- Pins live in the switcher's companion store (ghostide-workspace-meta), not in the recents list the launcher shortcuts read, so pinning does not change the home-screen shortcut order; it only guarantees the project stays in the switcher after it falls off the 6-entry recents list.

## Ambient commit messages (v3.67.0)
- The ambient draft describes the STAGED diff only (git diff --cached via ?staged=1). Unstaged work is never sent to the model for this feature - if you stage a file and then edit it further, the draft describes what is staged, which is what the commit will contain; the panel's staged-signature includes the worktree status code, so re-staging after an edit re-triggers a fresh draft.
- The draft is ghost text (the message box's placeholder), never the box's value: it cannot be committed by accident, and the feature contains no commit or stage call. Accepting (Tab / Use draft) is the moment the text becomes yours. Draft quality is the local model's quality - the feature's contract is the UX (never over your text, never auto-anything), not the wording.
- Stated limits: the model sees at most the first 12,000 characters of the staged diff (the prompt itself carries a "[diff truncated...]" note when that happens), and a staged diff over 60,000 characters gets no draft at all - the hint says the diff is too large to summarize. Style matching reads the newest 10 commit subjects; a repo with no commits gets a plain-style instruction.
- The draft is considered when the git panel refreshes (staging, unstaging, opening the panel) after a 1.2 s debounce - it is not watching the filesystem, so staging from a terminal outside the app is picked up on the next panel refresh.

## Session HTML export (v3.69.0)
- Session entries carry no timestamps - the record simply never stored them - so an exported page shows the export date (and, for run pages, the run's recorded start/end) and never an invented per-message time. Adding real timestamps would mean changing the record format going forward; exports of older sessions could still not show them.
- Agent run records are kept per project, not per chat, and carry no session id - so a run can never be honestly attached to the chat it happened during. The export panel lists runs separately and says so; a run exports as its own page.
- Redaction follows the G26 secret detector, including its skip patterns: a line the detector treats as a documented placeholder (for example `api_key = "your-api-key-here"`) is exported unmasked, exactly as the ship check treats it. Masking covers messages, run task/summary text, step targets and file paths; it is pattern-based, not a guarantee - a credential in an unusual shape the rules do not match will export as written.
- Rendering mirrors the app's own chat renderer (code fences + plain text). Richer markdown a model may emit (tables, nested lists) exports as readable plain text inside paragraphs, not as formatted HTML - the export favours a faithful, inert transcript over a second renderer.
- Delivery is a browser download or a save into the project. There is no web-layer share-sheet bridge for arbitrary files, so on the phone the exported file reaches other apps through the browser's download handling, not an in-app share sheet.
## Template gallery (v3.70.0)
- The studio catalog is fetched only when the Templates panel opens, through the /api/http proxy (512 KB response cap, 15 s server timeout, 10 s client cap). A template whose catalog or any single file exceeds what the proxy returns cannot install remotely; the bundled set is unaffected. There is no background refresh - a catalog published after the panel opened appears on the next open.
- Download verification is size-only (the catalog lists byte sizes, not hashes): a download whose bytes differ but whose length matches would install as downloaded. The catalog is the studio's own repo and the install confirm lists every file before writing, but size is a corruption check, not a signature.
- A failed fetch with a cached catalog shows the cached copy, labelled with its original fetch time plus a could-not-refresh note; the cache is per catalog URL, and changing the URL in the panel drops the old cache.
- Installs are download-atomic, not write-atomic: every remote file is fetched and verified before the first write, but if a write itself fails mid-scaffold the files already written stay, and the panel says exactly which ones landed and that the folder is partially installed.
- Remote template file paths are the pre-substitution paths (a python-lib-style template genuinely stores a folder named {{pkg}} in the repo; the app percent-encodes it for the fetch and substitutes at install). Sizes in the catalog are the raw served bytes, before substitution.

## Workspace health glance (v3.71.0)
- The tests row is a session record, not a project record: the test runner stores one result (ghostide.lastTests) for the whole app session, whichever project was open when it ran. The card labels it that way; a run from an earlier session shows as history under "Not run this session", never as this project's result.
- The dependency row only fills after a dependency scan has actually run this session (the Dependency health panel or the ship-readiness check records its scan for the glance). The card never runs a scan just to fill itself, so on a fresh session the row reads "Not scanned" until one of those tools runs.
- Switcher snapshots are only as fresh as the last time that project was the open workspace with its Tools glance computed; they are labelled with their as-of date and are never live values. A project never opened since v3.71 has no snapshot and shows no mini-glance line.
- The glance covers the primary root only: extra roots (v3.62) are not included in the biggest-files, backup or TODO rows, matching those tools' own primary-only scope.
