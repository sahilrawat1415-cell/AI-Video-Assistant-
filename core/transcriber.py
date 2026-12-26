import os
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests
from dotenv import load_dotenv
from groq import Groq
from utils.youtube import extract_youtube_id, fetch_captions

# core/transcriber.py -> project root is the parent of the `core` directory.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = PROJECT_ROOT / ".env"

load_dotenv(dotenv_path=ENV_FILE, override=True)

WHISPER_MODEL = os.getenv("WHISPER_MODEL", "base")
USE_LOCAL_WHISPER = os.getenv("USE_LOCAL_WHISPER", "false").lower() == "true"
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
SARVAM_API_KEY = os.getenv("SARVAM_API_KEY", "").strip()
SARVAM_STT_TRANSLATE_URL = "https://api.sarvam.ai/speech-to-text-translate"
SARVAM_MODEL = os.getenv("SARVAM_STT_MODEL", "saaras:v2.5")

_model = None
_groq_client = None


def format_timestamp(seconds: float) -> str:
    """Converts seconds to HH:MM:SS or MM:SS."""
    secs = int(max(0, seconds))
    h = secs // 3600
    m = (secs % 3600) // 60
    s = secs % 60
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


class TranscriptResult(str):
    """
    Subclasses str for 100% backward compatibility, while exposing
    structured segment timestamps and formatted timestamped text.
    """
    def __new__(cls, text: str, segments: list = None, timestamped_text: str = ""):
        inst = super().__new__(cls, text)
        inst.segments = segments or []
        inst.timestamped_text = timestamped_text or text
        return inst


def load_model():
    """Load local Whisper lazily, only when needed."""
    global _model
    if _model is None:
        import whisper

        print(f"Loading local Whisper model: {WHISPER_MODEL} ...")
        _model = whisper.load_model(WHISPER_MODEL)
    return _model


def get_groq_client():
    """Create the Groq client lazily."""
    global _groq_client
    if _groq_client is None:
        key = GROQ_API_KEY or os.getenv("GROQ_API_KEY", "").strip()
        if not key:
            try:
                import streamlit as st
                if "GROQ_API_KEY" in st.secrets:
                    key = str(st.secrets["GROQ_API_KEY"]).strip()
            except Exception:
                pass
        if not key:
            raise RuntimeError(
                "GROQ_API_KEY is missing. Check the project's .env file or Streamlit Cloud Secrets."
            )
        _groq_client = Groq(api_key=key)
    return _groq_client


def transcribe_chunk_whisper(chunk_path: str, chunk_offset_sec: float = 0.0) -> dict:
    """Transcribe one chunk with Groq Whisper (extracting timestamps) or local Whisper."""
    segments = []

    if not USE_LOCAL_WHISPER and GROQ_API_KEY:
        client = get_groq_client()
        with open(chunk_path, "rb") as audio_file:
            response = client.audio.transcriptions.create(
                file=(os.path.basename(chunk_path), audio_file.read()),
                model="whisper-large-v3-turbo",
                response_format="verbose_json",
            )

        raw_segs = getattr(response, "segments", None)
        if raw_segs is None and isinstance(response, dict):
            raw_segs = response.get("segments", [])
        raw_segs = raw_segs or []

        for seg in raw_segs:
            s_start = seg.get("start", 0) if isinstance(seg, dict) else getattr(seg, "start", 0)
            s_end = seg.get("end", 0) if isinstance(seg, dict) else getattr(seg, "end", 0)
            s_text = (seg.get("text", "") if isinstance(seg, dict) else getattr(seg, "text", "")).strip()
            if s_text:
                abs_start = chunk_offset_sec + s_start
                abs_end = chunk_offset_sec + s_end
                segments.append({
                    "start": abs_start,
                    "end": abs_end,
                    "timestamp": format_timestamp(abs_start),
                    "text": s_text,
                })

        text = getattr(response, "text", "")
        if not text and isinstance(response, dict):
            text = response.get("text", "")
        if not text and segments:
            text = " ".join(s["text"] for s in segments)

        return {"text": text.strip(), "segments": segments}

    model = load_model()
    result = model.transcribe(chunk_path, task="transcribe")
    raw_segs = result.get("segments", [])
    for seg in raw_segs:
        abs_start = chunk_offset_sec + seg.get("start", 0)
        abs_end = chunk_offset_sec + seg.get("end", 0)
        s_text = seg.get("text", "").strip()
        if s_text:
            segments.append({
                "start": abs_start,
                "end": abs_end,
                "timestamp": format_timestamp(abs_start),
                "text": s_text,
            })

    return {"text": result.get("text", "").strip(), "segments": segments}


def transcribe_chunk_sarvam(piece_path: str, chunk_offset_sec: float = 0.0) -> dict:
    """Transcribe one chunk with Sarvam AI."""
    sarvam_key = SARVAM_API_KEY or os.getenv("SARVAM_API_KEY", "").strip()
    if not sarvam_key:
        try:
            import streamlit as st
            if "SARVAM_API_KEY" in st.secrets:
                sarvam_key = str(st.secrets["SARVAM_API_KEY"]).strip()
        except Exception:
            pass
    if not sarvam_key:
        raise RuntimeError(
            "SARVAM_API_KEY was not loaded. Confirm the .env variable or Streamlit secret is named exactly "
            "SARVAM_API_KEY."
        )

    headers = {"api-subscription-key": sarvam_key}
    with open(piece_path, "rb") as audio_file:
        files = {
            "file": (
                os.path.basename(piece_path),
                audio_file,
                "audio/mpeg",
            )
        }
        data = {
            "model": SARVAM_MODEL,
            "with_diarization": "false",
        }
        response = requests.post(
            SARVAM_STT_TRANSLATE_URL,
            headers=headers,
            files=files,
            data=data,
            timeout=120,
        )

    response.raise_for_status()
    transcript = response.json().get("transcript", "").strip()
    segments = []
    if transcript:
        segments.append({
            "start": chunk_offset_sec,
            "end": chunk_offset_sec + 25.0,
            "timestamp": format_timestamp(chunk_offset_sec),
            "text": transcript,
        })
    return {"text": transcript, "segments": segments}


def transcribe_chunk(chunk_path: str, language: str = "english", chunk_offset_sec: float = 0.0) -> dict:
    """Route Hinglish to Sarvam and English to Whisper."""
    if language.lower() == "hinglish":
        return transcribe_chunk_sarvam(chunk_path, chunk_offset_sec=chunk_offset_sec)
    return transcribe_chunk_whisper(chunk_path, chunk_offset_sec=chunk_offset_sec)


import json


def transcribe_all(chunks: list[str], language: str = "english", progress_callback=None) -> TranscriptResult:
    """Transcribe chunks concurrently while preserving their original order and timestamps, with smart disk caching."""
    if not chunks:
        return TranscriptResult("")

    # 1. Check if cached transcript already exists on disk for this chunk set
    chunk_dir = os.path.dirname(chunks[0])
    cache_path = os.path.join(chunk_dir, f"transcript_{language.lower()}.json")
    if os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                cached = json.load(f)
            cached_text = cached.get("text", "")
            cached_segs = cached.get("segments", [])
            cached_ts = cached.get("timestamped_text", cached_text)
            if cached_text:
                print(f"⚡ Cache hit: reusing existing transcript from {cache_path}")
                if progress_callback:
                    progress_callback(len(chunks), len(chunks))
                return TranscriptResult(
                    text=cached_text,
                    segments=cached_segs,
                    timestamped_text=cached_ts,
                )
        except Exception as e:
            print(f"Warning: Failed to read transcript cache: {e}")

    is_local = language.lower() != "hinglish" and (
        USE_LOCAL_WHISPER or not GROQ_API_KEY
    )
    max_workers = 1 if is_local else 6
    results = [None] * len(chunks)
    completed = 0
    chunk_sec = 25.0 if language.lower() == "hinglish" else 600.0

    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = {
            executor.submit(transcribe_chunk, chunk, language, index * chunk_sec): index
            for index, chunk in enumerate(chunks)
        }
        for future in as_completed(futures):
            index = futures[future]
            try:
                results[index] = future.result()
            except Exception as e:
                print(f"Error transcribing chunk {index}: {e}")
                results[index] = {"text": "", "segments": []}
            completed += 1
            if progress_callback:
                progress_callback(completed, len(chunks))

    # Aggregate plain text and detailed segments
    text_parts = [r["text"] for r in results if r and r.get("text")]
    full_text = " ".join(text_parts).strip()

    all_segments = []
    for r in results:
        if r and r.get("segments"):
            all_segments.extend(r["segments"])

    # Build clean timestamped transcript string
    timestamped_lines = [
        f"[{s['timestamp']}] {s['text']}"
        for s in all_segments
    ]
    timestamped_text = "\n".join(timestamped_lines) if timestamped_lines else full_text

    # 2. Persist transcript to cache
    try:
        with open(cache_path, "w", encoding="utf-8") as f:
            json.dump({
                "text": full_text,
                "segments": all_segments,
                "timestamped_text": timestamped_text,
            }, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"Warning: Failed to save transcript cache: {e}")

    return TranscriptResult(
        text=full_text,
        segments=all_segments,
        timestamped_text=timestamped_text,
    )


def get_youtube_transcript(url: str, language: str = "english") -> TranscriptResult | None:
    video_id = extract_youtube_id(url)
    if not video_id:
        return None
    segments = []
    for row in fetch_captions(video_id, language):
        text = " ".join(row["text"].split())
        if not text:
            continue
        start = row["start"]
        segments.append({
            "start": start,
            "end": start + (row.get("duration") or 0),
            "timestamp": format_timestamp(start),
            "text": text,
        })
    if not segments:
        return None
    return TranscriptResult(
        " ".join(item["text"] for item in segments),
        segments=segments,
        timestamped_text="\n".join(f"[{item['timestamp']}] {item['text']}" for item in segments),
    )
