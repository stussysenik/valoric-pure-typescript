// The web shell is a thin host: it mounts the @valoric/core engine and renders
// the surface. The engine, kernel, and CSS engine are all injected, so this
// shell can be swapped for React/Vue/Svelte/Tauri without touching them.
//
// The /api/generate endpoint proxies the browser's generation request to
// Cerebras — the API key stays server-side (in .env.local), never shipped
// to the client. The browser's engine calls this endpoint via the
// generateUI effect when no llmApiKey is present in the runtime.

import { defineConfig } from "vite";

export default defineConfig({
  root: ".",
  server: { port: 5175, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true },
  // wasm served as ES module for the kernel adapter.
  optimizeDeps: { exclude: ["valoric-core"] },
  plugins: [
    {
      name: "valoric-generate",
      configureServer(server) {
        server.middlewares.use("/api/generate", async (req, res) => {
          if (req.method === "OPTIONS") {
            res.statusCode = 204;
            res.setHeader("Access-Control-Allow-Origin", "*");
            res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
            res.setHeader("Access-Control-Allow-Headers", "Content-Type");
            res.end();
            return;
          }
          if (req.method !== "POST") {
            res.statusCode = 405;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "Method not allowed" }));
            return;
          }
          let body = "";
          req.on("data", (chunk: Buffer) => { body += chunk; });
          req.on("end", async () => {
            try {
              const { prompt } = JSON.parse(body) as { prompt?: string };
              if (!prompt) {
                res.statusCode = 400;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ error: "Missing prompt" }));
                return;
              }
              const apiKey = process.env.CEREBRAS_API_KEY;
              if (!apiKey) {
                res.statusCode = 500;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ error: "CEREBRAS_API_KEY not set on server" }));
                return;
              }
              // Use Vite's SSR module loader so the .ts source is transformed
              // on the fly — a bare import() runs in Node which can't resolve
              // TypeScript files with .js extension imports.
              const core = await server.ssrLoadModule("@valoric/core");
              const { generateIR, UI_GENERATION_SYSTEM_PROMPT } = core;
              const { ir } = await generateIR(UI_GENERATION_SYSTEM_PROMPT, prompt, { apiKey });
              res.setHeader("Content-Type", "application/json");
              res.setHeader("Access-Control-Allow-Origin", "*");
              res.end(JSON.stringify(ir));
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err);
              res.statusCode = 500;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ error: message }));
            }
          });
        });
      },
    },
  ],
});
