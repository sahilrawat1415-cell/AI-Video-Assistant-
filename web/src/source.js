export function videoId(value) {
  const raw = value.trim(),
    valid = /^[\w-]{11}$/;
  if (valid.test(raw)) return raw;
  try {
    const url = new URL(/^\w+:\/\//.test(raw) ? raw : "https://" + raw);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.port
    )
      return null;
    const host = url.hostname.replace(/^www\./, ""),
      [route, id, ...extra] = url.pathname.split("/").filter(Boolean);
    if (extra.length) return null;
    let key;
    if (host === "youtu.be" && !id) key = route;
    if (
      [
        "youtube.com",
        "m.youtube.com",
        "music.youtube.com",
        "youtube-nocookie.com",
      ].includes(host)
    ) {
      if (route === "watch" && !id) key = url.searchParams.get("v");
      if (["shorts", "embed", "live", "v"].includes(route)) key = id;
    }
    return key && valid.test(key) ? key : null;
  } catch {
    return null;
  }
}

export async function captions(value, language, signal) {
  const id = videoId(value);
  if (!id)
    throw Error(
      "Enter a YouTube video link or an 11-character video ID. Playlists need an individual video link.",
    );
  const params = new URLSearchParams({ video_url: id, lang: language });
  let res;
  try {
    res = await fetch(
      "https://api.freetranscriptapi.com/v1/transcript?" + params,
      {
        signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        referrerPolicy: "no-referrer",
      },
    );
  } catch {
    throw Error(
      "Could not reach the caption service. Retry, paste a transcript or upload your recording.",
    );
  }
  if (res.status === 429)
    throw Error(
      "Caption service hourly limit reached. Try again later, paste the transcript or upload your recording.",
    );
  if (res.status >= 500)
    throw Error(
      "The caption service is temporarily unavailable. Try again later or paste your transcript.",
    );
  const data = await res.json().catch(() => null);
  const rows = Array.isArray(data?.transcript)
    ? data.transcript
        .filter(
          (s) =>
            typeof s?.text === "string" &&
            s.text.trim() &&
            Number.isFinite(s.start) &&
            s.start >= 0,
        )
        .map((s) => ({
          start: s.start,
          text: s.text.trim().replace(/\s+/g, " "),
        }))
    : [];
  if (!res.ok || !rows.length)
    throw Error(
      "No accessible captions were returned. Check that the video is public and has captions. For live streams, wait for the replay or paste a transcript.",
    );
  return {
    id,
    title:
      (typeof data.title === "string" && data.title.trim()) ||
      "YouTube video " + id,
    rows,
    language: data.language || language,
  };
}

export function formatTime(n) {
  if (n == null) return "";
  const part = (v) => String(Math.floor(v)).padStart(2, "0");
  return (
    (n >= 3600 ? part(n / 3600) + ":" : "") +
    part((n / 60) % 60) +
    ":" +
    part(n % 60)
  );
}
export function parseText(raw) {
  let time = null;
  const rows = [];
  for (const line of raw.trim().split(/\r?\n/)) {
    const text = line.trim();
    if (!text || /^WEBVTT|^\d+$/.test(text)) continue;
    const match = text.match(
      /^\[?(?:(\d+):)?(\d{1,2}):(\d\d)(?:[.,]\d+)?\]?\s*(.*)$/,
    );
    let body = text;
    if (match) {
      time =
        Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
      body = match[4];
      if (body.startsWith("-->") || !body) continue;
    }
    for (const sentence of body.split(/(?<=[.!?।])\s+/u)) {
      if (sentence.trim()) rows.push({ text: sentence.trim(), start: time });
    }
    time = null;
  }
  if (!rows.length) throw Error("Paste some spoken text to analyse.");
  return rows;
}
export function transcript(rows) {
  return rows
    .map(
      (r) => (r.start == null ? "" : "[" + formatTime(r.start) + "] ") + r.text,
    )
    .join("\n");
}
