import { onRequest as gamesHandler } from "./functions/api/games.js";
import { onRequest as gameHandler } from "./functions/api/games/[id].js";
import { jsonResponse } from "./functions/_lib/rawg.js";

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.pathname === "/api/games") {
      return gamesHandler({
        request,
        env,
        waitUntil: (promise) => context.waitUntil(promise),
      });
    }

    const detailMatch = url.pathname.match(/^\/api\/games\/([^/]+)$/);
    if (detailMatch) {
      let id;
      try {
        id = decodeURIComponent(detailMatch[1]);
      } catch {
        return jsonResponse({ error: "Invalid game identifier." }, 400);
      }
      return gameHandler({
        request,
        params: { id },
        env,
        waitUntil: (promise) => context.waitUntil(promise),
      });
    }

    if (url.pathname.startsWith("/api/")) {
      return jsonResponse({ error: "Not found." }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
