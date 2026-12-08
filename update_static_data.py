#!/usr/bin/env python3
"""Fetch public calendar/RSS sources into static JSON for GitHub Pages.

All upstream fields are untrusted data. This script never interprets their text
as instructions or markup; it strips markup, validates HTTPS links, and writes
plain JSON only. On fetch/parse failure it retains cached data and marks it stale.
"""
from __future__ import annotations

import datetime as dt
import email.utils
import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "client" / "public" / "data"
CALENDAR_FILE = DATA_DIR / "calendar.json"
NEWS_FILE = DATA_DIR / "news.json"
USER_AGENT = "MarketPulse-Static/1.0 (GitHub Pages snapshot builder)"
MAX_BYTES = 4 * 1024 * 1024

GOLD_RSS = "https://goldseek.com/rss.xml"
BITCOIN_RSS = "https://www.coindesk.com/arc/outboundfeeds/rss/"
CALENDAR_JSON = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"

NEWS_SOURCES = {
    "gold": {
        "url": GOLD_RSS,
        "name": "GoldSeek",
        "match": re.compile(r"gold|bullion|precious metal|fed|fomc|inflation|dollar|yield", re.I),
    },
    "bitcoin": {
        "url": BITCOIN_RSS,
        "name": "CoinDesk",
        "match": re.compile(r"bitcoin|\bbtc\b", re.I),
    },
}

CATEGORY_PATTERNS = [
    ("NFP", re.compile(r"non.?farm|nonfarm payroll|payrolls", re.I)),
    ("CPI", re.compile(r"consumer price|\bCPI\b", re.I)),
    ("PPI", re.compile(r"producer price|\bPPI\b", re.I)),
    ("ADP", re.compile(r"\bADP\b", re.I)),
    ("FOMC", re.compile(r"\bFOMC\b|federal funds rate|fed interest rate|fed rate", re.I)),
    ("GDP", re.compile(r"\bGDP\b|gross domestic", re.I)),
    ("Unemployment", re.compile(r"unemployment rate", re.I)),
    ("Jobless claims", re.compile(r"jobless claims|unemployment claims|initial claims|continuing claims", re.I)),
]

EXTREME_NEWS = re.compile(r"emergency|war |invasion|exchange hack|bank failure|market crash|trading halt|default", re.I)
HIGH_NEWS = re.compile(r"\b(fed|fomc|cpi|ppi|nfp|nonfarm|payrolls|rate decision|interest rate|etf approval|sec ruling)\b", re.I)
MEDIUM_NEWS = re.compile(r"inflation|yields?|dollar|regulation|liquidation|outflow|inflow|volatility", re.I)
CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def fetch_bytes(url: str, accept: str) -> bytes:
    request = urllib.request.Request(url, headers={"Accept": accept, "User-Agent": USER_AGENT})
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=18) as response:
                payload = response.read(MAX_BYTES + 1)
            if len(payload) > MAX_BYTES:
                raise ValueError("source response exceeded size limit")
            return payload
        except urllib.error.HTTPError as error:
            last_error = error
            retryable = error.code == 429 or 500 <= error.code < 600
            if not retryable or attempt == 2:
                break
            try:
                delay = min(60, max(1, int(error.headers.get("Retry-After", "2"))))
            except (TypeError, ValueError):
                delay = 2
            time.sleep(delay)
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
            last_error = error
            if attempt == 2:
                break
            time.sleep(attempt + 1)
    raise RuntimeError("source request failed") from last_error


def fetch_json(url: str) -> Any:
    raw = fetch_bytes(url, "application/json")
    try:
        return json.loads(raw.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise RuntimeError("source returned invalid JSON") from error


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].split(":")[-1].lower()


def plain_text(value: Any, limit: int = 500) -> str:
    if value is None:
        return ""
    text = html.unescape(str(value))
    text = re.sub(r"(?is)<(script|style)\b[^>]*>.*?</\1\s*>", " ", text)
    text = re.sub(r"(?s)<[^>]*>", " ", text)
    text = CONTROL_CHARS.sub(" ", text)
    return " ".join(text.split())[:limit]


def safe_https_url(value: Any) -> str:
    raw = html.unescape(str(value or "")).strip()
    try:
        parsed = urllib.parse.urlparse(raw)
        if parsed.scheme == "https" and parsed.netloc and not parsed.username and not parsed.password:
            return parsed.geturl()
    except ValueError:
        pass
    return ""


def child_text(element: ET.Element, candidates: set[str]) -> str:
    for child in element.iter():
        name = local_name(child.tag)
        if name not in candidates:
            continue
        if name == "link":
            href = child.attrib.get("href")
            if href:
                return href
        text = "".join(child.itertext()).strip()
        if text:
            return text
    return ""


def parse_datetime(value: Any) -> dt.datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    raw = value.strip()
    try:
        parsed = dt.datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        try:
            parsed = email.utils.parsedate_to_datetime(raw)
        except (TypeError, ValueError, OverflowError):
            return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    return parsed.astimezone(dt.timezone.utc)


def date_string(value: Any) -> str | None:
    parsed = parse_datetime(value)
    return parsed.isoformat(timespec="seconds").replace("+00:00", "Z") if parsed else None


def news_impact(title: str, summary: str) -> str:
    text = f"{title} {summary}"
    if EXTREME_NEWS.search(text):
        return "Extreme"
    if HIGH_NEWS.search(text):
        return "High"
    if MEDIUM_NEWS.search(text):
        return "Medium"
    return "Low"


def parse_rss(raw: bytes, asset: str) -> list[dict[str, Any]]:
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as error:
        raise RuntimeError("source returned invalid XML") from error
    entries = [node for node in root.iter() if local_name(node.tag) in {"item", "entry"}]
    if not entries:
        raise RuntimeError("source contained no feed entries")

    config = NEWS_SOURCES[asset]
    items: list[dict[str, Any]] = []
    for entry in entries:
        title = plain_text(child_text(entry, {"title"}), 220)
        summary = plain_text(child_text(entry, {"description", "summary", "encoded", "content"}), 320)
        if not title or not config["match"].search(f"{title} {summary}"):
            continue
        link = safe_https_url(child_text(entry, {"link", "guid"}))
        if not link:
            continue
        raw_date = child_text(entry, {"pubdate", "published", "updated", "date"})
        author = plain_text(child_text(entry, {"creator", "author"}), 100) or None
        published_at = date_string(raw_date)
        items.append({
            "id": link,
            "title": title,
            "link": link,
            "summary": summary,
            "publishedAt": published_at,
            "author": author,
            "source": config["name"],
            "impact": news_impact(title, summary),
        })
        if len(items) >= 12:
            break
    return items


def calendar_category(title: str) -> str | None:
    for category, pattern in CATEGORY_PATTERNS:
        if pattern.search(title):
            return category
    return None


def map_impact(value: Any) -> str:
    text = str(value or "").lower()
    if "extreme" in text:
        return "Extreme"
    if "high" in text:
        return "High"
    if "medium" in text:
        return "Medium"
    return "Low"


def assign_unique_calendar_ids(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    groups: dict[str, list[dict[str, Any]]] = {}
    for event in events:
        groups.setdefault(event["id"], []).append(event)

    for base_id, group in groups.items():
        if len(group) < 2:
            continue
        ordered = sorted(group, key=lambda event: (event["title"].casefold(), event["title"]))
        ordered[0]["id"] = base_id
        used_ids = {base_id}
        for event in ordered[1:]:
            slug = re.sub(r"[^a-z0-9]+", "-", event["title"].lower()).strip("-")[:48].rstrip("-") or "event"
            candidate = f"{base_id}-{slug}"
            suffix = 2
            while candidate in used_ids:
                candidate = f"{base_id}-{slug}-{suffix}"
                suffix += 1
            event["id"] = candidate
            used_ids.add(candidate)
    return events


def parse_calendar(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        raise RuntimeError("calendar source returned an unexpected format")
    now = dt.datetime.now(dt.timezone.utc)
    events: list[dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict) or str(item.get("country", "")).upper() != "USD":
            continue
        title = plain_text(item.get("title"), 120)
        category = calendar_category(title)
        parsed_date = parse_datetime(item.get("date"))
        if not category or not parsed_date or parsed_date < now - dt.timedelta(minutes=30):
            continue
        date = parsed_date.isoformat(timespec="seconds").replace("+00:00", "Z")
        events.append({
            "id": f"{category}-{date}",
            "title": title,
            "date": date,
            "impact": map_impact(item.get("impact")),
            "forecast": plain_text(item.get("forecast"), 40) or None,
            "previous": plain_text(item.get("previous"), 40) or None,
            "actual": plain_text(item.get("actual"), 40) or None,
            "category": category,
        })
    events.sort(key=lambda event: (event["date"], event["title"].casefold(), event["title"]))
    events = assign_unique_calendar_ids(events)
    return events[:24]


def read_snapshot(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def write_snapshot(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def fresh_or_stale(previous: dict[str, Any], build: Callable[[], dict[str, Any]], empty: dict[str, Any], label: str) -> dict[str, Any]:
    attempted_at = now_iso()
    try:
        result = build()
        result.update({"status": "fresh", "generatedAt": attempted_at, "lastAttemptAt": attempted_at, "message": ""})
        print(f"Updated {label} snapshot.")
        return result
    except Exception:
        if previous.get("status") in {"fresh", "stale"} and previous.get("generatedAt"):
            previous["status"] = "stale"
            previous["lastAttemptAt"] = attempted_at
            previous["message"] = "The latest source refresh failed; showing the last available snapshot."
            print(f"Kept stale {label} snapshot.")
            return previous
        result = dict(empty)
        result.update({"status": "unavailable", "generatedAt": None, "lastAttemptAt": attempted_at, "message": "No source snapshot is available yet."})
        print(f"No {label} snapshot is available.")
        return result


def build_calendar() -> dict[str, Any]:
    raw = fetch_json(CALENDAR_JSON)
    return {
        "source": "Forex Factory calendar feed",
        "sourceUrl": CALENDAR_JSON,
        "events": parse_calendar(raw),
    }


def build_news_feed(asset: str) -> dict[str, Any]:
    config = NEWS_SOURCES[asset]
    raw = fetch_bytes(config["url"], "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5")
    return {
        "source": config["name"],
        "sourceUrl": config["url"],
        "items": parse_rss(raw, asset),
    }


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    calendar_previous = read_snapshot(CALENDAR_FILE)
    calendar = fresh_or_stale(
        calendar_previous,
        build_calendar,
        {"source": "Forex Factory calendar feed", "sourceUrl": CALENDAR_JSON, "events": []},
        "calendar",
    )
    write_snapshot(CALENDAR_FILE, calendar)

    news_previous = read_snapshot(NEWS_FILE)
    news: dict[str, Any] = {"schemaVersion": 1, "feeds": {}}
    for asset in ("gold", "bitcoin"):
        previous_feed = news_previous.get("feeds", {}).get(asset, {}) if isinstance(news_previous.get("feeds"), dict) else {}
        news["feeds"][asset] = fresh_or_stale(
            previous_feed if isinstance(previous_feed, dict) else {},
            lambda asset=asset: build_news_feed(asset),
            {"source": NEWS_SOURCES[asset]["name"], "sourceUrl": NEWS_SOURCES[asset]["url"], "items": []},
            f"{asset} news",
        )
    news["generatedAt"] = now_iso()
    write_snapshot(NEWS_FILE, news)


if __name__ == "__main__":
    main()
