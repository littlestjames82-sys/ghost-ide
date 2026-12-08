/* v3.34.0 lazy language pack: Markdown.
   Loaded on demand via dynamic import() from the
   LAZYLANG block in main.js - NOT part of the boot
   bundle. esbuild code-splitting shares the CodeMirror
   core with the entry chunk, so module identity (facets,
   tags) is preserved. create() returns a fresh
   LanguageSupport for the editor state. */
import { markdown } from "@codemirror/lang-markdown";
export function create() { return markdown(); }
