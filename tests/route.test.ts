import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Resolve the "@/..." alias the way the app build does.
registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier.startsWith("@/") ? new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { POST } = await import("../src/app/api/audit/route.ts");
const post = (body: string) => POST(new Request("http://app.example/api/audit", { method: "POST", body }));

test("returns 400 for internal addresses and unusable input", async () => {
  for (const url of ["http://127.0.0.1", "http://169.254.169.254", "http://localhost", "localhost:3000", "ftp://example.com", " "]) {
    const res = await post(JSON.stringify({ url }));
    assert.equal(res.status, 400, url);
    assert.ok((await res.json()).error);
  }
  assert.equal((await post("not json")).status, 400);
});

test("limits audits per minute", async () => {
  const statuses = [];
  for (let i = 0; i < 31; i++) statuses.push((await post("{}")).status);
  assert.equal(statuses.at(-1), 429);
});
