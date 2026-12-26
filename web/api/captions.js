import {
  fetchTranscript,
  YoutubeTranscriptDisabledError,
  YoutubeTranscriptNotAvailableLanguageError,
} from "youtube-transcript-plus";
import { jsonEndpoint } from "../server/endpoint.js";

async function youtube(id, lang) {
  const options = { videoDetails: true, signal: AbortSignal.timeout(8000) };
  let result;
  try {
    result = await fetchTranscript(id, { ...options, lang });
  } catch (error) {
    if (!(error instanceof YoutubeTranscriptNotAvailableLanguageError))
      throw error;
    result = await fetchTranscript(id, options);
  }
  return {
    title: result.videoDetails.title,
    language: result.segments[0]?.lang,
    transcript: result.segments.map(({ text, offset }) => ({
      text,
      start: offset,
    })),
  };
}

function clean(data) {
  if (!Array.isArray(data?.transcript)) return null;
  const transcript = data.transcript
    .filter(
      (row) =>
        typeof row?.text === "string" &&
        row.text.trim() &&
        Number.isFinite(row.start) &&
        row.start >= 0,
    )
    .map(({ text, start }) => ({
      text: text.trim().replace(/\s+/g, " "),
      start,
    }));
  if (!transcript.length) return null;
  return {
    title: typeof data.title === "string" ? data.title : "",
    language: typeof data.language === "string" ? data.language : "",
    transcript,
  };
}

export default jsonEndpoint({
  maxBytes: 512,
  limit: 6,
  async handle(body, send) {
    const { id, lang } = body ?? {};
    if (
      typeof id !== "string" ||
      !/^[\w-]{11}$/.test(id) ||
      !["en", "hi"].includes(lang)
    )
      return send(400, { error: "invalid_video" });

    // Only use a provider credit if the direct public caption lookup fails.
    try {
      const result = clean(await youtube(id, lang));
      if (result) return send(200, result);
    } catch (error) {
      if (error instanceof YoutubeTranscriptDisabledError)
        return send(404, { error: "no_captions" });
    }

    const key = process.env.FREETRANSCRIPT_API_KEY?.trim();
    if (!key) return send(503, { error: "backup_unconfigured" });
    try {
      const params = new URLSearchParams({ video_url: id, lang });
      const res = await fetch(
        "https://api.freetranscriptapi.com/v1/transcript?" + params,
        {
          headers: { Authorization: "Bearer " + key },
          signal: AbortSignal.timeout(18000),
          redirect: "error",
        },
      );
      if (res.status === 401 || res.status === 403)
        return send(503, { error: "backup_auth" });
      if (res.status === 402) return send(503, { error: "backup_credits" });
      if (res.status === 429) return send(429, { error: "rate_limit" });
      if (res.status === 404) return send(404, { error: "no_captions" });
      if (res.ok) {
        const result = clean(await res.json());
        if (result) return send(200, result);
      }
    } catch {
      // Never forward raw provider errors, credentials or response bodies.
    }
    return send(502, { error: "provider_unavailable" });
  },
});
