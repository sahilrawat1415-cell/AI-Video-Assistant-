# AI Video Assistant

**[Open the live React app on Vercel](https://ai-video-assistant-rag.vercel.app/)**

Analyse a video from its YouTube link, an uploaded recording or pasted captions. Select a timestamp in the highlights, transcript or chat to play that moment in the same workspace. Use the YouTube link below the player if a creator has disabled embedding.

[![AI Video Assistant workspace](docs/workspace.png)](https://ai-video-assistant-rag.vercel.app/)

## Run the React app

The production website uses React and Vite. From the project root, run these commands with Node 24 or newer.

~~~sh
cd web
npm ci
npm run dev
~~~

## Processing and privacy

The Vercel site runs independently of the Python server. It accepts public YouTube videos, local recordings and pasted text or captions. It keeps the session library in browser storage on the current device. Clearing site data removes the library.

- The browser sends only a video ID and language preference to `/api/captions`. The server tries YouTube first. If YouTube blocks the request, the server can use [FreeTranscriptAPI](https://freetranscriptapi.com/docs) with the same ID and language. Each backup lookup uses one credit. Set `FREETRANSCRIPT_API_KEY` in Vercel Production and redeploy to enable the backup. For local development use the root `.env`. Keep both API keys server-side.
- Live broadcasts may need to finish before replay captions are available. For inaccessible captions, paste a transcript or choose a recording you have permission to process.
- Uploads use multilingual Whisper Tiny on the device. The first run downloads the model. Large recordings may exceed device memory. The original media stays local.
- Chat uses a Vercel function at /api/chat to send your question, up to two recent turns and selected transcript text to Groq. The response is a plain-language answer. Expand Sources for the supporting passages and timestamps. The function does not persist chat content. A browser with an already available LanguageModel can also offer on-device answers.
- The server reads GROQ_API_KEY from Vercel Production secrets. Local Vite dev and preview use the repository root .env file or the server environment. Keep this value out of client variables. A personal key under Settings overrides hosted chat and enables generated summaries. With that option, the browser calls Groq directly and keeps the key in memory until refresh.
- The functions limit request sizes and allow eight chat requests and six caption requests per minute per IP per server instance. For a high-traffic deployment, configure a shared Vercel Firewall rate limit. Provider quotas also apply.

## Build and verify

Run `npm test` and `npm run build` from `web/`. For the Chrome smoke test, start `npx vite preview` after building and run `node tests/browser.mjs` in a second terminal in `web/`. This test requests captions for a public video.

Vercel builds the `web/` directory on pushes to `main` using Vite and serves `dist/`. Keep keys out of Vite environment variables.

## Optional local Python tools

The CLI and FastAPI can read public captions directly from YouTube, process local files with FFmpeg, and index transcripts in ChromaDB. They run independently of Vercel. Use Python 3.10 or newer, install FFmpeg on your PATH, and run these commands from the repository root in a virtual environment.

~~~sh
python -m pip install -r requirements.txt
python -m unittest discover -s tests
python main.py
~~~

For the API, run `python -m uvicorn api:app --host 127.0.0.1 --port 8000` and open [the interactive API docs](http://127.0.0.1:8000/docs). Use `POST /api/process-video` with a `video_url` and an optional `language` of `english` or `hinglish`. Then send a `question` to `POST /api/chat`. Use `GET /api/videos` for the local catalog and `GET /api/status` for the latest result.

The Python tools use the root `.env`. See `.env.example` for the variable names. Groq handles summaries, chat and English audio. To transcribe English audio locally, set `USE_LOCAL_WHISPER=true` and choose a `WHISPER_MODEL`. Hinglish audio uses `SARVAM_API_KEY` and `SARVAM_STT_MODEL`. Set `CAPTION_FALLBACK=false` to skip FreeTranscriptAPI even when a backup key is configured. Downloaded media and transcript caches live in `downloades/`. ChromaDB uses `vector_db/`.
