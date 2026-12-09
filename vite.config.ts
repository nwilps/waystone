import { defineConfig } from "vite";

/**
 * The webview's build.
 *
 * The scoring engine in `src/` is TypeScript running in the webview, bundled
 * into the page. The database is reached through the Rust shell (ADR-0003).
 */
export default defineConfig({
  root: "app",
  // Tauri drives this, and clearing the screen hides its output.
  clearScreen: false,
  server: { port: 5174, strictPort: true },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "es2023",
    minify: false,
    sourcemap: true,
  },
});
