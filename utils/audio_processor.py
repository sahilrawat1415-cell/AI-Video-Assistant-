import os
import glob
import subprocess
from utils.youtube import extract_youtube_id

DOWNLOAD_DIR = "downloades"
os.makedirs(DOWNLOAD_DIR, exist_ok=True)


def _get_cookie_file() -> str | None:
    """Detects cookie file from disk, environment variables, or Streamlit secrets."""
    # Check Streamlit secrets or environment variables first
    cookie_env = os.getenv("YOUTUBE_COOKIES") or os.getenv("COOKIES_TXT")
    if not cookie_env:
        try:
            import streamlit as st
            if "YOUTUBE_COOKIES" in st.secrets:
                cookie_env = st.secrets["YOUTUBE_COOKIES"]
            elif "COOKIES_TXT" in st.secrets:
                cookie_env = st.secrets["COOKIES_TXT"]
            elif "youtube" in st.secrets and isinstance(st.secrets["youtube"], dict) and "cookies_text" in st.secrets["youtube"]:
                cookie_env = st.secrets["youtube"]["cookies_text"]
        except Exception:
            pass

    if cookie_env and isinstance(cookie_env, str) and len(cookie_env.strip()) > 10:
        cleaned_cookies = cookie_env.strip()
        if (cleaned_cookies.startswith("'''") and cleaned_cookies.endswith("'''")) or (cleaned_cookies.startswith('"""') and cleaned_cookies.endswith('"""')):
            cleaned_cookies = cleaned_cookies[3:-3].strip()
        target = os.path.abspath("cookies.txt")
        try:
            with open(target, "w", encoding="utf-8") as f:
                f.write(cleaned_cookies + "\n")
            return target
        except Exception:
            pass

    # Check candidates on disk
    candidates = [
        "cookies.txt",
        "www.youtube.com_cookies.txt",
        "youtube.com_cookies.txt",
        os.path.join(DOWNLOAD_DIR, "cookies.txt"),
        os.path.join(DOWNLOAD_DIR, "www.youtube.com_cookies.txt"),
    ]
    for candidate in candidates:
        if os.path.exists(candidate) and os.path.getsize(candidate) > 10:
            return os.path.abspath(candidate)

    return None


def download_youtube_audio(url: str) -> str:
    """Last resort for videos with unavailable captions. Never fetch arbitrary URLs."""
    vid = extract_youtube_id(url)
    if not vid:
        raise ValueError("Enter a valid YouTube video link or 11-character ID.")
    os.makedirs(DOWNLOAD_DIR, exist_ok=True)
    for ext in ("m4a", "webm", "mp4", "opus", "mp3"):
        path = os.path.join(DOWNLOAD_DIR, f"{vid}.{ext}")
        if os.path.isfile(path) and os.path.getsize(path) > 50000:
            return path

    try:
        import yt_dlp
    except ImportError as exc:
        raise RuntimeError("No captions found. Install yt-dlp or upload the media file.") from exc

    opts = {
        "format": "ba[ext=m4a]/ba/b[height<=360]/b",
        "outtmpl": os.path.join(DOWNLOAD_DIR, "%(id)s.%(ext)s"),
        "noplaylist": True,
        "socket_timeout": 15,
        "retries": 1,
        "extractor_retries": 1,
        "quiet": True,
        "no_warnings": True,
        "match_filter": lambda info, **kwargs: (
            "Wait for the completed replay." if info.get("is_live") else None
        ),
    }
    cookie_file = _get_cookie_file()
    if cookie_file:
        opts["cookiefile"] = cookie_file
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(f"https://www.youtube.com/watch?v={vid}", download=True)
            if info and not info.get("is_live"):
                path = ydl.prepare_filename(info)
                if os.path.isfile(path) and os.path.getsize(path) > 1000:
                    return path
    except yt_dlp.utils.DownloadError as exc:
        message = str(exc).lower()
        if "403" in message or "bot" in message or "429" in message:
            reason = "YouTube rejected the server's media request."
        elif "private" in message or "unavailable" in message:
            reason = "The video is private or unavailable."
        else:
            reason = "The audio download failed."
        raise RuntimeError(f"No accessible captions. {reason} Try uploading the media file.") from exc
    raise RuntimeError("No captions or completed audio available. For live videos wait for the replay.")


def chunk_audio(input_path: str, chunk_seconds: int = 600) -> list[str]:
    """Fast FFmpeg stream segmentation directly into lightweight 16kHz mono MP3 chunks, with chunk caching."""
    if not os.path.exists(input_path):
        raise FileNotFoundError(f"Audio file not found: {input_path}")

    base_name = os.path.splitext(os.path.basename(input_path))[0]
    out_dir = os.path.join(DOWNLOAD_DIR, f"{base_name}_{chunk_seconds}s_chunks")
    os.makedirs(out_dir, exist_ok=True)

    # If chunks already exist and are valid, reuse them
    existing_chunks = sorted(glob.glob(os.path.join(out_dir, "chunk_*.mp3")))
    if existing_chunks and all(os.path.getsize(c) > 1000 for c in existing_chunks):
        print(f"⚡ Cache hit: reusing {len(existing_chunks)} existing audio chunks from {out_dir}")
        return existing_chunks

    # Clean stale chunks if any
    for old in existing_chunks:
        try:
            os.remove(old)
        except Exception:
            pass

    pattern = os.path.join(out_dir, "chunk_%03d.mp3")
    cmd = [
        "ffmpeg", "-y", "-i", input_path,
        "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k",
        "-f", "segment", "-segment_time", str(chunk_seconds),
        pattern,
    ]

    try:
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, check=True)
    except FileNotFoundError:
        raise RuntimeError("FFmpeg is not installed or not in your system PATH.")
    except subprocess.CalledProcessError as e:
        raise RuntimeError(f"FFmpeg segmentation failed: {e.stderr.decode()}")

    return sorted(glob.glob(os.path.join(out_dir, "chunk_*.mp3")))


def process_input(source: str, language: str = "english") -> list[str]:
    s = str(source).strip()
    is_yt = bool(extract_youtube_id(s))
    if not is_yt and s.lower().startswith(("http://", "https://")):
        raise ValueError("Please supply a valid YouTube video link, not a playlist or other URL.")
    if is_yt and not os.path.exists(s):
        print(f"Detected YouTube source. Downloading audio from: {s}")
        audio_path = download_youtube_audio(s)
    else:
        print("Detected local file.")
        audio_path = s

    # 25s pieces for Sarvam AI sync limit; 600s (10-min) chunks for Whisper
    chunk_sec = 25 if language.lower() == "hinglish" else 600
    print(f"Chunking audio into {chunk_sec}s segments...")
    chunks = chunk_audio(audio_path, chunk_seconds=chunk_sec)
    print(f"Audio ready — {len(chunks)} chunk(s) created.")
    return chunks