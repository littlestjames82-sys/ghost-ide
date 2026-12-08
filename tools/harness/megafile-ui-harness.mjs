// v3.31.0 Mega File Viewer (read-only chunked viewing).
//
// Static pins: files at/above 2,000,000 (the server's
// byte total) open in the viewer, never in the editor -
// openFile stats through /api/file/chunk (length=0)
// BEFORE any /api/file fetch and routes mega files to
// openMegaViewer; openSplit routes the same way; the
// viewer creates no tab state and has no save path
// (its wiring segment contains no tabStates.set, no
// POST, no diagnostics / LSP / infill / draft /
// autosave hooks); the pane markup carries the
// read-only badge and paging controls; ranges are
// labelled by byte offset, not faked line numbers.
//
// Live pins: the MEGAFILE block is extracted and
// driven directly - the threshold is exactly
// 2,000,000 and inclusive, the chunk size is the
// server's 131072 cap, and the paging math (next /
// prev offsets, chunk count, last partial chunk,
// range text, chunk-only find) is exact against a
// fixture with known content. A 1.9M file is NOT
// mega (it stays in the v3.28 Large File Mode editor).
import { readFileSync } from "node:fs";

const home = process.env.HOME;
const root = home + "/workspace/ghost-ide/";
const src = readFileSync(root + "web/src/main.js", "utf8");
const app = readFileSync(root + "web/app.js", "utf8");
const html = readFileSync(root + "web/index.html", "utf8");
const css = readFileSync(root + "web/style.css", "utf8");
const serverPy = readFileSync(root + "server.py", "utf8");
let passed = 0, failed = 0;
const ck = (n, c) => {
  console.log((c ? "PASS " : "FAIL ") + n);
  c ? passed++ : failed++;
};

/* ---------- static pins ---------- */
ck("MF src: block markers and the pure test hook",
   src.includes("/*@@MEGAFILE@@*/") &&
   src.includes("/*@@MEGAFILE-END@@*/") &&
   src.includes("window.__ghostMegaFile"));
ck("MF src: threshold is exactly 2000000, chunk 131072",
   src.includes("const MEGA_FILE_THRESHOLD = 2000000;") &&
   src.includes("const MEGA_CHUNK_SIZE = 131072;"));
ck("MF server: chunk route on the desktop server with " +
   "the same cap and containment gate",
   serverPy.includes('"/api/file/chunk"') &&
   serverPy.includes("FILE_CHUNK_MAX = 131072") &&
   serverPy.includes("def read_file_chunk("));

const openFileSeg = src.split("async function openFile(")[1]
  .split("// Pairing (item 12)")[0];
ck("MF src: openFile stats via the chunk endpoint " +
   "before any full-file fetch and routes mega files " +
   "to the viewer",
   openFileSeg.includes("await megaStat(path)") &&
   openFileSeg.includes("isMegaFileSize(mst.total)") &&
   openFileSeg.includes("openMegaViewer(path, mst.total)") &&
   openFileSeg.indexOf("await megaStat(path)") <
     openFileSeg.indexOf('fetch("/api/file?path="'));
ck("MF src: openFile confirm names the read-only viewer",
   openFileSeg.includes("read-only Mega File Viewer"));
ck("MF src: openSplit routes mega files to the viewer",
   src.includes("const sst = await megaStat(path);") &&
   src.includes("if (sst && isMegaFileSize(sst.total))"));

const viewerSeg = src.split(
  "/* ---------------- v3.31 Mega File Viewer ----------------")[1]
  .split("// Pairing (item 12)")[0];
ck("MF viewer: holds only the current chunk in a <pre> " +
   "(textContent), never a full document",
   viewerSeg.includes('$("megaOut").textContent = d.content') &&
   viewerSeg.includes("megaView.content = d.content"));
ck("MF viewer: no tab state, no save/edit path, no " +
   "diagnostics / LSP / infill / draft / autosave hooks",
   !viewerSeg.includes("tabStates.set") &&
   !viewerSeg.includes("postJson") &&
   !viewerSeg.includes("queueDiagnostics") &&
   !viewerSeg.includes("lspOpenFile") &&
   !viewerSeg.includes("scheduleInfill") &&
   !viewerSeg.includes("queueDraftSave") &&
   !viewerSeg.includes("queueAutosave") &&
   !viewerSeg.includes("saveFile"));
ck("MF viewer: paging buttons wired (start/prev/next/end)",
   viewerSeg.includes('$("megaStart").onclick') &&
   viewerSeg.includes('$("megaPrev").onclick') &&
   viewerSeg.includes('$("megaNext").onclick') &&
   viewerSeg.includes('$("megaEnd").onclick') &&
   viewerSeg.includes("megaView.history"));
ck("MF html: pane with read-only badge and controls",
   html.includes('id="megaPane" class="hidden"') &&
   html.includes("Read-only — too large to edit") &&
   html.includes('id="megaOut"') &&
   html.includes('id="megaRange"') &&
   html.includes('id="megaFind"') &&
   html.includes("Find in this chunk"));
ck("MF html: find is labelled chunk-only in the wiring",
   viewerSeg.includes("search covers the loaded chunk only"));
ck("MF css: viewer pane replaces the editor row",
   css.includes("#megaPane") &&
   css.includes("#editorRow.hidden { display: none; }"));
ck("MF src: closing the viewer restores the editor row",
   viewerSeg.includes("function closeMegaViewer()") &&
   viewerSeg.includes('row.classList.remove("hidden")'));
ck("MF bundle: built app.js carries the viewer and " +
   "the innerHTML census stays 101",
   app.includes("MEGA_FILE_THRESHOLD") &&
   app.includes("Mega File Viewer") &&
   (src.match(/innerHTML/g) || []).length === 101 &&
   (app.match(/innerHTML/g) || []).length === 101);

/* ---------- live block ---------- */
const block = src.split("/*@@MEGAFILE@@*/")[1]
  .split("/*@@MEGAFILE-END@@*/")[0];
const fakeWindow = {};
const api = new Function("window",
  block + "; return { MEGA_FILE_THRESHOLD, " +
  "MEGA_CHUNK_SIZE, isMegaFileSize, megaChunkCount, " +
  "megaNextOffset, megaPrevOffset, megaIsLastChunk, " +
  "megaRangeText, megaFindInChunk };")(fakeWindow);
const { MEGA_FILE_THRESHOLD, MEGA_CHUNK_SIZE,
  isMegaFileSize, megaChunkCount, megaNextOffset,
  megaPrevOffset, megaIsLastChunk, megaRangeText,
  megaFindInChunk } = api;

ck("MF live: threshold exported is 2000000, chunk " +
   "size 131072, test hook carries the same functions",
   MEGA_FILE_THRESHOLD === 2000000 &&
   MEGA_CHUNK_SIZE === 131072 &&
   fakeWindow.__ghostMegaFile &&
   fakeWindow.__ghostMegaFile.isMegaFileSize === isMegaFileSize);
ck("MF live (a/c boundary): 1999999 and 1900000 are " +
   "NOT mega, 2000000 and 2000001 are",
   !isMegaFileSize(1999999) && !isMegaFileSize(1900000) &&
   isMegaFileSize(2000000) && isMegaFileSize(2000001) &&
   !isMegaFileSize("2000000"));

/* Fixture with known content: a repeating 17-byte unit
   padded to an exact total, paged with the pure math
   the viewer uses (server chunk = byte slice of the
   same size; ASCII fixture, so chars == bytes). */
const TOTAL = 2500000;
const unit = "0123456789abcdef\n";
let fixture = "";
while (fixture.length < TOTAL) fixture += unit;
fixture = fixture.slice(0, TOTAL);
const serverChunk = (offset, length) => {
  const off = Math.max(0, Math.min(offset, TOTAL));
  const len = Math.max(0, Math.min(length, MEGA_CHUNK_SIZE,
    TOTAL - off));
  return { content: fixture.slice(off, off + len),
    offset: off, length: len, total: TOTAL,
    eof: off + len >= TOTAL };
};
let cur = serverChunk(0, MEGA_CHUNK_SIZE);
const offsets = [cur.offset];
let guard = 0;
while (!megaIsLastChunk(cur) && guard++ < 100) {
  cur = serverChunk(megaNextOffset(cur), MEGA_CHUNK_SIZE);
  offsets.push(cur.offset);
}
ck("MF live (b): paging math exact - offsets step by " +
   "chunk size, count matches megaChunkCount",
   offsets.length === megaChunkCount(TOTAL) &&
   offsets.every((o, i) => o === i * MEGA_CHUNK_SIZE));
ck("MF live (b): last chunk is the exact partial tail",
   cur.length === TOTAL - (offsets.length - 1) * MEGA_CHUNK_SIZE &&
   cur.content === fixture.slice(cur.offset) &&
   cur.eof === true);
let reassembled = "";
for (const o of offsets)
  reassembled += serverChunk(o, MEGA_CHUNK_SIZE).content;
ck("MF live (b): chunk contents reassemble the fixture " +
   "byte for byte",
   reassembled === fixture);
ck("MF live (b): prev offset clamps at 0 and steps " +
   "back one chunk",
   megaPrevOffset(0) === 0 &&
   megaPrevOffset(100) === 0 &&
   megaPrevOffset(2 * MEGA_CHUNK_SIZE) === MEGA_CHUNK_SIZE &&
   megaPrevOffset(TOTAL) === TOTAL - MEGA_CHUNK_SIZE);
ck("MF live (b): range text is honest byte ranges",
   megaRangeText(0, 131072, TOTAL) ===
     "Bytes 1-131072 of 2500000" &&
   megaRangeText(2369280, 130720, TOTAL) ===
     "Bytes 2369281-2500000 of 2500000" &&
   megaRangeText(500, 0, TOTAL) === "0 bytes of 2500000");
ck("MF live: chunk count edge cases",
   megaChunkCount(0) === 0 && megaChunkCount(1) === 1 &&
   megaChunkCount(MEGA_CHUNK_SIZE) === 1 &&
   megaChunkCount(MEGA_CHUNK_SIZE + 1) === 2);
ck("MF live: find is chunk-scoped and exact",
   megaFindInChunk("hello world", "world") === 6 &&
   megaFindInChunk("hello world", "mars") === -1 &&
   megaFindInChunk("hello", "") === -1);

/* (c) needs the LARGEFILE block too: 1.9M is large
   (editor, lean) but NOT mega (no viewer). */
const lfBlock = src.split("/*@@LARGEFILE@@*/")[1]
  .split("/*@@LARGEFILE-END@@*/")[0];
const lf = new Function("window",
  lfBlock + "; return { isLargeFileSize };")({});
ck("MF live (c): a 1.9M file is Large File Mode " +
   "editor territory, not the viewer",
   lf.isLargeFileSize(1900000) && !isMegaFileSize(1900000));

console.log("MEGAFILE (v3.31): " + passed +
  " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
