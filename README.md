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

- The browser sends a validated video ID and language preference to [FreeTranscriptAPI](https://freetranscriptapi.com/docs). The anonymous limit is 20 requests per hour per IP. Live broadcasts may need to finish before replay captions are available. For inaccessible captions, paste a transcript or choose a recording you have permission to process.
- Uploads use multilingual Whisper Tiny on the device. The first run downloads the model. Large recordings may exceed device memory. The original media stays local.
- Local mode extracts relevant passages and explicit decisions, actions and questions. Add a personal Groq key under Settings for generated summaries and answers. Questions and selected transcript text then go directly to Groq. The key remains in memory until refresh. Long summaries sample across the recording. Browser search uses term ranking. The optional Python stack provides Chroma retrieval.

## Build and verify

Run `npm test` and `npm run build` from `web/`. For the Chrome smoke test, start `npx vite preview` after building and run `node tests/browser.mjs` in a second terminal in `web/`. This test requests captions for a public video.

Vercel builds the `web/` directory on pushes to `main` using Vite and serves `dist/`. Keep keys out of Vite environment variables. The Python server is optional. See the [local Python tools](docs/python.md) for FastAPI, ChromaDB and CLI instructions.
