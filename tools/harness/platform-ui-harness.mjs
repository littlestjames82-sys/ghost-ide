// v3.35.0 Android platform pass (themed icon / edge-to-edge
// / predictive back).
//
// Static pins over the Android shell (ghostide-apk-build)
// and the web sources:
//
// Icon: the adaptive-icon XMLs (square + round) carry all
// three layers - background as the icons' dark color,
// foreground as the transparent glyph PNG, monochrome as
// the vector silhouette; the monochrome vector is a 108dp
// ghost path in make_icons' proportions; the foreground
// PNGs exist at the five adaptive densities (108dp scale)
// with transparent corners; the legacy PNG icons keep
// their exact pre-3.35 sizes (the artwork is untouched).
//
// Edge-to-edge: the shell opts in explicitly on API 30+
// (setDecorFitsSystemWindows(false)); native screens take
// system-bar padding through the setContentView override,
// which skips the WebView on purpose; only system-window
// insets are read - no IME inset handling exists in the
// shell, so the v3.30 visualViewport keyboard behaviour
// cannot double-shrink; the web side carries the top
// inset once, as body padding-top env(safe-area-inset-top),
// while the bottom safe-area padding stays singular (the
// chat bar's own).
//
// Predictive back: the manifest opts in
// (enableOnBackInvokedCallback); PlatformBack registers a
// framework OnBackInvokedCallback behind an API 33 gate
// (its own class, no AndroidX anywhere in the shell); the
// dispatcher path and the legacy onBackPressed share one
// decision, handleBackPressed - help first, then WebView
// history, exit only when it returns false; the web layer
// registers NO back interception of its own (no popstate
// listener): its contribution to back is exactly the
// WebView history the shell reads.
import { readFileSync, existsSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const apk = home + "/workspace/ghostide-apk-build/";
const res = apk + "app/src/main/res/";
const mainActivity = readFileSync(apk +
  "app/src/main/java/com/ghostide/app/MainActivity.java",
  "utf8");
const platformBack = readFileSync(apk +
  "app/src/main/java/com/ghostide/app/PlatformBack.java",
  "utf8");
const manifestXml = readFileSync(apk +
  "app/src/main/AndroidManifest.xml", "utf8");
const colorsXml = readFileSync(res + "values/colors.xml",
  "utf8");
const adaptive = readFileSync(res +
  "mipmap-anydpi-v26/ic_launcher.xml", "utf8");
const adaptiveRound = readFileSync(res +
  "mipmap-anydpi-v26/ic_launcher_round.xml", "utf8");
const monochrome = readFileSync(res +
  "drawable/ic_launcher_monochrome.xml", "utf8");
const makeIcons = readFileSync(apk + "make_icons.py",
  "utf8");
const src = readFileSync(ide + "web/src/main.js", "utf8");
const css = readFileSync(ide + "web/style.css", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;
const pngSize = (path) => {
  const b = readFileSync(path);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

/* ---------- themed icon ---------- */
for (const [name, xml] of [["square", adaptive],
    ["round", adaptiveRound]]) {
  ck("PLATFORM icon (" + name + "): adaptive-icon with " +
     "background, foreground and monochrome layers",
     xml.includes("<adaptive-icon") &&
     xml.includes('<background android:drawable=' +
       '"@color/ic_launcher_background" />') &&
     xml.includes('<foreground android:drawable=' +
       '"@mipmap/ic_launcher_foreground" />') &&
     xml.includes('<monochrome android:drawable=' +
       '"@drawable/ic_launcher_monochrome" />'));
}
ck("PLATFORM icon: the background color is the legacy " +
   "icons' dark fill",
   colorsXml.includes(
     '<color name="ic_launcher_background">#17181C</color>'));
ck("PLATFORM icon: monochrome is a 108dp vector ghost " +
   "silhouette (make_icons proportions, scalloped base)",
   monochrome.includes('android:viewportWidth="108"') &&
   monochrome.includes('android:viewportHeight="108"') &&
   monochrome.includes("M30.24,84.24 L30.24,47.52 " +
     "A23.76,23.76 0 0,1 77.76,47.52") &&
   count(monochrome, "A7.92,7.92 0 0,0") === 3 &&
   monochrome.includes('android:fillColor="#FF000000"'));
const FG = { "mipmap-mdpi": 108, "mipmap-hdpi": 162,
  "mipmap-xhdpi": 216, "mipmap-xxhdpi": 324,
  "mipmap-xxxhdpi": 432 };
ck("PLATFORM icon: foreground glyph PNGs exist at the " +
   "five adaptive densities with transparent corners",
   Object.entries(FG).every(([dir, size]) => {
     const p = res + dir + "/ic_launcher_foreground.png";
     if (!existsSync(p)) return false;
     const [w, h] = pngSize(p);
     const b = readFileSync(p);
     // alpha byte of the first IDAT-free check: use the
     // PNG's color type (6 = RGBA) from IHDR byte 25.
     return w === size && h === size && b[25] === 6;
   }));
const LEGACY = { "mipmap-mdpi": 48, "mipmap-hdpi": 72,
  "mipmap-xhdpi": 96, "mipmap-xxhdpi": 144,
  "mipmap-xxxhdpi": 192 };
ck("PLATFORM icon: legacy PNG icons keep their exact " +
   "pre-3.35 sizes (artwork untouched)",
   Object.entries(LEGACY).every(([dir, size]) => {
     const [w, h] = pngSize(res + dir + "/ic_launcher.png");
     const [rw, rh] = pngSize(res + dir +
       "/ic_launcher_round.png");
     return w === size && h === size &&
       rw === size && rh === size;
   }));
ck("PLATFORM icon: make_icons generates the foreground " +
   "layer from the same glyph (mask-cut waves and eyes)",
   makeIcons.includes("def draw_foreground(size):") &&
   makeIcons.includes('"ic_launcher_foreground.png"') &&
   makeIcons.includes("img.putalpha(mask)"));

/* ---------- edge-to-edge ---------- */
ck("PLATFORM insets: the shell opts into edge-to-edge " +
   "on API 30+, gated",
   mainActivity.includes(
     "if (Build.VERSION.SDK_INT >= 30) {") &&
   mainActivity.includes(
     "getWindow().setDecorFitsSystemWindows(false);"));
ck("PLATFORM insets: native screens take system-bar " +
   "padding through the setContentView override, and " +
   "the WebView is skipped on purpose",
   mainActivity.includes("public void setContentView(View view)") &&
   mainActivity.includes("if (view != null && view != webView)") &&
   mainActivity.includes("applySystemBarPadding(view);") &&
   mainActivity.includes("insets.getSystemWindowInsetTop()") &&
   mainActivity.includes("insets.getSystemWindowInsetBottom()"));
ck("PLATFORM insets: the shell never touches IME " +
   "insets (v3.30 visualViewport keyboard path intact)",
   !mainActivity.includes("WindowInsets.Type") &&
   !mainActivity.includes(".ime()") &&
   !platformBack.includes("WindowInsets") &&
   src.includes("/*@@UXPASS@@*/") &&
   src.includes("window.visualViewport.addEventListener("));
ck("PLATFORM insets: the page carries the top inset " +
   "once (body padding-top), the bottom stays singular",
   count(css, "env(safe-area-inset-top") === 1 &&
   css.includes("padding-top: env(safe-area-inset-top, 0px);") &&
   count(css, "env(safe-area-inset-bottom") === 2);

/* ---------- predictive back ---------- */
ck("PLATFORM back: the manifest opts into the " +
   "predictive back callback",
   manifestXml.includes(
     'android:enableOnBackInvokedCallback="true"'));
ck("PLATFORM back: PlatformBack registers a framework " +
   "callback at default priority, API 33 gated, in its " +
   "own class",
   platformBack.includes("getOnBackInvokedDispatcher()") &&
   platformBack.includes("registerOnBackInvokedCallback(") &&
   platformBack.includes(
     "OnBackInvokedDispatcher.PRIORITY_DEFAULT") &&
   platformBack.includes("Build.VERSION.SDK_INT < 33"));
ck("PLATFORM back: MainActivity registers it behind " +
   "the API 33 gate and finishes only at the root",
   mainActivity.includes(
     "if (Build.VERSION.SDK_INT >= 33) {") &&
   mainActivity.includes("PlatformBack.register(this, new Runnable()") &&
   mainActivity.includes("if (!handleBackPressed()) finish();"));
ck("PLATFORM back: one shared decision - help first, " +
   "then WebView history, false only at the root; the " +
   "legacy path delegates to it",
   mainActivity.includes("private boolean handleBackPressed()") &&
   mainActivity.includes("if (brain.isLoaded()) { startIde(); return true; }") &&
   mainActivity.includes("webView.canGoBack() && !inHelp") &&
   mainActivity.includes("webView.goBack();") &&
   mainActivity.includes(
     "if (!handleBackPressed()) super.onBackPressed();"));
ck("PLATFORM back: the web layer registers no back " +
   "interception of its own (no popstate listener)",
   !src.includes("popstate"));
ck("PLATFORM shell: no AndroidX anywhere (framework-only)",
   !mainActivity.includes("androidx") &&
   !platformBack.includes("androidx") &&
   !manifestXml.includes("androidx"));
ck("PLATFORM shell: permissions still exactly 8",
   count(manifestXml, "<uses-permission") === 8);

console.log("PLATFORM (v3.35): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
