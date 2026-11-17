import { Hono } from "hono";
import { site } from "@evalio/shared";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.get("/health", async (c) => {
  let db = "ok";
  try {
    await c.env.DB.prepare("SELECT 1").first();
  } catch {
    db = "error";
  }
  return c.json({ ok: db === "ok", name: site.name, db });
});

// /daily, /guess and /daily/summary arrive in M3.

app.notFound((c) => c.json({ error: "not_found" }, 404));

export default app;
