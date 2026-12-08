# GhostIDE Build Queue — approved by Ryan Dec 7-8, 2026 ("Ok build everything")

Rules for every build: full gate chain (feature harness, prior harnesses green,
Python suite, DOM-stub gate, check_versions, APK verify: signer
8ea8684a…, permissions unchanged unless the build's brief says otherwise),
GitHub push both repos with read-back EMPTY, build stays LOCAL (no release,
no downloads publishing, no store), direct install link to Ryan per build.
Parent verifies each builder report item-by-item before relaying.

## Done
- v3.28.0 Large File Mode (200K+ lean editor, runtime guards, status chip)
- v3.29.0 In-app update download + SHA-256/size verified install (permissions 7→8: REQUEST_INSTALL_PACKAGES)
- v3.30.0 Android UX pass (keyboard/cursor visibility, compact chrome, split minimums, touch targets)
- v3.31.0 Mega-file viewer (2MB+, /api/file/chunk on both servers, read-only chunked viewer)
- v3.32.0 Conflict-safe LAN sync (hash plan, per-file conflict resolution, sync manifest)
- v3.33.0 Built-in formatter (phone format-on-save: JSON/JS/CSS/HTML + basic Python)
- v3.34.0 Cold start + bundle/APK diet (lazy-load language packs and rare panels)
- v3.35.0 Android platform pass (Material You themed icon, edge-to-edge, predictive back)
- v3.36.0 On-device JavaScript run
- v3.37.0 Home-screen shortcuts + widget (recent projects, model status)
- v3.38.0 Background completion alerts (agent runs, model downloads)
- v3.39.0 Mid-chat model switching (keep chat + project context)
- v3.40.0 TalkBack / accessibility audit + fixes (measured AA contrast fixes, full label sweep, panel focus keeper, live-region announcements, row keyboard access, phone touch remainder; ACCESSIBILITY.md records the audit — no real TalkBack device session run, not claimed)
- v3.41.0 Java-side crash catcher (GhostApp Application class + pure CrashLog: uncaught Java exceptions written to files/last_crash.txt, chained to the system handler; next launch shows a native crash screen — Share / Copy / Dismiss — claiming the report on display so it can never loop; nothing transmitted automatically; native .so faults honestly out of reach; CrTest 25/25 JVM, crash harness 22/22, run-all 164/166)
- v3.42.0 Dependency health check (Tools panel scans root package.json / requirements.txt / Pipfile / pyproject.toml against the bundled offline snapshot web/dep-snapshot.json — dated 2026-12-08, 27 hand-compiled entries; three honest states only: flagged with the entry's note / unpinned hygiene / "no snapshot entry; not checked against live data"; conflicting-constraint duplicates reported; copyable plain-text report; report-only, no manifest edits, no network in the scan path; dephealth harness 20/20, run-all 165/167)
- v3.44.0 Foldable / tablet tri-pane layout (@@TRIPANE@@ pure block: at 1100px+ the existing wide row becomes tri-pane — tree/chat collapse returning their exact widths to the editor via tpPlan math, collapse buttons + edge rails, Ctrl+B/Ctrl+J collapse at wide widths; widths + collapse persist per orientation class in ghostide-tripane; chat Docked/Overlay setting (default docked); G33 handles upgraded to focusable ARIA separators with arrow-key resize in both wide modes, drags route through tpDragMoved/tpDragEnded; foldable honesty — CSS env(viewport-segment-width) rule behind (horizontal-viewport-segments: 2) pins the tree seam to the segment boundary, unreported segments never faked, KNOWN_ISSUES states it; below 1100px byte-identical, phone pins in the new harness; tripane harness 29/29, run-all 167/169)

## In flight
(none)

## Wave 1 (approved Dec 7) — COMPLETE (v3.28.0–v3.40.0)

- v3.43.0 External keyboard + mouse / DeX pass (@@KBDMOUSE@@ KEYMAP as the single source: the shortcuts panel is generated from it and the new global dispatcher consumes it - F5 run, Shift+F5 tests, Ctrl+Shift+F find in project, Ctrl+` terminal, Ctrl+B tree, Ctrl+Shift+G git, Ctrl+J chat, Shift+Alt+F format, Ctrl+W close tab guarded away from text fields, Ctrl+Shift+T reopen tab, Ctrl+Tab/PageDown stepping, Ctrl+1-9, F6 focus cycle; split pane finally gets indentWithTab so Tab stops escaping it; right-click menus for tree (existing fileMenu + new Duplicate), tabs and both editors via shared #ctxMenu with focus return; all :hover rules gated behind (hover: hover) and (pointer: fine); no wheel listener anywhere, pinned; v3.30 viewport assist gains the physKbdSeen hardware-keyboard guard for DeX/split-screen resizes; kbdmouse harness 33/33, run-all 166/168)

- v3.45.0 Theme importer + font picker (@@THEMES@@ pure block converts VS Code themes from a local file: colors{} onto the 13 CSS variables, tokenColors scopes onto Lezer token keys via a longest-prefix table, unmapped scopes/UI keys counted and listed, never mis-mapped; contrast guard badges under-AA imports without rewriting colors; tokenless themes keep Ghost syntax colors; themes ride themeComp/hlComp compartments over both editors + all tab states, Reset restores the literal built-ins; bundled fonts JetBrains Mono + Fira Code (variable woff2) + Atkinson Hyperlegible, 102,440 bytes, SIL OFL 1.1 with licenses in web/fonts/; editor stack now drives terminal/run/chat code, separate prose pick for docs preview; themes harness 32/32, run-all 168/170)
- v3.46.0 Plugin gallery (@@PLUGINGALLERY@@ pure block: Plugins panel opens with a gallery of the bundled samples, entries parsed from their real manifests at run time - embedded SAMPLE_PLUGINS pinned deep/byte-equal to plugin-samples/ on disk, manifests gained author; per-plugin Install asks first with a confirm listing the manifest's declared commands + every ghost.* API capability derived by scanning the plugin's own code + the trust lines (sandboxed iframe, API-only, NOT a network sandbox); cancel writes nothing; registration flows through pgRegisterCommands so disable/remove leave no ghost commands; malformed manifests are listed as failed with the real reason instead of silently skipped, and a plugin throwing at load (shim __booted flag + plugin-ready marker + pgLoadOutcome) is shown the error, parked disabled, and registers nothing while boot and other plugins stay untouched; gallery bundled + offline, no remote fetching; plugingallery harness 30/30, run-all 169/171)

- v3.47.0 Dev utilities pack (@@DEVUTILS@@ pure block, window.__ghostDevUtils: regex tester with groups/spans highlighted, 1,000-match cap + 100K text cap + nested-quantifier risk flag and a token cheatsheet; JWT decoder labelled verbatim "Decode only - signature NOT verified", iat/exp/nbf as dates with expired/expires-in states against now; manual UTF-8 base64/URL codecs both directions, URL-safe + unpadded decode accepted; color parse/convert hex/rgb/hsl + 9-step palette + WCAG contrast checker using the v3.40 a11y math with AA/AAA labels, exposed as the pure API for the future editor swatches; JSON→types with merged array shapes, deterministic naming (Root/PascalCase/singularized elements), exact TS interfaces + Python dataclasses; every tool copy/insert-at-cursor/new-file, per-tool inputs kept in-panel, panel in the a11y focus keeper (14 panels); no network in the pack, purity-pinned; devutils harness 35/35, run-all 170/172)

## Wave 2 — COMPLETE (v3.41.0–v3.48.0)
- v3.48.0 Vision in chat (@@VISION@@ pure block + glue: attach via system picker or paste, downscale to max 1024px / max 256 KB JPEG, max 3 per message, stored with the session as downscaled copies with per-image remove, patch-token context accounting with strip/drop always announced; desktop vision is REAL - VISION_CATALOG Qwen2.5-VL-3B + mmproj as a two-file download on the import trust posture, card labelled not pin-verified with estimated sizes, --mmproj launch, visionEngine true only for the pinned b11429 runtime; phone stops at the honest native boundary - the bundled llama.cpp b11382 has no libmtmd and the JNI bridge is text-only, so the phone ships the descriptor (not a download), the capability gate, the in-stream endpoint refusal, and a MainActivity onShowFileChooser that also revives every file input, no new permission; vision harness 34/34 + Python fake-server vision test, run-all 171/173)
- v3.49.0 Release wizard (@@RELEASEWIZ@@ pure block + releasePanel glue: root version-source detection (package.json / VERSION.json / VERSION / version.txt / pyproject.toml / Cargo.toml / pubspec.yaml / build.gradle) with disagreement flagged, never silently picked; bump plan with exact before->after per file applied as an all-or-nothing batch (mid-batch failure rolls back; batch undo restores all; every write lands in Local History); changelog drafted from commits since the latest tag grouped by conventional prefixes, editable, saved mirroring the project's own format (Markdown heading/bullets/groups or JSON entries keys); local annotated tag finish - the wizard NEVER pushes or publishes (negative-asserted), final screen shows the push commands; additive server support on both servers (git log ?since= range, tag creatordate, annotated tag message), no new routes, no new permissions; releasewiz harness 25/25 + Python test 4/4, run-all 172/174)
- v3.50.0 Ship-readiness audit (@@SHIPCHECK@@ pure block + glue in the shared todoPanel: nine-item graded checklist - tests (runner's own recorded result; stale record WARNs, Run-tests-now through /api/tests/run), README (>200 bytes at root), license, secrets scan, version agreement, working tree, unpushed commits (no remote = NOT CHECKED with reason), changelog entry, dependencies - each PASS/WARN/FAIL/NOT CHECKED with evidence + fix jumps (file, wizard, dep health, git drawer, tests); summary is counts only, never a percentage/grade; secrets reuse the G26 REVIEW_RULES secret subset and findings carry file+line+kind only - planted ghp_/AKIA/password strings negative-asserted out of findings, item and copied report; versions/changelog reuse the wizard's detectors, deps reuse depScanProject; audit writes nothing; shipcheck harness 21/21, run-all 173/175, Python 137/137)

## Wave 3
- v3.51.0 SSH remote workspaces — DONE Dec 8, 2026 (@@SSHWS@@ pure block + connect dialog + remote chip; both servers present a remote folder through the same file APIs via SFTP over one OpenSSH ControlMaster per session - system ssh on desktop, bundled Termux OpenSSH 10.6p2 staged by assemble_ssh.py on the phone, +3,647,936 uncompressed staging bytes; TOFU host keys with changed-key hard stop 409; app keypair - desktop DATA_DIR/ssh 0600, phone encrypted in ssh-keys.dat via GitTokenKeystore.forSsh, materialized only while connected; password per-session only, never persisted, negative-gated; saves put-to-temp-then-rename; run/git/agent/search/LSP/terminal refuse honestly in web + both servers; census 209 desktop / 145 Java branches (159 occurrences); sshws harness 20/20, Python SSH integration 7/7 against a real sshd, SshTest 18/18 JVM, Python suite 144/144, run-all 174/176 same 2 known failures; APK 23,003,101 bytes sha256 49beafe9..., code 250, signer unchanged, exactly 8 permissions; LOCAL only, not published)
- v3.52.0 Agent checkpoints — DONE Dec 8, 2026 (whole-tree snapshot before every agent/plan run into the app-data area keyed by workspace - desktop DATA_DIR/checkpoints/<wskey>, phone filesDir/checkpoints/<wskey> - so the store never appears in the file tree or the sync set; manifest with SHA-256 per file + byte copies; 4 new routes on both servers, census 213 desktop / 162 Java occurrences, routes kept out of both SSH allowlists so they refuse on remote workspaces; restore is all-or-nothing: stored bytes hash-verified first, a "pre-restore" safety checkpoint is taken (restore refuses without it), changed files reverted, files created since DELETED, deleted files brought back, emptied dirs pruned, mid-apply failure rolls back; the web confirm states the counts plainly; retention newest 10 + last 48h; 200 MB tree cap - oversize is skipped, never half-taken, run proceeds with the skip recorded on the run record; exclusions .git, .ghostide, .ghostide-history, node_modules, __pycache__, .venv, venv, dist, build, symlinks never followed; checkpoints harness 26/26, Python checkpoint integration 8/8, Python suite 152 (flake protocol: first run 1 unidentified failure, re-run 152/152 OK), run-all 175/177 same 2 known failures; APK 23,011,293 bytes sha256 e9b28448..., code 251, signer unchanged, exactly 8 permissions; LOCAL only, not published)
- v3.53.0 Structural (AST) search — DONE Dec 8, 2026 (@@ASTSEARCH@@ pure block + find-panel AST mode: pattern snippets with $NAME / $$$ metavariables parsed by the editor's own Lezer grammars - @lezer/javascript dialects mirroring langFor (jsx for .js/.jsx, ts for .ts/.tsx) and @lezer/python - and matched against parse trees, so formatting never matters and comment/string text can never match; Python patterns rewritten to __ghostMeta_ placeholders before the real grammar parse; broken patterns are honest per-language errors, never empty results; unaudited grammars (Rust/Go/Markdown/SQL/HTML/CSS/JSON) report "not available yet" per file and are skipped, results labelled engine "structural"; scopes current/open/project via the existing files APIs with the established skip set, 300-file + 512 KB caps stated in the summary; matches carry $NAME bindings, rows jump to the exact range; NO structural replace (bindings are the seam); client-side only - zero new routes, census unchanged 213/162, SSH refusal via the panel; astsearch harness 30/30 with the real grammars, Python 152/152, run-all 176/178 same 2 known failures; APK 23,015,387 bytes sha256 da103e11..., code 252, signer unchanged, exactly 8 permissions; LOCAL only, not published)
- v3.54.0 Code health scan — DONE Dec 8, 2026 (@@HEALTHSCAN@@ pure block + glue in the shared todoPanel: long functions / deep nesting / many parameters / decision points measured from the real Lezer parse trees (JS/TS + Python - whitespace-only reformatting provably changes no number), each metric's definition printed beside its numbers; duplicated blocks (normalized-line windows, FNV-1a, maximal runs, 8+ lines in 2+ places) and a TODO/FIXME/HACK/XXX census as labelled text methods; files in other languages counted as not parsed by type, never silently skipped; counts and lists only, never a blended verdict; thresholds adjustable, kept in localStorage; dead files deliberately NOT reported - no import graph honest enough for that accusation (dynamic imports, path aliases, files loaded by name); client-side only, zero new routes, census 213/162, SSH refusal like the other search entry points; healthscan harness 24/24, Python 152/152, run-all 177/179 same 2 known failures; APK 23,023,580 bytes sha256 30abf259..., code 253, signer unchanged, exactly 8 permissions; LOCAL only, not published)
- v3.55.0 Scheduled encrypted backups (auto, on-charge option, restore drill reminder)
- v3.56.0 Coding streaks + session digest

## Wave 4
- v3.57.0 Visual merge-conflict editor (three-pane)
- v3.58.0 Git time machine (visual reflog, undo git ops)
- v3.59.0 Live-reload web preview + QR for a second device
- v3.60.0 Visual regression snapshots (page screenshot diff)
- v3.61.0 PWA converter for existing web projects
- v3.62.0 Multi-root workspaces + global search across projects
- v3.63.0 Rubber-duck voice mode (full voice loop)
- v3.64.0 Demo maker (record run/preview to clip/GIF)

## Wave 5
- v3.65.0 Global activity timeline with rollback (unified undo)
- v3.66.0 Smart project switcher (fuzzy, recency, pins)
- v3.67.0 Ambient AI commit messages (draft from staged diff while typing)
- v3.68.0 Battery-saver generation profile (single toggle)
- v3.69.0 Export chat/agent session as a self-contained HTML page
- v3.70.0 Template gallery (living, from the studio repo, no app update needed)
- v3.71.0 Workspace health glance (per project: tests, git, biggest files, last backup)
- v3.72.0 Phone gestures (two-finger tap undo, three-finger tap redo, configurable)

## Wave 6
- v3.73.0 Full Agent Seatbelt enforcement for agent mode (ECO E20 capstone)
- v3.74.0 Model compare panel (two models, one question, keep the better)
- v3.75.0 Custom slash commands (per project)
- v3.76.0 Notebook mode (Python cells with inline output)
- v3.77.0 Prompt library (per project, searchable)
- v3.78.0 Offline dependency docs (docs for installed packages)
- v3.79.0 App lock (PIN/biometric)
- v3.80.0 Handoff capsules (export/import session, phone ↔ desktop)

## Wave 7
- v3.81.0 Cold review packet (one-tap diff + context export for outside AI review)
- v3.82.0 Branch-per-agent-task isolation (auto branch, merge/discard on finish)
- v3.83.0 Stack-trace intake (clipboard/share → find in project + error memory)
- v3.84.0 Auto architecture diagram (Mermaid from symbol index, Docs mode)
- v3.85.0 Code archaeology ("why is this here?" narrative per block)
- v3.86.0 Quick-capture scratchpad (share sheet + voice inbox, triage later)
- v3.87.0 Haptics + sound micro-design (with off switch)
- v3.88.0 Presentation mode (cast/mirror editor, oversized text, tap-to-advance)

## Still Ryan-gated (NOT in this queue)
- Publishing any build (downloads site / GitHub release) — per-build or stacked, his call
- Play Store launch (G19: $25 + government ID, his paperwork)
- BYO cloud API key (D10) — his brand decision ("no cloud, no API key" is the pitch)
