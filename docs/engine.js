/* Peirce manuscript dating: the five trained models, in JavaScript.
 *
 * A port of the Python pipeline (clean_data.py cleaning, features.py
 * preprocessing and style features, sklearn TF-IDF, ridge, SVD and
 * HistGradientBoosting prediction). The model files in model/ are written by
 * code/dating/export_web.py. Works in the browser (window.PeirceEngine) and in
 * Node (require) so it can be checked against the Python predictions.
 */
(function (root) {
  "use strict";

  // ---------------------------------------------------------------- cleaning
  // Same steps as clean_data.py (step 1): blank out pages the AI transcriber
  // wrote itself, drop modern archive text, then apply Peirce's corrections
  // ([del] text goes, [ins] text stays); step 2 removes the other tags.

  const TRANSCRIBER_JSON = /^\s*(```json\s*)?\[\s*\{\s*"(point|box_2d|label|text_content)"/;
  const TRANSCRIBER_REASONING = /^\s*The user wants|\*\*Analysis of the image|According to the instructions, I|Based on the instructions|Output ONLY the transcription/i;
  const TRANSCRIBER_BLANK = /\b(image|page|sheet|scan|photo\w*|cover|document)\b[^\n]{0,250}?\b(no|not contain any|without any?)\b[^\n]{0,150}?\b(text|writing|handwriting|markings?|figures?|content)\b/i;
  const TRANSCRIBER_WORD = /\btranscri(be|ption)\b|\bblank\b/i;
  const TRANSCRIBER_REFUSAL = /^\s*(I'm|I am|I can't|I cannot|I did not|I didn't|I see no|No text|Sorry)\b|^\s*\[blank page\]\s*$|^\s*\{\s*"transcription"\s*:\s*""\s*\}\s*$/i;
  const TRANSCRIBER_SHORT = /\b(transcri\w*|bleed-through|ghosting|calibration scale)\b/i;
  const TRANSCRIBER_NEGATION = /\b(no|not|n't|unable|impossible|blank|only)\b/i;
  const TRANSCRIBER_LINE = new RegExp(
    String.raw`^[^\n]{0,400}\b(diplomatic transcription|here is the transcription` +
    String.raw`|The transcription of the (handwritten |manuscript )+page` +
    String.raw`|transcription is as follows|following transcription|I have transcribed` +
    String.raw`|to be transcribed with|I will provide an empty)\b[^\n]{0,200}$` +
    String.raw`|^\s*(I transcribe this handwritten manuscript page:?|` + "```" + String.raw`\s*transcription)\s*$`, "gim");
  const TRANSCRIBER_JSON_TEXT = /^\s*\{\s*"transcription"\s*:\s*(".*")\s*\}\s*$/s;
  // Python's str.strip() whitespace (JS \s also has U+FEFF, which Python's has not).
  const strip = (t) => t.replace(/^[\s\u001c-\u001f\u0085]+|[\s\u001c-\u001f\u0085]+$/g, "").replace(/^﻿+|﻿+$/g, "");
  const pyLen = (t) => Array.from(t).length;

  function isTranscriberNote(page) {
    if (TRANSCRIBER_JSON.test(page) || TRANSCRIBER_REASONING.test(page)) return true;
    if (TRANSCRIBER_REFUSAL.test(page) && pyLen(strip(page)) < 1000 &&
        /\btranscri|\btext\b|blank page|"transcription"/i.test(page)) return true;
    const head = (n) => Array.from(page).slice(0, n).join("");
    if (TRANSCRIBER_BLANK.test(head(400)) && TRANSCRIBER_WORD.test(head(600))) return true;
    return pyLen(strip(page)) < 600 && TRANSCRIBER_SHORT.test(page) && TRANSCRIBER_NEGATION.test(page);
  }

  function dropTranscriberText(page) {
    const m = page.match(TRANSCRIBER_JSON_TEXT);
    if (m) { try { page = JSON.parse(m[1]); } catch (e) { /* keep as is */ } }
    if (TRANSCRIBER_JSON.test(page) || TRANSCRIBER_REASONING.test(page)) return "";
    page = page.replace(TRANSCRIBER_LINE, "");
    page = page.replace(/\{\s*"transcription"\s*:\s*""\s*\}|^\s*(This|The) page is blank\.[^\n]{0,200}$/gm, "");
    return isTranscriberNote(page) ? "" : page;
  }

  const ARCHIVE_PAGE = /When editing of Peirce's papers|Richard\s+Robin|Modern Books and Manuscripts Department/i;
  const ARCHIVE_LINE = new RegExp(
    String.raw`^[ \t]*(\[marginalia\])?[ \t]*(` +
    String.raw`(Charles[ \t]+(Sanders[ \t]+|S\.[ \t]*)?)?Peirce[ \t]+Papers\b[^\n]*` +
    String.raw`|MS[ \t]+Am[ \t]+1632[^\n]*|CSP[ \t]*#[^\n]*` +
    String.raw`|Harvard Library Imaging Services[^\n]*|Lab D50[^\n]*` +
    String.raw`|CM([ \t]+\d+){3,}[^\n]*|(-?\d+/-?\d+/-?\d+[ \t]*){2,}` +
    String.raw`)[ \t]*(\[/marginalia\])?[ \t]*$`, "gim");

  /* The [del]/[ins] rule (see the README, "Cleaning rules"). */
  function resolveDelIns(text) {
    const TAG = /\[(\/?)(del|ins)\]|<(\/?)(del|ins|s|strike)>|(~~)/gi;
    const events = [];
    let tilde = null, m;
    while ((m = TAG.exec(text))) {
      const s = m.index, e = s + m[0].length;
      if (m[5]) {
        if (tilde && !text.slice(tilde[1], s).includes("\n")) {
          events.push([tilde[0], tilde[1], "del", false], [s, e, "del", true]);
          tilde = null;
        } else tilde = [s, e];
        continue;
      }
      const close = m[2] ? m[1] : m[3];
      const kind = (m[2] || m[4]).toLowerCase() === "ins" ? "ins" : "del";
      events.push([s, e, kind, !!close]);
    }
    if (!events.length) return text;
    const spans = [], stack = [];
    events.forEach(([s, e, kind, close], i) => {
      if (!close) { stack.push([i, kind]); return; }
      if (!stack.length) return;
      let toClose;
      if (stack[stack.length - 1][1] === kind) toClose = [stack.pop()];
      else if (stack.some((x) => x[1] === kind)) {
        toClose = [];
        for (;;) { toClose.push(stack.pop()); if (toClose[toClose.length - 1][1] === kind) break; }
      } else if (!text.slice(events[stack[stack.length - 1][0]][1], s).includes("\n")) toClose = [stack.pop()];
      else return;
      for (const [j, k] of toClose) if (k === "del") spans.push([events[j][0], e]);
    });
    for (const [j, k] of stack) {
      if (k !== "del") continue;
      const start = events[j][0], after = events[j][1];
      const cands = [text.length];
      if (j + 1 < events.length) cands.push(events[j + 1][0]);
      const nl = text.indexOf("\n", after);
      if (nl !== -1) cands.push(nl);
      spans.push([start, Math.min(...cands)]);
    }
    const keep = new Uint8Array(text.length).fill(1);
    for (const [s, e] of spans) keep.fill(0, s, e);
    for (const [s, e] of events) keep.fill(0, s, e);
    let out = "";
    for (let i = 0; i < text.length; i++) if (keep[i]) out += text[i];
    out = out.replace(/[ \t]{2,}/g, " ");
    return out.replace(/ +([.,;:!?])/g, "$1");
  }

  function removeDeleted(text) {
    text = text.replace(/[​﻿]/g, "");
    text = dropTranscriberText(text);
    if (ARCHIVE_PAGE.test(text)) return "";
    text = text.replace(ARCHIVE_LINE, "");
    return resolveDelIns(text);
  }

  function removeTags(text) {
    text = text.replace(/[\[<](pn|fig)[\]>][\s\S]*?[\[<]\/\1[\]>]/gi, " ");
    text = text.replace(/^```[a-z]*\s*$/gm, "");
    text = text.replace(/\[\/?[A-Za-z]+\]|<\/?[A-Za-z]+>/g, "");
    text = text.replace(/[ \t]{2,}/g, " ");
    text = text.replace(/ +([.,;:!?])/g, "$1");
    text = text.replace(/[ \t]+\n/g, "\n");
    text = text.replace(/\n{3,}/g, "\n\n");
    return text.trim() ? text.trim() + "\n" : "";
  }

  const cleanPage = (t) => strip(removeTags(removeDeleted(t)));
  const collapse = (t) => t.split(/\s+/).filter(Boolean).join(" ");

  // seq2 before seq10, R-1_0009 before R-1_0010; hou..._seq1 pages last.
  function pageKey(name) {
    return { special: name.startsWith("hou") ? 1 : 0,
             nums: (name.match(/\d+/g) || []).map(Number), name };
  }
  function comparePages(a, b) {
    const x = pageKey(a), y = pageKey(b);
    if (x.special !== y.special) return x.special - y.special;
    for (let i = 0; i < Math.min(x.nums.length, y.nums.length); i++) {
      if (x.nums[i] !== y.nums[i]) return x.nums[i] - y.nums[i];
    }
    if (x.nums.length !== y.nums.length) return x.nums.length - y.nums.length;
    return x.name < y.name ? -1 : x.name > y.name ? 1 : 0;
  }

  /* pages: [{path: "MS-x/iiif/seq1.txt", text}] -> {text, source, nPages}.
   * As clean_data.py: iiif and microfilm cover the same pages, so only the
   * source with the most non-empty pages is used (iiif when equal). */
  function textFromPages(pages) {
    const groups = { iiif: [], microfilm: [], other: [] };
    for (const p of pages) {
      const parts = p.path.replace(/\\/g, "/").split("/");
      const dirs = parts.slice(0, -1);
      const source = dirs.includes("iiif") ? "iiif" : dirs.includes("microfilm") ? "microfilm" : "other";
      groups[source].push({ name: parts[parts.length - 1], text: p.text });
    }
    const joined = (items) => items.sort((a, b) => comparePages(a.name, b.name))
      .map((it) => cleanPage(it.text)).filter(Boolean);
    const iiif = joined(groups.iiif), microfilm = joined(groups.microfilm);
    let source, used;
    if (iiif.length || microfilm.length) {
      [source, used] = iiif.length >= microfilm.length && iiif.length ? ["iiif", iiif] : ["microfilm", microfilm];
    } else {
      [source, used] = ["uploaded files", joined(groups.other)];
    }
    return { text: collapse(used.join(" ")), source, nPages: used.length };
  }

  // ----------------------------------------------------------- preprocess
  // features.preprocess: first MAX_WORDS words, years 1800-1929 -> "yearnum".
  function preprocess(text, maxWords) {
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length > maxWords) text = words.slice(0, maxWords).join(" ");
    return text.replace(/(?<![\p{L}\p{N}_])(?:1[89][0-9]{2}|19[0-2][0-9])(?![\p{L}\p{N}_])/gu, " yearnum ");
  }

  // ------------------------------------------------------- style features
  const DIGIT = /[\p{Nd}²³¹⁰⁴-⁹₀-₉①-⑨]/u;

  function styleVector(text, meta) {
    const words = text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || [];
    const lower = words.map((w) => w.toLowerCase());
    const nWords = Math.max(words.length, 1);
    const chars = Array.from(text);
    const nChars = Math.max(chars.length, 1);
    const counts = new Map();
    for (const w of lower) counts.set(w, (counts.get(w) || 0) + 1);

    const f = {};
    let fwTotal = 0;
    for (const w of meta.function_words) {
      const c = counts.get(w) || 0;
      f["fw_" + w] = c / nWords;
      fwTotal += c;
    }
    for (const [name, ch] of Object.entries(meta.punctuation)) {
      let c = 0;
      for (const x of chars) if (x === ch) c++;
      f["punct_" + name] = c / nChars * 1000;
    }
    const lengths = words.length ? words.map((w) => w.length) : [0];
    const sentences = (text.match(/[.!?]+/g) || []).length;
    const first = lower.slice(0, 1000);
    let digits = 0;
    for (const x of chars) if (DIGIT.test(x)) digits++;
    f.mean_word_len = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    f.long_word_share = lengths.filter((l) => l >= 8).length / lengths.length;
    f.mean_sentence_len = nWords / Math.max(sentences, 1);
    f.type_token_1000 = new Set(first).size / Math.max(first.length, 1);
    f.capital_share = words.filter((w) => w[0] >= "A" && w[0] <= "Z").length / nWords;
    f.digit_rate = digits / nChars * 1000;
    f.function_word_share = fwTotal / nWords;
    f.log_n_words = Math.log1p(words.length);
    return meta.style_names.map((n) => f[n]);
  }

  // --------------------------------------------------------------- TF-IDF
  // sklearn TfidfVectorizer(lowercase, token_pattern \b\w\w+\b, ngram (1,2),
  // sublinear_tf, l2 norm). Returns sparse {index: weight}.
  function tfidfVector(text, model) {
    const tokens = text.toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) || [];
    const tf = new Map();
    const add = (term) => {
      const j = model.index.get(term);
      if (j !== undefined) tf.set(j, (tf.get(j) || 0) + 1);
    };
    for (let i = 0; i < tokens.length; i++) {
      add(tokens[i]);
      if (i + 1 < tokens.length) add(tokens[i] + " " + tokens[i + 1]);
    }
    let norm = 0;
    const vec = new Map();
    for (const [j, c] of tf) {
      const w = (1 + Math.log(c)) * model.idf[j];
      vec.set(j, w);
      norm += w * w;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [j, w] of vec) vec.set(j, w / norm);
    return vec;
  }

  // ------------------------------------------------------ float16 decode
  function halfToFloat(h) {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
    if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
    if (e === 31) return m ? NaN : s * Infinity;
    return s * Math.pow(2, e - 15) * (1 + m / 1024);
  }

  // ---------------------------------------------------- gradient boosting
  function gbmPredict(gbm, x) {
    let raw = gbm.baseline;
    for (const t of gbm.trees) {
      let n = 0;
      while (!t.leaf[n]) n = x[t.f[n]] <= t.t[n] ? t.l[n] : t.r[n];
      raw += t.v[n];
    }
    return raw;
  }

  // ---------------------------------------------------------------- model
  const MODELS = {
    tfidf_ridge: "Word TF-IDF + ridge regression (content)",
    style_gbm: "Function words, punctuation, sentence length + gradient boosting (style)",
    hybrid_gbm: "Style features + 100 TF-IDF topics + gradient boosting (both)",
    bge_ridge: "bge-base-en-v1.5 embeddings (500-token pieces, averaged) + ridge regression (meaning)",
    bge_hybrid_gbm: "Style features + bge-base-en-v1.5 embeddings (100 components) + gradient boosting (both)",
  };
  const BGE_MODELS = ["bge_ridge", "bge_hybrid_gbm"];

  // ------------------------------------------------------------------ bge
  // BAAI/bge-base-en-v1.5 in the browser with transformers.js (ONNX export
  // of the same weights). As embeddings.py: tokenize the whole text, split
  // into pieces of 500 tokens, embed "[CLS] piece [SEP]" (<= 502 tokens),
  // take the [CLS] vector, L2-normalise, average the pieces, normalise again.
  const BGE_LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
  const BGE_REPO = "Xenova/bge-base-en-v1.5";
  const CHUNK_TOKENS = 500;
  let bgeRuntime = null;

  async function loadBge(onStatus, lib) {
    if (bgeRuntime) return bgeRuntime;
    const T = lib || await import(BGE_LIB);
    let device = "wasm";
    try {
      if (typeof navigator !== "undefined" && navigator.gpu && await navigator.gpu.requestAdapter()) device = "webgpu";
    } catch (e) { /* no WebGPU */ }
    if (typeof window === "undefined") device = "cpu";
    const files = {};
    const progress = (p) => {
      if (!onStatus || p.status !== "progress" || !p.total) return;
      files[p.file] = [p.loaded, p.total];
      const [l, t] = Object.values(files).reduce((a, v) => [a[0] + v[0], a[1] + v[1]], [0, 0]);
      onStatus(`Downloading bge-base-en-v1.5: ${Math.round(l / 1e6)} of ${Math.round(t / 1e6)} MB (only the first time)...`);
    };
    const tokenizer = await T.AutoTokenizer.from_pretrained(BGE_REPO);
    const model = await T.AutoModel.from_pretrained(BGE_REPO, { dtype: "fp32", device, progress_callback: progress });
    bgeRuntime = { T, tokenizer, model, device };
    return bgeRuntime;
  }

  async function bgeEmbed(text, onStatus, lib) {
    const { T, tokenizer, model } = await loadBge(onStatus, lib);
    const ids = tokenizer.encode(text, { add_special_tokens: false });
    const dim = 768, mean = new Float64Array(dim);
    const nChunks = Math.ceil(ids.length / CHUNK_TOKENS);
    if (!nChunks) return new Float64Array(dim);
    // [CLS]/[SEP] ids: transformers.js 4 has no cls_token_id, so read them
    // from the encoding of an empty string ([CLS] [SEP] = [101, 102]).
    const [cls, sep] = tokenizer.encode("", { add_special_tokens: true });
    for (let c = 0; c < nChunks; c++) {
      if (onStatus) onStatus(`Running bge-base-en-v1.5: piece ${c + 1} of ${nChunks}...`);
      const piece = [cls, ...ids.slice(c * CHUNK_TOKENS, (c + 1) * CHUNK_TOKENS), sep];
      const n = piece.length;
      const out = await model({
        input_ids: new T.Tensor("int64", BigInt64Array.from(piece, BigInt), [1, n]),
        attention_mask: new T.Tensor("int64", new BigInt64Array(n).fill(1n), [1, n]),
        token_type_ids: new T.Tensor("int64", new BigInt64Array(n), [1, n]),
      });
      const h = out.last_hidden_state.data;       // [1, n, 768]: [CLS] is the first 768
      let norm = 0;
      for (let k = 0; k < dim; k++) norm += h[k] * h[k];
      norm = Math.max(Math.sqrt(norm), 1e-12);
      for (let k = 0; k < dim; k++) mean[k] += h[k] / norm / nChunks;
    }
    let norm = 0;
    for (let k = 0; k < dim; k++) norm += mean[k] * mean[k];
    norm = Math.max(Math.sqrt(norm), 1e-12);
    return mean.map((v) => v / norm);
  }

  function interval(name, p, meta) {
    const hw = meta.half_widths[name];
    return { pred: clip(p), lo80: clip(p - hw["80"]), hi80: clip(p + hw["80"]),
             lo95: clip(p - hw["95"]), hi95: clip(p + hw["95"]),
             description: MODELS[name], cv: meta.cv[name] || {} };
  }

  /* The two bge models (async: downloads ~440 MB the first time, then runs
   * the network on every 500-token piece). lib: transformers.js module, for
   * Node tests; the browser loads it from the CDN. */
  async function predictBge(model, rawText, onStatus, lib) {
    const meta = model.meta, b = model.bge;
    const text = preprocess(rawText, meta.max_words);
    const v = await bgeEmbed(text, onStatus, lib);
    return predictFromEmbedding(model, text, v);
  }

  function predictFromEmbedding(model, text, v) {
    const meta = model.meta, b = model.bge, D = b.dim, K = b.n_components;
    let ridge = b.ridge_intercept;
    for (let k = 0; k < D; k++) ridge += b.ridge_coef[k] * v[k];
    const comps = new Array(K).fill(0);
    for (let c = 0; c < K; c++) {
      let s = 0;
      for (let k = 0; k < D; k++) s += (v[k] - b.pca_mean[k]) * b.pca[c * D + k];
      comps[c] = s;
    }
    const styleX = styleVector(text, meta);
    return {
      bge_ridge: interval("bge_ridge", ridge, meta),
      bge_hybrid_gbm: interval("bge_hybrid_gbm", gbmPredict(model.bgeHybrid, styleX.concat(comps)), meta),
    };
  }

  /* load(name, kind) must return parsed JSON (kind "json") or an ArrayBuffer
   * (kind "bin"). Returns a model object for predict(). */
  async function init(load) {
    const [meta, vocab, idf, coef, svd, style, hybrid, bge, pca, bgeHybrid] = await Promise.all([
      load("meta.json", "json"), load("vocab.json", "json"), load("idf.f32", "bin"),
      load("ridge_coef.f32", "bin"), load("svd.f16", "bin"),
      load("style_gbm.json", "json"), load("hybrid_gbm.json", "json"),
      load("bge.json", "json"), load("bge_pca.f32", "bin"), load("bge_hybrid_gbm.json", "json"),
    ]);
    const index = new Map(vocab.map((t, i) => [t, i]));
    bge.pca = new Float32Array(pca);
    return { meta, index, idf: new Float32Array(idf), coef: new Float32Array(coef),
             svd: new Uint16Array(svd), style, hybrid, bge, bgeHybrid };
  }

  function clip(v) { return Math.min(Math.max(v, 1850), 1914); }

  /* text: one cleaned manuscript text (whitespace collapsed). The three
   * fast models; the bge models come from predictBge(). */
  function predict(model, rawText) {
    const meta = model.meta;
    const text = preprocess(rawText, meta.max_words);
    const vec = tfidfVector(text, model);
    const styleX = styleVector(text, meta);

    let ridge = meta.ridge_intercept;
    for (const [j, w] of vec) ridge += model.coef[j] * w;

    const K = meta.n_topics, V = meta.n_vocab, topics = new Array(K).fill(0);
    for (const [j, w] of vec) {
      for (let k = 0; k < K; k++) topics[k] += w * halfToFloat(model.svd[k * V + j]);
    }
    const preds = {
      tfidf_ridge: ridge,
      style_gbm: gbmPredict(model.style, styleX),
      hybrid_gbm: gbmPredict(model.hybrid, styleX.concat(topics)),
    };
    const out = {};
    for (const [name, p] of Object.entries(preds)) out[name] = interval(name, p, meta);
    return out;
  }

  const api = { init, predict, predictBge, predictFromEmbedding, bgeEmbed, textFromPages,
                cleanPage, collapse, preprocess, styleVector, tfidfVector, MODELS, BGE_MODELS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PeirceEngine = api;
})(typeof self !== "undefined" ? self : this);
