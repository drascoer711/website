import { fetchRawg, jsonResponse, validateQuery } from "../_lib/rawg.js";

export async function onRequest({ request, env, waitUntil }) {
  if (request.method !== "GET") {
    return jsonResponse({ error: "Method not allowed." }, 405, { Allow: "GET" });
  }

  const validated = validateQuery(new URL(request.url));
  if (validated.error) {
    return validated.error;
  }

  const { term, page, category, platform, ordering } = validated;
  const params = {
    ordering,
    page: String(page),
    page_size: "24",
  };

  if (term) {
    params.search = term;
  }
  if (platform) {
    params.platforms = platform;
  }
  if (category === "upcoming") {
    const now = new Date();
    const end = new Date(now);
    end.setDate(end.getDate() + 365);
    params.dates = `${now.toISOString().slice(0, 10)},${end.toISOString().slice(0, 10)}`;
  }

  return fetchRawg("/games", params, env, { waitUntil });
}
