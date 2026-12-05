"""Run the whole data cleaning pipeline in one go.

Steps, in this order (each step reads the output of the step before):

  1. remove_deleted_text  manuscripts/          -> manuscripts_no_del/
                          drop pages/lines the AI transcriber wrote and
                          modern archive text (options 1-2 below); apply
                          Peirce's corrections: [del] text goes, [ins] text
                          stays (full rule at "Step 1" below)
  2. remove_tags          manuscripts_no_del/   -> manuscripts_clean/
                          drop [pn] and [fig] with content, all other tags
                          without their content
  3. combine_pages        manuscripts_clean/    -> manuscripts_combined/<ms>.txt
                          + manuscripts_combined_overview.csv
                          one text per manuscript (iiif or microfilm)
  4. correct_date         index.csv + collection_metadata.json
                          -> index_correct_dates.csv
                          every date estimate per source (Irvine, Houghton, Robin)
  5. link_text_and_dates  index_correct_dates.csv + manuscripts_combined/
                          -> manuscripts_dataset.csv
                          one row per manuscript: metadata, dates, n_words, text

The final CSV is written so that it opens cleanly in Apple Numbers / Excel:
utf-8 with BOM (utf-8-sig) and the text of a manuscript on one line, in one
cell (all whitespace collapsed to single spaces).

The original files in manuscripts/ are never changed.

Usage: python code/clean_data.py [folder]   (default: the repo's data/ folder)
"""
import json
import os
import re
import sys

import pandas as pd

# Folder that contains manuscripts/, index.csv and collection_metadata.json.
# By default the data/ folder of this repository, so it works after git clone.
# Also works with the layout Code/ + Data/peirce_transcriptions/ next to it.
def _default_folder():
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
    for candidate in ("data", os.path.join("Data", "peirce_transcriptions")):
        path = os.path.normpath(os.path.join(root, candidate))
        if os.path.exists(os.path.join(path, "index.csv")):
            return path
    return os.path.normpath(os.path.join(root, "data"))


FOLDER = _default_folder()

# Tags whose content is removed as well (step 2). Add "date" here if you do
# not want the model to see dates Peirce wrote himself.
DROP_WITH_CONTENT = ["pn", "fig"]

# Extra cleaning options (see the README, "Cleaning rules"). Each can be
# switched off here; predict.py and the web page follow these settings.
DROP_TRANSCRIBER_NOTES = True   # 1. pages/lines the AI transcriber wrote itself
DROP_ARCHIVE_TEXT = True        # 2. Houghton/Robin cover sheets, stamps, colour scale
JOIN_HYPHENATED = False         # 3. "some-\nthing" -> "something"
MATH_PLACEHOLDER = False        # 4. every LaTeX formula -> the word "mathexpr"

PAGE_SEPARATOR = "\n\n"

# Date sources in collection_metadata.json and their column prefix (step 4).
SOURCES = {"Irvine": "irvine", "Houghton catalogue": "houghton",
           "Robin catalogue (HTML)": "robin"}
BIRTH, DEATH = 1839, 1914
DATE_COLUMNS = ("dates", "start", "end", "mid", "is_range", "n")


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------

def transform_txt_files(input_dir, output_dir, func):
    """Apply func to every .txt file under input_dir, keep the folder layout.

    Returns a list of (input path, new text) pairs.
    """
    results = []
    for root, _, files in os.walk(input_dir):
        for name in files:
            if not name.endswith(".txt"):
                continue
            in_path = os.path.join(root, name)
            out_path = os.path.join(output_dir, os.path.relpath(in_path, input_dir))
            os.makedirs(os.path.dirname(out_path), exist_ok=True)
            with open(in_path, encoding="utf-8") as f:
                new_text = func(f.read())
            with open(out_path, "w", encoding="utf-8") as f:
                f.write(new_text)
            results.append((in_path, new_text))
    return results


# --------------------------------------------------------------------------
# Step 1: page-level cleaning and Peirce's own corrections ([del] / [ins])
# --------------------------------------------------------------------------
#
# Rule for deletions and insertions (Peirce correcting himself):
#
#   [del]X[/del]          X is removed (Peirce struck it through).
#   [ins]Y[/ins]          Y is kept, only the tags go (Peirce added it).
#   [del]X[/del] [ins]Y[/ins]
#                         the usual "X replaced by Y": X goes, Y stays.
#   nesting               anything inside a deletion goes, also an insertion
#                         inside it ([del]a [ins]b[/ins][/del] -> nothing);
#                         a deletion inside an insertion goes, the rest of the
#                         insertion stays ([ins]a [del]b[/del] c[/ins] -> a c).
#   HTML / markdown drift <del>, <s>, <strike> and ~~X~~ count as [del];
#                         <ins> counts as [ins].
#   broken markup         (the transcriptions are machine drafts)
#     - a closing tag of the wrong kind on the same line closes the open tag
#       ([del]but one[/ins] -> deleted);
#     - a closing tag that crosses another ([del]a [ins]b[/del] c[/ins]) also
#       closes the tags opened inside it;
#     - a closing tag with nothing open is ignored;
#     - a [del] that is never closed ends at the next [del]/[ins] tag or at the
#       end of its line, whichever comes first ([del]the [ins]his[/ins] ->
#       "his"). Without this, one missing [/del] would wipe out the rest of
#       the page.

DELINS_TAG = re.compile(
    r"\[(/?)(del|ins)\]|<(/?)(del|ins|s|strike)>|(~~)", re.IGNORECASE)


def _delins_events(text):
    """(start, end, kind, is_close) for every del/ins tag, ~~ pairs on one line
    turned into open/close."""
    events, tilde_open = [], None
    for m in DELINS_TAG.finditer(text):
        if m.group(5):                                   # ~~ markdown
            if tilde_open is not None and "\n" not in text[tilde_open[1]:m.start()]:
                events.append((tilde_open[0], tilde_open[1], "del", False))
                events.append((m.start(), m.end(), "del", True))
                tilde_open = None
            else:
                tilde_open = (m.start(), m.end())
            continue
        close = m.group(1) if m.group(2) else m.group(3)
        kind = (m.group(2) or m.group(4)).lower()
        kind = "ins" if kind == "ins" else "del"
        events.append((m.start(), m.end(), kind, bool(close)))
    return events


def resolve_del_ins(text):
    """Apply the rule above: drop deleted text, keep inserted text, drop the tags."""
    events = _delins_events(text)
    if not events:
        return text
    spans = []          # (start, end) of every deletion, tags included
    stack = []          # open tags: (event index, kind)
    for i, (s, e, kind, close) in enumerate(events):
        if not close:
            stack.append((i, kind))
            continue
        if not stack:
            continue                                        # stray closing tag
        if stack[-1][1] == kind:
            to_close = [stack.pop()]
        elif any(k == kind for _, k in stack):              # crossed tags
            to_close = []
            while True:
                to_close.append(stack.pop())
                if to_close[-1][1] == kind:
                    break
        elif "\n" not in text[events[stack[-1][0]][1]:s]:   # wrong kind, same line
            to_close = [stack.pop()]
        else:
            continue
        for j, k in to_close:
            if k == "del":
                spans.append((events[j][0], e))
    for j, k in stack:                                      # never closed
        if k != "del":
            continue
        start, after = events[j][0], events[j][1]
        later = [ev[0] for ev in events[j + 1:]]
        nl = text.find("\n", after)
        candidates = later[:1] + ([nl] if nl != -1 else []) + [len(text)]
        spans.append((start, min(candidates)))

    keep = bytearray(b"\x01") * len(text)
    for s, e in spans:
        keep[s:e] = b"\x00" * (e - s)
    for s, e, _, _ in events:                               # all del/ins tags go
        keep[s:e] = b"\x00" * (e - s)
    out = "".join(ch for ch, k in zip(text, keep) if k)
    # Tidy the gaps left behind: double spaces and a space before punctuation.
    out = re.sub(r"[ \t]{2,}", " ", out)
    out = re.sub(r" +([.,;:!?])", r"\1", out)
    return out


# Option 1: text written by the AI transcriber, not by Peirce. Such a page is
# treated as blank.
TRANSCRIBER_JSON = re.compile(
    r'^\s*(```json\s*)?\[\s*\{\s*"(point|box_2d|label|text_content)"', re.DOTALL)
TRANSCRIBER_REASONING = re.compile(
    r"^\s*The user wants|\*\*Analysis of the image|According to the instructions, I"
    r"|Based on the instructions|Output ONLY the transcription", re.IGNORECASE)
TRANSCRIBER_BLANK = re.compile(
    r"\b(image|page|sheet|scan|photo\w*|cover|document)\b[^\n]{0,250}?"
    r"\b(no|not contain any|without any?)\b[^\n]{0,150}?"
    r"\b(text|writing|handwriting|markings?|figures?|content)\b", re.IGNORECASE)
TRANSCRIBER_WORD = re.compile(r"\btranscri(be|ption)\b|\bblank\b", re.IGNORECASE)
# The transcriber refusing or apologising: "I can't see any text ...",
# "I'm unable to transcribe ...", "No text to transcribe.", "[blank page]".
TRANSCRIBER_REFUSAL = re.compile(
    r"^\s*(I'm|I am|I can't|I cannot|I did not|I didn't|I see no|No text|Sorry)\b"
    r"|^\s*\[blank page\]\s*$|^\s*\{\s*\"transcription\"\s*:\s*\"\"\s*\}\s*$",
    re.IGNORECASE)
# A short page that only talks about the image: blank, bleed-through, scale.
TRANSCRIBER_SHORT = re.compile(
    r"\b(transcri\w*|bleed-through|ghosting|calibration scale)\b", re.IGNORECASE)
TRANSCRIBER_NEGATION = re.compile(
    r"\b(no|not|n't|unable|impossible|blank|only)\b", re.IGNORECASE)
# Lines that introduce a transcription ("Based on the provided image, here is
# the diplomatic transcription ...:").
TRANSCRIBER_LINE = re.compile(
    r"^[^\n]{0,400}\b(diplomatic transcription|here is the transcription"
    r"|The transcription of the (handwritten |manuscript )+page"
    r"|transcription is as follows|following transcription|I have transcribed"
    r"|to be transcribed with|I will provide an empty)\b[^\n]{0,200}$"
    r"|^\s*(I transcribe this handwritten manuscript page:?|```\s*transcription)\s*$",
    re.IGNORECASE | re.MULTILINE)
# {"transcription": "..."}: keep only the transcription itself.
TRANSCRIBER_JSON_TEXT = re.compile(r'^\s*\{\s*"transcription"\s*:\s*(".*")\s*\}\s*$', re.DOTALL)


def is_transcriber_note(page):
    if TRANSCRIBER_JSON.search(page) or TRANSCRIBER_REASONING.search(page):
        return True
    if (TRANSCRIBER_REFUSAL.search(page) and len(page.strip()) < 1000
            and re.search(r"\btranscri|\btext\b|blank page|\"transcription\"", page, re.I)):
        return True
    if TRANSCRIBER_BLANK.search(page[:400]) and TRANSCRIBER_WORD.search(page[:600]):
        return True
    return (len(page.strip()) < 600 and TRANSCRIBER_SHORT.search(page)
            and TRANSCRIBER_NEGATION.search(page))


def drop_transcriber_text(page):
    """Option 1 for one page: '' for a transcriber note, else the page without
    the transcriber's own lines."""
    m = TRANSCRIBER_JSON_TEXT.match(page)
    if m:
        try:
            page = json.loads(m.group(1))
        except ValueError:
            pass
    if TRANSCRIBER_JSON.search(page) or TRANSCRIBER_REASONING.search(page):
        return ""
    page = TRANSCRIBER_LINE.sub("", page)
    page = re.sub(r'\{\s*"transcription"\s*:\s*""\s*\}|^\s*(This|The) page is blank\.[^\n]{0,200}$', "",
                  page, flags=re.MULTILINE)
    return "" if is_transcriber_note(page) else page


# Option 2: modern archive text (Houghton/Robin cover sheets and stamps, the
# colour calibration scale of the scans).
ARCHIVE_PAGE = re.compile(
    r"When editing of Peirce's papers|Richard\s+Robin|"
    r"Modern Books and Manuscripts Department", re.IGNORECASE)
ARCHIVE_LINE = re.compile(
    r"^[ \t]*(\[marginalia\])?[ \t]*("
    r"(Charles[ \t]+(Sanders[ \t]+|S\.[ \t]*)?)?Peirce[ \t]+Papers\b[^\n]*"
    r"|MS[ \t]+Am[ \t]+1632[^\n]*|CSP[ \t]*#[^\n]*"
    r"|Harvard Library Imaging Services[^\n]*|Lab D50[^\n]*"
    r"|CM([ \t]+\d+){3,}[^\n]*|(-?\d+/-?\d+/-?\d+[ \t]*){2,}"
    r")[ \t]*(\[/marginalia\])?[ \t]*$", re.IGNORECASE | re.MULTILINE)


def clean_page_raw(text):
    """Step 1 for one page: options 1-2, then the [del]/[ins] rule."""
    # Zero-width spaces and BOMs are invisible; a page of only these is blank.
    text = text.replace("\u200b", "").replace("\ufeff", "")
    if DROP_TRANSCRIBER_NOTES:
        text = drop_transcriber_text(text)
    if DROP_ARCHIVE_TEXT:
        if ARCHIVE_PAGE.search(text):
            return ""
        text = ARCHIVE_LINE.sub("", text)
    return resolve_del_ins(text)


# Kept under the old name: predict.py and app.py import it.
remove_deleted = clean_page_raw


def step_remove_deleted_text(folder):
    transform_txt_files(os.path.join(folder, "manuscripts"),
                        os.path.join(folder, "manuscripts_no_del"),
                        clean_page_raw)


# --------------------------------------------------------------------------
# Step 2: remove the remaining tags
# --------------------------------------------------------------------------

DROP_BLOCK = re.compile(
    r"[\[<](" + "|".join(DROP_WITH_CONTENT) + r")[\]>].*?[\[<]/\1[\]>]",
    re.IGNORECASE | re.DOTALL,
)
ANY_TAG = re.compile(r"\[/?[A-Za-z]+\]|</?[A-Za-z]+>")   # [u], [/u], <u>, </u>, [gap] ...
CODE_FENCE = re.compile(r"^```[a-z]*\s*$", re.MULTILINE)


# Option 3: words split over a line end. Compounds with these prefixes keep
# their hyphen ("self-\nconscious" -> "self-conscious").
HYPHEN_BREAK = re.compile(r"\b([A-Za-z]+)-[ \t]*\n[ \t]*([a-z])")
KEEP_HYPHEN = {"self", "non", "quasi", "semi", "well", "ill", "anti", "pseudo",
               "co", "ex", "half", "so", "sub", "super", "ultra", "counter"}


def join_hyphenated(text):
    def repl(m):
        sep = "-" if m.group(1).lower() in KEEP_HYPHEN else ""
        return m.group(1) + sep + m.group(2)
    return HYPHEN_BREAK.sub(repl, text)


# Option 4: mathematics written as LaTeX. A formula becomes one placeholder
# word, so its LaTeX commands do not flood the vocabulary (and the 500-token
# chunks of bge) while "there is math here" stays visible to the models.
MATH_WORD = " mathexpr "
MATH_BLOCK = re.compile(
    r"\[(math|tex|formula)\](?:(?!\[\1\]).){0,5000}?\[/\1\]"
    r"|<(math|tex)>(?:(?!<\2>).){0,5000}?</\2>"
    r"|\$\$[^$]{1,3000}?\$\$|\\\[.{1,1000}?\\\]|\\\(.{1,300}?\\\)",
    re.IGNORECASE | re.DOTALL)
# Inline $...$ only when it looks like LaTeX, so "$300. in cash ... $300." stays.
MATH_INLINE = re.compile(r"\$(?!\s)([^$\n]{1,300}?)\$")
LATEX_HINT = re.compile(r"[\\^_{}=<>]|^[A-Za-z0-9'+\-]{1,3}$")
LATEX_COMMAND = re.compile(r"\\[A-Za-z]+\*?")


def replace_math(text):
    text = MATH_BLOCK.sub(MATH_WORD, text)
    text = MATH_INLINE.sub(lambda m: MATH_WORD if LATEX_HINT.search(m.group(1))
                           else m.group(0), text)
    return LATEX_COMMAND.sub(" ", text)       # stray commands outside $...$


def remove_tags(text):
    text = DROP_BLOCK.sub(" ", text)
    if MATH_PLACEHOLDER:
        text = replace_math(text)
    text = CODE_FENCE.sub("", text)
    text = ANY_TAG.sub("", text)
    if JOIN_HYPHENATED:
        text = join_hyphenated(text)
    text = re.sub(r"[ \t]{2,}", " ", text)          # double spaces
    text = re.sub(r" +([.,;:!?])", r"\1", text)     # space before punctuation
    text = re.sub(r"[ \t]+\n", "\n", text)          # trailing spaces
    text = re.sub(r"\n{3,}", "\n\n", text)          # many blank lines
    return text.strip() + "\n" if text.strip() else ""


def step_remove_tags(folder):
    transform_txt_files(os.path.join(folder, "manuscripts_no_del"),
                        os.path.join(folder, "manuscripts_clean"),
                        remove_tags)


# --------------------------------------------------------------------------
# Step 3: combine the pages of each manuscript
# --------------------------------------------------------------------------

def page_order(filename):
    """Sort key: seq2 before seq10, R-1_0009 before R-1_0010, R-1 before R-2.

    Separately catalogued pages (hou..._seq1.txt) go after the normal pages.
    """
    special = filename.startswith("hou")
    numbers = [int(n) for n in re.findall(r"\d+", filename)]
    return (special, numbers, filename)


def read_pages(source_dir):
    """Return the non-empty page texts of one source folder, in page order."""
    if not os.path.isdir(source_dir):
        return []
    names = sorted((n for n in os.listdir(source_dir) if n.endswith(".txt")), key=page_order)
    pages = []
    for name in names:
        with open(os.path.join(source_dir, name), encoding="utf-8") as f:
            text = f.read().strip()
        if text:
            pages.append(text)
    return pages


def step_combine_pages(folder):
    """iiif and microfilm cover the SAME pages, so only one is used: the one
    with the most non-empty pages; iiif (the colour scans) when they are equal.
    """
    input_dir = os.path.join(folder, "manuscripts_clean")
    output_dir = os.path.join(folder, "manuscripts_combined")
    os.makedirs(output_dir, exist_ok=True)

    overview = []
    for manuscript in sorted(os.listdir(input_dir)):
        ms_dir = os.path.join(input_dir, manuscript)
        if not os.path.isdir(ms_dir):
            continue
        iiif = read_pages(os.path.join(ms_dir, "iiif"))
        microfilm = read_pages(os.path.join(ms_dir, "microfilm"))

        if len(iiif) >= len(microfilm) and iiif:
            source, pages = "iiif", iiif
        else:
            source, pages = "microfilm", microfilm

        text = PAGE_SEPARATOR.join(pages)
        with open(os.path.join(output_dir, manuscript + ".txt"), "w", encoding="utf-8") as f:
            f.write(text)

        overview.append({
            "folder": manuscript,
            "houghton_id": manuscript.split("_", 1)[-1],
            "source_used": source if pages else "none",
            "iiif_pages_with_text": len(iiif),
            "microfilm_pages_with_text": len(microfilm),
            "n_words": len(text.split()),
        })

    pd.DataFrame(overview).to_csv(
        os.path.join(folder, "manuscripts_combined_overview.csv"), index=False)


# --------------------------------------------------------------------------
# Step 4: every date estimate per source
# --------------------------------------------------------------------------

def years_of(value):
    """All four-digit years in a date value ('1898/1899', '1896-12-05', ...)."""
    return [int(y) for y in re.findall(r"(?<!\d)(\d{4})(?!\d)", value or "")]


def collect_dates(folder):
    """houghton_id -> list of (prefix, value, precision)."""
    with open(os.path.join(folder, "collection_metadata.json"), encoding="utf-8") as f:
        metadata = json.load(f)
    entries = {}
    for rec in metadata:
        for e in rec["dating"]:
            if e["value"]:
                entries.setdefault(rec["id"], []).append(
                    (SOURCES[e["source"]], e["value"], e["precision"]))
    return entries


def step_correct_date(folder):
    """No source is preferred. Per source: <prefix>_dates, _start, _end, _mid,
    _is_range, _n. Full dates are reduced to their year; a date with a year
    before 1839 or after 1914 is dropped.
    """
    index = pd.read_csv(os.path.join(folder, "index.csv"), dtype=str, keep_default_na=False)
    entries = collect_dates(folder)

    rows = []
    for hid in index["houghton_id"]:
        per_source = {}
        for prefix, value, precision in entries.get(hid, []):
            years = years_of(value)
            if not years or max(years) > DEATH or min(years) < BIRTH:
                continue
            per_source.setdefault(prefix, []).append((value, years, precision))

        row = {}
        for prefix in SOURCES.values():
            found = per_source.get(prefix, [])
            if not found:
                row.update({f"{prefix}_{c}": None for c in DATE_COLUMNS})
                continue
            all_years = [y for _, ys, _ in found for y in ys]
            start, end = min(all_years), max(all_years)
            row[f"{prefix}_dates"] = "; ".join(v for v, _, _ in found)
            row[f"{prefix}_start"] = start
            row[f"{prefix}_end"] = end
            row[f"{prefix}_mid"] = (start + end) / 2
            row[f"{prefix}_is_range"] = any(p == "range" or len(set(ys)) > 1
                                            for _, ys, p in found)
            row[f"{prefix}_n"] = len(found)
        rows.append(row)

    dates = pd.DataFrame(rows, columns=[f"{p}_{c}" for p in SOURCES.values()
                                        for c in DATE_COLUMNS])
    for prefix in SOURCES.values():
        for c in ("start", "end", "n"):
            dates[f"{prefix}_{c}"] = dates[f"{prefix}_{c}"].astype("Int64")
        dates[f"{prefix}_is_range"] = dates[f"{prefix}_is_range"].astype("boolean")

    out = pd.concat([index.drop(columns=["catalogue_dates"]), dates], axis=1)
    out.to_csv(os.path.join(folder, "index_correct_dates.csv"), index=False)


# --------------------------------------------------------------------------
# Step 5: link text and dates
# --------------------------------------------------------------------------

def step_link_text_and_dates(folder):
    """Link key: the folder name. package_path is
    "manuscripts/MS-0001_hou02614c00003" and step 3 saved that manuscript as
    "MS-0001_hou02614c00003.txt". Only manuscripts with text are kept.
    """
    sources = list(SOURCES.values())
    text_dir = os.path.join(folder, "manuscripts_combined")

    # Metadata and dates: one row per catalogue record.
    index = pd.read_csv(
        os.path.join(folder, "index_correct_dates.csv"),
        dtype={"robin": str, "houghton_id": str,
               **{f"{s}_dates": str for s in sources},
               **{f"{s}_{c}": "Int64" for s in sources for c in ("start", "end", "n")}})
    index["package_path"] = index["package_path"].fillna("")
    index["folder"] = index["package_path"].apply(lambda p: os.path.basename(p) if p else "")

    # Texts: one row per combined .txt file, whitespace collapsed to one line.
    texts = []
    for name in os.listdir(text_dir):
        if name.endswith(".txt"):
            with open(os.path.join(text_dir, name), encoding="utf-8") as f:
                texts.append({"folder": name[:-4], "text": " ".join(f.read().split())})
    texts = pd.DataFrame(texts, columns=["folder", "text"])

    # Link: keep manuscripts that have both a row in the index and text.
    data = index[index["folder"] != ""].merge(texts, on="folder", how="inner",
                                              validate="one_to_one")
    data = data[data["text"] != ""]

    # Extra columns; the text goes last.
    data["has_date"] = data[[f"{s}_start" for s in sources]].notna().any(axis=1)
    data["n_words"] = data["text"].str.split().str.len()
    data = data[[c for c in data.columns if c != "text"] + ["text"]]

    data.to_csv(os.path.join(folder, "manuscripts_dataset.csv"), index=False,
                encoding="utf-8-sig")


# --------------------------------------------------------------------------

def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else FOLDER
    step_remove_deleted_text(folder)
    step_remove_tags(folder)
    step_combine_pages(folder)
    step_correct_date(folder)
    step_link_text_and_dates(folder)
    print(f"Done: {os.path.normpath(os.path.join(folder, 'manuscripts_dataset.csv'))}")


if __name__ == "__main__":
    main()
