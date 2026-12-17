"""UMAP map and HDBSCAN clusters for the dashboard's map sub-app.

Writes docs/hub/data/clusters.json:
  umap      2D UMAP coordinates per manuscript (same order as docs/hub/data/manuscripts.json)
  labels    HDBSCAN cluster per manuscript, on the UMAP map and on the t-SNE map
            (-1 = not in a cluster)
  clusters  per map and cluster: size, dominant topics, median year, top words

Features are those of the hybrid model, as for the t-SNE map in export_web.py:
style + 100 TF-IDF topics, standardised, PCA to 50 dimensions. They are
computed by web_features.js from the exported web model files. The t-SNE
coordinates are the ones already in manuscripts.json. The manuscripts in
data.EXCLUDED are not in it (export_hub_data.py), so they are left out here too.

HDBSCAN runs on each 2D map, so the clusters are the groups you see on it.
UMAP uses min_dist=0 (tight groups, better for density clustering).

    python code/clean_data.py               # makes data/manuscripts_dataset.csv
    python code/dating/export_hub_data.py   # makes docs/hub/data/manuscripts.json
    python code/dating/export_clusters.py   # needs node, umap-learn, scikit-learn >= 1.3
"""
import json
import re
import os
import subprocess
import sys
import tempfile
import warnings

import numpy as np
from sklearn.cluster import HDBSCAN
from sklearn.decomposition import PCA
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.preprocessing import StandardScaler

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from data import load  # noqa: E402
from features import preprocess  # noqa: E402

HUB_DATA = os.path.join(HERE, "..", "..", "docs", "hub", "data")
SETTINGS = {
    "umap": {"min_cluster_size": 25, "min_samples": 5, "cluster_selection_method": "eom"},
    "tsne": {"min_cluster_size": 25, "min_samples": 3, "cluster_selection_method": "eom"},
}
EXTRA_STOP = {"micr", "mathcal", "varphi", "vmatrix", "pmatrix", "smallmatrix", "bigcirc", "underset", "textcircled", "varepsilon", "breve", "dagger", "prec", "tilde", "arctan", "theta", "frac", "aligned", "array", "cosec", "cosh", "iiii", "yearnum", "mathexpr", "shall", "thus", "upon", "say", "said", "does", "way", "make", "let", "case", "true"}


def features(df):
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = os.path.join(tmp, "texts.jsonl"), os.path.join(tmp, "features.json")
        with open(src, "w", encoding="utf-8") as f:
            for r in df.itertuples():
                f.write(json.dumps({"id": r.folder, "text": r.text}) + "\n")
        subprocess.run(["node", os.path.join(HERE, "web_features.js"), src, dst], check=True)
        with open(dst, encoding="utf-8") as f:
            return {d["id"]: d["f"] for d in json.load(f)}


def top_words(texts, labels, n=6):
    """c-TF-IDF: words frequent in a cluster and rare in the others."""
    from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS
    cv = CountVectorizer(stop_words=list(ENGLISH_STOP_WORDS | EXTRA_STOP), token_pattern=r"(?u)\b[a-z][a-z]{3,}\b",
                         min_df=5, max_df=0.5)
    counts = cv.fit_transform(texts)
    vocab = np.array(cv.get_feature_names_out())
    ks = sorted(set(labels) - {-1})
    tf = np.vstack([np.asarray(counts[labels == k].sum(axis=0)).ravel() for k in ks]).astype(float)
    tf /= tf.sum(axis=1, keepdims=True)
    idf = np.log(1 + tf.mean(axis=1).mean() / (tf.mean(axis=0) + 1e-12))
    score = tf * idf
    return {k: vocab[np.argsort(-score[i])[:n]].tolist() for i, k in enumerate(ks)}


def describe(labels, rows, texts):
    words = top_words(texts, labels)
    out = []
    for k in sorted(set(labels) - {-1}):
        idx = np.where(labels == k)[0]
        cats = {}
        for i in idx:
            cats[rows[i]["cat"]] = cats.get(rows[i]["cat"], 0) + 1
        top = sorted(cats.items(), key=lambda kv: -kv[1])[:3]
        years = [rows[i]["date"][0] if rows[i]["dated"] else rows[i]["m"]["hybrid_gbm"][0] for i in idx]
        dated = [rows[i]["date"][0] for i in idx if rows[i]["dated"]]
        out.append({
            "k": int(k), "n": int(len(idx)), "n_dated": len(dated),
            "cats": [[c, n] for c, n in top],
            "median_year": round(float(np.median(years)), 1),
            "median_dated": round(float(np.median(dated)), 1) if dated else None,
            "iqr": [round(float(np.percentile(years, 25)), 1), round(float(np.percentile(years, 75)), 1)],
            "words": words[k],
        })
    return out


def main():
    import umap
    warnings.filterwarnings("ignore")
    with open(os.path.join(HUB_DATA, "manuscripts.json"), encoding="utf-8") as f:
        rows = json.load(f)
    df = load()
    df = df[df["n_words"] > 0].set_index("folder")
    ids = [r["id"] for r in rows]
    df = df.loc[ids].reset_index()
    feats = features(df)
    X = np.array([feats[i] for i in ids])
    Z = PCA(n_components=50, random_state=0).fit_transform(StandardScaler().fit_transform(X))
    U = umap.UMAP(n_neighbors=15, min_dist=0.0, random_state=0).fit_transform(Z)
    T = np.array([r["xy"] for r in rows])
    # words for the cluster names: LaTeX commands and environments left out
    latex = re.compile(r"\\[A-Za-z]+|\\begin\{[^}]*\}|\\end\{[^}]*\}|\$[^$]*\$")
    texts = [preprocess(latex.sub(" ", t)) for t in df["text"]]

    result = {"umap": [[round(float(x), 3), round(float(y), 3)] for x, y in U], "labels": {}, "clusters": {}, "settings": SETTINGS}
    for name, E in [("umap", U), ("tsne", T)]:
        labels = HDBSCAN(**SETTINGS[name]).fit_predict(E)
        # number clusters by median year, early first
        desc = describe(labels, rows, texts)
        order = {d["k"]: i for i, d in enumerate(sorted(desc, key=lambda d: d["median_year"]))}
        labels = np.array([order.get(int(l), -1) for l in labels])
        for d in desc:
            d["k"] = order[d["k"]]
        result["labels"][name] = labels.tolist()
        result["clusters"][name] = sorted(desc, key=lambda d: d["k"])
        print(f"{name}: {len(desc)} clusters, {np.mean(labels == -1):.0%} not in a cluster")
        for d in result["clusters"][name]:
            print(f"  {d['k']:2d} n={d['n']:4d} year~{d['median_year']:.0f} {d['cats'][0][0]:<12} {' '.join(d['words'])}")
    with open(os.path.join(HUB_DATA, "clusters.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, separators=(",", ":"))


if __name__ == "__main__":
    main()
