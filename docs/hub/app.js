/* Peirce Observatory: router, dashboard home and app frame. */
(function () {
  "use strict";
  const P = window.PO, { APPS, ARROW, renderManuscript } = window.POViews, { $, esc, fmt } = P;
  const app = $("app");
  const BACK = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M13 8H3M7 4L3 8l4 4"/></svg>`;
  let current = null;   // { resize } of the open view

  // ------------------------------------------------------------- chrome
  $("appnav").innerHTML = APPS.map((a) => `<a href="#/${a.id}" data-id="${a.id}">${a.no} ${esc(a.title)}</a>`).join("");
  window.addEventListener("scroll", () => $("topbar").classList.toggle("scrolled", window.scrollY > 4), { passive: true });

  function setChrome(id, crumb) {
    document.body.classList.toggle("home", !id);
    document.body.classList.toggle("route-how", id === "how");
    $("appnav").querySelectorAll("a").forEach((a) => {
      if (a.dataset.id === id) { a.setAttribute("aria-current", "page"); a.scrollIntoView({ block: "nearest", inline: "nearest" }); }
      else a.removeAttribute("aria-current");
    });
    $("crumb").innerHTML = crumb ? `<span class="sep">/</span><b>${esc(crumb)}</b>` : "";
  }

  // --------------------------------------------------------------- home
  async function home() {
    setChrome(null, "");
    document.title = "Peirce Observatory: dating the manuscripts";
    app.innerHTML = `<section class="view">
      <div class="hero">
        <div><p class="eyebrow">Charles S. Peirce · 1839–1914 · Houghton MS Am 1632</p>
          <h1>When did Peirce <em>write this?</em></h1>
          <p class="lede">Machine-learning year estimates for the manuscripts of Charles S. Peirce, made from the words of each transcription.
          Pick a sub-app below: estimate a date, browse the collection, or look into the models and the data.</p>
          <p class="hero-cta"><a class="go" href="#/estimate">Estimate a date</a><a class="ghost" href="#/how">How it works</a></p></div>
        <div class="kpis" id="kpis">
          <div class="kpi"><div class="num">1,624</div><div class="lab">manuscripts by Peirce</div></div>
          <div class="kpi"><div class="num">914</div><div class="lab">dated, used for training</div></div>
          <div class="kpi"><div class="num">670</div><div class="lab">undated, estimated</div></div>
          <div class="kpi"><div class="num">5.7 y</div><div class="lab">mean error, best model</div></div>
        </div>
      </div>
      <div class="bento" id="bento">${APPS.map((a, i) => `<a class="tile-app ${a.span}" href="#/${a.id}" style="--i:${i}" data-id="${a.id}">
          <div class="head"><span class="no">${a.no}</span><h2>${esc(a.title)}</h2></div>
          <p>${esc(a.blurb)}</p><div class="preview" id="pv-${a.id}"><div class="skel" style="height:90px"></div></div>
          <span class="open">Open ${ARROW}</span></a>`).join("")}</div></section>`;
    document.querySelectorAll(".tile-app").forEach((t) => t.addEventListener("pointermove", (e) => {
      const r = t.getBoundingClientRect();
      t.style.setProperty("--mx", (e.clientX - r.left) + "px");
      t.style.setProperty("--my", (e.clientY - r.top) + "px");
    }));
    try {
      const [ms, ds, meta, cl] = await Promise.all([P.manuscripts(), P.load("dataset.json"), P.load("meta.json"), P.load("clusters.json").catch(() => null)]);
      if (!$("bento")) return;
      for (const a of APPS) {
        const el = $("pv-" + a.id);
        if (el) el.innerHTML = a.mini(ms, ds, meta, cl);
      }
      const nd = ms.filter((m) => m.dated).length, train = ms.filter((m) => m.train).length;
      $("kpis").innerHTML = `<div class="kpi"><div class="num" data-to="${ms.length}">0</div><div class="lab">manuscripts by Peirce</div></div>
        <div class="kpi"><div class="num" data-to="${train}">0</div><div class="lab">dated, used for training</div></div>
        <div class="kpi"><div class="num" data-to="${ms.length - nd}">0</div><div class="lab">undated, estimated</div></div>
        <div class="kpi"><div class="num">${meta.cv[meta.best].MAE.toFixed(1)} y</div><div class="lab">mean error, best model</div></div>`;
      countUp($("kpis"));
    } catch (err) {
      document.querySelectorAll(".preview").forEach((el) => { el.innerHTML = `<span class="status">Preview unavailable</span>`; });
    }
  }

  function countUp(root) {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.querySelectorAll("[data-to]").forEach((el) => {
      const to = +el.dataset.to;
      if (reduce) { el.textContent = fmt(to); return; }
      const t0 = performance.now(), dur = 900;
      const step = (t) => {
        const k = Math.min((t - t0) / dur, 1), e = 1 - Math.pow(1 - k, 3);
        el.textContent = fmt(Math.round(to * e));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  // ----------------------------------------------------------- sub-app
  async function openApp(a) {
    setChrome(a.id, a.title);
    document.title = `${a.title} · Peirce Observatory`;
    const i = APPS.indexOf(a), prev = APPS[i - 1], next = APPS[i + 1];
    app.innerHTML = `<section class="view">
      <div class="view-head"><a class="back" href="#/" aria-label="Back to the dashboard">${BACK}</a>
        <div><span class="no">${a.no} / ${String(APPS.length).padStart(2, "0")}</span><h1>${esc(a.title)}</h1></div><p>${esc(a.blurb)}</p></div>
      <div id="view-body"></div>
      <nav class="pager" aria-label="Other sub-apps">
        ${prev ? `<a href="#/${prev.id}"><span>← ${prev.no}</span><b>${esc(prev.title)}</b></a>` : `<a href="#/"><span>←</span><b>Dashboard</b></a>`}
        ${next ? `<a class="next" href="#/${next.id}"><span>${next.no} →</span><b>${esc(next.title)}</b></a>` : `<a class="next" href="#/"><span>→</span><b>Dashboard</b></a>`}
      </nav></section>`;
    current = (await a.render($("view-body"))) || null;
  }

  async function openManuscript(id) {
    setChrome("library", "Manuscript");
    app.innerHTML = `<section class="view">
      <div class="view-head"><a class="back" href="#/library" aria-label="Back to the library">${BACK}</a>
        <div><span class="no" id="ms-no">Manuscript</span><h1 id="ms-title">Loading…</h1></div></div>
      <div id="view-body"></div></section>`;
    const r = await renderManuscript($("view-body"), id);
    if (r && $("ms-title")) { $("ms-title").textContent = r.title; $("ms-no").textContent = r.no; $("crumb").innerHTML = `<span class="sep">/</span><b>${esc(r.no)}</b>`; }
    current = null;
  }

  async function openHow() {
    setChrome("how", "How it works");
    document.title = "How it works · Peirce Observatory";
    app.innerHTML = `<section class="view">
      <div class="view-head"><a class="back" href="#/" aria-label="Back to the dashboard">${BACK}</a>
        <div><span class="no">Guide</span><h1>How it works</h1></div>
        <p>What this site does, in plain language: where the data comes from, how a computer can guess when a text was written, how we test it, and how to read the numbers.</p></div>
      <div id="view-body"></div>
      <nav class="pager" aria-label="Other pages"><a href="#/"><span>←</span><b>Dashboard</b></a><a class="next" href="#/estimate"><span>01 →</span><b>Estimate a date</b></a></nav></section>`;
    await window.POHow.renderHow($("view-body"));
    current = null;
  }

  // ------------------------------------------------------------- router
  let lastRoute = null;
  function route() {
    const h = location.hash.replace(/^#\/?/, "");
    if (h === lastRoute) return;
    lastRoute = h;
    P.hideTip();
    current = null;
    const go = () => {
      if (h.startsWith("ms/")) return openManuscript(decodeURIComponent(h.slice(3)));
      if (h === "how") return openHow();
      const a = APPS.find((x) => x.id === h);
      return a ? openApp(a) : home();
    };
    const run = () => { const p = go(); window.scrollTo({ top: 0, behavior: "instant" }); return p; };
    if (document.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(run);
    else run();
  }
  window.addEventListener("hashchange", route);
  route();

  let rt;
  window.addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(() => { if (current && current.resize) current.resize(); }, 150);
  });
})();
