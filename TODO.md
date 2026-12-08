# TODO

Implementation status: all listed outcomes are implemented in the static project; actual publication to the user's GitHub repository has not been performed.

- [x] **Economic calendar:** Show US NFP, CPI, PPI, ADP, FOMC, GDP, unemployment and jobless claims from the weekly calendar feed; include release times, impact, forecast and actual when supplied. GitHub Actions refreshes the static snapshot on a 15-minute schedule. If the provider is unavailable, show the age/status of the last cached snapshot or an unavailable state; do not fabricate events.
- [x] **Gold and BTC news:** Show attributed GoldSeek and CoinDesk RSS items in static JSON snapshots refreshed by GitHub Actions; display source and publication/snapshot freshness, preserve the last successful snapshot if a provider fails, and do not invent headlines.
- [x] **AI prediction limitation:** GitHub Pages cannot securely call a model API without a server. Replace the model call with a clearly labeled local heuristic outlook; do not call it AI or claim validated accuracy.
- [x] **Actual vs forecast:** Calculate numeric actual-minus-forecast surprise and percentage where valid; explain missing or nonnumeric values and distinguish raw data direction from market reaction.
- [x] **Gold, DXY and Bitcoin scenarios:** Provide conditional bullish/bearish XAU/USD setups, USD-strength/weakness context, possible BTC reactions, confirmation/invalidation and risk warnings. No guaranteed or personalized trading signals.
- [x] **Impact scoring:** Distinguish Low, Medium, High and Extreme event/news impact.
- [x] **Automatic alerts:** Offer pre-release browser notifications for important releases, allow lead-time selection, ask for permission only on opt-in, and state that the page must remain open.
- [x] **Historical accuracy tracker:** Compare saved local predictions with actual releases when the feed supplies a usable actual; also allow manual outcome logging. Show hit rate only for resolved records and preserve data in browser local storage.
- [x] **GitHub Pages deployment:** Set the `/Market-Pulse/` asset base, add GitHub Actions Pages deployment and 15-minute static-data refresh workflows, and document setup and provider constraints.
- [x] **Safe handling:** Treat all third-party feed text/fields as untrusted data; parse as data, render text only, and validate link protocols.
