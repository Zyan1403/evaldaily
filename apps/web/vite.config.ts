/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { site } from "../../site.config.ts";

const apiTarget = process.env.API_URL ?? "http://localhost:8787";
// Polling is needed for reliable file watching inside Docker on Windows/WSL2 bind mounts.
const usePolling = process.env.CHOKIDAR_USEPOLLING === "true";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    { name: "site-name", transformIndexHtml: (html) => html.replaceAll("%SITE_NAME%", site.name) },
  ],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    watch: usePolling ? { usePolling: true, interval: 300 } : undefined,
    proxy: { "/api": { target: apiTarget, changeOrigin: true } },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
