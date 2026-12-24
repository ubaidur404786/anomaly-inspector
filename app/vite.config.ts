import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// base "./" makes the site work in any folder, also on GitHub Pages.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1200 },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 60000 },
});
