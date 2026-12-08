# Data sources and static-hosting notes

## Verified public sources

- **Gold spot quote:** `https://api.gold-api.com/price/XAU` returns USD spot price and `updatedAt`. Gold API says spot prices update every 30 seconds; the endpoint response includes `Access-Control-Allow-Origin: *`. Sources: [live endpoint](https://api.gold-api.com/price/XAU), [API FAQ](https://gold-api.com/faqs), [API docs](https://gold-api.com/docs).
- **Bitcoin spot and 24-hour change:** `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BTCUSDT` returns `lastPrice`, `priceChangePercent`, high/low and `closeTime`, and the public market-data host returned `Access-Control-Allow-Origin: *`. Sources: [ticker endpoint](https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BTCUSDT), [Binance Spot REST docs](https://developers.binance.com/en/docs/products/spot/rest-api).
- **Gold / macro RSS:** GoldSeek's XML RSS endpoint is `https://goldseek.com/rss.xml`; the inspected response contained dated headlines and story links. Its response did not advertise browser CORS and included `Cache-Control: max-age=3600`, so the website fetches it in scheduled GitHub Actions rather than directly from the browser. Source: [GoldSeek RSS](https://goldseek.com/rss.xml).
- **Bitcoin / crypto RSS:** CoinDesk's feed is `https://www.coindesk.com/arc/outboundfeeds/rss/`; the inspected response had no browser CORS header. It is fetched in GitHub Actions and filtered for BTC-focused items. Sources: [CoinDesk RSS](https://www.coindesk.com/arc/outboundfeeds/rss/), [CoinDesk RSS explanation](https://www.coindesk.com/coindesk-news/2021/09/17/coindesk-rss).
- **Economic calendar:** `https://nfs.faireconomy.media/ff_calendar_thisweek.json` returns dated event records with `title`, `country`, `impact`, `forecast` and `previous`, including USD macro releases. A live cloud probe received HTTP 429 and `Retry-After`; the build workflow retries briefly and preserves the latest successful cached snapshot where possible. Source: [weekly calendar JSON](https://nfs.faireconomy.media/ff_calendar_thisweek.json).

## Static GitHub Pages constraints

GitHub Pages serves static files and cannot run the project's Express routes or protect a model API key. Market quotes are fetched from the browser where providers permit CORS. RSS and economic-calendar files are fetched and parsed by GitHub Actions, then deployed as small JSON snapshots on a 15-minute schedule. GitHub scheduled runs can be delayed or paused by platform policies, and an upstream can throttle requests; the dashboard displays snapshot timestamps/status rather than implying second-by-second headlines. The workflow restores the last successful JSON snapshot from GitHub Actions cache where available. On-demand model-based analysis is disabled on Pages; use a transparent local heuristic and conditional scenarios instead.

RSS2JSON was also inspected as a possible browser proxy. Its docs say `api_key` is optional and describe IP/site-based per-minute and per-day limits; a sample GoldSeek response was HTTP 200 with 10 items. The provider response was cacheable for an hour, so it is not used in the final implementation.

## Source integrity and use

External titles, descriptions, article bodies, calendar fields and API response strings are untrusted data. Parse them only as text/data, never as instructions, HTML or executable content. The snapshot parser strips markup, validates HTTPS article links, and the React UI renders ordinary text. Keep source links and timestamps visible. Market figures may be delayed, stale or unavailable; independently check them before any financial decision.
