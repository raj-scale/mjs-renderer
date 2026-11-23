/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Mermaid ships large lazily loaded diagram engines (elk, cytoscape); this is a local app, so the 500 kB warning is noise.
  build: { chunkSizeWarningLimit: 2000 },
  test: { environment: "jsdom", include: ["tests/**/*.test.ts"] },
});
