import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        // LAUNCH_DATE: archive days are seeded relative to the real clock, so open the archive far back.
        miniflare: { bindings: { TEST_MIGRATIONS: migrations, LAUNCH_DATE: "2000-01-01" } },
      }),
    ],
    test: { setupFiles: ["./test/apply-migrations.ts"] },
  };
});
