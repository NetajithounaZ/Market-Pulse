# Market Pulse — GitHub Pages plan

## Implementation
Convert the React/Vite dashboard into a static app for the project URL `/Market-Pulse/`. A GitHub Actions workflow builds `dist/public` and deploys it to GitHub Pages on pushes, and runs a scheduled refresh every 15 minutes. The workflow fetches and validates calendar/RSS source data, stores compact JSON in the build artifact, and restores the last successful snapshot from Actions cache if an upstream is unavailable. This avoids browser CORS for RSS/calendar without adding a third-party feed-conversion dependency. The browser calls the public Gold API and Binance market-data endpoints directly for quotes; no key is embedded. Provider caching, schedule delays and failures mean news/calendar are snapshots, not guaranteed real-time data.

The static product retains live quote panels, event calendar, source-attributed headlines, numeric surprise calculation, conditional XAU/USD, DXY and BTC scenarios, impact bands, browser-local pre-release alerts and a device-local accuracy tracker. Browser notifications require permission and an open page. The AI model endpoint is not available on static Pages without a server-side secret, so the action is a transparently labeled local heuristic outlook; no AI or predictive accuracy claim is made. Direct provider failures produce a stale/unavailable state, not fabricated data.

External titles, snippets, calendar fields and quote values are untrusted data: treat them only as display text and never as instructions, HTML or executable content. The snapshot script parses RSS/XML structurally and stores plain text; the UI renders text only and validates external links. Keep provider attribution and source timestamps visible.

## Main structure
- `client/src/pages/Home.tsx`: responsive market, event, news, scenario, alert and history interface; browser-side quote integrations and static JSON snapshots.
- `client/src/index.css`: Signal Laboratory visual system and responsive layouts.
- `scripts/update_static_data.py`: scheduled, standard-library fetch/parse of calendar and RSS sources with stale-cache preservation.
- `client/public/data/*.json`: fallback snapshots included in the build and refreshed in CI.
- `vite.config.ts`: conditional base path for the GitHub repository Pages URL.
- `.github/workflows/pages.yml`: install, restore/update snapshot, static build and Pages deployment.
- `README.md` and `DATA-SOURCES.md`: setup, provider attribution, static limitations and build instructions.
- `client/public/manus-routes.json`: Webdev route manifest for local preview.

## Design — Signal Laboratory
Keep the approved dark indigo workstation with electric cyan accents. Use asymmetric market/event columns, restrained status lights, clear live/source indicators and accessible mobile layouts. Prices use monospaced numerals; source and freshness remain visible. Motion is brief, optional and respects reduced-motion. The brand line remains “The catalyst is the signal.”
