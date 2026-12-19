import assert from "node:assert/strict";
import { test } from "node:test";

import worker from "../worker.js";

test("serves static site requests through the configured assets binding", async () => {
  let forwarded;
  const request = new Request("https://arcade-atlas.example/");
  const response = await worker.fetch(request, {
    ASSETS: {
      async fetch(assetRequest) {
        forwarded = assetRequest;
        return new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } });
      },
    },
  }, {});

  assert.equal(response.status, 200);
  assert.equal(await response.text(), "<!doctype html>");
  assert.equal(forwarded.url, request.url);
});

test("routes API requests through the game handler", async () => {
  const response = await worker.fetch(
    new Request("https://arcade-atlas.example/api/games", { method: "POST" }),
    {},
    {},
  );
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "GET");
});

test("returns a JSON 404 for unknown API routes", async () => {
  const response = await worker.fetch(
    new Request("https://arcade-atlas.example/api/unknown"),
    {},
    {},
  );
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Not found." });
});
