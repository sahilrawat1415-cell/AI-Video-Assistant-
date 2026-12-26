import { generateAnswer, validChat } from "../src/video-chat.js";
import { jsonEndpoint } from "../server/endpoint.js";

export default jsonEndpoint({
  maxBytes: 64000,
  limit: 8,
  async handle(payload, send) {
    if (!validChat(payload))
      return send(400, { error: "Invalid chat request" });
    const key = process.env.GROQ_API_KEY?.trim();
    if (!key) return send(503, { error: "Chat is not configured" });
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
  },
});
