/* Peirce Observatory: the eight sub-apps (and the manuscript page).
 * Each app has a small dashboard preview (mini) and a full view (render). */
(function () {
  "use strict";
  const P = window.PO, { $, fmt, esc } = P;
  const ARROW = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>`;
  const yr = (v) => Math.round(v);

  // ------------------------------------------------------------ minis
  function miniSpark(values, colors, W = 400, H = 90) {
    // stacked mini bars; values: array of series arrays
    const n = values[0].length, slot = W / n, bw = Math.max(slot - 1.2, 1);
    const tot = values[0].map((_, i) => values.reduce((s, v) => s + v[i], 0));
    const max = Math.max(...tot, 1);
    let s = `<svg class="mini" viewBox="0 0 ${W} ${H + 16}" aria-hidden="true">`;
    for (let i = 0; i < n; i++) {
      let base = H;
      values.forEach((v, k) => {
        const h = v[i] / max * (H - 4);
        if (h > 0) s += `<rect class="glow-${k ? "s2" : "s1"}" x="${i * slot}" y="${base - h}" width="${bw}" height="${h}" rx="1" style="fill:${colors[k]}"/>`;
        base -= h;
      });
    }
    s += `<line x1="0" x2="${W}" y1="${H}" y2="${H}" style="stroke:var(--grid)"/>`;
    [1860, 1880, 1900].forEach((t) => { s += `<text x="${(t - 1850) * slot}" y="${H + 13}">${t}</text>`; });
    return s + `</svg>`;
  }

  // ------------------------------------------------------------ apps
  const APPS = [];

  // 01 ---------------------------------------------------------------- Estimate
  APPS.push({
    id: "estimate", no: "01", title: "Estimate a date", span: "span-7",
    blurb: "Paste a transcription or upload pages. Five models give a year with 80% and 95% ranges, right in your browser.",
    mini(ms) {
      const ex = ms.find((m) => m.id === "MS-0001_hou02614c00003") || ms[0];
      const [p, lo, hi] = ex.m.hybrid_gbm;
      const W = 640, left = 120, rowH = 22, H = 5 * rowH + 18, x = (v) => left + (v - 1850) / 65 * (W - left - 10);
      let c = `<svg class="mini" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
      [1860, 1880, 1900].forEach((t) => { c += `<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="${H - 16}" style="stroke:var(--grid)"/><text x="${x(t)}" y="${H - 3}" text-anchor="middle">${t}</text>`; });
      c += `<rect x="${x(ex.date[1])}" y="0" width="${x(ex.date[2] + 1) - x(ex.date[1])}" height="${H - 16}" style="fill:var(--s1);opacity:.18"/>`;
      P.MODEL_NAMES.forEach((n, i) => {
        const [q, a, b] = ex.m[n], cy = i * rowH + rowH / 2;
        c += `<text class="lbl" x="${left - 8}" y="${cy + 4}" text-anchor="end">${n}</text>`;
        c += `<rect x="${x(a)}" y="${cy - 6}" width="${x(b) - x(a)}" height="12" rx="4" style="fill:var(--est);opacity:.3"/>`;
        c += `<circle class="glow-s2" cx="${x(q)}" cy="${cy}" r="5" style="fill:var(--est)"/>`;
      });
      c += `</svg>`;
      return `<div class="m-est-wrap">${c}<div class="m-est"><div class="paper">supposed. The essential suppositions may be considerably modified in inessential respects,
        so as to remain essentially the same. &hellip; It is possible to develope, and in fact I have developed, a system of mathematics in which
        <s>there is</s> only one value is positively supposed&hellip;</div>
        <div class="big"><div class="rg">Example: MS ${esc(ex.robin)}</div><div class="yr">${yr(p)}</div>
        <div class="rg">hybrid_gbm · 80%: ${Math.floor(lo)}&ndash;${Math.ceil(hi)}</div><div class="rg">catalogue: ${ex.date[1]}&ndash;${ex.date[2]}</div></div></div></div>`;
    },
    render: renderEstimate,
  });

  // 02 ---------------------------------------------------------------- Library
  APPS.push({
    id: "library", no: "02", title: "Manuscript library", span: "span-5",
    blurb: "Search and filter all 1,620 manuscripts by title, number, topic and date; open any one to read it.",
    mini(ms) {
      const pick = ["MS-0001_hou02614c00003"].concat(ms.filter((m, i) => i % 397 === 120).map((m) => m.id)).slice(0, 4);
      const rows = pick.map((id) => ms.find((m) => m.id === id)).filter(Boolean);
      return `<div class="m-lib"><div class="search"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="7" cy="7" r="5"/><path d="M11 11l3.5 3.5"/></svg>Search 1,620 manuscripts&hellip;</div>
        <ul>${rows.map((m) => `<li><span>${esc(m.title)}</span><span>${m.dated ? m.date[1] : "~" + yr(m.m.hybrid_gbm[0])}</span></li>`).join("")}</ul></div>`;
    },
    render: renderLibrary,
  });

  // 03 ---------------------------------------------------------------- Timeline
  APPS.push({
    id: "timeline", no: "03", title: "Timeline", span: "span-5",
    blurb: "How much Peirce wrote on each topic, year by year: one stacked dot per manuscript, dated or estimated. Zoom into any period.",
    mini(ms) {
      const W = 400, H = 96, x = (v) => (v - 1850) / 65 * W;
      let s = `<svg class="mini" viewBox="0 0 ${W} ${H + 16}" aria-hidden="true">`;
      [1860, 1880, 1900].forEach((t) => { s += `<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="${H}" style="stroke:var(--grid)"/><text x="${x(t)}" y="${H + 13}" text-anchor="middle">${t}</text>`; });
      let d = "", u = "";
      for (const m of ms) {
        const c = `<circle cx="${x(m.dated ? m.date[0] : m.m.hybrid_gbm[0]).toFixed(1)}" cy="${(4 + P.jitter(m.id) * (H - 8)).toFixed(1)}" r="1.5"/>`;
        if (m.dated) d += c; else u += c;
      }
      return s + `<g class="glow-s2" style="fill:var(--s2);opacity:.75">${u}</g><g class="glow-s1" style="fill:var(--s1);opacity:.8">${d}</g></svg>`;
    },
    render: renderTimeline,
  });

  // 04 ---------------------------------------------------------------- Per year
  APPS.push({
    id: "per-year", no: "04", title: "Manuscripts per year", span: "span-4",
    blurb: "How many manuscripts Peirce wrote each year: dated ones, with the estimated undated ones stacked on top.",
    mini(ms) {
      const d = new Array(65).fill(0), u = new Array(65).fill(0);
      for (const m of ms) {
        const i = Math.min(Math.max(Math.floor(m.dated ? m.date[0] : m.m.hybrid_gbm[0]) - 1850, 0), 64);
        (m.dated ? d : u)[i]++;
      }
      return miniSpark([d, u], ["var(--s1)", "var(--s2)"]);
    },
    render: renderPerYear,
  });

  // 05 ---------------------------------------------------------------- Map
  APPS.push({
    id: "map", no: "05", title: "Maps & clusters", span: "span-4",
        blurb: "UMAP and t-SNE maps of style and topic, with HDBSCAN clusters: manuscripts that write alike sit together.",
    mini(ms, ds, meta, cl) {
      const W = 400, H = 200, side = H;
      const pts = cl ? ms.map((m, i) => ({ xy: cl.umap[i], k: cl.labels.umap[i] })) : ms.map((m) => ({ xy: m.xy, k: -2, y: m.dated ? m.date[0] : m.m.hybrid_gbm[0] }));
      const e = P.mapExtent(pts, "xy");
      const sx = (v) => (W - side) / 2 + (v - e[0]) / (e[1] - e[0]) * side, sy = (v) => (e[3] - v) / (e[3] - e[2]) * H;
      let s = `<svg class="mini" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
      for (const p of pts.sort((a, b) => (a.k >= 0) - (b.k >= 0))) {
        const c = p.k === -2 ? P.yearColor(p.y) : P.clusterColor(p.k);
        s += `<circle cx="${sx(p.xy[0]).toFixed(1)}" cy="${sy(p.xy[1]).toFixed(1)}" r="${p.k === -1 ? 1 : 1.5}" fill="${c}"/>`;
      }
      return s + `</svg>`;
    },
    render: renderMap,
  });

  // 06 ---------------------------------------------------------------- Models
  APPS.push({
    id: "models", no: "06", title: "Models & accuracy", span: "span-4",
    blurb: "Five models compared in grouped cross-validation: mean error, ranges that hold, and where they go wrong.",
    mini(ms, ds, meta) {
      const names = P.MODEL_NAMES.slice().sort((a, b) => meta.cv[a].MAE - meta.cv[b].MAE).concat(["baseline_median"]);
      const W = 400, rowH = 19, H = names.length * rowH, left = 112, max = 10;
      let s = `<svg class="mini" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
      names.forEach((n, i) => {
        const v = meta.cv[n].MAE, w = v / max * (W - left - 40), y = i * rowH;
        const best = n === meta.best, base = n === "baseline_median";
        s += `<text x="${left - 8}" y="${y + 12}" text-anchor="end" style="font-family:var(--mono);font-size:10.5px">${base ? "baseline" : n}</text>`;
        s += `<rect class="${best ? "glow-s1" : ""}" x="${left}" y="${y + 3}" width="${w}" height="11" rx="3" style="fill:${base ? "var(--muted)" : "var(--s1)"};opacity:${best ? 1 : base ? .4 : .55}"/>`;
        s += `<text x="${left + w + 6}" y="${y + 12}">${v.toFixed(1)} y</text>`;
      });
      return s + `</svg>`;
    },
    render: renderModels,
  });

  // 07 ---------------------------------------------------------------- Pipeline
  APPS.push({
    id: "pipeline", no: "07", title: "From catalogue to training set", span: "span-6",
    blurb: "How 2,509 catalogue records became 914 training manuscripts, and how the transcriptions were cleaned.",
    mini(ms, ds) {
      const W = 520, rowH = 17, H = ds.funnel.length * rowH, left = 190, max = ds.funnel[0].n;
      let s = `<svg class="mini" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
      ds.funnel.forEach((f, i) => {
        const w = f.n / max * (W - left - 48), y = i * rowH;
        s += `<text x="${left - 8}" y="${y + 11}" text-anchor="end">${esc(f.label)}</text>`;
        s += `<rect class="glow-s1" x="${left}" y="${y + 2}" width="${w}" height="10" rx="3" style="fill:var(--s1);opacity:${0.35 + 0.65 * i / (ds.funnel.length - 1)}"/>`;
        s += `<text x="${left + w + 6}" y="${y + 11}">${fmt(f.n)}</text>`;
      });
      return s + `</svg>`;
    },
    render: renderPipeline,
  });

  // 08 ---------------------------------------------------------------- Composition
  APPS.push({
    id: "composition", no: "08", title: "Dataset composition", span: "span-6",
    blurb: "Years, text length, topics and sources of the training set compared with the undated manuscripts.",
    mini(ms, ds) {
      const n = 6, W = 520, rowH = 17, H = n * rowH, left = 100;
      const max = Math.max(...ds.category_train.slice(0, n), ...ds.category_undated.slice(0, n));
      let s = `<svg class="mini" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
      for (let i = 0; i < n; i++) {
        const y = i * rowH, a = ds.category_train[i] / max * (W - left - 30), b = ds.category_undated[i] / max * (W - left - 30);
        s += `<text x="${left - 8}" y="${y + 11}" text-anchor="end">${esc(ds.categories[i])}</text>`;
        s += `<rect class="glow-s1" x="${left}" y="${y + 2}" width="${a}" height="5" rx="2" style="fill:var(--s1)"/>`;
        s += `<rect class="glow-s2" x="${left}" y="${y + 8.5}" width="${b}" height="5" rx="2" style="fill:var(--s2)"/>`;
      }
      return s + `</svg>`;
    },
    render: renderComposition,
  });

  // ================================================================ views
  function loading(host) { host.innerHTML = `<div class="skel"></div>`; }
  function fail(host, err) { host.innerHTML = `<div class="note err">Could not load the data: ${esc(err.message)}</div>`; }

  // ---------------------------------------------------------- 01 estimate
  let engineModel = null, engineLoading = null;
  function loadEngine() {
    if (!engineLoading) {
      engineLoading = PeirceEngine.init(async (name, kind) => {
        const res = await fetch("../model/" + name + "?v=202612051520");
        if (!res.ok) throw new Error(name + ": HTTP " + res.status);
        return kind === "json" ? res.json() : res.arrayBuffer();
      }).then((m) => (engineModel = m));
      engineLoading.catch(() => { engineLoading = null; });
    }
    return engineLoading;
  }
  const est = { tab: "paste", files: [], folder: [], text: "", last: null };

  async function renderEstimate(host) {
    host.innerHTML = `
      <figure class="ruler panel" style="padding:14px 20px 8px"><svg id="ruler-svg" aria-hidden="true"></svg>
        <figcaption class="cap" id="ruler-cap">Dated manuscripts per year, 1850 to 1914. Your estimate appears here.</figcaption></figure>
      <div class="panel">
        <div class="tabs" role="tablist">
          <button role="tab" data-tab="paste">Paste text</button>
          <button role="tab" data-tab="files">Upload .txt files</button>
          <button role="tab" data-tab="folder">Upload manuscript folder</button>
        </div>
        <div id="tab-paste"><textarea id="text" placeholder="Paste a transcription here (tags like [del]...[/del] are cleaned the same way as the training data)..."></textarea></div>
        <div id="tab-files" class="hidden"><div class="drop" id="drop-files">
          Drop one or more .txt files here (pages are sorted like the cleaning script),
          or <label>choose files<input type="file" id="in-files" accept=".txt,text/plain" multiple></label>.
          <div class="filelist" id="list-files"></div></div></div>
        <div id="tab-folder" class="hidden"><div class="drop" id="drop-folder">
          Choose a raw manuscript folder, e.g. <code>data/manuscripts/MS-0001_hou02614c00003</code>, with <code>iiif/</code> and/or <code>microfilm/</code> inside:
          <label>choose folder<input type="file" id="in-folder" webkitdirectory directory multiple></label>.
          <div class="filelist" id="list-folder"></div></div></div>
        <div class="actions">
          <button class="go" id="go" disabled>Estimate date</button>
          <button class="ghost" id="sample" type="button">Try a sample manuscript</button>
          <label class="opt"><input type="checkbox" id="use-bge"> Include the two bge models (first time: downloads bge-base-en-v1.5, about 440 MB, then cached)</label>
          <span class="status" id="status" role="status"></span>
        </div>
      </div>
      <div id="result"></div>`;
    const setStatus = (s) => { const el = $("status"); if (el) el.textContent = s; };
    const syncTabs = () => {
      host.querySelectorAll(".tabs button").forEach((x) => x.setAttribute("aria-selected", x.dataset.tab === est.tab));
      ["paste", "files", "folder"].forEach((t) => $("tab-" + t).classList.toggle("hidden", t !== est.tab));
    };
    host.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => { est.tab = b.dataset.tab; syncTabs(); }));
    syncTabs();
    $("text").value = est.text;
    $("text").addEventListener("input", (e) => { est.text = e.target.value; });
    const showList = (el, files) => {
      if (!files.length) { el.textContent = ""; return; }
      const names = files.slice(0, 8).map((f) => f.webkitRelativePath || f.name);
      el.textContent = `${files.length} file(s): ${names.join(", ")}${files.length > 8 ? ", ..." : ""}`;
    };
    const txtOnly = (list) => [...list].filter((f) => f.name.toLowerCase().endsWith(".txt"));
    $("in-files").addEventListener("change", (e) => { est.files = txtOnly(e.target.files); showList($("list-files"), est.files); });
    $("in-folder").addEventListener("change", (e) => { est.folder = txtOnly(e.target.files); showList($("list-folder"), est.folder); });
    showList($("list-files"), est.files); showList($("list-folder"), est.folder);
    const drop = $("drop-files");
    ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => { est.files = txtOnly(e.dataTransfer.files); showList($("list-files"), est.files); });

    // ruler
    let rulerCounts = null, mark = null;
    const drawRuler = () => {
      const svg = $("ruler-svg");
      if (!svg) return;
      const W = svg.clientWidth, base = 40, A = 1850, B = 1915;
      if (!W) return;
      const x = (v) => (Math.min(Math.max(v, A), B) - A) / (B - A) * W;
      let s = `<line class="tk" x1="0" x2="${W}" y1="${base}" y2="${base}"/>`;
      if (rulerCounts) {
        const max = Math.max(...rulerCounts.c), bw = Math.max(W / (B - A) - 2, 1);
        rulerCounts.y.forEach((y, i) => {
          const h = Math.max(rulerCounts.c[i] / max * (base - 4), rulerCounts.c[i] ? 1.5 : 0);
          if (h) s += `<rect class="bar" x="${x(y) + 1}" y="${base - h}" width="${bw}" height="${h}"/>`;
        });
      }
      for (let t = A; t <= 1914; t++) {
        const dec = t % 10 === 0;
        s += `<line class="tk" x1="${x(t)}" x2="${x(t)}" y1="${base}" y2="${base + (dec ? 9 : 4)}" stroke-width="${dec ? 1.2 : .6}"/>`;
        if (dec && (W > 520 || t % 20 === 10) && x(1914) - x(t) > 40) s += `<text x="${x(t)}" y="${base + 22}" text-anchor="${t === A ? "start" : "middle"}">${t}</text>`;
      }
      s += `<text x="${W}" y="${base + 22}" text-anchor="end">1914</text><g class="mk" id="ruler-mk"></g>`;
      svg.innerHTML = s;
      if (mark) {
        const g = $("ruler-mk"), px = x(mark.pred), right = px > W - 60;
        g.innerHTML = `<rect x="${x(mark.lo) - px}" y="-2" width="${Math.max(x(mark.hi) - x(mark.lo), 2)}" height="44" rx="2"/>
          <line x1="0" x2="0" y1="-6" y2="44"/><text x="${right ? -7 : 7}" y="9" text-anchor="${right ? "end" : "start"}">${yr(mark.pred)}</text>`;
        g.style.transform = `translateX(${px}px)`;
        requestAnimationFrame(() => g.classList.add("on"));
      }
    };
    P.load("dataset.json").then((d) => { rulerCounts = { y: d.years, c: d.year_counts }; drawRuler(); }).catch(drawRuler);
    drawRuler();
    const markRuler = (name, m) => {
      mark = { pred: m.pred, lo: m.lo80, hi: m.hi80 };
      $("ruler-cap").textContent = `Your text: ${name} estimates ${yr(m.pred)}, 80% range ${Math.floor(m.lo80)} to ${Math.ceil(m.hi80)}. Bars: dated manuscripts per year.`;
      drawRuler();
    };

    const render = (r) => {
      est.last = r;
      const out = $("result");
      if (!out) return;
      if (r.error) { out.innerHTML = `<div class="note err">${esc(r.error)}</div>`; return; }
      const names = Object.keys(r.models);
      let h = `<div class="panel" style="margin-top:20px"><h2>Result</h2><div class="meta">${fmt(r.n_words)} words, from ${esc(r.source)}${r.n_pages ? ` (${r.n_pages} page${r.n_pages === 1 ? "" : "s"})` : ""}</div>`;
      h += r.warnings.map((w) => `<div class="note warn">${esc(w)}</div>`).join("");
      h += estChart(r.models, names, null, Math.max(320, out.clientWidth - 46));
      h += `<div class="meta" style="font-size:.8rem">Dot: estimate. Dark bar: 80% range. Light bar: 95% range.</div>`;
      h += `<div class="cards">` + names.map((n) => estCard(n, r.models[n], n === r.best)).join("") +
        (r.pending || []).map((n) => `<div class="card pending"><h3>${esc(n)}</h3><div class="desc">${esc(PeirceEngine.MODELS[n])}</div><div class="status">Running bge-base-en-v1.5...</div></div>`).join("") + `</div></div>`;
      out.innerHTML = h;
      const lead = r.best && r.models[r.best] ? r.best : names[0];
      if (lead) markRuler(lead, r.models[lead]);
    };
    if (est.last) render(est.last);

    if (!engineModel) setStatus("Loading models (about 24 MB, once)...");
    loadEngine().then(() => { if ($("go")) { $("go").disabled = false; setStatus("Ready."); } })
      .catch((err) => { setStatus(""); render({ error: "Could not load the models: " + err.message }); });

    $("sample").addEventListener("click", async () => {
      setStatus("Fetching a sample manuscript from GitHub...");
      try {
        const [ms, pg] = await Promise.all([P.manuscripts(), P.load("pages.json")]);
        const pool = ms.filter((m) => m.train && m.words > 1500 && m.words < 8000 && (pg.manuscripts[m.id] || {})[m.src]);
        const m = pool[Math.floor(Math.random() * pool.length)], list = pg.manuscripts[m.id][m.src].slice(0, 8);
        const texts = await Promise.all(list.map((f) => fetch(pg.raw_base + m.id + "/" + m.src + "/" + f).then((r) => (r.ok ? r.text() : ""))));
        est.text = texts.join("\n\n"); est.tab = "paste"; syncTabs(); $("text").value = est.text;
        setStatus(`Loaded the first ${list.length} pages of MS ${m.robin}, "${m.title}" (catalogue date ${m.date[1]}${m.date[2] !== m.date[1] ? "-" + m.date[2] : ""}). Press Estimate.`);
      } catch (err) { setStatus("Could not fetch a sample: " + err.message); }
    });

    $("go").addEventListener("click", async () => {
      let payload;
      if (est.tab === "paste") {
        if (!$("text").value.trim()) return setStatus("Paste some text first.");
        payload = { text: $("text").value };
      } else {
        const files = est.tab === "files" ? est.files : est.folder;
        if (!files.length) return setStatus("Choose at least one .txt file first.");
        payload = { pages: await Promise.all(files.map(async (f) => ({ path: f.webkitRelativePath || f.name, text: await f.text() }))) };
      }
      $("go").disabled = true;
      setStatus("Estimating...");
      await new Promise((r) => setTimeout(r, 30));
      try {
        let text, source, nPages = null;
        if (payload.pages) ({ text, source, nPages } = PeirceEngine.textFromPages(payload.pages));
        else { text = PeirceEngine.collapse(PeirceEngine.cleanPage(payload.text)); source = "pasted text"; }
        const nWords = text ? text.split(" ").length : 0;
        if (!nWords) { render({ error: "No text found after cleaning." }); return; }
        const models = PeirceEngine.predict(engineModel, text);
        const warnings = [];
        if (nWords < 300) warnings.push("Short text (under 300 words): in cross-validation the 80% range covered the true date only 54-73% of the time for texts this short.");
        const result = { n_words: nWords, source, n_pages: nPages, best: engineModel.meta.best, models, warnings };
        const finish = () => {
          const preds = Object.values(result.models).map((m) => m.pred);
          const early = "Estimate before 1885: the models pull early manuscripts towards the 1890s, so the real date may be earlier and outside the range.";
          if (preds.reduce((a, b) => a + b, 0) / preds.length < 1885 && !warnings.includes(early)) warnings.push(early);
          render(result);
        };
        finish();
        if ($("use-bge").checked) {
          result.pending = PeirceEngine.BGE_MODELS;
          render(result);
          try { Object.assign(result.models, await PeirceEngine.predictBge(engineModel, text, setStatus)); }
          catch (err) { warnings.push("The bge models could not run in this browser: " + err.message); }
          result.pending = null;
          finish();
        }
      } catch (err) {
        render({ error: "Something went wrong: " + err.message });
      } finally {
        if ($("go")) $("go").disabled = false;
        setStatus("");
      }
    });
    return { resize: drawRuler };
  }

  function estCard(name, m, best) {
    const cv = m.cv || {};
    const cvLine = cv.MAE !== undefined
      ? `CV: mean error ${cv.MAE.toFixed(1)} years, within ±5 years ${Math.round(cv.within_5y * 100)}%, 80% range covered ${Math.round(cv.coverage_80 * 100)}%` : "";
    return `<div class="card${best ? " best" : ""}"><h3>${esc(name)}${best ? '<span class="badge">best in CV</span>' : ""}</h3>
      <div class="desc">${esc(m.description || P.MODEL_DESC[name] || "")}</div><div class="year">${yr(m.pred)}</div>
      <div class="ranges"><div><span>80% range</span><span>${Math.floor(m.lo80)} to ${Math.ceil(m.hi80)}</span></div>
      <div><span>95% range</span><span>${Math.floor(m.lo95)} to ${Math.ceil(m.hi95)}</span></div></div><div class="cv">${cvLine}</div></div>`;
  }

  // models: {name: {pred, lo80, hi80, lo95, hi95}}; extra: optional catalogue range row
  function estChart(models, names, cat, W = 800) {
    const left = W < 560 ? 108 : 140, right = 14, rowH = 40, top = 10, rows = names.length + (cat ? 1 : 0), H = top + rows * rowH + 30;
    const x = (v) => left + (Math.min(Math.max(v, 1850), 1915) - 1850) / 65 * (W - left - right);
    let s = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="Estimates and ranges per model">`;
    for (let t = 1850; t <= 1910; t += W < 560 ? 20 : 10) {
      s += `<line x1="${x(t)}" x2="${x(t)}" y1="${top}" y2="${H - 24}" style="stroke:var(--grid)"/><text x="${x(t)}" y="${H - 8}" text-anchor="middle">${t}</text>`;
    }
    let i = 0;
    if (cat) {
      const cy = top + rowH / 2;
      s += `<text class="lbl" x="${left - 10}" y="${cy + 4}" text-anchor="end">catalogue</text>`;
      s += `<rect class="glow-s1" x="${x(cat[1])}" y="${cy - 9}" width="${Math.max(x(cat[2] + 1) - x(cat[1]), 3)}" height="18" rx="4" style="fill:var(--s1);fill-opacity:.8"/>`;
      i = 1;
    }
    names.forEach((n, k) => {
      const m = models[n], cy = top + (i + k) * rowH + rowH / 2;
      s += `<text class="lbl" x="${left - 10}" y="${cy + 4}" text-anchor="end">${esc(n)}</text>`;
      s += `<rect x="${x(m.lo95)}" y="${cy - 9}" width="${Math.max(x(m.hi95) - x(m.lo95), 1)}" height="18" rx="4" style="fill:var(--est);fill-opacity:.14"/>`;
      s += `<rect x="${x(m.lo80)}" y="${cy - 9}" width="${Math.max(x(m.hi80) - x(m.lo80), 1)}" height="18" rx="4" style="fill:var(--est);fill-opacity:.34"/>`;
      s += `<circle class="glow-s2" cx="${x(m.pred)}" cy="${cy}" r="6.5" style="fill:var(--est);stroke:var(--bg);stroke-width:2"><title>${n}: ${yr(m.pred)}</title></circle>`;
    });
    return s + `</svg>`;
  }

  // ----------------------------------------------------------- 02 library
  const lib = { q: "", cat: "", status: "all", sort: "year", page: 0 };
  async function renderLibrary(host) {
    loading(host);
    let ms;
    try { ms = await P.manuscripts(); } catch (err) { return fail(host, err); }
    const C = P.cats();
    host.innerHTML = `<div class="controls">
        <label class="searchbox"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="7" cy="7" r="5"/><path d="M11 11l3.5 3.5"/></svg>
          <input id="lib-q" type="search" placeholder="Search by title, MS number or topic (e.g. 'logic', '427', 'pragmatism')" value="${esc(lib.q)}" aria-label="Search manuscripts"></label>
        <div class="ctl" style="flex-wrap:wrap;gap:10px 16px">
          <label>Topic <select id="lib-cat"><option value="">All topics</option>${C.map((c) => `<option${c === lib.cat ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
          <div class="pills" id="lib-status" role="radiogroup" aria-label="Status"></div>
          <label>Sort <select id="lib-sort">
            ${[["year", "Year, oldest first"], ["year-desc", "Year, newest first"], ["robin", "MS number"], ["title", "Title"], ["words", "Longest first"], ["width", "Widest range first"]]
              .map(([k, l]) => `<option value="${k}"${k === lib.sort ? " selected" : ""}>${l}</option>`).join("")}</select></label>
          <label>Model <select id="lib-model">${P.MODEL_NAMES.map((n) => `<option${n === P.state.model ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        </div></div>
      <div id="lib-tiles"></div><div class="panel" style="padding:8px 18px 16px"><div class="tablewrap" id="lib-table"></div><div class="pagenav" id="lib-nav"></div></div>`;
    const robinNum = (m) => { const v = parseFloat(m.robin); return isNaN(v) ? 1e9 : v + (m.robin.replace(/^[0-9.]+/, "").charCodeAt(0) || 0) / 1000; };
    const draw = () => {
      P.pills($("lib-status"), { all: "All", dated: "Dated", undated: "Undated (estimated)" }, (k) => lib.status === k,
        (k) => { lib.status = k; lib.page = 0; draw(); }, "radio");
      const q = lib.q.trim().toLowerCase();
      let rows = ms.filter((m) => (!lib.cat || m.cat === lib.cat) && (lib.status === "all" || (lib.status === "dated") === m.dated) &&
        (!q || m.title.toLowerCase().includes(q) || m.cat.toLowerCase().includes(q) || m.robin.toLowerCase() === q || ("ms " + m.robin).toLowerCase() === q || m.id.toLowerCase().includes(q)));
      const y = (m) => (m.dated ? m.date[0] : m.m[P.state.model][0]);
      const w = (m) => (m.dated ? m.date[2] - m.date[1] : m.m[P.state.model][2] - m.m[P.state.model][1]);
      const sorters = { year: (a, b) => y(a) - y(b), "year-desc": (a, b) => y(b) - y(a), robin: (a, b) => robinNum(a) - robinNum(b),
        title: (a, b) => a.title.localeCompare(b.title), words: (a, b) => b.words - a.words, width: (a, b) => w(b) - w(a) };
      rows = rows.slice().sort(sorters[lib.sort]);
      const nd = rows.filter((m) => m.dated).length;
      $("lib-tiles").innerHTML = `<div class="tiles"><div class="tile"><div class="num">${fmt(rows.length)}</div><div class="lab">manuscripts found</div></div>
        <div class="tile"><div class="num">${fmt(nd)}</div><div class="lab">dated in the catalogue</div></div>
        <div class="tile"><div class="num">${fmt(rows.length - nd)}</div><div class="lab">undated, estimated by ${esc(P.state.model)}</div></div>
        <div class="tile"><div class="num">${rows.length ? fmt(Math.round(rows.reduce((s, m) => s + m.words, 0) / rows.length)) : 0}</div><div class="lab">mean words</div></div></div>`;
      const PER = 40, pages = Math.max(1, Math.ceil(rows.length / PER));
      lib.page = Math.min(lib.page, pages - 1);
      const slice = rows.slice(lib.page * PER, lib.page * PER + PER);
      const bar = (m) => {
        const [lo, hi] = m.dated ? [m.date[1], m.date[2] + 1] : [m.m[P.state.model][1], m.m[P.state.model][2]];
        const px = (v) => ((Math.min(Math.max(v, 1850), 1915) - 1850) / 65 * 100).toFixed(1) + "%";
        const c = m.dated ? "var(--s1)" : "var(--est)";
        return `<span class="yearbar" aria-hidden="true"><i style="left:${px(lo)};width:calc(${px(hi)} - ${px(lo)});background:${c}"></i><b style="left:${px(y(m))};background:${c};box-shadow:0 0 6px ${c}"></b></span>`;
      };
      $("lib-table").innerHTML = rows.length ? `<table class="data"><thead><tr><th>MS</th><th>Title</th><th class="hide-sm">Topic</th><th class="n">Year</th><th class="hide-sm">1850 – 1914</th><th class="hide-sm">Status</th><th class="n hide-sm">Words</th></tr></thead><tbody>` +
        slice.map((m) => `<tr class="lib-row" data-id="${esc(m.id)}" tabindex="0"><td class="mono">${esc(m.robin)}</td><td>${esc(m.title)}</td><td class="hide-sm">${esc(m.cat)}</td>
          <td class="n">${m.dated ? (m.date[1] === m.date[2] ? m.date[1] : m.date[1] + "–" + m.date[2]) : "~" + yr(y(m))}</td><td class="hide-sm">${bar(m)}</td>
          <td class="hide-sm">${m.dated ? `<span class="tag dated">dated</span>` : `<span class="tag est">estimated</span>`}</td><td class="n hide-sm">${fmt(m.words)}</td></tr>`).join("") + `</tbody></table>`
        : `<p class="status" style="padding:20px 0">No manuscripts match. Try another search.</p>`;
      $("lib-nav").innerHTML = rows.length > PER ? `<button type="button" data-p="-1"${lib.page === 0 ? " disabled" : ""}>Previous</button>
        <span>${lib.page * PER + 1}–${Math.min(rows.length, lib.page * PER + PER)} of ${fmt(rows.length)}</span>
        <button type="button" data-p="1"${lib.page >= pages - 1 ? " disabled" : ""}>Next</button>` : "";
    };
    let t;
    $("lib-q").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { lib.q = e.target.value; lib.page = 0; draw(); }, 120); });
    $("lib-cat").addEventListener("change", (e) => { lib.cat = e.target.value; lib.page = 0; draw(); });
    $("lib-sort").addEventListener("change", (e) => { lib.sort = e.target.value; draw(); });
    $("lib-model").addEventListener("change", (e) => { P.state.model = e.target.value; draw(); });
    $("lib-nav").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { lib.page += +b.dataset.p; draw(); host.scrollIntoView({ behavior: "smooth" }); } });
    const open = (e) => { const r = e.target.closest(".lib-row"); if (r) location.hash = "#/ms/" + encodeURIComponent(r.dataset.id); };
    $("lib-table").addEventListener("click", open);
    $("lib-table").addEventListener("keydown", (e) => { if (e.key === "Enter") open(e); });
    draw();
  }

  // ---------------------------------------------------------- 03 timeline
  async function renderTimeline(host) {
    loading(host);
    let ms;
    try { ms = await P.manuscripts(); } catch (err) { return fail(host, err); }
    host.innerHTML = `<div id="tl-ctl"></div><div id="tl-tiles"></div>
      <div class="block"><div class="ctl" style="margin:0 0 8px;flex-wrap:wrap;gap:8px 12px"><span class="ctl-lab">Layout</span><div class="pills" id="tl-split" role="radiogroup" aria-label="Timeline layout"></div>
        <span class="ctl-lab" style="width:auto;margin-left:12px">Date ranges</span><div class="pills" id="tl-ranges" role="radiogroup" aria-label="Date ranges"></div></div>
      <p class="lead">Each manuscript is one dot, stacked per year (in busy topics the dots merge into bars): the taller a column, the more Peirce wrote on that topic that year.
      <b style="color:var(--s1)">Cyan</b> = dated in the catalogue, <b style="color:var(--s2)">amber</b> = undated, placed at the model's estimate. Hover a column to see each manuscript\'s title and date range; click to open it. Drag on the chart to zoom into a period.</p>
      <div class="legend"><span style="--c:var(--s1)">Dated (catalogue year)</span><span style="--c:var(--s2)" id="tl-leg2"></span><span style="--c:var(--violet)">Peirce's life</span></div>
      ${P.zoomBar("tl")}<div id="tl-body"></div></div>`;
    const ctx = { kind: "tl", all: ms, draw: () => drawTl() };
    const drawTl = () => {
      const rows = P.visible(ms), body = $("tl-body");
      if (!body) return;
      const nd = rows.filter((m) => m.dated).length;
      $("tl-tiles").innerHTML = tilesShown(rows.length, nd);
      $("tl-leg2").textContent = `Undated (estimate by ${P.state.model})`;
      P.pills($("tl-ranges"), { off: "On hover", on: "Show all" }, (k) => (k === "on") === P.state.ranges, (k) => { P.state.ranges = k === "on"; drawTl(); }, "radio");
      P.pills($("tl-split"), { split: "Each topic in its own row", together: "All together" }, (k) => (k === "split") === P.state.split, (k) => { P.state.split = k === "split"; drawTl(); }, "radio");
      const tl = P.timeline(P.widthOf(body), rows);
      body.innerHTML = tl.svg;
      const svg = body.querySelector("svg");
      P.pointHover(svg, tl.points, (q) => {
        if (!q) return "";
        const c = q.m.dated ? "var(--s1)" : "var(--s2)";
        return (q.lo < q.hi - 1 ? `<line x1="${q.lo}" x2="${q.hi}" y1="${q.y}" y2="${q.y}" style="stroke:${c};stroke-width:3;stroke-linecap:round;opacity:.9"/>
          <line x1="${q.lo}" x2="${q.lo}" y1="${q.y - 5}" y2="${q.y + 5}" style="stroke:${c};stroke-width:2"/><line x1="${q.hi}" x2="${q.hi}" y1="${q.y - 5}" y2="${q.y + 5}" style="stroke:${c};stroke-width:2"/>` : "") +
          `<circle cx="${q.x}" cy="${q.y}" r="6" style="fill:none;stroke:#fff;stroke-width:2"/>`;
      });
      P.zoomable(svg, tl, ctx);
    };
    P.filterControls($("tl-ctl"), ms, drawTl);
    P.wireZoomBar(ctx);
    drawTl();
    return { resize: drawTl };
  }
  const tilesShown = (n, nd) => `<div class="tiles"><div class="tile"><div class="num">${fmt(n)}</div><div class="lab">manuscripts shown</div></div>
    <div class="tile"><div class="num">${fmt(nd)}</div><div class="lab">dated</div></div>
    <div class="tile"><div class="num">${fmt(n - nd)}</div><div class="lab">undated, estimated by ${esc(P.state.model)}</div></div></div>`;

  // ---------------------------------------------------------- 04 per year
  async function renderPerYear(host) {
    loading(host);
    let ms;
    try { ms = await P.manuscripts(); } catch (err) { return fail(host, err); }
    host.innerHTML = `<div id="py-ctl"></div><div id="py-tiles"></div>
      <div class="block"><h2>Manuscripts per year</h2><p class="lead">Dated manuscripts by catalogue year, with the estimated years of the undated ones stacked on top. Hover a bar for the numbers.</p>
      <div class="legend"><span style="--c:var(--s1)">Dated</span><span style="--c:var(--s2)" id="py-leg2"></span></div><div id="py-body"></div><div id="py-table"></div></div>
      <div class="grid2"><div class="block"><h2>By decade</h2><div id="py-dec"></div></div><div class="block"><h2>Busiest years</h2><div id="py-top"></div></div></div>`;
    const draw = () => {
      const rows = P.visible(ms), body = $("py-body");
      if (!body) return;
      const hg = P.histogram(P.widthOf(body), rows);
      body.innerHTML = hg.svg;
      $("py-leg2").textContent = `Undated (estimated by ${P.state.model})`;
      const tot = hg.years.map((_, i) => hg.dated[i] + hg.und[i]);
      const peak = tot.indexOf(Math.max(...tot));
      const ys = rows.map(P.year).sort((a, b) => a - b), med = ys.length ? ys[Math.floor(ys.length / 2)] : 0;
      $("py-tiles").innerHTML = `<div class="tiles"><div class="tile"><div class="num">${fmt(rows.length)}</div><div class="lab">manuscripts shown</div></div>
        <div class="tile"><div class="num">${rows.length ? hg.years[peak] : "–"}</div><div class="lab">busiest year (${tot[peak] || 0} manuscripts)</div></div>
        <div class="tile"><div class="num">${rows.length ? yr(med) : "–"}</div><div class="lab">median year</div></div>
        <div class="tile"><div class="num">${fmt(rows.filter((m) => P.year(m) >= 1890 && P.year(m) < 1911).length)}</div><div class="lab">from 1890 to 1910</div></div></div>`;
      $("py-table").innerHTML = P.tableHtml(["Year", "Dated", "Undated (estimated)"], hg.years.map((y, i) => [String(y), hg.dated[i], hg.und[i]]).filter((r) => r[1] + r[2] > 0));
      const decs = [], dd = [], du = [];
      for (let d = 1850; d < 1920; d += 10) {
        decs.push(d + "s");
        dd.push(hg.dated.slice(d - 1850, d - 1840).reduce((a, b) => a + b, 0));
        du.push(hg.und.slice(d - 1850, d - 1840).reduce((a, b) => a + b, 0));
      }
      const both = [{ name: "Dated", color: "--s1", glow: "glow-s1" }, { name: "Undated (estimated)", color: "--s2", glow: "glow-s2" }];
      const w2 = P.widthOf($("py-dec"));
      $("py-dec").innerHTML = P.vbars(w2, decs, [dd, du], both, { aria: "Manuscripts per decade", height: 220 });
      const top = hg.years.map((y, i) => ({ y, n: tot[i], d: hg.dated[i], u: hg.und[i] })).sort((a, b) => b.n - a.n).slice(0, 8);
      $("py-top").innerHTML = P.hbars(P.widthOf($("py-top")), top.map((t) => ({ label: String(t.y), values: [t.d, t.u] })), both, { labelW: 60, aria: "Busiest years" });
      P.rowTips(host);
    };
    P.filterControls($("py-ctl"), ms, draw);
    draw();
    return { resize: draw };
  }

  // --------------------------------------------------------------- 05 map
  // Attach UMAP coordinates and cluster labels (clusters.json) to the manuscripts.
  async function withClusters() {
    const [ms, cl] = await Promise.all([P.manuscripts(), P.load("clusters.json")]);
    if (!ms[0].umap) ms.forEach((m, i) => { m.umap = cl.umap[i]; m.cl = { umap: cl.labels.umap[i], map: cl.labels.tsne[i] }; });
    return { ms, cl };
  }
  const clusterName = (c) => `${c.cats[0][0]} · ${c.words.slice(0, 3).join(", ")}`;
  const focus = { umap: null, map: null };

  async function renderMap(host) {
    loading(host);
    let ms, cl;
    try { ({ ms, cl } = await withClusters()); } catch (err) { return fail(host, err); }
    const block = (kind, title, lead) => `<div class="block"><h2>${title}</h2><p class="lead">${lead}</p>
      <div class="legend" id="leg-${kind}"></div>${P.zoomBar(kind)}<div id="body-${kind}"></div><div id="cl-${kind}"></div></div>`;
    host.innerHTML = `<div id="map-ctl"></div>
      <div class="controls"><div class="ctl"><span class="ctl-lab">Colour by</span><div class="pills" id="map-colour" role="radiogroup" aria-label="Colour by"></div></div></div>
      <div id="map-tiles"></div>
      ${block("umap", "UMAP map", "UMAP of the same text features as the t-SNE map below (style + 100 topics of the hybrid model, standardised, 50 PCA components). UMAP keeps more of the large-scale layout than t-SNE, so distances between groups mean a bit more. Clusters: HDBSCAN on the 2D UMAP map.")}
      ${block("map", "t-SNE map", "t-SNE of the text features: manuscripts that are close write in a similar style about similar subjects. Clusters: HDBSCAN on the 2D t-SNE map. Grey dots are not in any cluster (HDBSCAN leaves sparse points out).")}
      <div class="block"><h2>How the clusters were made</h2><ol>
        <li><b>Features.</b> The hybrid model's input: 209 style features and 100 TF-IDF topics per manuscript, standardised and reduced to 50 dimensions with PCA.</li>
        <li><b>Maps.</b> t-SNE (perplexity 30) and UMAP (15 neighbours, min_dist 0) bring the 50 dimensions down to 2.</li>
        <li><b>HDBSCAN</b> finds dense groups on each 2D map (UMAP: min cluster size ${cl.settings.umap.min_cluster_size}, min samples ${cl.settings.umap.min_samples};
          t-SNE: ${cl.settings.tsne.min_cluster_size} and ${cl.settings.tsne.min_samples}). Points between groups are left unclustered rather than forced in.</li>
        <li><b>Names.</b> Each cluster is described by its most common Robin topic, its median year (catalogue date, or the estimate for undated ones), and the words most typical of it compared with the other clusters (class-based TF-IDF). Clusters are numbered from early to late.</li>
      </ol><p class="lead" style="margin-top:10px">Clusters are not used by the dating models; they are a way to read the maps. Clusters with a narrow year range show that style and topic carry date information.</p></div>`;
    const ctxs = {
      umap: { kind: "umap", key: "umap", all: ms, clusters: cl.clusters.umap, draw: () => draw("umap") },
      map: { kind: "map", key: "xy", all: ms, clusters: cl.clusters.tsne, draw: () => draw("map") },
    };
    const desc = (kind) => (m) => {
      let h = P.describe(m);
      const k = m.cl[kind], c = ctxs[kind].clusters[k];
      return h + (k >= 0 ? `<br>Cluster ${k + 1}: ${esc(clusterName(c))}` : `<br>Not in a cluster`);
    };
    function draw(kind) {
      const ctx = ctxs[kind], rows = P.visible(ms), body = $("body-" + kind);
      if (!body) return;
      const byCl = P.state.colorBy === "cluster";
      $("leg-" + kind).innerHTML = byCl
        ? `<span style="--c:var(--muted)">colour: HDBSCAN cluster (number at its centre)</span><span style="--c:rgba(139,152,174,.6)">grey: not in a cluster</span>`
        : `≤${P.C0}<span class="ramp" style="${P.rampCss()}"></span>≥${P.C1}<span style="--c:var(--muted)">filled: dated</span><span class="ring">ring: undated</span>`;
      const mp = P.map(P.widthOf(body), rows, ms, { kind, key: ctx.key, clusters: ctx.clusters, focus: byCl ? focus[kind] : null });
      body.innerHTML = mp.svg;
      const svg = body.querySelector("svg");
      P.pointHover(svg, mp.points, (q) => (q ? `<circle cx="${q.x}" cy="${q.y}" r="6" class="hl" style="fill:none"/>` : ""), desc(kind));
      P.zoomable(svg, mp, ctx);
      // cluster list
      const counts = {};
      for (const m of rows) counts[m.cl[kind]] = (counts[m.cl[kind]] || 0) + 1;
      const noise = counts[-1] || 0;
      $("cl-" + kind).innerHTML = `<div class="tablewrap"><table class="data cl-table"><thead><tr><th>#</th><th>Cluster</th><th class="hide-sm">Top topics</th><th class="hide-sm">Typical words</th><th class="n">Median year</th><th class="n hide-sm">Middle 50%</th><th class="n">Shown</th></tr></thead><tbody>` +
        ctx.clusters.map((c) => `<tr class="cl-row${focus[kind] === c.k ? " on" : ""}" data-k="${c.k}" tabindex="0">
          <td><span class="swatch" style="background:${P.clusterColor(c.k)};box-shadow:0 0 8px ${P.clusterColor(c.k)}"></span>${c.k + 1}</td>
          <td>${esc(c.cats[0][0])}</td><td class="hide-sm">${c.cats.map(([t, n]) => `${esc(t)} <span class="status">${Math.round(n / c.n * 100)}%</span>`).join(", ")}</td>
          <td class="hide-sm" style="font-family:var(--mono);font-size:.8rem">${esc(c.words.join(" "))}</td>
          <td class="n">${Math.round(c.median_year)}</td><td class="n hide-sm">${Math.round(c.iqr[0])}–${Math.round(c.iqr[1])}</td><td class="n">${fmt(counts[c.k] || 0)} / ${fmt(c.n)}</td></tr>`).join("") +
        `</tbody></table></div><p class="status" style="margin:8px 0 0">${fmt(noise)} shown manuscripts are not in a cluster. Click a cluster to highlight it on the map${focus[kind] != null ? "; click it again to show all" : ""}.</p>`;
      const toggle = (e) => {
        const r = e.target.closest(".cl-row");
        if (!r) return;
        const k = +r.dataset.k;
        focus[kind] = focus[kind] === k ? null : k;
        if (P.state.colorBy !== "cluster") { P.state.colorBy = "cluster"; colourPills(); return drawAll(); }
        draw(kind);
      };
      $("cl-" + kind).onclick = toggle;
      $("cl-" + kind).onkeydown = (e) => { if (e.key === "Enter") toggle(e); };
    }
    const drawAll = () => {
      const rows = P.visible(ms);
      $("map-tiles").innerHTML = tilesShown(rows.length, rows.filter((m) => m.dated).length);
      draw("umap"); draw("map");
    };
    const colourPills = () => P.pills($("map-colour"), { cluster: "HDBSCAN cluster", year: "Year" }, (k) => P.state.colorBy === k,
      (k) => { P.state.colorBy = k; colourPills(); drawAll(); }, "radio");
    colourPills();
    P.filterControls($("map-ctl"), ms, drawAll);
    P.wireZoomBar(ctxs.umap); P.wireZoomBar(ctxs.map);
    drawAll();
    return { resize: drawAll };
  }

  // ------------------------------------------------------------ 06 models
  const mod = { model: "hybrid_gbm" };
  async function renderModels(host) {
    loading(host);
    let ms, meta;
    try { [ms, meta] = await Promise.all([P.manuscripts(), P.load("meta.json")]); } catch (err) { return fail(host, err); }
    const cv = meta.cv, best = meta.best, train = ms.filter((m) => m.train);
    const names = P.MODEL_NAMES.slice().sort((a, b) => cv[a].MAE - cv[b].MAE);
    const pct = (v) => Math.round(v * 100) + "%";
    host.innerHTML = `<div class="tiles">
        <div class="tile"><div class="num">${cv[best].MAE.toFixed(1)} y</div><div class="lab">mean error of the best model (${esc(best)})</div></div>
        <div class="tile"><div class="num">${pct(cv[best].within_5y)}</div><div class="lab">within ±5 years of the catalogue date</div></div>
        <div class="tile"><div class="num">${pct(cv[best].coverage_80)}</div><div class="lab">covered by the 80% range</div></div>
        <div class="tile"><div class="num">${cv.baseline_median.MAE.toFixed(1)} y</div><div class="lab">baseline: always guess the median year</div></div>
        <div class="tile"><div class="num">0.75 y</div><div class="lab">experts disagree (Irvine vs Houghton)</div></div></div>
      <div class="block"><h2>The five models</h2><p class="lead">Grouped 5-fold cross-validation on ${fmt(train.length)} dated manuscripts: drafts of the same text stay in one fold, and years written in the text are masked. All folds are identical for every model.</p>
        <div class="tablewrap"><table class="data"><thead><tr><th>Model</th><th class="hide-sm">Idea</th><th class="n">MAE</th><th class="n">Median AE</th><th class="n">±2 y</th><th class="n">±5 y</th><th class="n">R²</th><th class="n">80% cover</th><th class="n">80% width</th><th class="n">95% cover</th></tr></thead><tbody>
        ${names.concat(["baseline_median"]).map((n) => { const c = cv[n]; return `<tr class="${n === best ? "best" : ""}"><td class="mono">${n === "baseline_median" ? "baseline (median)" : n}</td><td class="hide-sm" style="color:var(--muted);font-size:.85rem;max-width:340px">${esc(P.MODEL_DESC[n] || "Predicts the median training year for every manuscript.")}</td>
          <td class="n">${c.MAE.toFixed(2)}</td><td class="n">${c.median_AE.toFixed(2)}</td><td class="n">${pct(c.within_2y)}</td><td class="n">${pct(c.within_5y)}</td><td class="n">${c.R2.toFixed(2)}</td>
          <td class="n">${c.coverage_80 !== undefined ? pct(c.coverage_80) : ""}</td><td class="n">${c.width_80 !== undefined ? c.width_80.toFixed(1) : ""}</td><td class="n">${c.coverage_95 !== undefined ? pct(c.coverage_95) : ""}</td></tr>`; }).join("")}
        </tbody></table></div></div>
      <div class="grid2"><div class="block"><h2>Mean absolute error</h2><p class="lead">Years off, on average (lower is better).</p><div id="md-mae"></div></div>
        <div class="block"><h2>Share within ±5 years</h2><p class="lead">How often the estimate lands within five years of the catalogue date.</p><div id="md-w5"></div></div></div>
      <div class="controls"><div class="ctl"><span class="ctl-lab">Model</span><div class="pills mono" id="md-pick" role="radiogroup" aria-label="Model"></div></div></div>
      <div class="block"><h2>Estimate vs catalogue date</h2><p class="lead">Every training manuscript, predicted out-of-fold. On the diagonal the model is exactly right; the band is ±5 years.
        Early manuscripts sit above the line: the models pull them towards the 1890s. Click a dot to open the manuscript.</p><div id="md-scatter"></div></div>
      <div class="grid2"><div class="block"><h2>Error by period</h2><p class="lead">Mean absolute error per decade of the catalogue date.</p><div id="md-period"></div></div>
        <div class="block"><h2>80% range by period</h2><p class="lead">How often the 80% range holds the catalogue date. Right on average, but not per period.</p><div id="md-cover"></div></div></div>
      <div class="block"><h2>Error distribution</h2><p class="lead">Estimate minus catalogue date, in 2-year bins. Positive: the model dates it too late.</p><div id="md-err"></div></div>`;
    const W = (id) => P.widthOf($(id));
    $("md-mae").innerHTML = P.hbars(W("md-mae"), names.concat(["baseline_median"]).map((n) => ({ label: n === "baseline_median" ? "baseline" : n, values: [cv[n].MAE],
      color: n === best ? "var(--s1)" : n === "baseline_median" ? "var(--muted)" : "color-mix(in srgb, var(--s1) 55%, transparent)" })),
      [{ name: "MAE (years)", color: "--s1" }], { labelW: 140, mono: true, fmt: (v) => (+v).toFixed(1), aria: "MAE per model" });
    $("md-w5").innerHTML = P.hbars(W("md-w5"), names.concat(["baseline_median"]).map((n) => ({ label: n === "baseline_median" ? "baseline" : n, values: [cv[n].within_5y * 100],
      color: n === best ? "var(--s1)" : n === "baseline_median" ? "var(--muted)" : "color-mix(in srgb, var(--s1) 55%, transparent)" })),
      [{ name: "Within ±5 years (%)", color: "--s1" }], { labelW: 140, mono: true, fmt: (v) => Math.round(v) + "%", aria: "Within 5 years per model" });

    const drawModel = () => {
      P.pills($("md-pick"), P.MODEL_LABEL, (k) => mod.model === k, (k) => { mod.model = k; drawModel(); }, "radio");
      const pts = train.map((m) => ({ m, t: m.date[0], p: m.m[mod.model][0], lo: m.m[mod.model][1], hi: m.m[mod.model][2] }));
      // scatter
      const el = $("md-scatter"), w = P.widthOf(el), side = Math.min(w, 620), H = side, L = 44, B = 30, ox = (w - side) / 2;
      const sx = (v) => ox + L + (v - 1850) / 65 * (side - L - 10), sy = (v) => (H - B) - (v - 1850) / 65 * (H - B - 10);
      let s = `<svg class="viz" viewBox="0 0 ${w} ${H}" role="img" aria-label="Predicted versus catalogue year">`;
      for (let t = 1850; t <= 1910; t += 10) {
        s += `<line x1="${sx(t)}" x2="${sx(t)}" y1="10" y2="${H - B}" style="stroke:var(--grid)"/><text x="${sx(t)}" y="${H - 10}" text-anchor="middle">${t}</text>`;
        s += `<line x1="${ox + L}" x2="${ox + side - 10}" y1="${sy(t)}" y2="${sy(t)}" style="stroke:var(--grid)"/><text x="${ox + L - 6}" y="${sy(t) + 4}" text-anchor="end">${t}</text>`;
      }
      s += `<path d="M${sx(1850)},${sy(1855)}L${sx(1910)},${sy(1915)}L${sx(1915)},${sy(1915)}L${sx(1915)},${sy(1910)}L${sx(1855)},${sy(1850)}L${sx(1850)},${sy(1850)}z" style="fill:var(--accent);opacity:.08"/>`;
      s += `<line x1="${sx(1850)}" y1="${sy(1850)}" x2="${sx(1915)}" y2="${sy(1915)}" style="stroke:var(--accent);stroke-dasharray:4 4;opacity:.7"/>`;
      s += `<text x="${ox + side - 12}" y="${H - B - 6}" text-anchor="end">catalogue date →</text><text x="${ox + L + 6}" y="20">↑ estimate</text><g class="content glow-s1">`;
      const points = [];
      for (const q of pts) {
        const x = sx(q.t), y = sy(q.p), off = Math.abs(q.p - q.t) > 5;
        s += `<circle class="dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" style="fill:${off ? "var(--s2)" : "var(--s1)"};opacity:.85"/>`;
        points.push({ x, y, m: q.m });
      }
      s += `</g><g class="hlg"></g></svg>`;
      el.innerHTML = s + `<div class="legend"><span style="--c:var(--s1)">within ±5 years</span><span style="--c:var(--s2)">more than 5 years off</span></div>`;
      P.pointHover(el.querySelector("svg"), points, (q) => (q ? `<circle cx="${q.x}" cy="${q.y}" r="6" class="hl" style="fill:none"/>` : ""), (m) => {
        const [p, lo, hi] = m.m[mod.model], d = m.date[1] === m.date[2] ? m.date[1] : m.date[1] + "-" + m.date[2];
        return `<b>${esc(m.title)}</b><br>MS ${esc(m.robin)} · ${esc(m.cat)}<br>Catalogue: <b>${d}</b><br>${esc(mod.model)} (out-of-fold): <b>${yr(p)}</b> (80%: ${Math.floor(lo)}-${Math.ceil(hi)})<br>Off by ${Math.abs(p - m.date[0]).toFixed(1)} years`;
      });
      // by period
      const bins = [["before 1870", 0, 1870], ["1870s", 1870, 1880], ["1880s", 1880, 1890], ["1890s", 1890, 1900], ["1900s", 1900, 1910], ["1910s", 1910, 2000]];
      const per = bins.map(([l, a, b]) => {
        const g = pts.filter((q) => q.t >= a && q.t < b);
        return { label: `${l} (${g.length})`, mae: g.length ? g.reduce((s2, q) => s2 + Math.abs(q.p - q.t), 0) / g.length : 0,
          cov: g.length ? g.filter((q) => q.t >= q.lo && q.t <= q.hi).length / g.length * 100 : 0 };
      });
      $("md-period").innerHTML = P.hbars(W("md-period"), per.map((r) => ({ label: r.label, values: [r.mae] })), [{ name: "MAE (years)", color: "--s2", glow: "glow-s2" }],
        { labelW: 130, fmt: (v) => (+v).toFixed(1), aria: "Error by period" });
      $("md-cover").innerHTML = P.hbars(W("md-cover"), per.map((r) => ({ label: r.label, values: [r.cov] })), [{ name: "80% range covers (%)", color: "--s1", glow: "glow-s1" }],
        { labelW: 130, fmt: (v) => Math.round(v) + "%", aria: "Coverage by period" });
      // error histogram
      const edges = []; for (let e = -30; e < 30; e += 2) edges.push(e);
      const counts = edges.map(() => 0);
      for (const q of pts) { const d = Math.min(Math.max(q.p - q.t, -30), 29.99); counts[Math.floor((d + 30) / 2)]++; }
      $("md-err").innerHTML = P.vbars(W("md-err"), edges.map((e) => (e > 0 ? "+" : "") + e), [counts], [{ name: "Manuscripts", color: "--s1", glow: "glow-s1" }],
        { every: 5, fill: 0.86, tipLabel: (l) => `${l} to ${+l + 2} years`, aria: "Error distribution" });
      P.rowTips(host);
    };
    drawModel();
    P.rowTips(host);
    return { resize: () => renderModels(host) };
  }

  // ---------------------------------------------------------- 07 pipeline
  async function renderPipeline(host) {
    loading(host);
    let d;
    try { d = await P.load("dataset.json"); } catch (err) { return fail(host, err); }
    const draw = () => {
      const trainN = d.funnel[d.funnel.length - 1].n;
      host.innerHTML = `<div class="tiles"><div class="tile"><div class="num">${fmt(d.funnel[0].n)}</div><div class="lab">catalogue records (MS Am 1632)</div></div>
          <div class="tile"><div class="num">${fmt(d.n_pages)}</div><div class="lab">transcribed pages with text</div></div>
          <div class="tile"><div class="num">${fmt(trainN)}</div><div class="lab">training manuscripts</div></div>
          <div class="tile"><div class="num">${fmt(d.undated)}</div><div class="lab">undated, to estimate</div></div></div>
        <div class="block"><h2>From catalogue to training set</h2>
          <p class="lead">Each step removes records the models cannot use. The ${fmt(d.undated)} undated manuscripts are the ones the models are built to date;
          ${fmt(d.excluded_span)} dated manuscripts were set aside because their sources disagree by 4 years or more, and ${fmt(d.letters)} letters are left out.
          ${d.removed ? `${fmt(d.removed.length)} manuscripts were removed by hand because they add noise: notebooks and records written over many years (${d.removed.map((m) => "MS " + esc(m.robin) + " " + esc(m.title)).join(", ")}). They were never in the training set, so the models are unchanged.` : ""}</p>
          <div id="pl-funnel"></div>${P.tableHtml(["Step", "Manuscripts", ], d.funnel.map((f) => [f.label, f.n]))}</div>
        <div class="block"><h2>How the text was cleaned</h2>
          <p class="lead">The transcriptions are automatic (Google Gemini), mostly not proofread, and marked up with tags. <code>clean_data.py</code> runs five steps:</p>
          <ol>
            <li><b>Clean pages and apply Peirce's corrections.</b>
              <ul><li>Pages where the AI transcriber wrote about the image instead of transcribing it ("The provided image is a blank page...", refusals, JSON, its own reasoning) count as blank: about 1,070 pages.</li>
              <li>Modern archive text is removed: Houghton and Robin cover sheets, "Peirce Papers" and "MS Am 1632" stamps, the colour scale on the scans.</li>
              <li>Struck-through text (<code>[del]...[/del]</code>) is dropped; inserted text (<code>[ins]...[/ins]</code>) is kept. Broken markup is repaired: a <code>[del]</code> that is never closed ends at the next tag or at the end of its line.</li></ul></li>
            <li><b>Remove tags.</b> Page numbers and figure descriptions go with their content; other tags are removed but their text is kept.</li>
            <li><b>Combine pages.</b> Every manuscript becomes one text. Colour scans (iiif) and the 1966 microfilm cover the same pages, so only one is used: the source with the most non-empty pages, iiif when equal.</li>
            <li><b>Collect dates.</b> Each date per source (Irvine, Houghton, Robin) becomes a start year, end year and midpoint.</li>
            <li><b>Link text and dates.</b> One row per manuscript with its metadata, dates and text.</li>
          </ol></div>
        <div class="grid2">
          <div class="block"><h2>Deletions and insertions</h2><p class="lead">Peirce often corrected himself. The rule keeps what he finally meant.</p>
            <div class="tablewrap"><table class="data"><thead><tr><th>Markup</th><th>Result</th></tr></thead><tbody>
              <tr><td class="mono">[del]X[/del]</td><td>X removed</td></tr><tr><td class="mono">[ins]Y[/ins]</td><td>Y kept, tags removed</td></tr>
              <tr><td class="mono">[del]X[/del] [ins]Y[/ins]</td><td>only Y stays</td></tr><tr><td class="mono">[del]a [ins]b[/ins][/del]</td><td>nothing stays</td></tr>
              <tr><td class="mono">[ins]a [del]b[/del] c[/ins]</td><td>a c</td></tr></tbody></table></div></div>
          <div class="block"><h2>Before modelling</h2><ol>
            <li><b>Years are masked.</b> Any number from 1800 to 1929 becomes <code>yearnum</code>, so a model cannot copy a date the cataloguers also used.</li>
            <li><b>Drafts stay together.</b> Same base Robin number, same title nearby, or TF-IDF similarity above 0.5: the 914 manuscripts form 776 groups, never split between train and test.</li>
            <li><b>Target year.</b> The mean of the midpoints of the available sources; no source is preferred.</li>
            <li><b>Length.</b> Texts are capped at 30,000 words; all style features are rates.</li></ol></div></div>`;
      $("pl-funnel").innerHTML = P.hbars(P.widthOf($("pl-funnel")), d.funnel.map((f) => ({ label: f.label, values: [f.n], note: f.note })),
        [{ name: "Manuscripts", color: "--s1", glow: "glow-s1" }], { labelW: 230, aria: "Filtering funnel" });
      P.rowTips(host);
    };
    draw();
    return { resize: draw };
  }

  // ------------------------------------------------------- 08 composition
  async function renderComposition(host) {
    loading(host);
    let d;
    try { d = await P.load("dataset.json"); } catch (err) { return fail(host, err); }
    const draw = () => {
      const train = { name: "Training (dated)", color: "--s1", glow: "glow-s1" }, undated = { name: "Undated (to estimate)", color: "--s2", glow: "glow-s2" }, both = [train, undated];
      const trainN = d.funnel[d.funnel.length - 1].n, ds = d.date_sources;
      host.innerHTML = `<div class="tiles">
          <div class="tile"><div class="num">${(d.n_words / 1e6).toFixed(1)}M</div><div class="lab">words in Peirce's manuscripts</div></div>
          <div class="tile"><div class="num">${Math.round(d.median_year)}</div><div class="lab">median training year</div></div>
          <div class="tile"><div class="num">${fmt(d.median_words_train)}</div><div class="lab">median words, training</div></div>
          <div class="tile"><div class="num">${fmt(d.median_words_undated)}</div><div class="lab">median words, undated</div></div></div>
        <div class="block"><h2>When the training manuscripts were written</h2><p class="lead">Target year of the ${fmt(trainN)} training manuscripts. Most are from 1890-1910; the early decades have few examples, which is why the models date early manuscripts least well.</p>
          <div id="cp-years"></div>${P.tableHtml(["Year", "Manuscripts"], d.years.map((y, i) => [String(y), d.year_counts[i]]).filter((r) => r[1] > 0))}</div>
        <div class="grid2">
          <div class="block"><h2>Text length</h2><p class="lead">Words per manuscript. The undated ones are much shorter, and short texts give less reliable estimates.</p>${P.legend(both)}<div id="cp-len"></div>
            ${P.tableHtml(["Words", train.name, undated.name], d.length_labels.map((l, i) => [l, d.length_train[i], d.length_undated[i]]))}</div>
          <div class="block"><h2>Transcription source</h2><p class="lead">Most text comes from the microfilm, with more OCR errors than the colour scans.</p>${P.legend(both)}<div id="cp-src"></div>
            <h2 style="margin-top:18px">Date sources</h2><div id="cp-dsrc"></div></div></div>
        <div class="block"><h2>Topics (Robin catalogue category)</h2><p class="lead">Training is dominated by Logic and Mathematics; the undated set has many Reviews and Linguistics manuscripts. A model that learns topic could learn "Reviews" instead of a period, which is why topic-free style features are compared too.</p>
          ${P.legend(both)}<div id="cp-cat"></div>${P.tableHtml(["Category", train.name, undated.name], d.categories.map((c, i) => [c, d.category_train[i], d.category_undated[i]]))}</div>
        <div class="block"><h2>Agreement between date sources</h2><p class="lead">Latest end minus earliest start over all sources, for the training set (by construction under 4 years). ${fmt(d.two_sources)} training manuscripts are dated by two sources.</p><div id="cp-span"></div></div>`;
      const w = (id) => P.widthOf($(id));
      $("cp-years").innerHTML = P.vbars(w("cp-years"), d.years, [d.year_counts], [{ name: "Manuscripts", color: "--s1", glow: "glow-s1" }], { every: 10, fill: 0.86, aria: "Training manuscripts per year" });
      $("cp-len").innerHTML = P.vbars(w("cp-len"), d.length_labels, [d.length_train, d.length_undated], both, { aria: "Manuscripts by length", tipLabel: (l) => l + " words", height: 220 });
      $("cp-src").innerHTML = P.hbars(w("cp-src"), [{ label: "Colour scans (iiif)", values: [d.source_train[0], d.source_undated[0]] }, { label: "Microfilm", values: [d.source_train[1], d.source_undated[1]] }], both, { labelW: 140, aria: "Transcription source" });
      $("cp-dsrc").innerHTML = P.hbars(w("cp-dsrc"), [{ label: "Irvine", values: [ds.irvine] }, { label: "Houghton catalogue", values: [ds.houghton] }, { label: "Robin catalogue", values: [ds.robin] }],
        [{ name: "Training manuscripts dated by this source", color: "--s1", glow: "glow-s1" }], { labelW: 140, aria: "Date sources" });
      $("cp-cat").innerHTML = P.hbars(w("cp-cat"), d.categories.map((c, i) => ({ label: c, values: [d.category_train[i], d.category_undated[i]] })), both, { aria: "Manuscripts per category" });
      $("cp-span").innerHTML = P.hbars(w("cp-span"), d.span_counts.map((n, k) => ({ label: k === 0 ? "Exact year" : `Range of ${k} year${k > 1 ? "s" : ""}`, values: [n] })),
        [{ name: "Training manuscripts", color: "--s1", glow: "glow-s1" }], { aria: "Width of the date range" });
      P.rowTips(host);
    };
    draw();
    return { resize: draw };
  }

  // -------------------------------------------------------- manuscript page
  async function renderManuscript(host, id) {
    loading(host);
    let ms, pages;
    try { [ms, pages] = await Promise.all([P.manuscripts(), P.load("pages.json")]); } catch (err) { return fail(host, err); }
    const m = ms.find((x) => x.id === id);
    if (!m) { host.innerHTML = `<div class="note err">No manuscript "${esc(id)}".</div>`; return; }
    const info = pages.manuscripts[id] || {};
    document.title = `${m.title} (MS ${m.robin}) · Peirce Observatory`;
    const models = {};
    for (const n of P.MODEL_NAMES) if (m.m[n]) {
      const [p, lo, hi] = m.m[n];
      models[n] = { pred: p, lo80: lo, hi80: hi, lo95: lo, hi95: hi };
    }
    const est1 = (n) => { const [p, lo, hi] = m.m[n]; return `<div class="date"><div class="lab">${n}${m.train ? " (cross-validated)" : ""}</div><div class="yr">${yr(p)}</div><div class="rg">80% range ${Math.floor(lo)}–${Math.ceil(hi)}</div></div>`; };
    const catDate = m.dated
      ? `<div class="date cat"><div class="lab">Catalogue date</div><div class="yr">${m.date[1] === m.date[2] ? m.date[1] : m.date[1] + "–" + m.date[2]}</div><div class="rg">used as target: ${m.date[0]}</div></div>`
      : `<div class="date"><div class="lab">Catalogue date</div><div class="yr">undated</div><div class="rg">estimated by the models</div></div>`;
    const sources = ["iiif", "microfilm"].filter((s) => info[s] && info[s].length);
    host.innerHTML = `<div class="ms-meta"><span>${esc(info.full || "MS " + m.robin)}</span><span>${esc(m.cat)}</span><span>${fmt(m.words)} words</span><span>${m.dated ? "dated" : "undated"}</span></div>
      <div class="panel" style="margin-top:16px"><h2>Date</h2><div class="dates">${catDate}${P.MODEL_NAMES.filter((n) => m.m[n]).map(est1).join("")}</div>
        <div style="margin-top:14px">${estChart(models, P.MODEL_NAMES.filter((n) => m.m[n]), m.dated ? m.date : null, Math.max(320, host.clientWidth - 46))}</div>
        <div class="meta" style="font-size:.8rem">${m.dated ? "Cyan bar: catalogue date. " : ""}Dot: model estimate; bar: its 80% range.${m.train ? " Training manuscripts are predicted out-of-fold, so these are honest estimates." : ""}</div></div>
      <div class="grid2" style="margin-bottom:20px">
        <div class="panel" style="margin:0"><h2>Open elsewhere</h2><div class="links">
          ${info.scan ? `<a href="${esc(info.scan)}" target="_blank" rel="noopener">Colour scans at Harvard (Houghton) ↗</a>` : ""}
          <a href="${esc(pages.tree_base + m.id)}" target="_blank" rel="noopener">Transcription files on GitHub ↗</a></div>
          ${info.scan ? "" : `<p class="status" style="margin:8px 0 0">Houghton has no online colour scans for this manuscript; it exists on the 1966 microfilm.</p>`}</div>
        <div class="panel" style="margin:0"><h2>Catalogue description</h2><p class="p-desc">${info.desc ? esc(info.desc) : `<span class="status">No description in the catalogue.</span>`}</p></div></div>
      <div class="panel"><h2>Transcription</h2>
        <div class="pills" id="ctl" style="margin-bottom:8px">
          ${sources.map((s) => `<button type="button" role="radio" data-src="${s}" aria-checked="false">${s === "iiif" ? "Colour scans" : "Microfilm"} (${info[s].length} pages)</button>`).join("")}
          <span class="sep2"></span><button type="button" role="radio" data-clean="1" aria-checked="true">Cleaned</button>
          <button type="button" role="radio" data-clean="0" aria-checked="false">With tags</button></div>
        <p class="status" style="margin:0 0 8px">Automatic transcription (Google Gemini), mostly not proofread. Cleaned = struck-through text and tags removed, as used by the models.</p>
        <div id="pages"></div><div id="pages-more"></div></div>`;
    const st = { src: sources.includes(m.src) ? m.src : sources[0], clean: true, shown: 0, cache: {} }, BATCH = 15;
    const ctl = $("ctl");
    const sync = () => {
      ctl.querySelectorAll("[data-src]").forEach((b) => b.setAttribute("aria-checked", b.dataset.src === st.src));
      ctl.querySelectorAll("[data-clean]").forEach((b) => b.setAttribute("aria-checked", (b.dataset.clean === "1") === st.clean));
    };
    ctl.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.src) st.src = b.dataset.src;
      if (b.dataset.clean) st.clean = b.dataset.clean === "1";
      sync(); st.shown = 0; $("pages").innerHTML = ""; more();
    });
    const fetchPage = async (name) => {
      const key = st.src + "/" + name;
      if (!(key in st.cache)) { const res = await fetch(pages.raw_base + m.id + "/" + key); st.cache[key] = res.ok ? await res.text() : null; }
      return st.cache[key];
    };
    async function more() {
      if (!$("pages")) return;
      if (!st.src) { $("pages").innerHTML = `<p class="status">No transcription pages.</p>`; return; }
      const list = info[st.src], from = st.shown, to = Math.min(list.length, from + BATCH);
      $("pages-more").innerHTML = `<p class="status">Loading pages ${from + 1}-${to} of ${list.length}...</p>`;
      const src = st.src, clean = st.clean;
      const texts = await Promise.all(list.slice(from, to).map(fetchPage));
      if (!$("pages") || src !== st.src || clean !== st.clean || st.shown !== from) return;
      $("pages").insertAdjacentHTML("beforeend", texts.map((t, i) => {
        const text = t === null ? null : (clean ? PeirceEngine.cleanPage(t) : t.trim());
        const body = text === null ? `<div class="empty">Could not load this page.</div>` : text ? `<pre>${esc(text)}</pre>` : `<div class="empty">Blank page.</div>`;
        return `<div class="page"><div class="pn">${esc(list[from + i])}</div>${body}</div>`;
      }).join(""));
      st.shown = to;
      $("pages-more").innerHTML = to < list.length ? `<button class="ghost" type="button">Show next ${Math.min(BATCH, list.length - to)} pages (${list.length - to} left)</button>` : "";
      const btn = $("pages-more").querySelector("button");
      if (btn) btn.addEventListener("click", more);
    }
    sync(); more();
    return { title: m.title, no: "MS " + m.robin };
  }

  window.POViews = { APPS, ARROW, renderManuscript };
})();
