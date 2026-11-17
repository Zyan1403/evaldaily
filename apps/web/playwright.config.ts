import { defineConfig, devices } from "@playwright/test";

const PORT = 5174;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // The e2e suite plays the committed dev fixture through the mock API.
    command: `pnpm exec vite --port ${PORT} --strictPort --mode e2e`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    env: { VITE_API_MODE: "mock" },
  },
});
