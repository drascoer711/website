import { fetchRawg, jsonResponse } from "../../_lib/rawg.js";

export async function onRequest({ request, params, env, waitUntil }) {
  if (request.method !== "GET") {
    return jsonResponse({ error: "Method not allowed." }, 405, { Allow: "GET" });
  }

  const id = typeof params.id === "string" ? params.id : "";
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(id)) {
    return jsonResponse({ error: "Invalid game identifier." }, 400);
  }
  return fetchRawg(`/games/${encodeURIComponent(id)}`, {}, env, { waitUntil });
}
