import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api/local-scan": "http://127.0.0.1:4173",
      "/api/events": "http://127.0.0.1:4173",
      "/api/health": "http://127.0.0.1:4173"
    }
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"]
  }
});
