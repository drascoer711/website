const RAWG_API = "https://api.rawg.io/api";
const RAWG_CACHE = "https://arcade-atlas-cache.invalid";
const CACHE_SECONDS = 300;
const MAX_RESPONSE_BYTES = 2_000_000;

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'",
};

export function jsonResponse(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status === 200 ? `public, max-age=${CACHE_SECONDS}` : "no-store",
      ...SECURITY_HEADERS,
      ...headers,
    },
  });
}

export function validateQuery(url) {
  if (url.search.length > 2048) {
    return { error: jsonResponse({ error: "Query string is too long." }, 400) };
  }

  const allowed = new Set(["category", "page", "search", "platform"]);
  for (const key of url.searchParams.keys()) {
    if (!allowed.has(key)) {
      return { error: jsonResponse({ error: "Unknown query parameter." }, 400) };
    }
    if (url.searchParams.getAll(key).length > 1) {
      return { error: jsonResponse({ error: `Only one ${key} value is allowed.` }, 400) };
    }
  }

  const term = (url.searchParams.get("search") || "").trim();
  if (term.length > 100) {
    return { error: jsonResponse({ error: "Search must be 100 characters or fewer." }, 400) };
  }

  const rawPage = url.searchParams.get("page") || "1";
  if (!/^\d{1,3}$/.test(rawPage)) {
    return { error: jsonResponse({ error: "Page must be a positive integer." }, 400) };
  }
  const page = Number(rawPage);
  if (page < 1 || page > 500) {
    return { error: jsonResponse({ error: "Page must be between 1 and 500." }, 400) };
  }

  const category = url.searchParams.get("category") || "popular";
  const orderings = {
    popular: "-added",
    top: "-rating",
    recent: "-released",
    upcoming: "released",
  };
  if (!Object.hasOwn(orderings, category)) {
    return { error: jsonResponse({ error: "Unknown game category." }, 400) };
  }

  const platform = url.searchParams.get("platform") || "";
  if (platform && !/^\d{1,4}(,\d{1,4})*$/.test(platform)) {
    return { error: jsonResponse({ error: "Invalid platform filter." }, 400) };
  }

  return { term, page, category, platform, ordering: orderings[category] };
}

export async function fetchRawg(path, params, env, context) {
  const apiKey = typeof env.RAWG_API_KEY === "string" ? env.RAWG_API_KEY.trim() : "";
  if (!apiKey) {
    return jsonResponse({
      error: "Game search is not configured yet.",
      code: "provider_not_configured",
      setup: "Set RAWG_API_KEY in the Cloudflare Worker environment variables.",
    }, 503);
  }

  const apiUrl = new URL(`${RAWG_API}${path}`);
  const cacheUrl = new URL(path, RAWG_CACHE);
  for (const [key, value] of Object.entries(params)) {
    apiUrl.searchParams.set(key, value);
    cacheUrl.searchParams.set(key, value);
  }

  const cache = caches.default;
  const cacheRequest = new Request(cacheUrl, { method: "GET" });
  const cached = await cache.match(cacheRequest);
  if (cached) {
    return new Response(cached.body, {
      status: cached.status,
      headers: { ...Object.fromEntries(cached.headers), ...SECURITY_HEADERS },
    });
  }

  apiUrl.searchParams.set("key", apiKey);
  let upstream;
  try {
    upstream = await fetch(apiUrl, {
      headers: { "User-Agent": "ArcadeAtlas/1.0", Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return jsonResponse({ error: "The game provider is temporarily unavailable." }, 502);
  }

  if (upstream.status === 404) {
    return jsonResponse({ error: "Game not found." }, 404);
  }
  if (upstream.status === 429) {
    return jsonResponse({ error: "The game provider is rate limiting requests. Please try again shortly." }, 503);
  }
  if (!upstream.ok) {
    return jsonResponse({ error: "The game provider could not complete this request." }, 502);
  }

  let body;
  try {
    body = await upstream.text();
    if (new TextEncoder().encode(body).byteLength > MAX_RESPONSE_BYTES) {
      return jsonResponse({ error: "The game provider returned an oversized response." }, 502);
    }
    JSON.parse(body);
  } catch {
    return jsonResponse({ error: "The game provider returned an invalid response." }, 502);
  }

  const response = jsonResponse(JSON.parse(body));
  const cacheResponse = new Response(response.clone().body, {
    status: response.status,
    headers: response.headers,
  });
  context.waitUntil(cache.put(cacheRequest, cacheResponse));
  return response;
}
