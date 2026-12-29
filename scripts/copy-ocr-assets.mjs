/**
 * Copies the text-recognition engine (tesseract.js) and its English data into
 * public/ocr so the studio's "read the plan" feature runs entirely in the
 * browser from our own site, with no third-party CDN. Run before dev and build.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "ocr");
const nm = join(root, "node_modules");

mkdirSync(join(out, "core"), { recursive: true });
mkdirSync(join(out, "lang"), { recursive: true });

copyFileSync(join(nm, "tesseract.js", "dist", "worker.min.js"), join(out, "worker.min.js"));
// The LSTM-only builds are all the browser needs (with and without SIMD).
for (const f of readdirSync(join(nm, "tesseract.js-core"))) {
  if (/^tesseract-core(-simd|-relaxedsimd)?-lstm\.wasm\.js$/.test(f)) copyFileSync(join(nm, "tesseract.js-core", f), join(out, "core", f));
}
const lang = join(nm, "@tesseract.js-data", "eng", "4.0.0_best_int", "eng.traineddata.gz");
if (!existsSync(lang)) throw new Error("English OCR data missing: run npm install");
copyFileSync(lang, join(out, "lang", "eng.traineddata.gz"));
console.log("OCR assets copied to public/ocr");
