"""Video identity and public caption retrieval shared by all Python entry points."""
import logging
import os
import re
from urllib.parse import parse_qs, urlsplit

import requests
from youtube_transcript_api import YouTubeTranscriptApi


def extract_youtube_id(source: str) -> str:
    value = str(source).strip()
    pattern = r"[A-Za-z0-9_-]{11}"
    if re.fullmatch(pattern, value):
        return value
    try:
        url = urlsplit(value if "://" in value else "https://" + value)
        if url.scheme not in ("https", "http") or url.username or url.password or url.port:
            return ""
    except ValueError:
        return ""
    host = (url.hostname or "").removeprefix("www.")
    parts = url.path.strip("/").split("/")
    candidate = ""
    if host == "youtu.be" and len(parts) == 1:
        candidate = parts[0]
    elif host in ("youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"):
        if parts == ["watch"]:
            candidate = parse_qs(url.query).get("v", [""])[0]
        elif len(parts) == 2 and parts[0] in ("shorts", "live", "embed", "v"):
            candidate = parts[1]
    return candidate if re.fullmatch(pattern, candidate) else ""


def extract_video_id(source: str) -> str:
    base = os.path.splitext(os.path.basename(source.strip()))[0]
    return extract_youtube_id(source) or re.sub(r"[^a-zA-Z0-9_-]", "_", base)[:40] or "meeting_session"


class _CaptionSession(requests.Session):
    def request(self, method, url, **kwargs):
        kwargs.setdefault("timeout", 8)
        return super().request(method, url, **kwargs)


def fetch_captions(video_id: str, language: str) -> list[dict]:
    """Try YouTube first. Only send a validated ID and language to the fallback."""
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
        return []
    preferred = "hi" if language.lower() == "hinglish" else "en"
    try:
        with _CaptionSession() as session:
            tracks = list(YouTubeTranscriptApi(http_client=session).list(video_id))
            if tracks:
                def priority(track):
                    lang = track.language_code.split("-")[0]
                    return (lang != preferred, lang not in ("hi", "en"), track.is_generated)

                rows = min(tracks, key=priority).fetch().to_raw_data()
                if any(row["text"].strip() for row in rows):
                    return rows
    except Exception as exc:
        logging.warning("YouTube caption lookup failed (%s)", type(exc).__name__)

    key = os.getenv("FREETRANSCRIPT_API_KEY", "").strip()
    if key and os.getenv("CAPTION_FALLBACK", "true").lower() != "false":
        try:
            response = requests.get(
                "https://api.freetranscriptapi.com/v1/transcript",
                params={"video_url": video_id, "lang": preferred},
                headers={"Authorization": f"Bearer {key}"},
                timeout=18,
            )
            response.raise_for_status()
            rows = response.json().get("transcript", [])
            return [r for r in rows if isinstance(r, dict) and isinstance(r.get("text"), str)
                    and isinstance(r.get("start"), (int, float)) and r["start"] >= 0]
        except (requests.RequestException, ValueError, AttributeError, TypeError) as exc:
            logging.warning("Caption provider failed (%s, status %s)", type(exc).__name__,
                            getattr(getattr(exc, "response", None), "status_code", None))
    return []
