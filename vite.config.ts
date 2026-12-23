/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Mermaid ships large lazily loaded diagram engines (elk, cytoscape); this is a local app, so the 500 kB warning is noise.
  build: { chunkSizeWarningLimit: 2000 },
  // Three.js is only imported on demand (the flow map's glow); naming it here lets the dev server bundle it at start instead of finding it when
  // the glow is first switched on, which would reload the open windows once.
  optimizeDeps: { include: ["three", "three/addons/lines/Line2.js", "three/addons/lines/LineGeometry.js", "three/addons/lines/LineMaterial.js"] },
  test: { environment: "jsdom", include: ["tests/**/*.test.ts"] },
});
