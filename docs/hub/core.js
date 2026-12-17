/* Peirce Observatory: shared helpers, data loading, tooltip, charts and zoom.
 * Data: model files in ../model/ (code/dating/export_web.py, shared with the main page); the dataset files
 * (manuscripts, pages, dataset, clusters) in data/, without the manuscripts removed by hand
 * (code/dating/export_hub_data.py and export_clusters.py). */
(function () {
  "use strict";
  const V = "?v=202612171330";
  const HUB_DATA = new Set(["manuscripts.json", "pages.json", "dataset.json", "clusters.json"]);
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => Number(n).toLocaleString("en-US");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const Y0 = 1850, Y1 = 1915;
  const MODEL_NAMES = ["hybrid_gbm", "tfidf_ridge", "style_gbm", "bge_ridge", "bge_hybrid_gbm"];
  const MODEL_LABEL = { hybrid_gbm: "hybrid_gbm (best)", tfidf_ridge: "tfidf_ridge", style_gbm: "style_gbm",
                        bge_ridge: "bge_ridge", bge_hybrid_gbm: "bge_hybrid_gbm" };
  const MODEL_DESC = {
    tfidf_ridge: "Word TF-IDF (1-2 grams, 100k terms) + ridge regression: what the text is about.",
    style_gbm: "189 function words, punctuation, word and sentence length + gradient boosting: how Peirce writes, topic-free.",
    hybrid_gbm: "Style features + 100 SVD topics of the TF-IDF + gradient boosting: both, content compressed.",
    bge_ridge: "bge-base-en-v1.5 document vector (500-token pieces, averaged) + ridge: meaning as a pretrained model sees it.",
    bge_hybrid_gbm: "Style features + 100 PCA components of the bge vector + gradient boosting: style plus bge content.",
  };

  // ------------------------------------------------------------- data
  const cache = {};
  function load(name) {
    if (!cache[name]) {
      cache[name] = fetch((HUB_DATA.has(name) ? "data/" : "../model/") + name + V).then((r) => {
        if (!r.ok) throw new Error(name + ": HTTP " + r.status);
        return r.json();
      });
      cache[name].catch(() => { delete cache[name]; });
    }
    return cache[name];
  }
  let catsOrder = null;
  async function manuscripts() {
    const ms = await load("manuscripts.json");
    if (!catsOrder) {
      const counts = {};
      for (const m of ms) counts[m.cat] = (counts[m.cat] || 0) + 1;
      catsOrder = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
      catsOrder.counts = counts;
    }
    return ms;
  }

  // Shared filter state for the timeline, histogram, map and library.
  const state = { model: "hybrid_gbm", which: "both", cats: null, split: true, tlDom: null, mapDom: null, umapDom: null, tlMode: "zoom", mapMode: "zoom", umapMode: "zoom", colorBy: "cluster", ranges: false };
  const cats = () => catsOrder || [];
  const year = (m) => (m.dated ? m.date[0] : m.m[state.model][0]);
  const range = (m) => (m.dated ? [m.date[1], m.date[2] + 1] : [m.m[state.model][1], m.m[state.model][2]]);
  const visible = (ms) => ms.filter((m) => (!state.cats || state.cats.has(m.cat)) &&
    (state.which === "both" || (state.which === "dated") === m.dated));

  function jitter(id) {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ((h >>> 0) % 1000) / 1000;
  }

  // Year colour for the map: violet (early) -> cyan -> pale (late), bright on the night sky.
  const RAMP = ["#4c3a9e", "#7c5ce0", "#a78bfa", "#6fb8f0", "#5ee1ff", "#c4f5ff"];
  const C0 = 1875, C1 = 1912;
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  function yearColor(y) {
    const t = Math.min(Math.max((y - C0) / (C1 - C0), 0), 1) * (RAMP.length - 1);
    const i = Math.min(Math.floor(t), RAMP.length - 2), f = t - i;
    const a = hex(RAMP[i]), b = hex(RAMP[i + 1]);
    return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(",")})`;
  }
  const rampCss = () => `background:linear-gradient(90deg,${RAMP.join(",")})`;

  // ---------------------------------------------------------- tooltip
  let tip;
  function showTip(html, e) {
    if (!tip) { tip = document.createElement("div"); tip.className = "tip"; document.body.appendChild(tip); }
    tip.innerHTML = html;
    tip.style.display = "block";
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(4, Math.min(e.clientX + 14, window.innerWidth - w - 8)) + "px";
    tip.style.top = (e.clientY - h - 12 < 4 ? e.clientY + 16 : e.clientY - h - 12) + "px";
  }
  const hideTip = () => { if (tip) tip.style.display = "none"; };
  function rowTips(root) {
    root.querySelectorAll("svg.viz").forEach((svg) => {
      svg.addEventListener("pointermove", (e) => {
        const row = e.target.closest("[data-tip]");
        if (row) showTip(row.dataset.tip, e); else hideTip();
      });
      svg.addEventListener("pointerleave", hideTip);
    });
  }

  const msHref = (m) => "#/ms/" + encodeURIComponent(m.id);
  function describe(m) {
    const [p, lo, hi] = m.m[state.model];
    let s = `<b>${esc(m.title)}</b><br>MS ${esc(m.robin)} · ${esc(m.cat)} · ${fmt(m.words)} words`;
    if (m.dated) {
      const d = m.date[1] === m.date[2] ? `${m.date[1]}` : `${m.date[1]}-${m.date[2]}`;
      s += `<br>Catalogue date: <b>${d}</b>`;
      s += `<br>${esc(state.model)}${m.train ? " (cross-validated)" : ""}: ${Math.round(p)} (80%: ${Math.floor(lo)}-${Math.ceil(hi)})`;
    } else {
      s += `<br>Undated. ${esc(state.model)} estimate: <b>${Math.round(p)}</b><br>80% range: ${Math.floor(lo)}-${Math.ceil(hi)}`;
    }
    return s;
  }

  // Nearest point under the pointer within 10px; click opens the manuscript.
  function pointHover(svg, points, highlight, desc = describe) {
    const g = svg.querySelector(".hlg"), pt = svg.createSVGPoint();
    let current = null;
    svg.addEventListener("pointermove", (e) => {
      pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      let best = null, bd = (10 / scale) ** 2;
      for (const q of points) {
        const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
        if (d < bd) { bd = d; best = q; }
      }
      g.innerHTML = highlight(best);
      svg.style.cursor = best ? "pointer" : "default";
      current = best;
      if (best) showTip(desc(best.m) + `<br><i>Click to open the manuscript</i>`, e); else hideTip();
    });
    svg.addEventListener("click", (e) => {
      if (svg.dataset.dragged) return;
      svg.dispatchEvent(new PointerEvent("pointermove", { clientX: e.clientX, clientY: e.clientY }));
      if (current) { hideTip(); location.hash = msHref(current.m); }
    });
    svg.addEventListener("pointerleave", () => { g.innerHTML = ""; hideTip(); });
  }

  // ---------------------------------------------------------- helpers
  function niceMax(v) {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }
  function hbarPath(x, y, w, h) {
    const r = Math.min(4, w / 2, h / 2);
    if (w <= 0) return "";
    return `M${x},${y}h${w - r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - r}z`;
  }
  function vbarPath(x, base, w, h, round = true) {
    const r = round ? Math.min(3, w / 2, h) : 0;
    if (h <= 0) return "";
    return `M${x},${base}v-${h - r}` + (r ? `a${r},${r} 0 0 1 ${r},-${r}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}` : `h${w}`) + `v${h - r}z`;
  }
  function tableHtml(head, rows) {
    return `<details><summary>Show as table</summary><div class="tablewrap"><table><tr>${head.map((h, i) => `<th${i ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr>` +
      rows.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="n"' : ""}>${typeof c === "number" ? fmt(c) : esc(c)}</td>`).join("")}</tr>`).join("") +
      `</table></div></details>`;
  }
  const legend = (series) => `<div class="legend">${series.map((s) => `<span style="--c:var(${s.color})">${esc(s.name)}</span>`).join("")}</div>`;
  const widthOf = (el) => Math.max(300, Math.floor(el.clientWidth));

  // ---------------------------------------------------- generic charts
  function hbars(W, rows, series, opts = {}) {
    const narrow = W < 560;
    const labelW = narrow ? 120 : (opts.labelW || 190), valueW = 52, barH = series.length > 1 ? 9 : 16;
    const gap = 2, rowH = series.length * barH + (series.length - 1) * gap + 12;
    const H = rows.length * rowH + 22;
    const max = niceMax(Math.max(...rows.flatMap((r) => r.values)));
    const x = (v) => v / max * (W - labelW - valueW);
    const f = opts.fmt || fmt;
    let s = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.aria || "")}">`;
    const ticks = narrow ? 2 : 4;
    for (let t = 0; t <= ticks; t++) {
      const gx = labelW + x(max * t / ticks);
      s += `<line x1="${gx}" x2="${gx}" y1="0" y2="${H - 18}" style="stroke:var(--grid)"/>`;
      s += `<text x="${gx}" y="${H - 4}" text-anchor="middle">${f(max * t / ticks)}</text>`;
    }
    rows.forEach((r, i) => {
      const y0 = i * rowH + 6;
      const tipText = `<b>${esc(r.label)}</b>` + r.values.map((v, k) => `<br>${esc(series[k].name)}: ${f(v)}`).join("") + (r.note ? `<br>${esc(r.note)}` : "");
      s += `<g class="row" data-tip="${esc(tipText)}"><rect class="hit" x="0" y="${y0 - 5}" width="${W}" height="${rowH}" rx="4"/>`;
      const lab = narrow && r.label.length > 17 ? r.label.slice(0, 16) + "…" : r.label;
      s += `<text class="${opts.mono ? "lbl" : "ink"}" x="${labelW - 8}" y="${y0 + (rowH - 12) / 2 + 4}" text-anchor="end">${esc(lab)}</text>`;
      r.values.forEach((v, k) => {
        const by = y0 + k * (barH + gap), col = r.color || `var(${series[k].color})`;
        s += `<path class="${series[k].glow || ""}" d="${hbarPath(labelW, by, x(v), barH)}" style="fill:${col}"/>`;
        s += `<text x="${labelW + x(v) + 6}" y="${by + barH / 2 + 4}">${f(v)}</text>`;
      });
      s += `</g>`;
    });
    return s + `</svg>`;
  }

  function vbars(W, labels, seriesValues, series, opts = {}) {
    const narrow = W < 560;
    const H = opts.height || (narrow ? 200 : 250), left = 40, bottom = 26, top = 8;
    const n = labels.length, slot = (W - left) / n;
    const groupW = slot * (opts.fill || 0.8), barW = (groupW - (series.length - 1) * 2) / series.length;
    const max = niceMax(Math.max(...seriesValues.flat()));
    const y = (v) => v / max * (H - bottom - top);
    const f = opts.fmt || fmt;
    let s = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.aria || "")}">`;
    for (let t = 0; t <= 4; t++) {
      const gy = H - bottom - y(max * t / 4);
      s += `<line x1="${left}" x2="${W}" y1="${gy}" y2="${gy}" style="stroke:var(--grid)"/>`;
      s += `<text x="${left - 8}" y="${gy + 4}" text-anchor="end">${f(max * t / 4)}</text>`;
    }
    labels.forEach((lab, i) => {
      const gx = left + i * slot + (slot - groupW) / 2;
      const tipText = `<b>${esc(opts.tipLabel ? opts.tipLabel(lab) : lab)}</b>` + series.map((sr, k) => `<br>${esc(sr.name)}: ${f(seriesValues[k][i])}`).join("");
      s += `<g class="row" data-tip="${esc(tipText)}"><rect class="hit" x="${left + i * slot}" y="${top}" width="${slot}" height="${H - bottom - top}"/>`;
      series.forEach((sr, k) => {
        s += `<path class="${sr.glow || ""}" d="${vbarPath(gx + k * (barW + 2), H - bottom, barW, y(seriesValues[k][i]))}" style="fill:var(${sr.color})"/>`;
      });
      s += `</g>`;
      const every = opts.every ? opts.every * (narrow ? 2 : 1) : (narrow && n > 5 ? 2 : 1);
      if (i % every === 0) s += `<text x="${left + i * slot + slot / 2}" y="${H - 8}" text-anchor="middle">${esc(lab)}</text>`;
    });
    return s + `</svg>`;
  }

  // ---------------------------------------- collection charts (shared state)
  function niceStep(W, span) {
    for (const st of [1, 2, 5, 10, 20]) if (span / st <= (W < 560 ? 6 : 10)) return st;
    return 20;
  }

  // A few dated events in Peirce's life, for orientation on the time axis.
  const EVENTS = [
    { a: 1859, b: 1891, t: "U.S. Coast Survey" },
    { a: 1879, b: 1884, t: "Johns Hopkins" },
    { a: 1887, b: 1914, t: "Milford (Arisbe)" },
  ];
  const MARKS = [
    { y: 1877, t: "Illustrations of the Logic of Science" },
    { y: 1903, t: "Harvard & Lowell lectures" },
  ];

  // Stacked dot plot: in each row, one column per year, dated manuscripts
  // (cyan) at the bottom and estimated ones (amber) on top, so the height of a
  // column is the number of manuscripts that year. The date range of a dot is
  // shown on hover (or for all dots with state.ranges).
  function timeline(W, rows) {
    const narrow = W < 560, left = narrow ? 96 : 178, right = 12, axis = 26;
    const [a, b] = state.tlDom || [Y0, Y1];
    const plotW = W - left - right, x = (v) => left + (v - a) / (b - a) * plotW;
    const slot = plotW / (b - a);                        // px per year
    const C = cats();
    const groups = state.split
      ? C.filter((c) => state.cats.has(c)).map((c) => ({ c, ms: rows.filter((m) => m.cat === c) })).filter((g) => g.ms.length)
      : (rows.length ? [{ c: state.cats.size === C.length ? "All manuscripts" : `${state.cats.size} topic${state.cats.size === 1 ? "" : "s"}`, ms: rows }] : []);
    // life-events track
    const evH = narrow ? 0 : 54;
    let y = axis + evH + 6;
    const maxRowH = state.split ? 230 : 420, minRowH = 34;
    for (const g of groups) {
      g.cols = new Map();
      for (const m of g.ms) {
        const yr = Math.min(Math.max(Math.floor(year(m)), Y0), Y1 - 1);
        if (!g.cols.has(yr)) g.cols.set(yr, []);
        g.cols.get(yr).push(m);
      }
      let maxN = 0;
      for (const [yr, list] of g.cols) {
        if (yr + 1 < a || yr > b) continue;
        list.sort((p, q) => q.dated - p.dated || p.id.localeCompare(q.id));
        maxN = Math.max(maxN, list.length);
      }
      const want = Math.min(slot, 9);
      g.pitch = maxN ? Math.min(want, Math.max((Math.min(maxRowH, 40 + maxN * 2.2) - 10) / maxN, 0.5)) : want;
      g.bars = g.pitch < 5.5 || slot < 5;
      g.r = Math.max(Math.min(slot * 0.42, g.pitch * 0.48, 4.2), 0.9);
      g.h = Math.max(minRowH, Math.min(maxRowH, maxN * g.pitch + 12));
      g.y = y; y += g.h + 8;
      const ys = g.ms.map(year).sort((p, q) => p - q);
      g.median = ys[Math.floor(ys.length / 2)];
      g.nd = g.ms.filter((m) => m.dated).length;
    }
    const H = y + axis;
    let s = `<svg class="viz tl" viewBox="0 0 ${W} ${H}" role="img" aria-label="Timeline of manuscripts: number per year and topic">
      <clipPath id="tl-clip"><rect x="${left}" y="0" width="${plotW}" height="${H}"/></clipPath>`;
    // zebra rows
    groups.forEach((g, i) => { if (i % 2 === 0) s += `<rect x="0" y="${g.y - 4}" width="${W}" height="${g.h + 8}" style="fill:rgba(140,170,220,.035)"/>`; });
    // year grid + labels top and bottom
    const step = niceStep(W, b - a);
    let grid = "";
    for (let t = Math.ceil(a / step) * step; t <= b; t += step) {
      const major = t % 10 === 0;
      grid += `<line x1="${x(t)}" x2="${x(t)}" y1="${axis}" y2="${H - axis}" style="stroke:${major ? "rgba(140,170,220,.2)" : "var(--grid)"}"/>`;
      const anc = x(t) - left < 14 ? "start" : W - right - x(t) < 14 ? "end" : "middle";
      grid += `<text x="${x(t)}" y="${axis - 9}" text-anchor="${anc}" class="${major ? "ink" : ""}">${t}</text><text x="${x(t)}" y="${H - 8}" text-anchor="${anc}" class="${major ? "ink" : ""}">${t}</text>`;
    }
    s += `${grid}`;
    // life events
    if (evH) {
      let ev = "";
      EVENTS.forEach((e, i) => {
        const x0 = Math.max(x(e.a), left), x1 = Math.min(x(e.b + 1), W - right), yy = axis + 6 + i * 11;
        if (x1 <= x0) return;
        ev += `<rect x="${x0}" y="${yy}" width="${x1 - x0}" height="7" rx="3.5" style="fill:rgba(167,139,250,.28)"/><text x="${x0 + 4}" y="${yy + 6.5}" style="fill:#cbbcff;font-size:9.5px">${esc(e.t)} ${e.a}–${e.b}</text>`;
      });
      MARKS.forEach((mk) => {
        const xx = x(mk.y + 0.5);
        if (xx < left || xx > W - right) return;
        const flip = xx > W - right - 220;
        ev += `<line x1="${xx}" x2="${xx}" y1="${axis + 40}" y2="${H - axis}" style="stroke:rgba(167,139,250,.35);stroke-dasharray:2 4"/>
          <circle cx="${xx}" cy="${axis + 44}" r="3" style="fill:var(--violet)"/><text x="${flip ? xx - 6 : xx + 6}" y="${axis + 48}" text-anchor="${flip ? "end" : "start"}" style="fill:#cbbcff;font-size:10px">${esc(mk.t)} (${mk.y})</text>`;
      });
      s += `<text x="${left - 10}" y="${axis + 16}" text-anchor="end" style="font-size:11px">Peirce's life</text><g clip-path="url(#tl-clip)">${ev}</g>`;
    }
    const points = [];
    let dots = "", ranges = "";
    for (const g of groups) {
      const lab = narrow && g.c.length > 13 ? g.c.slice(0, 12) + "…" : g.c;
      const mid = g.y + g.h / 2;
      s += `<text class="ink" x="${left - 10}" y="${mid - (narrow ? 0 : 3)}" text-anchor="end" style="font-size:${narrow ? 12 : 13}px;font-weight:500">${esc(lab)}</text>`;
      if (!narrow) s += `<text x="${left - 10}" y="${mid + 12}" text-anchor="end" style="font-size:10.5px">${fmt(g.ms.length)} · median ${Math.round(g.median)}</text>`;
      const base = g.y + g.h - 4;
      s += `<line x1="${left}" x2="${W - right}" y1="${base + 0.5}" y2="${base + 0.5}" style="stroke:rgba(140,170,220,.25)"/>`;
      for (const [yr, list] of g.cols) {
        if (yr + 1 < a || yr > b) continue;
        const cx = x(yr + 0.5);
        if (cx < left - 1 || cx > W - right + 1) continue;
        if (g.bars) {
          const nd = list.filter((m) => m.dated).length, bw = Math.max(Math.min(slot * 0.72, 9), 1.5);
          if (nd) dots += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(base - 1 - nd * g.pitch).toFixed(1)}" width="${bw.toFixed(1)}" height="${(nd * g.pitch).toFixed(1)}" rx="1.5" style="fill:var(--s1)"/>`;
          if (list.length > nd) dots += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(base - 1 - list.length * g.pitch).toFixed(1)}" width="${bw.toFixed(1)}" height="${((list.length - nd) * g.pitch - 0.8).toFixed(1)}" rx="1.5" style="fill:var(--s2)"/>`;
        }
        list.forEach((m, k) => {
          const cy = base - g.pitch * (k + 0.5) - 1, col = m.dated ? "var(--s1)" : "var(--s2)";
          if (!g.bars) dots += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${g.r.toFixed(2)}" style="fill:${col}"/>`;
          const [lo, hi] = range(m);
          if (state.ranges && hi - lo > 1) ranges += `<line x1="${x(lo)}" x2="${x(hi)}" y1="${cy}" y2="${cy}" style="stroke:${col}" stroke-opacity=".22"/>`;
          points.push({ x: cx, y: cy, m, lo: Math.max(x(lo), left), hi: Math.min(x(hi), W - right) });
        });
      }
    }
    s += `<g class="content"><g clip-path="url(#tl-clip)">${ranges}${dots}</g></g><g class="hlg"></g><g class="zoomg"></g></svg>`;
    const plot = { x0: left, x1: W - right, y0: axis, y1: H - axis };
    return { svg: s, points, plot, toData: (px) => a + (px - left) / plotW * (b - a) };
  }

  function histogram(W, rows) {
    const H = W < 560 ? 220 : 300, left = 40, bottom = 26, top = 8;
    const years = []; for (let y = Y0; y < Y1; y++) years.push(y);
    const dated = years.map(() => 0), und = years.map(() => 0);
    for (const m of rows) {
      const i = Math.min(Math.max(Math.floor(year(m)) - Y0, 0), years.length - 1);
      (m.dated ? dated : und)[i]++;
    }
    const max = niceMax(Math.max(1, ...years.map((_, i) => dated[i] + und[i])));
    const slot = (W - left) / years.length, bw = Math.max(slot - 2, 1);
    const yy = (v) => v / max * (H - bottom - top);
    let s = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="Manuscripts per year">`;
    for (let t = 0; t <= 4; t++) {
      const gy = H - bottom - yy(max * t / 4);
      s += `<line x1="${left}" x2="${W}" y1="${gy}" y2="${gy}" style="stroke:var(--grid)"/>`;
      s += `<text x="${left - 8}" y="${gy + 4}" text-anchor="end">${fmt(max * t / 4)}</text>`;
    }
    years.forEach((y, i) => {
      const bx = left + i * slot + (slot - bw) / 2, base = H - bottom;
      const hd = yy(dated[i]), hu = yy(und[i]);
      const tipTxt = `<b>${y}</b><br>Dated: ${dated[i]}<br>Undated, estimated: ${und[i]}`;
      s += `<g class="row" data-tip="${esc(tipTxt)}"><rect class="hit" x="${left + i * slot}" y="${top}" width="${slot}" height="${H - bottom - top}"/>`;
      if (hd > 0) s += `<path class="glow-s1" d="${vbarPath(bx, base, bw, hd, und[i] === 0)}" style="fill:var(--s1)"/>`;
      if (hu > 0) s += `<path class="glow-s2" d="${vbarPath(bx, base - hd - (hd > 0 ? 2 : 0), bw, hu, true)}" style="fill:var(--s2)"/>`;
      s += `</g>`;
      if (y % (W < 560 ? 20 : 10) === 0) s += `<text x="${left + i * slot + slot / 2}" y="${H - 8}" text-anchor="middle">${y}</text>`;
    });
    return { svg: s + `</svg>`, dated, und, years };
  }

  function mapExtent(all, key = "xy") {
    const xs = all.map((m) => m[key][0]), ys = all.map((m) => m[key][1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const r = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
    return [cx - r, cx + r, cy - r, cy + r];
  }

  // Categorical colours for HDBSCAN clusters, distinct on the night sky.
  const CLUSTER_COLORS = ["#5ee1ff", "#ffb547", "#a78bfa", "#6ee7a8", "#ff7eb6", "#f5e663", "#4f9dff", "#ff8a5c",
    "#c4f5ff", "#b9e769", "#e879f9", "#38d9c0", "#ffd0a1", "#9aa8ff", "#ff5d73", "#d6c4ff"];
  const clusterColor = (k) => (k < 0 ? "rgba(139,152,174,.45)" : CLUSTER_COLORS[k % CLUSTER_COLORS.length]);

  // opts: { kind: "map" | "umap", key: "xy" | "umap", clusters: [...] or null, focus: cluster k or null }
  function map(W, rows, all, opts = { kind: "map", key: "xy" }) {
    const side = Math.min(W, 720), H = side, pad = 10, key = opts.key, byCl = state.colorBy === "cluster" && opts.clusters;
    const [x0, x1, y0, y1] = state[opts.kind + "Dom"] || mapExtent(all, key);
    const ox = (W - side) / 2;
    const sx = (v) => ox + pad + (v - x0) / (x1 - x0) * (side - 2 * pad);
    const sy = (v) => pad + (y1 - v) / (y1 - y0) * (H - 2 * pad);
    const cid = "clip-" + opts.kind;
    let s = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of manuscripts by text features">`;
    s += `<defs><radialGradient id="bg-${opts.kind}" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="rgba(94,225,255,.07)"/><stop offset="1" stop-color="rgba(94,225,255,0)"/></radialGradient></defs>`;
    s += `<rect x="${ox}" y="0" width="${side}" height="${H}" rx="12" style="fill:url(#bg-${opts.kind});stroke:var(--grid)"/>`;
    const points = [];
    s += `<clipPath id="${cid}"><rect x="${ox}" y="0" width="${side}" height="${H}" rx="12"/></clipPath><g clip-path="url(#${cid})"><g class="content">`;
    const ck = (m) => m.cl[opts.kind];
    const sorted = byCl ? rows.slice().sort((a, b) => (ck(a) >= 0) - (ck(b) >= 0)) : rows.slice().sort((a, b) => a.dated - b.dated);
    const cent = {};
    for (const m of sorted) {
      const px = sx(m[key][0]), py = sy(m[key][1]);
      if (byCl) {
        const k = ck(m);
        if (k >= 0) { const c = cent[k] || (cent[k] = { x: 0, y: 0, n: 0 }); c.x += px; c.y += py; c.n++; }
      }
      if (px < ox + 2 || px > ox + side - 2 || py < 2 || py > H - 2) continue;
      if (byCl) {
        const k = ck(m), dim = opts.focus != null && k !== opts.focus;
        s += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${k < 0 ? 2.2 : 3.4}" style="fill:${clusterColor(k)}" ${dim ? 'opacity=".12"' : k < 0 ? 'opacity=".6"' : ""} ${m.dated ? "" : 'stroke="rgba(7,11,20,.9)" stroke-width=".8"'}/>`;
      } else {
        const c = yearColor(year(m));
        s += m.dated ? `<circle class="dot" cx="${px}" cy="${py}" r="3.5" style="fill:${c}"/>`
                     : `<circle cx="${px}" cy="${py}" r="3.2" style="fill:var(--bg);stroke:${c}" stroke-width="1.6"/>`;
      }
      points.push({ x: px, y: py, m });
    }
    if (byCl) {
      for (const [k, c] of Object.entries(cent)) {
        const cx = c.x / c.n, cy = c.y / c.n;
        if (cx < ox || cx > ox + side || cy < 0 || cy > H) continue;
        if (opts.focus != null && +k !== opts.focus) continue;
        s += `<g class="cl-label" data-k="${k}" style="pointer-events:none"><circle cx="${cx}" cy="${cy}" r="11" style="fill:rgba(7,11,20,.82);stroke:${clusterColor(+k)};stroke-width:1.5"/>
          <text x="${cx}" y="${cy + 4}" text-anchor="middle" style="fill:${clusterColor(+k)};font:600 11px var(--mono)">${+k + 1}</text></g>`;
      }
    }
    s += `</g></g><g class="hlg"></g><g class="zoomg"></g></svg>`;
    const plot = { x0: ox, x1: ox + side, y0: 0, y1: H };
    const toData = (px, py) => [x0 + (px - ox - pad) / (side - 2 * pad) * (x1 - x0), y1 - (py - pad) / (H - 2 * pad) * (y1 - y0)];
    return { svg: s, points, plot, toData };
  }

  // ---------------------------------------------------------------- zoom
  // kind "tl": zoom on the years; kind "map": both axes, kept square.
  function zoomBar(kind) {
    const mode = state[kind + "Mode"];
    return `<div class="zoombar" id="zb-${kind}">
      <button type="button" data-z="in" aria-label="Zoom in">+</button>
      <button type="button" data-z="out" aria-label="Zoom out">&minus;</button>
      <button type="button" data-z="reset">Reset</button>
      <span class="zsep"></span><span class="zlab">Drag to</span>
      <div class="pills" role="radiogroup" aria-label="Drag mode">
        <button type="button" role="radio" data-mode="zoom" aria-checked="${mode === "zoom"}">zoom to a box</button>
        <button type="button" role="radio" data-mode="pan" aria-checked="${mode === "pan"}">pan</button>
      </div>
      <span class="zlab zhint">Ctrl/⌘ + scroll also zooms</span>
      <span class="zlab zstate" id="zs-${kind}"></span></div>`;
  }

  // ctx: { kind, all, draw() } ; draw() re-renders the chart and calls zoomable again.
  function wireZoomBar(ctx) {
    const bar = $("zb-" + ctx.kind);
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.mode) {
        state[ctx.kind + "Mode"] = b.dataset.mode;
        bar.querySelectorAll("[data-mode]").forEach((x) => x.setAttribute("aria-checked", x.dataset.mode === b.dataset.mode));
        return;
      }
      if (b.dataset.z === "reset") setDom(ctx, null);
      else zoomAround(ctx, null, b.dataset.z === "in" ? 0.5 : 2);
    });
  }
  function zoomLabel(ctx) {
    const el = $("zs-" + ctx.kind);
    if (!el) return;
    if (ctx.kind === "tl") el.textContent = state.tlDom ? `Showing ${Math.round(state.tlDom[0])}–${Math.round(state.tlDom[1])}` : "";
    else {
      const e = mapExtent(ctx.all, ctx.key), d = state[ctx.kind + "Dom"];
      el.textContent = d ? `Zoomed ${((e[1] - e[0]) / (d[1] - d[0])).toFixed(1)}×` : "";
    }
  }
  function setDom(ctx, dom) {
    if (ctx.kind === "tl") {
      if (dom) {
        let [a, b] = dom;
        if (b - a < 2) { const c = (a + b) / 2; a = c - 1; b = c + 1; }
        if (b - a >= Y1 - Y0) dom = null;
        else {
          if (a < Y0) { b += Y0 - a; a = Y0; }
          if (b > Y1) { a -= b - Y1; b = Y1; }
          dom = [a, b];
        }
      }
      state.tlDom = dom;
    } else {
      if (dom) {
        const full = mapExtent(ctx.all, ctx.key), fs = full[1] - full[0];
        let cx = (dom[0] + dom[1]) / 2, cy = (dom[2] + dom[3]) / 2;
        const r = Math.max(dom[1] - dom[0], dom[3] - dom[2], fs * 0.02) / 2;
        if (2 * r >= fs) dom = null;
        else {
          cx = Math.min(Math.max(cx, full[0] + r), full[1] - r);
          cy = Math.min(Math.max(cy, full[2] + r), full[3] - r);
          dom = [cx - r, cx + r, cy - r, cy + r];
        }
      }
      state[ctx.kind + "Dom"] = dom;
    }
    ctx.draw();
  }
  function zoomAround(ctx, center, factor) {
    if (ctx.kind === "tl") {
      const [a, b] = state.tlDom || [Y0, Y1];
      const c = center ? center[0] : (a + b) / 2;
      setDom(ctx, [c - (c - a) * factor, c + (b - c) * factor]);
    } else {
      const [x0, x1, y0, y1] = state[ctx.kind + "Dom"] || mapExtent(ctx.all, ctx.key);
      const cx = center ? center[0] : (x0 + x1) / 2, cy = center ? center[1] : (y0 + y1) / 2;
      setDom(ctx, [cx - (cx - x0) * factor, cx + (x1 - cx) * factor, cy - (cy - y0) * factor, cy + (y1 - cy) * factor]);
    }
  }
  function zoomable(svg, chart, ctx) {
    const kind = ctx.kind, g = svg.querySelector(".zoomg"), content = svg.querySelector(".content"), P = chart.plot;
    const pt = svg.createSVGPoint();
    const toSvg = (e) => { pt.x = e.clientX; pt.y = e.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
    const inPlot = (p) => p.x >= P.x0 && p.x <= P.x1 && p.y >= P.y0 && p.y <= P.y1;
    const clampX = (x) => Math.min(Math.max(x, P.x0), P.x1), clampY = (y) => Math.min(Math.max(y, P.y0), P.y1);
    const data = (x, y) => (kind === "tl" ? [chart.toData(x)] : chart.toData(x, y));
    let start = null, dragging = false;
    svg.style.touchAction = "pan-y";
    svg.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const p = toSvg(e);
      if (!inPlot(p)) return;
      start = p; dragging = false;
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener("pointermove", (e) => {
      if (!start) return;
      const p = toSvg(e);
      if (!dragging && Math.hypot(p.x - start.x, p.y - start.y) < 5) return;
      dragging = true;
      hideTip();
      if (state[kind + "Mode"] === "pan") {
        content.setAttribute("transform", `translate(${p.x - start.x},${kind === "tl" ? 0 : p.y - start.y})`);
      } else {
        const x0 = clampX(Math.min(start.x, p.x)), x1 = clampX(Math.max(start.x, p.x));
        const y0 = kind === "tl" ? P.y0 : clampY(Math.min(start.y, p.y)), y1 = kind === "tl" ? P.y1 : clampY(Math.max(start.y, p.y));
        g.innerHTML = `<rect class="zbox" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/>`;
      }
    });
    svg.addEventListener("pointerup", (e) => {
      if (!start) return;
      const p = toSvg(e), s0 = start;
      start = null;
      if (!dragging) return;
      svg.dataset.dragged = "1";
      setTimeout(() => { delete svg.dataset.dragged; }, 0);
      if (state[kind + "Mode"] === "pan") {
        const a = data(s0.x, s0.y), b = data(p.x, p.y);
        if (kind === "tl") {
          const [d0, d1] = state.tlDom || [Y0, Y1], d = a[0] - b[0];
          setDom(ctx, [d0 + d, d1 + d]);
        } else {
          const [x0, x1, y0, y1] = state[ctx.kind + "Dom"] || mapExtent(ctx.all, ctx.key), dx = a[0] - b[0], dy = a[1] - b[1];
          setDom(ctx, [x0 + dx, x1 + dx, y0 + dy, y1 + dy]);
        }
      } else {
        g.innerHTML = "";
        if (Math.abs(p.x - s0.x) < 6 && (kind === "tl" || Math.abs(p.y - s0.y) < 6)) return;
        const a = data(clampX(Math.min(s0.x, p.x)), clampY(Math.max(s0.y, p.y)));
        const b = data(clampX(Math.max(s0.x, p.x)), clampY(Math.min(s0.y, p.y)));
        setDom(ctx, kind === "tl" ? [a[0], b[0]] : [a[0], b[0], a[1], b[1]]);
      }
    });
    svg.addEventListener("pointercancel", () => { start = null; g.innerHTML = ""; content.removeAttribute("transform"); });
    svg.addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const p = toSvg(e);
      if (!inPlot(p)) return;
      e.preventDefault();
      zoomAround(ctx, data(p.x, p.y), e.deltaY < 0 ? 0.8 : 1.25);
    }, { passive: false });
    zoomLabel(ctx);
  }

  // ------------------------------------------------------------ controls
  function pills(el, options, isOn, onClick, role) {
    el.innerHTML = Object.entries(options).map(([k, label]) =>
      `<button type="button" data-k="${esc(k)}" ${role === "radio" ? `role="radio" aria-checked="${isOn(k)}"` : `aria-pressed="${isOn(k)}"`}>${label}</button>`).join("");
    el.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => onClick(b.dataset.k)));
  }
  const WHICH = { both: "Dated and undated", dated: "Dated only", undated: "Undated only" };

  // Model / which / category controls. show: which rows to include.
  function filterControls(host, ms, onChange, show = { model: true, which: true, cats: true }) {
    if (!state.cats) state.cats = new Set(cats());
    host.innerHTML = `<div class="controls">
      ${show.model ? `<div class="ctl"><span class="ctl-lab">Model</span><div class="pills mono" id="fc-model" role="radiogroup" aria-label="Model"></div></div>` : ""}
      ${show.which ? `<div class="ctl"><span class="ctl-lab">Show</span><div class="pills" id="fc-which" role="radiogroup" aria-label="Which manuscripts"></div></div>` : ""}
      ${show.cats ? `<div class="ctl"><span class="ctl-lab">Categories</span><div class="pills" id="fc-cats" aria-label="Categories"></div></div>` : ""}
    </div>`;
    const redraw = () => { filterControls(host, ms, onChange, show); onChange(); };
    if (show.model) pills($("fc-model"), MODEL_LABEL, (k) => state.model === k, (k) => { state.model = k; redraw(); }, "radio");
    if (show.which) pills($("fc-which"), WHICH, (k) => state.which === k, (k) => { state.which = k; redraw(); }, "radio");
    if (show.cats) {
      const C = cats(), counts = catsOrder.counts;
      const opts = { __all: `All<span class="c">${fmt(ms.length)}</span>` };
      for (const c of C) opts[c] = `${esc(c)}<span class="c">${counts[c]}</span>`;
      const allOn = state.cats.size === C.length;
      pills($("fc-cats"), opts, (k) => (k === "__all" ? allOn : !allOn && state.cats.has(k)), (k) => {
        if (k === "__all") state.cats = new Set(C);
        else if (allOn) state.cats = new Set([k]);
        else {
          state.cats.has(k) ? state.cats.delete(k) : state.cats.add(k);
          if (!state.cats.size) state.cats = new Set(C);
        }
        redraw();
      });
    }
  }

  window.PO = {
    $, fmt, esc, Y0, Y1, MODEL_NAMES, MODEL_LABEL, MODEL_DESC, load, manuscripts, cats, state, year, range, visible,
    jitter, yearColor, rampCss, C0, C1, showTip, hideTip, rowTips, pointHover, msHref, describe, niceMax, hbarPath, vbarPath,
    tableHtml, legend, widthOf, hbars, vbars, timeline, histogram, map, mapExtent, clusterColor, zoomBar, wireZoomBar, zoomable, filterControls, pills,
  };
})();
