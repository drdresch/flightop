import { defineConfig } from "vite";

// Lower the JavaScript output so older wall-mounted iPads (Safari 12+) can run
// the display. JSX is still handled by Vite's built-in esbuild transform, the
// same as before this file existed.
export default defineConfig({
  build: {
    target: ["es2017", "safari12", "chrome64", "firefox67", "edge79"],
    cssTarget: ["safari12", "chrome64", "firefox67", "edge79"],
  },
});
