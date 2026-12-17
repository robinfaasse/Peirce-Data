/* Peirce Observatory: "How it works", a plain-language guide to the site.
 * Every number on this page is read from the exported model files
 * (meta.json, dataset.json, manuscripts.json, clusters.json), so it stays
 * right when the models are retrained and re-exported. */
(function () {
  "use strict";
  const P = window.PO, { $, fmt, esc } = P;
  const pct = (v) => Math.round(v * 100) + "%";
  const y1 = (v) => (+v).toFixed(1);

  const SECTIONS = [
    ["question", "The question"],
    ["data", "The data"],
    ["reading", "How a computer reads a text"],
    ["models", "Five ways to guess a year"],
    ["testing", "Testing honestly"],
    ["scores", "How good is it?"],
    ["ranges", "Ranges, not just a year"],
    ["maps", "The maps and clusters"],
    ["limits", "What to keep in mind"],
    ["glossary", "Glossary"],
  ];

  async function renderHow(host) {
    host.innerHTML = `<div class="skel"></div>`;
    let meta, ds, ms, cl;
    try {
      [meta, ds, ms, cl] = await Promise.all([P.load("meta.json"), P.load("dataset.json"), P.manuscripts(), P.load("clusters.json").catch(() => null)]);
    } catch (err) {
      host.innerHTML = `<div class="note err">Could not load the data: ${esc(err.message)}</div>`;
      return;
    }
    const best = meta.best, cv = meta.cv, b = cv[best], base = cv.baseline_median;
    const funnel = ds.funnel, nCat = funnel[0].n, nTrain = funnel[funnel.length - 1].n;
    const nAll = ms.length, nUndated = ms.filter((m) => !m.dated).length;
    const train = ms.filter((m) => m.train);
    const hw = meta.half_widths[best];
    const nFw = (meta.style_names || []).filter((n) => n.startsWith("fw_")).length, nStyle = (meta.style_names || []).length, nTopics = meta.n_topics, nVocab = meta.n_vocab;
    // coverage and error by period, out-of-fold, best model
    const period = (a, z) => {
      const g = train.filter((m) => m.date[0] >= a && m.date[0] < z);
      if (!g.length) return { n: 0, mae: 0, cov: 0 };
      return { n: g.length, mae: g.reduce((s, m) => s + Math.abs(m.m[best][0] - m.date[0]), 0) / g.length,
               cov: g.filter((m) => m.date[0] >= m.m[best][1] && m.date[0] <= m.m[best][2]).length / g.length };
    };
    const early = period(0, 1880), core = period(1890, 1911);
    const short = train.filter((m) => m.words < 300), shortCov = short.length ? short.filter((m) => m.date[0] >= m.m[best][1] && m.date[0] <= m.m[best][2]).length / short.length : null;
    const ranked = P.MODEL_NAMES.filter((n) => cv[n]).sort((a, z) => cv[a].MAE - cv[z].MAE);
    // an example manuscript: the first dated training manuscript of MS 1, else the first one
    const ex = train.find((m) => m.id === "MS-0001_hou02614c00003") || train[0];
    const nClU = cl ? cl.clusters.umap.length : null, nClT = cl ? cl.clusters.tsne.length : null;

    const sec = (id, title, body) => `<section class="block how-sec" id="how-${id}"><h2>${title}</h2>${body}</section>`;
    const fig = (svg, cap) => `<figure class="how-fig">${svg}<figcaption>${cap}</figcaption></figure>`;

    host.innerHTML = `<div class="how">
      <nav class="how-toc panel" aria-label="On this page"><b>On this page</b><ol>${SECTIONS.map(([id, t]) => `<li><button type="button" data-go="${id}">${t}</button></li>`).join("")}</ol></nav>
      <div class="how-body">
      ${sec("question", "The question", `
        <p>Charles S. Peirce (1839–1914) left about 100,000 manuscript pages. Many of them carry no date, which makes it hard to follow how his ideas changed.
        This site tries to <b>estimate the year a manuscript was written from its words alone</b>, by learning from the manuscripts whose dates are known.</p>
        ${fig(pipelineSvg(), "The whole idea in one line: a transcription goes in, the computer turns it into numbers, a model trained on dated manuscripts turns those numbers into a year and a range.")}`)}

      ${sec("data", "The data", `
        <p>Harvard's Houghton Library catalogues the Peirce papers (MS Am 1632) in <b>${fmt(nCat)}</b> records. The pages were transcribed automatically by an AI model (Google Gemini),
        from colour scans and from a 1966 microfilm. These transcriptions are drafts: most pages were never checked by a person.</p>
        <p>Step by step, records the models cannot use are left out: records without a transcription, empty ones, letters, and dated manuscripts whose date sources disagree by 4 years or more.
        What remains:</p>
        <div class="tiles"><div class="tile"><div class="num">${fmt(nAll)}</div><div class="lab">manuscripts by Peirce with text</div></div>
          <div class="tile"><div class="num">${fmt(nTrain)}</div><div class="lab">with a reliable date: these teach the models</div></div>
          <div class="tile"><div class="num">${fmt(nUndated)}</div><div class="lab">undated: these are the ones we want to date</div></div></div>
        <p>Before any learning, the text is <b>cleaned</b>: words Peirce crossed out are removed, his insertions are kept, notes by the AI transcriber and archive stamps are dropped.
        Every year written in the text (1800–1929) is replaced by a placeholder, so a model cannot simply read off a date that the cataloguers also used. See <a href="#/pipeline">From catalogue to training set</a> for the details.</p>`)}

      ${sec("reading", "How a computer reads a text", `
        <p>A model cannot read like a person. It needs every manuscript as a list of numbers. We use two kinds of clues:</p>
        <div class="grid2 how-cards">
          <div class="panel"><h3>What it is about</h3><p>Count how often each word (and each pair of words) appears, out of ${fmt(nVocab)} words and pairs.
            Words that appear in almost every text ("the", "is") count little; rarer, telling words ("pragmaticism", "existential graph") count a lot.
            This is called <b>TF-IDF</b>. Because Peirce's interests shifted over time, the topic says something about the period.</p></div>
          <div class="panel"><h3>How it is written</h3><p>Measure habits that do not depend on the topic: how often he uses ${fmt(nFw)} small words like "of", "which", "hence",
            how many commas and semicolons per sentence, how long his words and sentences are. Writers' habits drift slowly over a lifetime, so <b>style</b> is a clock too.</p></div>
        </div>
        <p>The best model combines both: ${fmt(nStyle)} style numbers plus ${fmt(nTopics)} "topics", a compressed summary of the word counts. So each manuscript becomes a list of ${fmt(nStyle + nTopics)} numbers.</p>`)}

      ${sec("models", "Five ways to guess a year", `
        <p>A <b>model</b> is a rule, learned from the ${fmt(nTrain)} dated manuscripts, that turns those numbers into a year. We built five, each using different clues:</p>
        <div class="tablewrap"><table class="data"><thead><tr><th>Model</th><th>Clues it uses</th><th>How it learns, in plain words</th><th class="n">Average error</th></tr></thead><tbody>
          ${ranked.map((n) => `<tr class="${n === best ? "best" : ""}"><td class="mono">${n}${n === best ? " ★" : ""}</td><td>${CLUES[n]}</td><td>${LEARNS[n]}</td><td class="n">${y1(cv[n].MAE)} years</td></tr>`).join("")}
        </tbody></table></div>
        <p class="status" style="margin-top:8px">★ = best in testing, used by default across the site. "bge" is a pretrained language model (bge-base-en-v1.5) that turns text into a "meaning vector"; it was trained on modern English, which may be why it does worst here.</p>`)}

      ${sec("testing", "Testing honestly", `
        <p>A model that is tested on manuscripts it has already seen looks better than it is. So we use <b>cross-validation</b>: split the dated manuscripts into 5 groups,
        train on 4, predict the 5th, and repeat until every manuscript has been predicted once by a model that never saw it.</p>
        ${fig(foldsSvg(), "Five rounds of training and testing. Every manuscript is predicted exactly once, by a model trained without it.")}
        <p>Two extra rules keep the test fair. <b>Drafts stay together</b>: Peirce often wrote several drafts of one text, and those are almost the same, so all drafts of a work go into the same group.
        And <b>years in the text are hidden</b>, as said above. All numbers on this site (errors, ranges, the dates of dated manuscripts on the charts) come from this test.</p>`)}

      ${sec("scores", "How good is it?", `
        <div class="tiles"><div class="tile"><div class="num">${y1(b.MAE)} y</div><div class="lab">average error of the best model</div></div>
          <div class="tile"><div class="num">${y1(b.median_AE)} y</div><div class="lab">typical error (half are closer)</div></div>
          <div class="tile"><div class="num">${pct(b.within_5y)}</div><div class="lab">within 5 years of the real date</div></div>
          <div class="tile"><div class="num">${y1(base.MAE)} y</div><div class="lab">error of always guessing ${Math.round(ds.median_year)}</div></div></div>
        <p>The <b>average error</b> (MAE, mean absolute error) is how many years an estimate is off, on average, ignoring whether it is too early or too late.
        The best model, <code>${best}</code>, is off by ${y1(b.MAE)} years on average; half its estimates are within ${y1(b.median_AE)} years.
        A lazy guess, always answering the middle year ${Math.round(ds.median_year)}, is off by ${y1(base.MAE)} years. So the words clearly carry date information.</p>
        <p>For comparison: where two experts dated the same manuscript, they differ by less than a year on average. The models are useful for a first guess and for sorting, not as a replacement for a scholar.</p>
        <p>The error depends a lot on the period. For manuscripts from 1890–1910, where most training examples are, the average error is <b>${y1(core.mae)} years</b>;
        before 1880 it is <b>${y1(early.mae)} years</b> (${fmt(early.n)} examples). See <a href="#/models">Models &amp; accuracy</a>.</p>`)}

      ${sec("ranges", "Ranges, not just a year", `
        <p>Every estimate comes with an <b>80% range</b> and a <b>95% range</b>. An 80% range means: in testing, the real date fell inside ranges like this 8 times out of 10.</p>
        ${fig(rangeSvg(ex, best), `Example: MS ${esc(ex.robin)}, "${esc(ex.title)}". Catalogue date ${ex.date[1]}${ex.date[2] !== ex.date[1] ? "–" + ex.date[2] : ""}; ${best} estimates ${Math.round(ex.m[best][0])}, 80% range ${Math.floor(ex.m[best][1])}–${Math.ceil(ex.m[best][2])}.`)}
        <p>The ranges are built from the test errors (a method called <b>conformal prediction</b>): if 80% of test errors were smaller than about ${Math.round(hw["80"])} years,
        the 80% range is the estimate plus or minus about ${Math.round(hw["80"])} years. For <code>${best}</code> the 80% range held the true date for ${pct(b.coverage_80)} of the manuscripts, and the 95% range for ${pct(b.coverage_95)}.</p>
        <p>The catch: the width is the same for every manuscript. It is right on average, but in 1890–1910 it holds ${pct(core.cov)} of the time, and before 1880 only ${pct(early.cov)}.
        ${shortCov !== null ? `For very short texts (under 300 words) it holds ${pct(shortCov)} of the time.` : ""} The estimate page warns when a text is short or looks early.</p>`)}

      ${sec("maps", "The maps and clusters", `
        <p>Each manuscript is a list of ${fmt(nStyle + nTopics)} numbers, which nobody can picture. <b>t-SNE</b> and <b>UMAP</b> squeeze those lists onto a flat map,
        trying to keep manuscripts that are similar close together, like a city map where neighbours are texts that write alike about similar things.
        Distances between far-apart groups mean little; what counts is who sits next to whom.</p>
        <p><b>HDBSCAN</b> then looks for dense groups of dots on each map${nClU ? ` (${nClU} on the UMAP map, ${nClT} on the t-SNE map)` : ""} and leaves scattered dots unassigned (grey) instead of forcing them into a group.
        Each cluster is described by its most common topic, its typical words and its median year. If a cluster's years are close together, the features clearly carry date information.
        The clusters are a way to explore; the dating models do not use them. See <a href="#/map">Maps &amp; clusters</a>.</p>`)}

      ${sec("limits", "What to keep in mind", `
        <ul class="how-list">
          <li><b>Pulled to the 1890s.</b> Most examples are from 1890–1910, so the models tend to place early manuscripts too late. An estimate before 1885 deserves extra doubt.</li>
          <li><b>Short texts are hard.</b> A few hundred words give few clues; the undated manuscripts are often short (median ${fmt(ds.median_words_undated)} words vs ${fmt(ds.median_words_train)} for the dated ones).</li>
          <li><b>Machine transcriptions.</b> The text comes from automatic transcription, mostly not proofread; the microfilm versions contain more errors than the colour scans.</li>
          <li><b>Catalogue dates are not perfect either.</b> The "real" dates the models learn from are the experts' estimates, sometimes a range of a few years.</li>
          <li><b>Topic can mislead.</b> A model that learns that reviews were written around 1900 may date any review to 1900. That is why a topic-free style model is in the comparison.</li>
        </ul>`)}

      ${sec("glossary", "Glossary", `<dl class="how-gloss">${GLOSSARY.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join("")}</dl>`)}
      </div></div>`;
    host.querySelector(".how-toc").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-go]");
      if (!btn) return;
      const el = $("how-" + btn.dataset.go);
      const top = el.getBoundingClientRect().top + window.scrollY - ($("topbar").offsetHeight + 12);
      window.scrollTo({ top, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  }

  const CLUES = {
    tfidf_ridge: "Words and word pairs (topic)",
    style_gbm: "Writing habits only (style)",
    hybrid_gbm: "Style + 100 topics",
    bge_ridge: "Meaning vector from a pretrained language model",
    bge_hybrid_gbm: "Style + meaning vector",
  };
  const LEARNS = {
    tfidf_ridge: "Gives every word a weight towards \"earlier\" or \"later\" and adds them up (ridge regression).",
    style_gbm: "Asks hundreds of small yes/no questions (\"many semicolons?\") and combines the answers (gradient boosting).",
    hybrid_gbm: "Same yes/no questions, on style and topics together (gradient boosting).",
    bge_ridge: "Weights the meaning vector towards earlier or later (ridge regression).",
    bge_hybrid_gbm: "Yes/no questions on style and meaning together (gradient boosting).",
  };
  const GLOSSARY = [
    ["Average error (MAE)", "Mean absolute error: how many years the estimates are off on average, whether too early or too late."],
    ["Median error", "Half of the estimates are closer than this, half further off. Less sensitive to a few very wrong guesses than the average."],
    ["Within ±5 years", "Share of manuscripts whose estimate is at most 5 years from the catalogue date."],
    ["Baseline", "A deliberately lazy guess (always the middle year) that any useful model must beat."],
    ["Cross-validation", "Testing by rotation: train on part of the data, test on the rest, repeat until everything has been tested once."],
    ["Out-of-fold", "An estimate made by a model that did not see that manuscript during training."],
    ["80% / 95% range", "An interval that, in testing, contained the true date 80% or 95% of the time."],
    ["Conformal prediction", "A way to build such ranges from the errors seen in testing, without assumptions about their shape."],
    ["TF-IDF", "Word counts that give rare, telling words more weight than common ones."],
    ["Topics (SVD)", "A compression of the word counts into 100 numbers that capture which words tend to go together."],
    ["Style features", "Topic-free measurements of writing: rates of function words and punctuation, word and sentence length."],
    ["Ridge regression", "A weighted sum of the features, with a penalty that keeps the weights modest so the model does not memorise."],
    ["Gradient boosting", "Many small decision trees, each correcting the mistakes of the previous ones."],
    ["Embedding (bge)", "A list of numbers a pretrained language model assigns to a text so that texts with similar meaning get similar lists."],
    ["t-SNE / UMAP", "Methods that draw high-dimensional data as a 2D map, keeping similar items close."],
    ["HDBSCAN", "A clustering method that finds dense groups of points and leaves sparse ones unassigned."],
    ["Robin number", "The manuscript number in Richard Robin's 1967 catalogue of the Peirce papers (MS 1, MS 2, ...)."],
  ];

  // ------------------------------------------------------------ figures
  function pipelineSvg() {
    const W = 860, H = 120, boxes = [["Transcription", "the words of one manuscript"], ["Cleaning", "corrections applied, years hidden"],
      ["Numbers", "style + topics"], ["Model", "learned from dated ones"], ["Year + range", "e.g. 1898, 80%: 1889–1907"]];
    const bw = 150, gap = (W - boxes.length * bw) / (boxes.length - 1);
    let s = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="From transcription to year estimate"><defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="var(--accent)"/></marker></defs>`;
    boxes.forEach(([t, d], i) => {
      const x = i * (bw + gap), last = i === boxes.length - 1;
      s += `<rect x="${x}" y="22" width="${bw}" height="70" rx="12" style="fill:${last ? "rgba(255,181,71,.12)" : "rgba(94,225,255,.07)"};stroke:${last ? "var(--est)" : "rgba(94,225,255,.45)"}"/>
        <text x="${x + bw / 2}" y="52" text-anchor="middle" class="ink" style="font-size:14px;font-weight:600">${t}</text>
        <text x="${x + bw / 2}" y="72" text-anchor="middle" style="font-size:10.5px">${d}</text>`;
      if (!last) s += `<line x1="${x + bw + 6}" x2="${x + bw + gap - 8}" y1="57" y2="57" style="stroke:var(--accent);stroke-width:2" marker-end="url(#arr)"/>`;
    });
    return s + `</svg>`;
  }

  function foldsSvg() {
    const W = 760, rowH = 26, H = 5 * rowH + 30, left = 70, cw = (W - left) / 5;
    let s = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="Five-fold cross-validation">`;
    for (let r = 0; r < 5; r++) {
      s += `<text x="${left - 10}" y="${r * rowH + 18}" text-anchor="end">Round ${r + 1}</text>`;
      for (let c = 0; c < 5; c++) {
        const test = c === r;
        s += `<rect x="${left + c * cw + 2}" y="${r * rowH + 4}" width="${cw - 4}" height="${rowH - 8}" rx="5" style="fill:${test ? "var(--est)" : "rgba(94,225,255,.35)"}"/>`;
      }
    }
    s += `<rect x="${left}" y="${H - 18}" width="12" height="10" rx="3" style="fill:rgba(94,225,255,.35)"/><text x="${left + 18}" y="${H - 9}">train on these</text>
      <rect x="${left + 140}" y="${H - 18}" width="12" height="10" rx="3" style="fill:var(--est)"/><text x="${left + 158}" y="${H - 9}">predict these</text>`;
    return s + `</svg>`;
  }

  function rangeSvg(m, best) {
    const W = 760, H = 110, left = 20, right = 20;
    const [p, lo, hi] = m.m[best];
    const a = Math.floor(Math.min(lo, m.date[1]) / 5) * 5 - 5, z = Math.ceil(Math.max(hi, m.date[2]) / 5) * 5 + 5;
    const x = (v) => left + (v - a) / (z - a) * (W - left - right);
    let s = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="An estimate with its range">`;
    for (let t = a; t <= z; t += 5) s += `<line x1="${x(t)}" x2="${x(t)}" y1="10" y2="${H - 26}" style="stroke:var(--grid)"/><text x="${x(t)}" y="${H - 8}" text-anchor="middle">${t}</text>`;
    s += `<rect x="${x(lo)}" y="44" width="${x(hi) - x(lo)}" height="22" rx="8" style="fill:var(--est);opacity:.3"/>
      <text x="${(x(lo) + x(hi)) / 2}" y="38" text-anchor="middle" style="fill:var(--est)">80% range</text>
      <circle class="glow-s2" cx="${x(p)}" cy="55" r="8" style="fill:var(--est)"/>
      <rect x="${x(m.date[1])}" y="74" width="${Math.max(x(m.date[2] + 1) - x(m.date[1]), 4)}" height="8" rx="4" style="fill:var(--s1)"/>
      <text x="${x(m.date[2] + 1) + 8}" y="82" style="fill:var(--s1)">catalogue date</text>`;
    return s + `</svg>`;
  }

  window.POHow = { renderHow };
})();
