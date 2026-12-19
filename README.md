# Gamemeter

A responsive game discovery interface served by Vercel, with serverless API routes for real game search.

## Build

```sh
npm run build
```

The build creates `dist/index.html`. No build-time dependencies or build-time secrets are required.

## Deploy to Vercel

1. In Vercel, choose **Add New → Project** and import `drascoer711/website`.
2. Keep the root directory at `./` (the repository root).
3. Use the **Other** framework preset. `vercel.json` configures the build command (`npm run build`), output directory (`dist`), and security headers.
4. Deploy. Add `RAWG_API_KEY` in Vercel to enable live catalog search and artwork.

The site is hosted on Vercel, with serverless API routes under `api/`. Add these under **Project → Settings → Environment Variables**, select Production (and Preview if desired), then redeploy:

| Variable | Value | Use |
| --- | --- | --- |
| `RAWG_API_KEY` | Your RAWG API key | **Secret.** Used only by `/api/games` on the server to retrieve real game titles and artwork. |
| `SUPABASE_URL` | Supabase project URL, e.g. `https://your-project.supabase.co` | Public project identifier returned by `/api/config`. |
| `SUPABASE_PUBLISHABLE_KEY` | The **Publishable key** shown in Supabase Connect | Public client key returned by `/api/config`; protect data with Supabase RLS. |

Never add `SUPABASE_SECRET_KEY` (or a legacy service-role key) to client code or expose it through `/api/config`. `/api/config` intentionally returns only the Supabase URL and Publishable key so the future browser sign-in client can use them; no sign-in or community-rating interface is implemented yet. `/api/games` uses `RAWG_API_KEY` server-side for real game searches and artwork. If no RAWG key is configured, the site shows a clear setup message instead of fake results.

Run tests with `npm test`.
