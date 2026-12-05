"""Sentence embeddings with BAAI/bge-base-en-v1.5 for long manuscripts.

The model reads at most 512 tokens at a time; anything longer is cut off, so
most of a long manuscript would be lost. Instead:

  1. tokenize the whole (preprocessed) text with the model's own tokenizer;
  2. split the tokens into pieces of CHUNK_TOKENS = 500 tokens (the last piece
     may be shorter); with [CLS] and [SEP] added a piece is 502 <= 512 tokens,
     so nothing is cut;
  3. embed every piece: the [CLS] vector of the last layer, L2-normalised
     (the pooling bge itself is trained and documented with);
  4. average the piece vectors into one vector per manuscript (a manuscript of
     10 pieces gives 10 vectors -> 1), and L2-normalise that average again.

Embeddings are cached on disk (cache/bge_embeddings.npz, keyed by a hash of
the text), so cross-validation and later runs embed every text only once.
The first use downloads the model (~440 MB) from Hugging Face into the
normal Hugging Face cache.
"""
import hashlib
import os
import time

import numpy as np
from sklearn.base import BaseEstimator, TransformerMixin

MODEL_NAME = "BAAI/bge-base-en-v1.5"
CHUNK_TOKENS = 500
BATCH_SIZE = 16
DIM = 768

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
CACHE_PATH = os.path.join(ROOT, "cache", "bge_embeddings.npz")

_model = None       # (tokenizer, model, device), loaded on first use
_cache = None       # text hash -> vector
_dirty = False


def _key(text):
    return hashlib.sha1(f"{MODEL_NAME}|{CHUNK_TOKENS}|{text}".encode("utf-8")).hexdigest()


def _load_cache():
    global _cache
    if _cache is None:
        _cache = {}
        if os.path.exists(CACHE_PATH):
            data = np.load(CACHE_PATH)
            _cache = dict(zip(data["keys"].tolist(), data["vectors"]))
    return _cache


def save_cache():
    global _dirty
    if not _dirty or not _cache:
        return
    os.makedirs(os.path.dirname(CACHE_PATH), exist_ok=True)
    keys = np.array(list(_cache))
    vectors = np.stack([_cache[k] for k in keys]).astype(np.float32)
    tmp = CACHE_PATH + ".tmp.npz"
    np.savez(tmp, keys=keys, vectors=vectors)
    os.replace(tmp, CACHE_PATH)
    _dirty = False


def _get_model():
    global _model
    if _model is None:
        import torch
        from transformers import AutoModel, AutoTokenizer
        tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
        tokenizer.model_max_length = 10 ** 9      # we chunk ourselves; no warning
        model = AutoModel.from_pretrained(MODEL_NAME)
        if torch.cuda.is_available():
            device = "cuda"
        elif getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
            device = "mps"
        else:
            device = "cpu"
        model.to(device).eval()
        _model = (tokenizer, model, device)
    return _model


def chunk_ids(text, tokenizer):
    """Token ids of the text in pieces of at most CHUNK_TOKENS (no special tokens)."""
    ids = tokenizer(text, add_special_tokens=False)["input_ids"]
    if not ids:
        return []
    return [ids[i:i + CHUNK_TOKENS] for i in range(0, len(ids), CHUNK_TOKENS)]


def _embed_chunks(chunks):
    """[CLS] embedding of each chunk, L2-normalised. chunks: lists of token ids."""
    import torch
    tokenizer, model, device = _get_model()
    out = []
    for i in range(0, len(chunks), BATCH_SIZE):
        # [CLS] chunk [SEP], by hand (transformers 5 dropped
        # build_inputs_with_special_tokens); at most 502 tokens.
        batch = [[tokenizer.cls_token_id] + c + [tokenizer.sep_token_id]
                 for c in chunks[i:i + BATCH_SIZE]]
        width = max(len(b) for b in batch)
        assert width <= 512
        ids = torch.full((len(batch), width), tokenizer.pad_token_id, dtype=torch.long)
        mask = torch.zeros((len(batch), width), dtype=torch.long)
        for r, b in enumerate(batch):
            ids[r, :len(b)] = torch.tensor(b)
            mask[r, :len(b)] = 1
        with torch.no_grad():
            hidden = model(input_ids=ids.to(device), attention_mask=mask.to(device)).last_hidden_state
        cls = torch.nn.functional.normalize(hidden[:, 0], p=2, dim=1)
        out.append(cls.float().cpu().numpy())
    return np.concatenate(out) if out else np.zeros((0, DIM), dtype=np.float32)


def embed_text(text):
    """One vector for one text: mean of its chunk vectors, L2-normalised."""
    tokenizer, _, _ = _get_model()
    chunks = chunk_ids(text, tokenizer)
    if not chunks:
        return np.zeros(DIM, dtype=np.float32)
    mean = _embed_chunks(chunks).mean(axis=0)
    return (mean / max(np.linalg.norm(mean), 1e-12)).astype(np.float32)


def embed(texts, verbose=False):
    """Matrix (n_texts, 768); uses and fills the disk cache."""
    global _dirty
    cache = _load_cache()
    keys = [_key(t) for t in texts]
    todo = [i for i, k in enumerate(keys) if k not in cache]
    t0, last_save = time.time(), time.time()
    for n, i in enumerate(todo, 1):
        cache[keys[i]] = embed_text(texts[i])
        _dirty = True
        if verbose and (n % 25 == 0 or n == len(todo)):
            print(f"  bge: embedded {n}/{len(todo)} texts ({time.time() - t0:.0f}s)", flush=True)
        if time.time() - last_save > 300:      # keep progress if interrupted
            save_cache()
            last_save = time.time()
    save_cache()
    return np.stack([cache[k] for k in keys]) if keys else np.zeros((0, DIM), dtype=np.float32)


class BgeEmbeddings(BaseEstimator, TransformerMixin):
    """sklearn transformer: texts -> (n, 768) bge-base-en-v1.5 document vectors."""

    def fit(self, X, y=None):
        return self

    def transform(self, X):
        from features import texts_of
        return embed(texts_of(X))

    def get_feature_names_out(self, input_features=None):
        return np.array([f"bge_{i}" for i in range(DIM)])
