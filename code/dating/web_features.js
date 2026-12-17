/* Hybrid-model features (style + 100 TF-IDF topics) of every manuscript,
 * computed with the web engine (docs/engine.js) from the exported model files
 * in docs/model/, so no trained .joblib models are needed.
 *
 *   node code/dating/web_features.js texts.jsonl features.json
 *
 * texts.jsonl: one {"id": folder, "text": cleaned text} per line
 * (written by export_clusters.py). Output: [{"id", "f": [309 numbers]}]. */
const fs = require("fs");
const path = require("path");
const DOCS = path.join(__dirname, "..", "..", "docs");
const E = require(path.join(DOCS, "engine.js"));

function halfToFloat(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (f / 1024);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * Math.pow(2, e - 15) * (1 + f / 1024);
}

(async () => {
  const [input, output] = process.argv.slice(2);
  const dir = path.join(DOCS, "model");
  const model = await E.init(async (n, kind) => {
    const buf = fs.readFileSync(path.join(dir, n));
    return kind === "json" ? JSON.parse(buf) : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
  });
  const meta = model.meta, K = meta.n_topics, V = meta.n_vocab;
  const out = [];
  for (const line of fs.readFileSync(input, "utf8").trim().split("\n")) {
    const { id, text } = JSON.parse(line);
    const t = E.preprocess(text, meta.max_words);
    const topics = new Array(K).fill(0);
    for (const [j, w] of E.tfidfVector(t, model)) for (let k = 0; k < K; k++) topics[k] += w * halfToFloat(model.svd[k * V + j]);
    out.push({ id, f: E.styleVector(t, meta).concat(topics) });
  }
  fs.writeFileSync(output, JSON.stringify(out));
  console.log(`features: ${out.length} manuscripts x ${out[0].f.length}`);
})();
