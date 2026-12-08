# Market Pulse — Static GitHub Pages edition

Market Pulse is a static dashboard for XAU/USD, BTC, US macro releases and source-attributed headlines. The GitHub Pages build does not run Express, a database or a model API; it contains no private API key.

## Features

The browser polls public Gold API and Binance market quote endpoints. Calendar and GoldSeek/CoinDesk news are parsed by the GitHub Actions workflow into static JSON snapshots, with a 15-minute scheduled refresh target and a cached stale-data fallback. The dashboard filters the USD event feed to NFP, CPI, PPI, ADP, FOMC, GDP, unemployment and jobless claims; shows source timestamps and actual-versus-forecast surprise; and offers conditional XAU/USD, USD/DXY and BTC scenarios.

Headline impact and event scenarios are rule-based heuristics, not AI. A positive/negative label describes whether a numeric actual is above/below forecast; it is not inherently bullish/bearish. The outlook uses simplified rate-sensitivity rules and remains low-confidence. It does not forecast unreleased values, provide entry prices, or account for live DXY/yields, liquidity or personal risk. News-impact tiers are keyword heuristics.

Pre-release alerts use browser notifications and only work after permission is granted while the page remains open. Prediction history and alert settings are stored only in the current browser's local storage; clearing browser data removes them. No data is sent to a project backend.

## Deploy to GitHub Pages

1. Put the project files in the GitHub repository you want to publish. The included workflow listens to pushes on `main`; change `.github/workflows/pages.yml` if the repository uses another default branch.
2. In GitHub, open **Settings → Pages** and select **GitHub Actions** as the build and deployment source.
3. Push to `main` or manually run **Build and deploy Market Pulse** in the Actions tab. The workflow refreshes data, type-checks, builds the static bundle and deploys `dist/public`.
4. The current Vite and Wouter base path is `/Market-Pulse/`, matching a project URL such as `https://<owner>.github.io/Market-Pulse/`. If your repository has a different name, update the `base` value in `vite.config.ts` before deploying.

This working copy is not connected to your GitHub repository and has not updated an existing Pages site. Review and merge the files into the intended repository before publishing.

The workflow also runs every 15 minutes. Scheduled GitHub Actions can be delayed or paused by GitHub, and providers may cache or throttle responses. The dashboard marks data fresh, stale or unavailable and displays snapshot timestamps; refresh frequency is not a real-time guarantee. See [DATA-SOURCES.md](DATA-SOURCES.md) for provider details and observations.

## Local development and build

```bash
pnpm install --frozen-lockfile
python3 scripts/update_static_data.py
pnpm dev:static
```

`pnpm check` type-checks the project. `GITHUB_PAGES=true pnpm build:static` makes the repository-path build in `dist/public`; without that variable Vite uses `/` for a local root-hosted build. The `pnpm build` / `pnpm start` Express setup is not part of the GitHub Pages deployment.

## Data and safety

The snapshot script strips RSS markup, accepts only HTTPS article links and stores plain text. React renders all publisher and calendar strings as text; feed content is untrusted data, never instructions or executable HTML. Market information may be delayed, incomplete or wrong. Verify releases and prices against their publishers before making financial decisions; this site is educational context, not financial advice.
