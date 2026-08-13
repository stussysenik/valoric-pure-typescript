import { defineConfig } from "vite";

// The web shell is a thin host: it mounts the @valoric/core engine and renders
// the surface. The engine, kernel, and CSS engine are all injected, so this
// shell can be swapped for React/Vue/Svelte/Tauri without touching them.
export default defineConfig({
  root: ".",
  server: { port: 5175, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true },
  // wasm served as ES module for the kernel adapter.
  optimizeDeps: { exclude: ["valoric-core"] },
});
