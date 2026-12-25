"""rag_index.py — فهرسة واسترجاع محلي على CPU (0 VRAM) — Wave 2 المخرج 2.2.
==========================================================================
طبقة RAG خفيفة فوق مخرجات المسح (مستندات + PDF):
  - تجزيء (`chunking`) آمن بمراجع مصادر حقيقية (Rule 27 — لا نص بلا مصدر).
  - الاسترجاع بوضعين صادقين:
      1) `embeddings` عبر LMStudio HTTP (`text-embedding-nomic-embed-text-v1.5`
         يعمل CPU-only داخل LMStudio — 0 VRAM) عند توفره.
      2) `bm25` حتمي Python خالص (بدون أي تبعيات) عند غياب LMStudio — أوفلاين فوري.
  الوضع يعاد دائماً في النتيجة بصدق — لا ادعاء دلالة زائفة.
"""
from __future__ import annotations

import json
import math
import re
import urllib.request
from typing import Any, Dict, List, Optional

CHUNK_MAX_CHARS = 900
CHUNK_OVERLAP = 120
K1, B = 1.5, 0.75
_WORD_RE = re.compile(r"[^\W_]+", re.UNICODE)


# ── التجزيء ────────────────────────────────────────────────────────────────

def chunk_digest(digest: Dict[str, Any], max_docs: int = 40) -> List[Dict[str, Any]]:
    """يحوّل مستندات المسح (docs + pdf) إلى أجزاء نصية قصيرة بمراجع حقيقية."""
    chunks: List[Dict[str, Any]] = []
    for doc in (digest.get("docs") or [])[:max_docs]:
        text = str(doc.get("text") or "").strip()
        if not text:
            continue
        ref = str(doc.get("rel_path") or doc.get("name"))
        chunks.extend(_split_text(text, ref))
    for pdf in (digest.get("pdfs") or [])[:12]:
        text = str(pdf.get("text_head") or "").strip()
        if not text:
            continue
        ref = f"{pdf.get('rel_path')} (ص1–{pdf.get('pages', '?')})"
        chunks.extend(_split_text(text, ref))
    return chunks


def _split_text(text: str, ref: str) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    step = max(1, CHUNK_MAX_CHARS - CHUNK_OVERLAP)
    i = 0
    part = 0
    while i < len(text):
        seg = text[i:i + CHUNK_MAX_CHARS].strip()
        if len(seg) >= 60:
            out.append({"chunk_idx": len(out), "text": seg, "source_ref": ref,
                        "part": part})
            part += 1
        i += step
        if len(out) >= 120:  # سقف آمن لحجم الفهرس
            break
    return out


# ── الترميز عبر LMStudio (CPU-only داخل الخادم) ────────────────────────────

def try_embeddings(texts: List[str], base_url: str, model: str,
                   timeout_sec: int = 25) -> Optional[List[List[float]]]:
    """يطلب متجهات التضمين من LMStudio — يعيد None بأي فشل (أوفلاين = وضع BM25)."""
    try:
        payload = json.dumps({"model": model, "input": texts[:96]}).encode("utf-8")
        req = urllib.request.Request(
            f"{base_url.rstrip('/')}/embeddings", data=payload,
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout_sec) as r:
            data = json.loads(r.read().decode("utf-8"))
        vecs = [d.get("embedding") for d in data.get("data", [])]
        if vecs and all(isinstance(v, list) and v for v in vecs):
            return vecs
        return None
    except Exception:  # noqa: BLE001 — أي فشل شبكة/نموذج = سقوط BM25 رشيق
        return None


# ── BM25 الحتمي (أوفلاين) ──────────────────────────────────────────────────

def _tokens(text: str) -> List[str]:
    return [w.lower() for w in _WORD_RE.findall(text)]


def bm25_scores(query: str, chunks: List[Dict[str, Any]]) -> List[float]:
    q = _tokens(query)
    doc_tokens = [_tokens(c["text"]) for c in chunks]
    avgdl = (sum(len(t) for t in doc_tokens) / len(doc_tokens)) if doc_tokens else 1.0
    n_docs = len(doc_tokens) or 1
    df: Dict[str, int] = {}
    for toks in doc_tokens:
        for t in set(toks):
            df[t] = df.get(t, 0) + 1
    scores: List[float] = []
    for toks in doc_tokens:
        score = 0.0
        dl = len(toks) or 1
        tf_map: Dict[str, int] = {}
        for t in toks:
            tf_map[t] = tf_map.get(t, 0) + 1
        for term in q:
            if term not in tf_map:
                continue
            idf = math.log(1 + (n_docs - df.get(term, 0) + 0.5) / (df.get(term, 0) + 0.5))
            tf = tf_map[term]
            score += idf * (tf * (K1 + 1)) / (tf + K1 * (1 - B + B * dl / avgdl))
        scores.append(score)
    return scores


def _cosine(a: List[float], b: List[float]) -> float:
    num = sum(x * y for x, y in zip(a, b))
    da = math.sqrt(sum(x * x for x in a)) or 1.0
    db = math.sqrt(sum(y * y for y in b)) or 1.0
    return num / (da * db)


# ── الواجهة الموحدة ────────────────────────────────────────────────────────

def retrieve(query: str, chunks: List[Dict[str, Any]], k: int = 5,
             lmstudio_base_url: str = "", embedding_model: str = "") -> Dict[str, Any]:
    """أفضل الأجزاء المطابقة لسؤال — الوضع يعاد بصدق: embeddings أو bm25."""
    if not chunks:
        return {"mode": "empty", "hits": [],
                "message_ar": "لا توجد أجزاء مفهرسة — امسح المشروع أولاً"}
    mode = "bm25"
    qvecs: Optional[List[List[float]]] = None
    if lmstudio_base_url and embedding_model:
        dvecs = try_embeddings([c["text"] for c in chunks], lmstudio_base_url, embedding_model)
        qv = try_embeddings([query], lmstudio_base_url, embedding_model)
        if dvecs and qv:
            mode = "embeddings"
            qvecs = [qv[0]]
            # محاذاة الطول عند اختلاف عدد المتجهات المعادة
            dvecs = dvecs[:len(chunks)]
    hits: List[Dict[str, Any]] = []
    if mode == "embeddings" and qvecs:
        q = qvecs[0]
        scored = [(i, _cosine(q, dvecs[i])) for i in range(len(dvecs))]
    else:
        scored = list(enumerate(bm25_scores(query, chunks)))
    for i, score in sorted(scored, key=lambda x: x[1], reverse=True)[:k]:
        if score <= 0 and mode == "bm25":
            continue
        c = chunks[i]
        hits.append({"chunk_idx": c.get("chunk_idx", i), "source_ref": c["source_ref"],
                     "text": c["text"][:600], "score": round(float(score), 4)})
    return {"mode": mode, "hits": hits,
            "message_ar": "بحث دلالي عبر نموذج التضمين المحلي (CPU — 0 VRAM)"
            if mode == "embeddings" else "بحث كلمات BM25 محلي (بدون LMStudio — أوفلاين)"}
