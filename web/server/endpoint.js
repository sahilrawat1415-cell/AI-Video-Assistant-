// Shared by Vercel functions and the Vite dev/preview middleware.
export function jsonEndpoint({ maxBytes, limit, handle }) {
  // Per endpoint and function instance. Never store questions or transcripts.
  const requests = new Map();
  function limited(ip) {
    const now = Date.now();
    for (const [key, bucket] of requests)
      if (now >= bucket.until) requests.delete(key);
    if (!requests.has(ip)) {
      if (requests.size >= 2000) return true;
      requests.set(ip, { count: 0, until: now + 60000 });
    }
    return ++requests.get(ip).count > limit;
  }

  return async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const send = (status, body) => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    if (req.method !== "POST") return send(405, { error: "Use POST" });
    if (
      req.headers["content-type"]?.split(";")[0].trim() !== "application/json"
    )
      return send(415, { error: "JSON required" });
    const origin = req.headers.origin;
    if (
      !["https://" + req.headers.host, "http://" + req.headers.host].includes(
        origin,
      )
    )
      return send(403, { error: "Use the video workspace" });
    if (Number(req.headers["content-length"]) > maxBytes)
      return send(413, { error: "Request too large" });
    const ip =
      req.headers["x-real-ip"] || req.socket?.remoteAddress || "unknown";
    if (limited(ip)) return send(429, { error: "Too many requests" });

    let payload;
    try {
      payload = req.body;
      if (payload === undefined) {
        payload = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          payload += chunk;
          if (Buffer.byteLength(payload) > maxBytes)
            return send(413, { error: "Request too large" });
        }
      }
      if (typeof payload === "string") payload = JSON.parse(payload);
    } catch {
      return send(400, { error: "Invalid JSON" });
    }
    return handle(payload, send);
  };
}
