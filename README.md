# Arcade Atlas

Arcade Atlas is a dark, responsive game-discovery site. The current release replaces the old Discord telemetry template with a working discovery experience, a server-side RAWG data proxy, and an initial Supabase schema for future community features.

## Deploy to Cloudflare Pages

1. In Cloudflare, open **Workers & Pages → Create application → Pages → Connect to Git**.
2. Select `drascoer711/website` and authorize Cloudflare to access the repository.
3. Use the `main` branch, leave the build command empty, and set the build output directory to `.`. `wrangler.toml` contains the Pages project defaults.
4. In the Pages project, open **Settings → Variables and Secrets**. Add `RAWG_API_KEY` as an encrypted secret for Production (and Preview if desired).
5. Deploy or redeploy. Cloudflare will publish the site and its `/api/games` Functions together.

The API key is read only by Cloudflare Functions and never embedded in the page. Get one at [rawg.io/apidocs](https://rawg.io/apidocs). Until the secret is configured, discovery shows a setup message rather than fabricated game data.

For local Python development, run `RAWG_API_KEY=your_rawg_api_key python main.py`. Cloudflare Pages deployment itself uses the Pages Functions under `functions/`. The provider proxy validates requests and uses Cloudflare's edge cache for game metadata.

The app only displays game metadata and artwork returned by RAWG. Audience scores in the interface are identified as RAWG scores and are **not** Arcade Atlas community ratings. Review verified API terms, attribution requirements, and quota limits before production use.

## Deploy on Vercel (optional)

The repository retains `vercel.json` and `main.py` for Vercel deployments. Configure `RAWG_API_KEY` as a server-side environment variable there. The primary deployment instructions above target Cloudflare Pages.

## Supabase foundation

The initial migration is `supabase/migrations/202612190001_initial_platform.sql`. It defines profiles, game/provider identifiers, platforms, half-point ratings, spoiler-marked reviews, review votes, private/public library entries, reports, moderation actions and an admin audit log, with row-level policies and indexes.

To apply it, configure the Supabase CLI for your project and run `supabase db push`. Supabase Auth configuration, email delivery, storage policies, API integration, and the application screens for authenticated actions still need to be configured and implemented before those tables become user-facing features.

The migration assigns the `owner` role server-side only when the authenticated Supabase identity has a confirmed email matching `goatchand2@gmail.com`. Ordinary clients cannot write the role table, and the owner-role RPC cannot modify or downgrade an existing owner. Do not expose a Supabase service-role key in the browser.

## Current scope

Live game search, category browsing, platform filters, pagination, game-detail views, provider-sourced artwork, and a device-local shortlist are functional. The shortlist is stored only in the current browser and is not an account library.

Sign-in, reviews, community ratings, social features, moderation screens, and the admin console are not wired up yet. They require configured Supabase Auth/database services and additional server-side workflows. The site does not simulate those features or present external provider ratings as community votes.

Run the backend tests with:

```sh
python -m unittest discover -s tests -v
```

Run Cloudflare Functions tests with:

```sh
npm run test:cloudflare
```
