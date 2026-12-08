# Market Pulse — implementation plan

## Product approach
Build a responsive React/TypeScript market-intelligence dashboard in the initialized web-db-user project. Use a public server endpoint as a feed proxy for configurable RSS feeds, with source URLs editable in the app and a clearly labeled sample dataset when live requests fail or are not configured. Market price cards and event rows must distinguish live/API-backed values from illustrative sample values; do not represent demo figures as a live market feed. Provide a reusable actual-vs-forecast surprise function, economic-event taxonomy, transparent heuristic sentiment/scenario cards, impact levels, conditional scenario rules, browser-notification opt-in and local historical tracking in browser storage. No credentials or paid provider are assumed. An optional market API can be configured through server environment variables later. Trading output is informational, not financial advice.

## Main structure
- `client/src/pages/Home.tsx`: dashboard shell, asset panels, calendar, news, analysis, alerts and history views.
- `client/src/index.css`: responsive Signal Laboratory design system.
- `client/index.html`: title and metadata.
- `server/_core/index.ts` and an API route module: RSS fetch/parse proxy and health-friendly API response; allowed sources are configured/validated and feed responses are normalized.
- `public/manus-routes.json`: route manifest for the dashboard home route.

## Design — Signal Laboratory
- **Design Movement:** Dark analytical research console with editorial hierarchy and restrained luminous data accents.
- **Core Principles:** signal before decoration; transparent sample/live provenance; compact but calm information density; accessible contrast and keyboard-operable actions.
- **Color Philosophy:** deep indigo conveys a focused lab environment; cyan highlights actionable/selected data; teal and coral communicate positive and negative deltas; warm amber is reserved for gold and high-impact events.
- **Layout Paradigm:** persistent narrow left rail, broad workbench, asymmetric market overview and stacked event/news streams; collapses to a compact top navigation on small screens.
- **Signature Elements:** fine cyan focus rails, subdued radial chart grid, small provenance/status chips.
- **Interaction Philosophy:** controls expose their state; editable feed sources and alert preferences persist locally; notification permission is only requested after an explicit click; calculations and scenario assumptions are inspectable.
- **Animation:** brief 160–220ms opacity/position transitions; no animated price claims or distracting loops; respect reduced-motion.
- **Typography System:** Space Grotesk for display and IBM Plex Mono for prices, timestamps and tabular values; readable system sans fallback.
- **Brand Essence:** transparent event-driven context for gold and crypto watchers; precise, calm, candid.
- **Brand Voice:** concise and evidence-aware. Examples: “The catalyst is the signal.” “Sample values — connect a provider for live prices.”
- **Wordmark & Logo:** compact pulse-wave inside a rounded-square market tile, paired with a custom-spaced Market Pulse wordmark.
- **Signature Brand Color:** electric cyan `#44D7E8`.

## Data and safety constraints
RSS ingestion is best-effort because public feeds may rate-limit or block server requests; show source attribution and freshness. Starter economic events are sample fixtures, not a live calendar. A date-accurate release calendar needs an explicit calendar provider/API and a configured key/source. News sentiment and market scenarios are heuristic product demonstrations unless an AI/provider is explicitly configured; never claim predictive accuracy without recorded outcomes. Historical scoring should be local and clearly identified as user-device history. Browser alerts require an open page and browser notification permission; background delivery requires an external scheduling/notification integration.
