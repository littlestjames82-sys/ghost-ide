// v3.45.0 Theme importer + font picker.
//
// Static pins over the web sources, style.css, the
// bundled font assets, build.sh staging and the
// IdeServer MIME table, plus live drives of the
// extracted @@THEMES@@ block against two VS Code
// theme fixtures (realistic + low-contrast).
//
// The honesty rules are pinned the way dephealth
// pinned its own: unmapped scopes and UI colors
// are COUNTED and listed (never silently
// mis-mapped), the contrast guard only badges
// (the block contains no path that rewrites an
// imported color), a theme without tokenColors
// keeps the Ghost token colors by design, and
// Reset-to-Ghost is the literal built-in record.
import { readFileSync, existsSync, statSync }
  from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const shell = apk + "app/src/main/java/com/ghostide/app/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
const buildSh = readFileSync(apk + "build.sh", "utf8");
const ideServer = readFileSync(shell + "IdeServer.java", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- the pure block ---------- */
const blkStart = src.indexOf("/*@@THEMES@@*/");
const blkEnd = src.indexOf("/*@@THEMES-END@@*/");
ck("THEMES block: present once, with the test hook",
   blkStart >= 0 && blkEnd > blkStart &&
   count(src, "/*@@THEMES@@*/") === 1 &&
   src.includes("window.__ghostThemes"));
const block = src.slice(blkStart, blkEnd);
const T = new Function("window",
  block + "; return { THEME_VAR_KEYS, THEME_UI_KEYS," +
  " GHOST_THEME_RECORD, thNormColor, thContrast," +
  " thScopeKey, convertVsCodeTheme, themeRecordById," +
  " editorFontStack, proseFontStack };")({});
ck("THEMES block: no network, no DOM - conversion is local math",
   !/fetch\(|XMLHttpRequest|document\.|localStorage/
     .test(block));

/* ---------- (a) realistic fixture conversion --- */
const real = JSON.parse(readFileSync(ide +
  "tools/harness/fixtures/vscode-theme-realistic.json",
  "utf8"));
const rec = T.convertVsCodeTheme(real, "vscode-test");
ck("THEMES convert: realistic fixture converts, named",
   !rec.error && rec.name === "Fixture Dark" &&
   rec.kind === "vscode" && rec.hasTokens === true);
ck("THEMES convert: UI colors land on the CSS variables",
   rec.vars["--bg"] === "#1e1e2e" &&
   rec.vars["--panel"] === "#181825" &&
   rec.vars["--ink-soft"] === "#cdd6f4" &&
   rec.vars["--ink-dim"] === "#a6adc8" &&
   rec.vars["--ink-faint"] === "#6c7086" &&
   rec.vars["--line"] === "#313244" &&
   rec.vars["--float"] === "#181825" &&
   rec.vars["--inset"] === "#313244" &&
   rec.vars["--ghost-accent"] === "#89b4fa" &&
   rec.vars["--ghost-accent-hi"] === "#89b4fa" &&
   !("--panel-2" in rec.vars) &&
   !("--raise" in rec.vars));
ck("THEMES convert: editor spec from colors{}",
   rec.editor.bg === "#1e1e2e" &&
   rec.editor.fg === "#cdd6f4" &&
   rec.editor.caret === "#f5e0dc" &&
   rec.editor.selection === "#585b70" &&
   rec.editor.activeLine === "#313244" &&
   rec.editor.gutterFg === "#6c7086" &&
   rec.editor.gutterBg === "#1e1e2e");
ck("THEMES convert: scopes map to the expected token keys",
   rec.tokens.keyword.color === "#cba6f7" &&
   rec.tokens.string.color === "#a6e3a1" &&
   rec.tokens.number.color === "#fab387" &&
   rec.tokens.function.color === "#89b4fa" &&
   rec.tokens.type.color === "#f9e2af" &&
   rec.tokens.name.color === "#cdd6f4" &&
   rec.tokens.tag.color === "#cba6f7" &&
   rec.tokens.regexp.color === "#f5c2e7" &&
   rec.tokens.punctuation.color === "#9399b2");
ck("THEMES convert: fontStyle survives (italic/bold)",
   rec.tokens.attribute.color === "#89dceb" &&
   rec.tokens.attribute.fontStyle === "italic" &&
   rec.tokens.heading.color === "#89b4fa" &&
   rec.tokens.heading.fontWeight === "bold");
ck("THEMES convert: later entry wins per key (meta.decorator over comment)",
   rec.tokens.comment.color === "#f38ba8" &&
   rec.tokens.comment.fontStyle === "italic");
ck("THEMES convert: unmapped scopes counted + listed, never mis-mapped",
   rec.skippedScopesCount === 2 &&
   rec.skippedScopes.includes("markup.quote") &&
   rec.skippedScopes.includes("emphasis"));
ck("THEMES convert: unmapped UI colors counted + listed",
   rec.skippedUiCount === 3 &&
   rec.skippedUi.includes("statusBar.background") &&
   rec.skippedUi.includes("tab.activeBackground") &&
   rec.skippedUi.includes(
     "gitDecoration.modifiedResourceForeground"));
ck("THEMES scope map: longest prefix wins",
   T.thScopeKey("keyword.operator.expression") ===
     "operator" &&
   T.thScopeKey("string.regexp") === "regexp" &&
   T.thScopeKey("constant.numeric.hex") === "number" &&
   T.thScopeKey("entity.name.function.member") ===
     "function" &&
   T.thScopeKey("markup.quote") === null &&
   T.thScopeKey("emphasis") === null &&
   T.thScopeKey("entity.name.section") === "name");

/* ---------- (d) contrast guard ---------- */
ck("THEMES contrast: realistic fixture passes AA, no badge",
   rec.lowContrast === false && rec.contrast > 4.5);
const murk = JSON.parse(readFileSync(ide +
  "tools/harness/fixtures/vscode-theme-lowcontrast.json",
  "utf8"));
const mrec = T.convertVsCodeTheme(murk, "vscode-murk");
ck("THEMES contrast: murk fixture flagged, colors NOT rewritten",
   mrec.lowContrast === true && mrec.contrast < 4.5 &&
   mrec.editor.fg === "#777777" &&
   mrec.editor.bg === "#888888" &&
   mrec.vars["--ink-soft"] === "#777777");
ck("THEMES contrast: math matches the a11y block's WCAG values",
   Math.abs(T.thContrast("#868ba3", "#0d0e13") - 5.72) < 0.05 &&
   Math.abs(T.thContrast("#e6e6e6", "#0d0e13") - 15.45) < 0.1);
ck("THEMES contrast: badge is wired in the settings UI",
   html.includes('id="themeContrastBadge"') &&
   src.includes("themeContrastBadge") &&
   src.includes("low contrast"));

/* ---------- (b) malformed input ---------- */
ck("THEMES convert: non-objects are honest errors",
   !!T.convertVsCodeTheme(null).error &&
   !!T.convertVsCodeTheme("nope").error &&
   !!T.convertVsCodeTheme([1, 2]).error &&
   !!T.convertVsCodeTheme(42).error);
ck("THEMES glue: bad JSON keeps the current theme, says so",
   src.includes("is not valid JSON. Theme unchanged.") &&
   src.includes("rec.error") &&
   src.includes('$("themeFile")'));

/* ---------- (c) no tokenColors ---------- */
const bare = T.convertVsCodeTheme({
  name: "Bare", colors: {
    "editor.background": "#101018",
    "editor.foreground": "#e8e8f0",
    "sideBar.background": "#14141e",
  } }, "vscode-bare");
ck("THEMES convert: no tokenColors -> hasTokens false, UI still applies",
   bare.hasTokens === false &&
   Object.keys(bare.tokens).length === 0 &&
   bare.editor.bg === "#101018" &&
   bare.vars["--panel"] === "#14141e");
ck("THEMES glue: tokenless themes fall back to the Ghost tokens",
   src.includes("rec.hasTokens") &&
   src.includes("GHOST_THEME_RECORD.tokens"));

/* ---------- (f) reset to Ghost ---------- */
ck("THEMES reset: Ghost record is the literal built-in (vars empty)",
   T.themeRecordById([], "ghost") ===
     T.GHOST_THEME_RECORD &&
   T.themeRecordById([{ id: "x" }], "missing") ===
     T.GHOST_THEME_RECORD &&
   Object.keys(T.GHOST_THEME_RECORD.vars).length === 0 &&
   T.GHOST_THEME_RECORD.editor.bg === "#0d0e13" &&
   T.GHOST_THEME_RECORD.tokens.keyword.color ===
     "#bb9af7" &&
   T.GHOST_THEME_RECORD.tokens.string.color ===
     "#9ece6a");
ck("THEMES reset: applyTheme removes every theme var on Ghost",
   src.includes("root.removeProperty(k)") &&
   src.includes("themeComp.reconfigure") &&
   src.includes("return { theme: ghostTheme, " +
     "hl: ghostHighlight }"));
ck("THEMES wiring: both editors ride the compartments",
   count(src, "themeComp.of(currentThemeExt().theme)") === 2 &&
   count(src, "hlComp.of(syntaxHighlighting(" +
     "currentThemeExt().hl))") === 2 &&
   src.includes("tabStates.set(p, st.update("));

/* ---------- (e) fonts ---------- */
ck("THEMES fonts: editor stacks for the bundled faces",
   T.editorFontStack("jetbrains")
     .includes("'JetBrains Mono'") &&
   T.editorFontStack("firacode")
     .includes("'Fira Code'") &&
   T.editorFontStack("atkinson")
     .includes("'Atkinson Hyperlegible'") &&
   T.editorFontStack("default") === "" &&
   T.editorFontStack("consolas")
     .includes("Consolas") &&
   T.editorFontStack("nope") === "");
ck("THEMES fonts: prose stack is the separate pick",
   T.proseFontStack("atkinson")
     .includes("'Atkinson Hyperlegible'") &&
   T.proseFontStack("default") === "");
ck("THEMES fonts: @font-face declarations, swap, real files",
   count(css, "@font-face") === 4 &&
   css.includes('url("fonts/jetbrains-mono-var.woff2")') &&
   css.includes('url("fonts/fira-code-var.woff2")') &&
   css.includes(
     'url("fonts/atkinson-hyperlegible-400.woff2")') &&
   css.includes(
     'url("fonts/atkinson-hyperlegible-700.woff2")') &&
   count(css, "font-display: swap") >= 4 &&
   css.includes("font-weight: 400 800") &&
   css.includes("font-weight: 300 700"));
const fontFiles = ["jetbrains-mono-var.woff2",
  "fira-code-var.woff2", "atkinson-hyperlegible-400.woff2",
  "atkinson-hyperlegible-700.woff2"];
ck("THEMES fonts: woff2 assets on disk, lean, licenses ride along",
   fontFiles.every((f) => existsSync(ide + "web/fonts/" + f) &&
     statSync(ide + "web/fonts/" + f).size > 5000 &&
     statSync(ide + "web/fonts/" + f).size < 60000) &&
   ["OFL-JetBrains-Mono.txt", "OFL-Fira-Code.txt",
    "OFL-Atkinson-Hyperlegible.txt"].every((f) =>
     existsSync(ide + "web/fonts/" + f) &&
     readFileSync(ide + "web/fonts/" + f, "utf8")
       .includes("SIL Open Font License")));
ck("THEMES fonts: the pick reaches editor/split/terminal/run/chat-code",
   css.includes("#editor .cm-editor, #editor2 .cm-editor") &&
   /#termOut \{[^}]*var\(--ghost-font-family/
     .test(css) &&
   /#runOut \{[^}]*var\(--ghost-font-family/
     .test(css) &&
   /\.msg pre \{[^}]*var\(--ghost-font-family/
     .test(css) &&
   /#previewBody \{[^}]*var\(--ghost-prose-font/
     .test(css));
ck("THEMES fonts: settings round-trip for all three pickers",
   html.includes('id="setFontFamily"') &&
   html.includes('value="jetbrains"') &&
   html.includes('value="firacode"') &&
   html.includes('id="setProseFont"') &&
   html.includes('id="setTheme"') &&
   src.includes("settings.themeId = e.target.value") &&
   src.includes("settings.proseFont = e.target.value") &&
   src.includes("editorFontStack(settings.fontFamily)"));
ck("THEMES fonts: ligature toggle flips the feature settings",
   /body\.lig-off \.cm-content \{[^}]*font-feature-settings: "liga" 0, "calt" 0/
     .test(css) &&
   src.includes('$("setLigatures")') &&
   html.includes('id="setLigatures"'));

/* ---------- shipping ---------- */
ck("THEMES ship: build.sh stages fonts + self-checks them",
   buildSh.includes("web/fonts/*.woff2") &&
   buildSh.includes("assets/www/fonts"));
ck("THEMES ship: IdeServer serves woff2 as font/woff2",
   ideServer.includes('"font/woff2"'));
ck("THEMES ship: settings defaults carry the new keys",
   src.includes('themeId: "ghost"') &&
   src.includes("importedThemes: []") &&
   src.includes('proseFont: "default"'));

console.log(`THEMES (v3.45): ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
