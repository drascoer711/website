import assert from "node:assert/strict";
import test from "node:test";

import configHandler from "../api/config.js";
import gamesHandler from "../api/games.js";

function createResponse() {
  return {
    headers: {},
    statusCode: 0,
    body: "",
    setHeader(name, value) {
      this.headers[name] = value;
    },
    end(body) {
      this.body = body;
    },
    json() {
      return JSON.parse(this.body);
    },
  };
}

test("config returns only the public Supabase URL and publishable key", () => {
  const previousUrl = process.env.SUPABASE_URL;
  const previousPublishable = process.env.SUPABASE_PUBLISHABLE_KEY;
  const previousAnon = process.env.SUPABASE_ANON_KEY;
  const previousService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "public-publishable-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "must-not-be-exposed";

  try {
    const response = createResponse();
    configHandler({ method: "GET" }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      supabaseUrl: "https://example.supabase.co",
      supabasePublicKey: "public-publishable-key",
      supabaseConfigured: true,
    });
    assert.doesNotMatch(response.body, /must-not-be-exposed/);
    assert.equal(response.headers["Cache-Control"], "no-store");
  } finally {
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousPublishable === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = previousPublishable;
    if (previousAnon === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = previousAnon;
    if (previousService === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousService;
  }
});

test("game search requires the RAWG key only on the server", async () => {
  const previousKey = process.env.RAWG_API_KEY;
  delete process.env.RAWG_API_KEY;
  try {
    const response = createResponse();
    await gamesHandler({ method: "GET", query: {} }, response);
    assert.equal(response.statusCode, 503);
    assert.equal(response.json().code, "provider_not_configured");
  } finally {
    if (previousKey === undefined) delete process.env.RAWG_API_KEY;
    else process.env.RAWG_API_KEY = previousKey;
  }
});

test("game search validates parameters before calling RAWG", async () => {
  const response = createResponse();
  await gamesHandler({ method: "GET", query: { category: "not-valid" } }, response);
  assert.equal(response.statusCode, 400);
});

test("game search sends the API key upstream but never returns it", async () => {
  const previousKey = process.env.RAWG_API_KEY;
  const originalFetch = globalThis.fetch;
  process.env.RAWG_API_KEY = "test-key-not-a-secret";
  let upstreamUrl;
  globalThis.fetch = async (url) => {
    upstreamUrl = new URL(url);
    return Response.json({
      count: 1,
      results: [{
        id: 33,
        slug: "example-game",
        name: "Example Game",
        released: "2025-01-02",
        background_image: "https://images.example/game.jpg",
        rating: 4.5,
        ratings_count: 100,
        platforms: [{ platform: { name: "PC" } }],
        genres: [{ name: "Adventure" }],
      }],
    });
  };

  try {
    const response = createResponse();
    await gamesHandler({
      method: "GET",
      query: { search: "Example", category: "popular", page: "1" },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(upstreamUrl.searchParams.get("key"), "test-key-not-a-secret");
    assert.doesNotMatch(response.body, /test-key-not-a-secret/);
    assert.deepEqual(response.json().results[0], {
      id: 33,
      slug: "example-game",
      name: "Example Game",
      released: "2025-01-02",
      background_image: "https://images.example/game.jpg",
      rating: 4.5,
      ratings_count: 100,
      platforms: ["PC"],
      genres: ["Adventure"],
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.RAWG_API_KEY;
    else process.env.RAWG_API_KEY = previousKey;
  }
});
