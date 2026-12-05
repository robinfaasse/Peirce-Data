# Peirce data

Data cleaning and dating models for the Peirce manuscripts (Collaborative Data Project).

## Contents

- `data/manuscripts/`: raw transcriptions, one folder per manuscript (`iiif/` and `microfilm/` pages). See `data/README.md` for the layout and the markup.
- `data/index.csv`, `data/collection_metadata.json`: catalogue metadata and dates.
- `code/clean_data.py`: the whole cleaning pipeline in one script.
- `code/original/`: the five separate scripts the pipeline was built from.

## Run

```
git clone https://github.com/robinfaasse/Peirce-Data.git
cd Peirce-Data
pip install pandas
python code/clean_data.py
```

No path to change: the script uses the repo's `data/` folder. To run it on another folder, pass it as argument: `python code/clean_data.py /path/to/folder`.

Steps, in order:

1. clean pages and apply Peirce's corrections (`data/manuscripts_no_del/`)
2. remove tags (`data/manuscripts_clean/`)
3. combine pages (`data/manuscripts_combined/`, `data/manuscripts_combined_overview.csv`)
4. date estimates per source (`data/index_correct_dates.csv`)
5. link text and dates (`data/manuscripts_dataset.csv`, utf-8-sig, text in one cell)

All outputs are generated, so they are in `.gitignore`; run the script to make them.

## Cleaning rules

**Deletions and insertions.** Peirce often corrected himself: `[del]old[/del] [ins]new[/ins]`.

| markup | result |
|---|---|
| `[del]X[/del]` | X removed (struck through) |
| `[ins]Y[/ins]` | Y kept, tags removed (added by Peirce) |
| `[del]X[/del] [ins]Y[/ins]` | "X replaced by Y": only Y stays |
| `[del]a [ins]b[/ins][/del]` | nothing stays: an insertion inside a deletion was deleted too |
| `[ins]a [del]b[/del] c[/ins]` | `a c` |
| `<del>`, `<s>`, `<strike>`, `~~X~~` / `<ins>` | treated as `[del]` / `[ins]` |

The transcriptions are machine drafts, so the markup is sometimes broken. A closing tag of the wrong kind on the same line closes the open tag (`[del]but one[/ins]` is a deletion). A closing tag that crosses another one also closes the tags opened inside it. A closing tag with nothing open is ignored. A `[del]` that is never closed ends at the next `[del]`/`[ins]` tag or at the end of its line (`[del]the [ins]his[/ins]` gives "his"), so one missing `[/del]` cannot wipe out the rest of a page.

Before this rule, nested deletions were handled wrongly (`[del] a [del] b [/del] c [/del]` kept "c") and unclosed `[del]` tags kept their text.

**Extra cleaning** (switches at the top of `code/clean_data.py`):

| option | default | what it does |
|---|---|---|
| 1 `DROP_TRANSCRIBER_NOTES` | on | About 1,070 pages hold the AI transcriber's own text, not Peirce's: "The provided image is a blank page ... nothing to transcribe", refusals, JSON output, reasoning ("The user wants ..."). Such pages count as blank. Intro lines like "Here is the diplomatic transcription:" are removed from real pages. |
| 2 `DROP_ARCHIVE_TEXT` | on | Modern archive text: Houghton/Robin cover sheets (e.g. a 1967 letter to Robin), "Peirce Papers 334" and "MS Am 1632" stamps, the colour calibration scale of the scans. |
| 3 `JOIN_HYPHENATED` | off | Join words split over a line end ("some-" / "thing"). |
| 4 `MATH_PLACEHOLDER` | off | Replace each LaTeX formula with the word `mathexpr`. |

Zero-width spaces are always removed, so a page holding only those counts as blank. Since blank pages no longer count, one manuscript (MS 839) now uses its microfilm instead of its iiif scans, which had many blank-page notes.

`[date]` content stays in the text; the dating models mask every year 1800-1929 anyway. Marginalia and `[unclear]` text stay too.

## Dating models

`code/dating/` holds five models (TF-IDF ridge, style GBM, hybrid GBM, bge ridge, bge hybrid GBM) that estimate the year of a manuscript with
an 80% and 95% range, compared with grouped 5-fold cross-validation. See
[`code/dating/README.md`](code/dating/README.md) for the design and results.

```
pip install -r requirements.txt
python code/clean_data.py
python code/dating/train_evaluate.py
python code/dating/predict.py data/manuscripts/MS-0001_hou02614c00003
python code/dating/app.py      # upload page on http://localhost:8000
```
