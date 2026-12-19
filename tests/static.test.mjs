import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("static source and build output include the Gamemeter app", async () => {
  const html = await readFile("dist/index.html", "utf8");
  const vercel = JSON.parse(await readFile("vercel.json", "utf8"));
  assert.match(html, /<title>Gamemeter/);
  assert.match(html, /Game catalog coming soon/);
  assert.match(html, /Find games by platform/);
  assert.doesNotMatch(html, /gradient\(/);
  assert.match(html, /--bg: #000000/);
  assert.doesNotMatch(html, /RAWG_API_KEY/);
  assert.doesNotMatch(html, /api\/games/);
  assert.equal(vercel.buildCommand, "npm run build");
  assert.equal(vercel.outputDirectory, "dist");
  assert.equal(vercel.framework, null);
});
