import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { onRequest as gamesHandler } from "../functions/api/games.js";
import { onRequest as gameHandler } from "../functions/api/games/[id].js";
import { validateQuery } from "../functions/_lib/rawg.js";

const cacheEntries = new Map();
let providerCalls;

beforeEach(() => {
  cacheEntries.clear();
  providerCalls = [];
  globalThis.caches = {
    default: {
      async match(request) {
        return cacheEntries.get(request.url)?.clone();
      },
      async put(request, response) {
        cacheEntries.set(request.url, response.clone());
      },
    },
  };
  globalThis.fetch = async (url) => {
    providerCalls.push(new URL(url));
    return Response.json({ results: [{ id: 1 }] });
  };
});

function context(url, options = {}) {
  const promises = [];
  return {
    request: new Request(url, options),
    env: { RAWG_API_KEY: "test-key" },
    params: { id: "42" },
    waitUntil(promise) {
      promises.push(promise);
    },
    promises,
  };
}

test("validates category, search, pagination, and platform filters", () => {
  const valid = validateQuery(new URL("https://example.test/api/games?category=top&page=2&search=zelda&platform=4"));
  assert.equal(valid.error, undefined);
  assert.deepEqual(
    { term: valid.term, page: valid.page, category: valid.category, platform: valid.platform, ordering: valid.ordering },
    { term: "zelda", page: 2, category: "top", platform: "4", ordering: "-rating" },
  );
  assert.equal(validateQuery(new URL("https://example.test/api/games?page=0")).error.status, 400);
  assert.equal(validateQuery(new URL("https://example.test/api/games?category=unknown")).error.status, 400);
  assert.equal(validateQuery(new URL("https://example.test/api/games?search=a&search=b")).error.status, 400);
  assert.equal(validateQuery(new URL("https://example.test/api/games?platform=bad")).error.status, 400);
});

test("does not call RAWG without a server-side key", async () => {
  const request = context("https://example.test/api/games");
  request.env.RAWG_API_KEY = "";
  const response = await gamesHandler(request);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "provider_not_configured");
  assert.equal(providerCalls.length, 0);
});

test("search proxies validated parameters and caches the result", async () => {
  const firstContext = context("https://example.test/api/games?category=top&page=2&search=zelda&platform=4");
  const first = await gamesHandler(firstContext);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { results: [{ id: 1 }] });
  assert.equal(providerCalls.length, 1);
  assert.equal(providerCalls[0].searchParams.get("key"), "test-key");
  assert.equal(providerCalls[0].searchParams.get("search"), "zelda");
  assert.equal(providerCalls[0].searchParams.get("platforms"), "4");
  await Promise.all(firstContext.promises);

  const cached = await gamesHandler(context("https://example.test/api/games?category=top&page=2&search=zelda&platform=4"));
  assert.equal(cached.status, 200);
  assert.deepEqual(await cached.json(), { results: [{ id: 1 }] });
  assert.equal(providerCalls.length, 1);
});

test("rejects unsupported methods and invalid game identifiers", async () => {
  const post = await gamesHandler(context("https://example.test/api/games", { method: "POST" }));
  assert.equal(post.status, 405);
  const invalidId = context("https://example.test/api/games/42");
  invalidId.params.id = "../bad";
  const detail = await gameHandler(invalidId);
  assert.equal(detail.status, 400);
  assert.equal(providerCalls.length, 0);
});

test("game detail uses a validated identifier and server-side provider key", async () => {
  const detail = await gameHandler(context("https://example.test/api/games/42"));
  assert.equal(detail.status, 200);
  assert.equal(providerCalls.length, 1);
  assert.equal(providerCalls[0].pathname, "/api/games/42");
  assert.equal(providerCalls[0].searchParams.get("key"), "test-key");
});
