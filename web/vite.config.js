import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
import chat from "./api/chat.js";

// Only the dev and preview servers need middleware. Vercel routes /api/chat itself.
function chatMiddleware(server) {
  const file = new URL("../.env", import.meta.url);
  if (existsSync(file)) {
    const key = parseEnv(readFileSync(file, "utf8")).GROQ_API_KEY;
    if (key) process.env.GROQ_API_KEY = key;
  }
  server.middlewares.use("/api/chat", chat);
}
export default defineConfig({
  plugins: [
    react(),
    {
      name: "local-video-chat",
      configureServer: chatMiddleware,
      configurePreviewServer: chatMiddleware,
    },
  ],
  worker: { format: "es" },
});
