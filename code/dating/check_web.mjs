// Check the JavaScript port (docs/engine.js) against the Python models.
//
//   python code/dating/export_web.py --check     # writes results/web_check.json
//   npm install @huggingface/transformers@4.3.2   # once, for the bge part
//   node code/dating/check_web.mjs
//
// For 20 training manuscripts it compares the estimates of all five models
// (Python final model vs JavaScript), and the bge vector that transformers.js
// computes with the one PyTorch computed (cosine similarity).
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const require = createRequire(import.meta.url);
const E = require(path.join(root, "docs", "engine.js"));
const dir = path.join(root, "docs", "model");
const model = await E.init(async (name, kind) => {
  const buf = fs.readFileSync(path.join(dir, name));
  return kind === "json" ? JSON.parse(buf.toString("utf8"))
    : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
});
const rows = JSON.parse(fs.readFileSync(path.join(root, "results", "web_check.json"), "utf8"));

let T = null;
try { T = await import("@huggingface/transformers"); } catch (e) {
  console.log("transformers.js not installed: bge network not checked (npm install @huggingface/transformers@4.3.2)");
}

const maxDiff = {}, cosines = [];
for (const r of rows) {
  const fast = E.predict(model, r.text);
  const text = E.preprocess(r.text, model.meta.max_words);
  const fromPy = E.predictFromEmbedding(model, text, r.bge);
  const got = { ...fast, ...fromPy };
  if (T) {
    const v = await E.bgeEmbed(text, null, T);
    let dot = 0;
    for (let k = 0; k < v.length; k++) dot += v[k] * r.bge[k];
    cosines.push(dot);
    const js = E.predictFromEmbedding(model, text, v);
    for (const n of E.BGE_MODELS) got[n + " (JS bge)"] = js[n];
    r.py[E.BGE_MODELS[0] + " (JS bge)"] = r.py.bge_ridge;
    r.py[E.BGE_MODELS[1] + " (JS bge)"] = r.py.bge_hybrid_gbm;
  }
  for (const [n, p] of Object.entries(got)) {
    const d = Math.abs(p.pred - Math.min(Math.max(r.py[n], 1850), 1914));
    maxDiff[n] = Math.max(maxDiff[n] || 0, d);
  }
  process.stdout.write(".");
}
console.log(`\n${rows.length} manuscripts. Largest |JS - Python| estimate difference, in years:`);
for (const [n, d] of Object.entries(maxDiff)) console.log(`  ${n.padEnd(26)} ${d.toFixed(3)}`);
if (cosines.length) console.log(`bge vector cosine JS vs PyTorch: min ${Math.min(...cosines).toFixed(5)}, mean ${(cosines.reduce((a, b) => a + b) / cosines.length).toFixed(5)}`);
