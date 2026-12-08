// v3.48.0 Dev utilities pack.
//
// Static pins over the web sources plus live drives of
// the extracted @@DEVUTILS@@ block with exact-output
// fixtures for all five tools. The honesty rules are
// pinned the way the brief demands: the JWT tool is
// decode-only and its label says the signature is NOT
// verified, in those words; the regex tester is
// bounded by a match cap; the whole block performs
// no network, DOM or storage access; and the color
// contrast math is cross-checked against the v3.40
// a11y block it mirrors.
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const ide = home + "/workspace/ghost-ide/";
const src = readFileSync(ide + "web/src/main.js", "utf8");
const html = readFileSync(ide + "web/index.html", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};
const count = (s, sub) => s.split(sub).length - 1;

/* ---------- the pure block ---------- */
const blkStart = src.indexOf("/*@@DEVUTILS@@*/");
const blkEnd = src.indexOf("/*@@DEVUTILS-END@@*/");
ck("UTILS block: present once, with the test hook",
   blkStart >= 0 && blkEnd > blkStart &&
   count(src, "/*@@DEVUTILS@@*/") === 1 &&
   src.includes("window.__ghostDevUtils"));
const block = src.slice(blkStart, blkEnd);
const D = new Function("window",
  block + "; return window.__ghostDevUtils;")({});
ck("UTILS block: pure - no network, no DOM, no storage",
   !/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|document\.|localStorage|import\(/
     .test(block));

/* ---------- glue + panel pins ---------- */
ck("UTILS glue: Tools button, panel and opener wired",
   html.includes('id="toolUtils"') &&
   html.includes('id="utilsPanel"') &&
   src.includes("$(\"toolUtils\").onclick = openUtils") &&
   src.includes("$(\"utilsClose\").onclick"));
ck("UTILS panel: every tool section and field exists",
   ["uSecRegex", "uSecJwt", "uSecB64", "uSecColor",
    "uSecTypes", "uRxPattern", "uRxFlags", "uRxText",
    "uJwtIn", "uJwtNote", "uB64In", "uB64Out",
    "uColorA", "uColorB", "uTypesIn", "uTypesOut"]
     .every((id) => html.includes('id="' + id + '"')));
ck("UTILS glue: result actions (copy / insert / new file)",
   src.includes("duCopyResult") &&
   src.includes("duInsertResult") &&
   src.includes("duNewFileResult") &&
   count(html, 'class="uAct"') === 15);
ck("UTILS glue: panel registered with the a11y focus keeper",
   src.includes('"pluginPanel", "utilsPanel", "releasePanel",') &&
   src.includes('"tmPanel", "rootsPanel"]'));
ck("UTILS glue: JWT note rendered from the block constant",
   src.includes('duMsg("uJwtNote", DU_JWT_NOTE)') &&
   D.DU_JWT_NOTE ===
     "Decode only - signature NOT verified.");

/* ---------- regex ---------- */
const rx = D.duRegexTest("(\\d+)-([a-z]+)", "",
  "12-ab 34-cd");
ck("REGEX: groups, spans and count are exact",
   rx.ok && rx.count === 2 &&
   rx.matches[0].index === 0 &&
   rx.matches[0].text === "12-ab" &&
   rx.matches[0].groups.join(",") === "12,ab" &&
   rx.matches[1].index === 6 &&
   rx.matches[1].groups.join(",") === "34,cd");
ck("REGEX: zero-match case is a clean empty result",
   (() => { const r = D.duRegexTest("z+", "", "abc");
     return r.ok && r.count === 0 &&
       r.matches.length === 0; })());
ck("REGEX: zero-width matches advance and terminate",
   (() => { const r = D.duRegexTest("z*", "g", "abc");
     return r.ok && r.count === 4 &&
       r.matches.every((m) => m.text === ""); })());
ck("REGEX: named groups are reported",
   (() => { const r = D.duRegexTest(
       "(?<word>[a-z]+)(\\d)", "", "abc7");
     return r.ok && r.matches[0].named.word === "abc" &&
       r.matches[0].groups[1] === "7"; })());
ck("REGEX: invalid pattern surfaces the real error",
   (() => { const r = D.duRegexTest("(", "", "x");
     return !r.ok && /Unterminated group/.test(r.error); })());
ck("REGEX: match cap bounds the walk",
   (() => { const r = D.duRegexTest("a", "",
       "a".repeat(1500));
     return r.ok && r.count === 1000 &&
       r.truncated === true &&
       D.DU_REGEX_MAX_MATCHES === 1000; })());
ck("REGEX: nested-quantifier risk is flagged, plain is not",
   D.duRegexRisky("(a+)+$") === true &&
   D.duRegexRisky("a+") === false &&
   D.duRegexTest("(a+)+$", "", "aaa").risky === true);
ck("REGEX: cheatsheet ships common tokens",
   D.DU_REGEX_CHEATSHEET.length >= 20 &&
   D.DU_REGEX_CHEATSHEET.some((p) => p[0] === "\\d"));

/* ---------- JWT (fixed injected clock) ---------- */
const NOW = 1700000000000;
const b64url = (o) => Buffer.from(
  typeof o === "string" ? o : JSON.stringify(o))
  .toString("base64url");
const KNOWN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9" +
  ".eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9l" +
  "IiwiaWF0IjoxNTE2MjM5MDIyfQ" +
  ".SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
const jwt = D.duJwtDecode(KNOWN, NOW);
ck("JWT: known fixture decodes to exact header + payload",
   jwt.ok && jwt.header.alg === "HS256" &&
   jwt.header.typ === "JWT" &&
   jwt.payloadText === '{\n  "sub": "1234567890",\n' +
     '  "name": "John Doe",\n  "iat": 1516239022\n}' &&
   jwt.signaturePresent === true);
ck("JWT: iat renders as a date against the fixed clock",
   jwt.claims.length === 1 &&
   jwt.claims[0].key === "iat" &&
   jwt.claims[0].iso === "2018-01-18T01:30:22.000Z" &&
   jwt.claims[0].rel === "issued 5y 10mo ago" &&
   jwt.expired === null);
const expTok = b64url({ alg: "HS256" }) + "." +
  b64url({ exp: 1000000000 }) + ".x";
const expDec = D.duJwtDecode(expTok, NOW);
ck("JWT: past-exp fixture is expired, exactly",
   expDec.ok && expDec.expired === true &&
   expDec.claims[0].state === "expired" &&
   expDec.claims[0].iso === "2001-09-09T01:46:40.000Z" &&
   expDec.claims[0].rel === "expired 22y 2mo ago");
const futTok = b64url({ alg: "HS256" }) + "." +
  b64url({ exp: 2000000000 }) + ".x";
const futDec = D.duJwtDecode(futTok, NOW);
ck("JWT: future-exp fixture is valid with a countdown",
   futDec.ok && futDec.expired === false &&
   futDec.claims[0].state === "valid" &&
   futDec.claims[0].iso === "2033-05-18T03:33:20.000Z" &&
   futDec.claims[0].rel === "expires in 9y 6mo");
ck("JWT: malformed tokens fail honestly",
   !D.duJwtDecode("abc", NOW).ok &&
   !D.duJwtDecode("a.b", NOW).ok &&
   /3 dot-separated/.test(D.duJwtDecode("a.b", NOW).error) &&
   !D.duJwtDecode(b64url({}) + ".notjson!!.x", NOW).ok);

/* ---------- base64 / URL ---------- */
ck("B64: exact encodings, standard and URL-safe",
   D.duB64Encode("Hello").value === "SGVsbG8=" &&
   D.duB64Encode("héllo 🌍").value ===
     "aMOpbGxvIPCfjI0=" &&
   D.duB64UrlEncode("héllo 🌍").value ===
     "aMOpbGxvIPCfjI0");
ck("B64: Unicode round-trips both directions",
   D.duB64Decode("aMOpbGxvIPCfjI0=").value ===
     "héllo 🌍" &&
   D.duB64Decode("aMOpbGxvIPCfjI0").value ===
     "héllo 🌍" &&
   D.duB64Decode("SGVsbG8sIHdvcmxkIQ==").value ===
     "Hello, world!" &&
   D.duB64Decode(D.duB64Encode("CJK 漢字 ✓").value)
     .value === "CJK 漢字 ✓");
ck("B64: invalid input errors honestly",
   !D.duB64Decode("!!!").ok &&
   /base64 alphabet/.test(D.duB64Decode("!!!").error) &&
   !D.duB64Decode("A").ok);
ck("URL: reserved characters encode and decode exactly",
   D.duUrlEncode("a b&c=d").value === "a%20b%26c%3Dd" &&
   D.duUrlDecode("%E2%9C%93").value === "✓" &&
   D.duUrlDecode(D.duUrlEncode("x/y?z=1&k=ü").value)
     .value === "x/y?z=1&k=ü" &&
   !D.duUrlDecode("%zz").ok);

/* ---------- color ---------- */
ck("COLOR: parses hex / rgb / hsl to the same channels",
   (() => { const a = D.duParseColor("#ff0000");
     const b = D.duParseColor("rgb(255, 0, 0)");
     const c = D.duParseColor("hsl(0, 100%, 50%)");
     return a.ok && b.ok && c.ok &&
       [a, b, c].every((p) => p.color.r === 255 &&
         p.color.g === 0 && p.color.b === 0); })());
ck("COLOR: conversions are exact on known values",
   D.duColorFormats(D.duParseColor("#ff0000").color)
       .hsl === "hsl(0, 100%, 50%)" &&
   D.duColorFormats(D.duParseColor("rgb(0, 128, 255)")
       .color).hex === "#0080ff" &&
   D.duColorFormats(D.duParseColor(
       "hsl(120, 100%, 25%)").color).hex === "#008000" &&
   D.duColorFormats(D.duParseColor("#0f08").color)
       .hex === "#00ff0088");
ck("COLOR: bad colors fail honestly",
   !D.duParseColor("banana").ok &&
   !D.duParseColor("#ff").ok &&
   !D.duParseColor("rgb(999, 0, 0)").ok);
const bw = D.duContrastReport("#000000", "#ffffff");
const grey = D.duContrastReport("#777777", "#ffffff");
const grey2 = D.duContrastReport("#767676", "#ffffff");
ck("COLOR: contrast ratios + AA/AAA labels on known pairs",
   bw.ratio === 21 && bw.aaNormal && bw.aaaNormal &&
   grey.ratio === 4.48 && grey.aaNormal === false &&
   grey.aaLarge === true &&
   grey2.ratio === 4.54 && grey2.aaNormal === true);
ck("COLOR: contrast math matches the v3.40 a11y block",
   (() => {
     const aBlk = src.slice(
       src.indexOf("/*@@A11Y@@*/"),
       src.indexOf("/*@@A11Y-END@@*/"));
     const A = new Function("window",
       aBlk + "; return { a11yContrastRatio };")({});
     return Math.abs(A.a11yContrastRatio(
         "#777777", "#ffffff") -
       D.duContrastRatio(
         D.duParseColor("#777777").color,
         D.duParseColor("#ffffff").color)) < 1e-9 &&
     Math.abs(A.a11yContrastRatio(
         "#3a7bd5", "#101018") -
       D.duContrastRatio(
         D.duParseColor("#3a7bd5").color,
         D.duParseColor("#101018").color)) < 1e-9;
   })());
ck("COLOR: palette is tints -> base -> shades, exact steps",
   (() => { const p = D.duPalette(
       D.duParseColor("#000000").color);
     const red = D.duPalette(
       D.duParseColor("#ff0000").color);
     return p.tints.join(",") ===
       "#cccccc,#999999,#666666,#333333" &&
       p.base === "#000000" &&
       red.tints[3] === "#ff3333" &&
       red.shades[0] === "#cc0000"; })());

/* ---------- JSON -> types ---------- */
const FIXTURE = JSON.stringify({
  name: "Ada", age: 36, score: 9.5, admin: false,
  tags: ["a", "b"],
  address: { city: "X", zip: null },
  orders: [{ id: 1, total: 2.5 }, { id: 2, note: "hi" }],
  misc: [], vals: [1, "two", true, null] });
const gen = D.duJsonTypes(FIXTURE);
const EXPECTED_TS =
`export interface Root {
  name: string;
  age: number;
  score: number;
  admin: boolean;
  tags: string[];
  address: Address;
  orders: Order[];
  misc: unknown[];
  vals: (number | string | boolean | null)[];
}

export interface Address {
  city: string;
  zip: null;
}

export interface Order {
  id: number;
  total?: number;
  note?: string;
}`;
const EXPECTED_PY =
`from dataclasses import dataclass
from typing import Any, Optional, Union


@dataclass
class Address:
    city: str
    zip: None


@dataclass
class Order:
    id: int
    total: Optional[float] = None
    note: Optional[str] = None


@dataclass
class Root:
    name: str
    age: int
    score: float
    admin: bool
    tags: list[str]
    address: Address
    orders: list[Order]
    misc: list[Any]
    vals: list[Union[int, str, bool, None]]`;
ck("TYPES: TypeScript output is exact for the fixture",
   gen.ok && gen.ts === EXPECTED_TS);
ck("TYPES: Python output is exact for the fixture",
   gen.ok && gen.python === EXPECTED_PY);
ck("TYPES: naming rule - PascalCase + singularization",
   D.duPascal("foo_bar") === "FooBar" &&
   D.duSingular("Orders") === "Order" &&
   D.duSingular("Class") === "ClassItem" &&
   D.duSingular("Data") === "DataItem" &&
   D.duPyName("class") === "class_" &&
   D.duTsKey("not-valid") === '"not-valid"');
ck("TYPES: non-object roots become aliases",
   D.duJsonTypes("[1, 2]").ts ===
     "export type Root = number[];" &&
   D.duJsonTypes("[1, 2]").python === "Root = list[int]");
ck("TYPES: invalid JSON errors honestly",
   !D.duJsonTypes("{nope").ok &&
   /^Invalid JSON: /.test(D.duJsonTypes("{nope").error));

console.log("DEVUTILS (v3.47): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
