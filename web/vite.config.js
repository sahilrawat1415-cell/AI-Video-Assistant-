import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
import chat from "./api/chat.js";
import captions from "./api/captions.js";

// Only the dev and preview servers need middleware. Vercel routes /api itself.
function apiMiddleware(server) {
  const file = new URL("../.env", import.meta.url);
  if (existsSync(file)) {
    const env = parseEnv(readFileSync(file, "utf8"));
    for (const name of ["GROQ_API_KEY", "FREETRANSCRIPT_API_KEY"]) {
      if (env[name]) process.env[name] = env[name];
    }
  }
  server.middlewares.use("/api/chat", chat);
  server.middlewares.use("/api/captions", captions);
}
export default defineConfig({
  plugins: [
    react(),
    {
      name: "local-video-api",
      configureServer: apiMiddleware,
      configurePreviewServer: apiMiddleware,
    },
  ],
  worker: { format: "es" },
});
