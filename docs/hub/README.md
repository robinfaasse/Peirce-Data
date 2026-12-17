# Peirce Observatory (dashboard site)

A dashboard version of the dating site. The home page shows eight sub-apps as small live previews; click one to open it.

| # | sub-app | what it shows |
|---|---|---|
| 01 | Estimate a date | paste text or upload pages; five models give a year with 80%/95% ranges (runs in the browser) |
| 02 | Manuscript library | search, filter and sort all 1,620 manuscripts; click one to read it |
| 03 | Timeline | every manuscript on one time axis, per topic, with zoom and pan |
| 04 | Manuscripts per year | stacked histogram (dated + estimated), by decade, busiest years |
| 05 | Maps & clusters | UMAP and t-SNE maps of style + topic features, with HDBSCAN clusters (or colour by year) |
| 06 | Models & accuracy | cross-validation scores, estimate vs catalogue date, error and coverage by period |
| 07 | From catalogue to training set | filtering funnel and the cleaning rules |
| 08 | Dataset composition | years, length, topics and sources: training vs undated |

Plain HTML/CSS/JS, no build step. It reuses `../engine.js` and the exported model files in `../model/`
(written by `code/dating/export_web.py`), so it is served from the same `docs/` folder as the original page.
The dataset files (`manuscripts.json`, `pages.json`, `dataset.json`, `clusters.json`) are its own, in `data/`.
Routes are hash-based (`#/library`, `#/ms/<id>`, ...), so links to a sub-app or a manuscript can be shared.

Files: `index.html` (frame), `hub.css` (dark observatory style), `core.js` (data, charts, zoom),
`views.js` (the eight sub-apps and the manuscript page), `app.js` (router and dashboard).

## Manuscripts removed by hand

Four manuscripts add noise and are left out of the dashboard: MS 178 (Vulgar Arithmetic), MS 189 (Lydia Peirce's
Primary Arithmetic), MS 339 (Logic Notebook) and MS 1601 (Family Record). They are notebooks and records written
over many years: their date sources disagree by 12 to 45 years. The list is `EXCLUDED` in `code/dating/data.py`;
`data.load()` drops them, so training, the exports and the statistics all leave them out. They were never in the
training set (its date sources must agree within 4 years), so the 914 training manuscripts, the cross-validation
scores and the trained models are the same as before. `code/dating/export_hub_data.py` writes `data/manuscripts.json`,
`data/pages.json` (the files in `../model/` minus these four) and `data/dataset.json`; then run `export_clusters.py`.

## Maps & clusters data

`docs/hub/data/clusters.json` (UMAP coordinates, HDBSCAN labels on both maps, cluster descriptions) is made by
`code/dating/export_clusters.py` after `code/clean_data.py`. It needs `node`, `umap-learn` and `scikit-learn >= 1.3`;
the features come from `code/dating/web_features.js`, which runs the web engine on the exported model files.
