import { sendJson } from "../lib/api-response.js";

const RAWG_API = "https://api.rawg.io/api/games";
const MAX_RESPONSE_BYTES = 1_000_000;

const CATEGORIES = {
  popular: "-added",
  top: "-rating",
  recent: "-released",
  upcoming: "released",
};

function getSingleQueryValue(value) {
  return Array.isArray(value) ? (value.length === 1 ? value[0] : null) : value;
}

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return sendJson(response, 405, { error: "Method not allowed." });
  }

  const searchValue = getSingleQueryValue(request.query?.search ?? "");
  const rawPage = getSingleQueryValue(request.query?.page ?? "1");
  const category = getSingleQueryValue(request.query?.category ?? "popular");
  const platform = getSingleQueryValue(request.query?.platform ?? "");

  if ([searchValue, rawPage, category, platform].some(value => typeof value !== "string")) {
    return sendJson(response, 400, { error: "Each query parameter must have exactly one value." });
  }
  const search = searchValue.trim();

  if (search.length > 100) {
    return sendJson(response, 400, { error: "Search must be 100 characters or fewer." });
  }
  if (!/^[1-9]\d{0,2}$/.test(rawPage) || Number(rawPage) > 500) {
    return sendJson(response, 400, { error: "Page must be between 1 and 500." });
  }
  if (!Object.hasOwn(CATEGORIES, category)) {
    return sendJson(response, 400, { error: "Unknown game category." });
  }
  if (platform && !/^\d{1,4}(,\d{1,4})*$/.test(platform)) {
    return sendJson(response, 400, { error: "Invalid platform filter." });
  }

  const apiKey = process.env.RAWG_API_KEY?.trim();
  if (!apiKey) {
    return sendJson(response, 503, {
      error: "Game search is not configured.",
      code: "provider_not_configured",
      setup: "Add RAWG_API_KEY to Vercel Environment Variables, then redeploy.",
    });
  }

  const url = new URL(RAWG_API);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("page", rawPage);
  url.searchParams.set("page_size", "24");
  url.searchParams.set("ordering", CATEGORIES[category]);
  if (search) url.searchParams.set("search", search);
  if (platform) url.searchParams.set("platforms", platform);
  if (category === "upcoming") {
    const start = new Date();
    const end = new Date(start);
    end.setDate(end.getDate() + 365);
    url.searchParams.set("dates", `${start.toISOString().slice(0, 10)},${end.toISOString().slice(0, 10)}`);
  }

  let upstream;
  try {
    upstream = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "Gamemeter/1.0" },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return sendJson(response, 502, { error: "The game provider is temporarily unavailable." });
  }

  if (upstream.status === 429) {
    return sendJson(response, 503, { error: "The game provider is rate limiting requests. Try again shortly." });
  }
  if (!upstream.ok) {
    return sendJson(response, 502, { error: "The game provider could not complete this request." });
  }

  let upstreamData;
  try {
    const text = await upstream.text();
    if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
      return sendJson(response, 502, { error: "The game provider returned an oversized response." });
    }
    upstreamData = JSON.parse(text);
  } catch {
    return sendJson(response, 502, { error: "The game provider returned invalid data." });
  }

  const results = Array.isArray(upstreamData.results) ? upstreamData.results : [];
  const games = results.filter(game => Number.isInteger(game.id) && typeof game.name === "string").map(game => ({
    id: game.id,
    slug: typeof game.slug === "string" ? game.slug : "",
    name: game.name,
    released: typeof game.released === "string" ? game.released : null,
    background_image: typeof game.background_image === "string" && game.background_image.startsWith("https://")
      ? game.background_image : null,
    rating: Number.isFinite(game.rating) ? game.rating : null,
    ratings_count: Number.isInteger(game.ratings_count) ? game.ratings_count : 0,
    platforms: Array.isArray(game.platforms) ? game.platforms.map(item => item.platform?.name).filter(name => typeof name === "string").slice(0, 6) : [],
    genres: Array.isArray(game.genres) ? game.genres.map(item => item.name).filter(name => typeof name === "string").slice(0, 4) : [],
  }));
  const cacheControl = "public, s-maxage=300, stale-while-revalidate=600";
  return sendJson(response, 200, {
    count: Number.isInteger(upstreamData.count) ? upstreamData.count : games.length,
    results: games,
  }, cacheControl);
}
