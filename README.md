# Gamemeter

A premium dark-first gaming discovery interface delivered as a single static HTML file.

## Build

```sh
npm run build
```

The build creates `dist/index.html`. No API key, server, database, or deploy command is required.

## Deploy to Vercel

1. In Vercel, choose **Add New → Project** and import `drascoer711/website`.
2. Keep the root directory at `./` (the repository root).
3. Use the **Other** framework preset. `vercel.json` configures the build command (`npm run build`), output directory (`dist`), and security headers.
4. Deploy. No environment variables or API keys are needed for this static version.

The deployment is static: Vercel serves `dist/index.html`; it does not run an API or server. This preview does not contact a game provider or display invented games, ratings, or reviews.
