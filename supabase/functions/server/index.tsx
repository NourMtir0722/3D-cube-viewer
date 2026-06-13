import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as kv from "./kv_store.tsx";

const app = new Hono();

app.use('*', logger(console.log));
app.use("/*", cors({
  origin: "*",
  allowHeaders: ["Content-Type", "Authorization"],
  allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  exposeHeaders: ["Content-Length"],
  maxAge: 600,
}));

app.get("/make-server-ca53f75a/health", (c) => c.json({ status: "ok" }));

// ─── Inventory ────────────────────────────────────────────────────────────────

app.get("/make-server-ca53f75a/inventory", async (c) => {
  try {
    const cubes = await kv.get("inventory:cubes") ?? [];
    return c.json(cubes);
  } catch (e) {
    console.log("Error fetching inventory:", e);
    return c.json({ error: String(e) }, 500);
  }
});

app.post("/make-server-ca53f75a/inventory", async (c) => {
  try {
    const cube = await c.req.json();
    if (!cube?.id) return c.json({ error: "Missing cube id" }, 400);
    const cubes: any[] = await kv.get("inventory:cubes") ?? [];
    const idx = cubes.findIndex((c: any) => c.id === cube.id);
    if (idx >= 0) cubes[idx] = cube;
    else cubes.unshift(cube);
    await kv.set("inventory:cubes", cubes);
    return c.json({ ok: true });
  } catch (e) {
    console.log("Error saving inventory cube:", e);
    return c.json({ error: String(e) }, 500);
  }
});

// ─── World ────────────────────────────────────────────────────────────────────

app.get("/make-server-ca53f75a/world", async (c) => {
  try {
    const placed = await kv.get("world:placed") ?? [];
    return c.json(placed);
  } catch (e) {
    console.log("Error fetching world:", e);
    return c.json({ error: String(e) }, 500);
  }
});

app.post("/make-server-ca53f75a/world/place", async (c) => {
  try {
    const cube = await c.req.json();
    if (!cube?.id) return c.json({ error: "Missing cube id" }, 400);
    const placed: any[] = await kv.get("world:placed") ?? [];
    if (!placed.find((p: any) => p.id === cube.id)) {
      placed.push(cube);
      await kv.set("world:placed", placed);
    }
    return c.json({ ok: true });
  } catch (e) {
    console.log("Error placing cube:", e);
    return c.json({ error: String(e) }, 500);
  }
});

app.delete("/make-server-ca53f75a/world/remove/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const placed: any[] = await kv.get("world:placed") ?? [];
    const updated = placed.filter((p: any) => p.id !== id);
    await kv.set("world:placed", updated);
    return c.json({ ok: true });
  } catch (e) {
    console.log("Error removing cube:", e);
    return c.json({ error: String(e) }, 500);
  }
});

app.delete("/make-server-ca53f75a/world/clear", async (c) => {
  try {
    await kv.set("world:placed", []);
    return c.json({ ok: true });
  } catch (e) {
    console.log("Error clearing world:", e);
    return c.json({ error: String(e) }, 500);
  }
});

Deno.serve(app.fetch);
