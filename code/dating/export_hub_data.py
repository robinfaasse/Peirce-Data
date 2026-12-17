"""Data files of the dashboard site (docs/hub/), without the manuscripts in
data.EXCLUDED.

    python code/dating/export_hub_data.py      # after export_web.py
    python code/dating/export_clusters.py      # then the maps and clusters

Writes docs/hub/data/manuscripts.json, pages.json and dataset.json. The
first two are docs/model/manuscripts.json and pages.json (written by
export_web.py for the original page, which is left as it is) minus the
excluded manuscripts; dataset.json is computed again with them left out.
The model files themselves stay in docs/model/: the excluded manuscripts
were never in the training set (their date sources disagree by 12-45
years), so the trained models do not change.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from data import EXCLUDED  # noqa: E402
from export_web import OUT as MODEL, dataset_stats  # noqa: E402

HUB_DATA = os.path.join(HERE, "..", "..", "docs", "hub", "data")


def main():
    os.makedirs(HUB_DATA, exist_ok=True)
    with open(os.path.join(MODEL, "manuscripts.json"), encoding="utf-8") as f:
        rows = json.load(f)
    kept = [r for r in rows if r["id"] not in EXCLUDED]
    assert all(r["train"] is False for r in rows if r["id"] in EXCLUDED), "an excluded manuscript is in the training set: retrain first"
    with open(os.path.join(MODEL, "pages.json"), encoding="utf-8") as f:
        pages = json.load(f)
    pages["manuscripts"] = {k: v for k, v in pages["manuscripts"].items() if k not in EXCLUDED}

    with open(os.path.join(HUB_DATA, "manuscripts.json"), "w", encoding="utf-8") as f:
        json.dump(kept, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(HUB_DATA, "pages.json"), "w", encoding="utf-8") as f:
        json.dump(pages, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(HUB_DATA, "dataset.json"), "w") as f:
        json.dump(dataset_stats(), f, indent=1)
    print(f"{len(rows) - len(kept)} manuscripts removed, {len(kept)} left "
          f"({sum(r['train'] for r in kept)} training)")


if __name__ == "__main__":
    main()
