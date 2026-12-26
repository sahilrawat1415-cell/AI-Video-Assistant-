import { generateAnswer, validChat } from "../src/video-chat.js";

// A small burst limit per function instance. Never store questions or transcripts.
const requests = new Map();
function limited(ip) {
  const now = Date.now();
  for (const [key, bucket] of requests)
    if (now >= bucket.until) requests.delete(key);
  if (!requests.has(ip)) {
    if (requests.size >= 2000) return true;
    requests.set(ip, { count: 0, until: now + 60000 });
  }
  return ++requests.get(ip).count > 8;
}

export default async function chat(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const send = (status, body) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
  };
  if (req.method !== "POST") return send(405, { error: "Use POST" });
  if (!req.headers["content-type"]?.startsWith("application/json"))
    return send(415, { error: "JSON required" });
  const origin = req.headers.origin;
  if (
    !["https://" + req.headers.host, "http://" + req.headers.host].includes(
      origin,
    )
  )
    return send(403, { error: "Use the video workspace" });
  if (Number(req.headers["content-length"]) > 64000)
    return send(413, { error: "Request too large" });
  const ip = req.headers["x-real-ip"] || req.socket?.remoteAddress || "unknown";
  if (limited(ip)) return send(429, { error: "Too many questions" });
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) return send(503, { error: "Chat is not configured" });
  let payload;
  try {
    payload = req.body;
    if (payload === undefined) {
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 64000)
          return send(413, { error: "Request too large" });
      }
      payload = JSON.parse(raw);
    }
    if (typeof payload === "string") payload = JSON.parse(payload);
    if (!validChat(payload))
      return send(400, { error: "Invalid chat request" });
  } catch {
    return send(400, { error: "Invalid chat request" });
  }
  try {
    const result = await generateAnswer(
      key,
      payload,
      AbortSignal.timeout(30000),
    );
    return send(200, result);
  } catch (error) {
    return send(error.status === 429 ? 429 : 502, {
      error: "Unable to generate an answer",
    });
  }
}
