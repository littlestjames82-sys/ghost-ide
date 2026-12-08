# GhostIDE accessibility — the v3.40.0 audit

G36 shipped ARIA labels, keyboard support, reduced motion and
larger text, but no pass had ever audited the app the way a
screen reader meets it. This document is that audit: what was
measured, what was fixed, and what honestly remains unproven.
Contrast ratios below are computed from the actual CSS values
(WCAG relative-luminance formula) and re-computed by
`tools/harness/a11y-ui-harness.mjs` on every run, so the table
cannot silently drift from the stylesheet.

## Contrast (WCAG AA: 4.5:1 normal text, 3:1 large text / UI)

Passing pairs, measured: body text `#e6e6e6` on `--bg` 15.45;
`--ink-soft` on panel surfaces 12.14–12.73; `--ink-dim`
6.86–8.14; button text `#dfe3ea` on `--raise` / `--raise-2`
11.85 / 10.51; white on every accent base (primary buttons)
5.02–7.03; status pills 7.17 (down) and 9.19 (loading);
run-pane green `#9fe8bb` on `--bg` 13.53; large-file amber
`#f0b269` 9.41; error banner 8.85; draft bar 9.42.

Fixed in v3.40.0:

| Pair | Before | After | Fix |
| --- | --- | --- | --- |
| `--ink-faint` on `--bg` / `--panel` / `--panel-2` / `--float` | 4.28 / 4.08 / 3.89 / ~3.6 | 5.72 / 5.46 / 5.20 / 4.83 | token `#71768a` → `#868ba3` |
| Input placeholder on `--bg` / `--inset` | ~4.18 (UA default) | 6.09 / 5.91 | explicit `::placeholder` `#8b90a5` |
| White on accent-hi (primary hover): blue | 3.68 | 4.54 | hi `#3b82f6` → `#3370e8` |
| White on accent-hi: amber | 3.19 | 4.62 | hi `#d97706` → `#b45e07` |
| White on accent-hi: rose | 4.07 | 4.86 | hi `#e0445f` → `#cf3752` |
| White on accent-hi: teal | 2.49 | 5.09 | hi `#14b8a6` → `#0b7c6f` |
| Focus outline | accent at 60% over transparent (blends toward the surface) | solid `var(--ghost-accent-hi)`, 3.45:1 or better against `--bg` for every accent | `:focus-visible` rule |

Known exception, documented rather than fixed: disabled
buttons (`#777` on `--raise`, 3.41) — WCAG 1.4.3 exempts
inactive components from contrast minimums, and brightening
them to 4.5 would make disabled controls read as enabled.

## Labels and structure

- Every button in `index.html` now has an accessible name:
  30 icon-only buttons (panel close ✕ buttons, tree sort,
  git-status copy, chat mic, agent pill pause/stop, the
  syntax-problem chip, …) gained `aria-label`s; buttons with
  visible text were already named. The harness fails if any
  button loses its name.
- 36 placeholder-only fields (file filter, commit message,
  terminal input, chat composer, model picker, find/replace,
  SQL box, API client fields, …) gained `aria-label`s;
  placeholder text alone is not a label.
- Dynamic controls fixed at their creation sites: tab close
  buttons and the tab name (now focusable, Enter/Space
  activates, announced with the full path and unsaved state),
  snippet / macro-step / saved-request delete buttons. The
  breakpoint gutter dot is marked decorative (`aria-hidden`).
- Landmarks: header / main / nav were already native; the
  editor section is now labelled, the error banner is
  `role="alert"`, and two visually-hidden live regions
  (`#a11yLive` polite, `#a11yAlert` assertive) carry the
  announcer.

## Focus management

Before this pass, no panel moved focus on open or returned
it on close. A focus keeper (the `@@A11Y@@` block) now
watches the overlay panels — settings, tools, find, diff,
conflict, keys, quick-open, todo/tests, snippets, preview,
tasks, supervision, plugin: on open, focus moves to the
panel's first control; Tab is contained while focus is
inside the panel; Escape closes it; on close, focus returns
to the element that opened it. Nested panels stack.

## Live regions and announcements

- Chat streaming rewrote the reply inside the chat log — a
  `role="log"` polite region — on every token. The region is
  now muted (`aria-live="off"`) for the duration of a stream
  and restored at the end, with one spoken completion line
  ("Ghost answered. Your chat reply is ready.").
- Agent / plan / fix-my-tests completions are announced
  (kind + outcome + run name) ahead of the sound /
  notification gates; per-step agent progress reaches the
  announcer's throttled channel (deduplicated, at most one
  note per 5 s), never step-by-step.
- Test results are announced ("Tests finished: N passed,
  M failed." / the error when a run cannot start). Before
  this pass they only changed text inside a panel.
- The run pane was already `aria-live="polite"`.

## Keyboard reachability of rows

Clickable div rows (find results, TODO rows, task rows,
snippet rows, context-lab rows/tiles, asset cards, file-tree
entries) were mouse-only. A rowifier now gives every such
row with a real click handler `tabindex="0"` and
`role="button"`, and Enter/Space activates it — applied to
rows present at boot and to rows added later (the tree,
results lists and panels re-render constantly).

## Touch targets

The v3.30 pass fixed banner, status-bar and split-head
buttons. The v3.40 re-audit at phone widths found the
remainder riding ~20–29 px heights; all now take a 40 px
minimum height at phone widths (hit area only, desktop
density unchanged): per-message action buttons, API-client
saved-list buttons, SQLite table chips, quick-prompt chips,
agent-pill pause/stop, the chat fold buttons (options /
clear / jump-to-latest), message code-block buttons, the
file-row menu button, and the tour / keyboard chips.

## Settings verified against the 3.33–3.39 UI

Reduced motion is a global kill switch
(`body.reduce-motion * { transition/animation: none }`), so
the formatter toasts, model switcher, mega viewer and alert
rows inherit it; the larger-text settings scale all native
buttons / inputs / selects, which is what every 3.33–3.39
surface is built from. The model switcher is a native
`<select>` with a programmatic label; the background-alerts
settings row is a labelled checkbox with a labelled
permission-recovery button.

## What remains unproven — honestly

- **No real TalkBack session has been run.** Everything
  above is verified by static sweeps, computed contrast,
  and harness drives of the announcer / focus keeper /
  row rule against fakes. How Android TalkBack actually
  traverses the WebView — especially the CodeMirror
  editor surface, whose accessibility is CodeMirror's
  own — needs a device pass with TalkBack on, and this
  document does not claim it.
- The editor's internal screen-reader support is
  CodeMirror 6's; the audit covered the app chrome
  around it, not CM's internals.
- Focus containment applies while focus is inside a
  panel; a user who clicks back into the editor leaves
  the panel open behind them (unchanged behaviour),
  and the keeper stops trapping until focus returns.
