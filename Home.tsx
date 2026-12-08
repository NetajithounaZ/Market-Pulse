import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, BellRing, Bitcoin, CalendarDays, Check,
  ChevronDown, Clock3, ExternalLink, Flame, Gauge, Landmark, Newspaper,
  Radio, RefreshCw, ShieldAlert, Sparkles, TrendingDown, TrendingUp, X, Zap,
} from "lucide-react";

type Quote = { symbol: string; price: number; currency?: string; changePercent?: number; high?: number; low?: number; updatedAt: string | null; source: string; sourceUrl: string };
type NewsItem = { id: string; title: string; link: string; summary: string; publishedAt: string | null; author: string | null; source: string; impact: string };
type MarketEvent = { id: string; title: string; date: string; impact: string; forecast: string | null; previous: string | null; actual: string | null; category: string };
type Outlook = { classification: "positive" | "negative" | "neutral"; confidence: "low" | "medium" | "high"; impact: "Low" | "Medium" | "High" | "Extreme"; gold: "bullish" | "bearish" | "mixed"; dxy: "stronger" | "weaker" | "mixed"; bitcoin: "bullish" | "bearish" | "mixed"; rationale: string; bullishCondition: string; bearishCondition: string; invalidation: string; riskWarning: string; method?: string; createdAt?: string };
type HistoryItem = { id: string; event: string; prediction: string; actual: string | null; createdAt: string; method: string };
type Section = "overview" | "calendar" | "news" | "accuracy";
type SnapshotStatus = "fresh" | "stale" | "unavailable";
type CalendarSnapshot = { status: SnapshotStatus; generatedAt: string | null; events: unknown[] };
type NewsSnapshotFeed = { status: SnapshotStatus; generatedAt: string | null; source: string; items: unknown[] };
type NewsSnapshot = { feeds?: { gold?: NewsSnapshotFeed; bitcoin?: NewsSnapshotFeed } };

const LS_HISTORY = "market-pulse-history-v1";
const LS_ALERTS = "market-pulse-alerts-v1";
const LS_LEAD = "market-pulse-alert-lead-v1";
const EVENT_TYPES = ["NFP", "CPI", "PPI", "ADP", "FOMC", "GDP", "Unemployment", "Jobless claims"];
const fmtMoney = (amount: number, digits = 2) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
const fmtTime = (date: string) => {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? "time not provided" : new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(parsed);
};
const ago = (date: string | null) => {
  if (!date) return "time not provided";
  const timestamp = new Date(date).getTime();
  if (!Number.isFinite(timestamp)) return "time not provided";
  const delta = Math.max(0, Date.now() - timestamp);
  if (delta < 60_000) return "moments ago";
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`;
  return `${Math.floor(delta / 86_400_000)}d ago`;
};
const readHistory = (): HistoryItem[] => {
  try { return JSON.parse(localStorage.getItem(LS_HISTORY) || "[]") as HistoryItem[]; } catch { return []; }
};
const parseNumeric = (value: string | null | undefined) => {
  if (!value) return null;
  const normalized = value.trim().replace(/,/g, "").replace(/[\s$£€]/g, "").replace(/%$/, "");
  const match = normalized.match(/^([+-]?(?:\d+\.?\d*|\.\d+))([kmb])?$/i);
  if (!match) return null;
  const scale = match[2]?.toLowerCase() === "k" ? 1_000 : match[2]?.toLowerCase() === "m" ? 1_000_000 : match[2]?.toLowerCase() === "b" ? 1_000_000_000 : 1;
  const number = Number(match[1]) * scale;
  return Number.isFinite(number) ? number : null;
};
const surpriseFor = (actual: string | null, forecast: string | null) => {
  const a = parseNumeric(actual), f = parseNumeric(forecast);
  if (a === null || f === null) return null;
  return { delta: a - f, pct: f === 0 ? null : ((a - f) / Math.abs(f)) * 100 };
};
function actualOutcome(event: MarketEvent): "positive" | "negative" | "neutral" | null {
  const surprise = surpriseFor(event.actual, event.forecast);
  if (!surprise) return null;
  if (Math.abs(surprise.delta) < 0.0000001) return "neutral";
  return surprise.delta > 0 ? "positive" : "negative";
}

function plainText(value: unknown, limit = 500): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x([\da-f]{1,6});/gi, (_match, hex: string) => { const code = parseInt(hex, 16); return code <= 0x10ffff ? String.fromCodePoint(code) : " "; })
    .replace(/&#(\d+);/g, (_match, decimal: string) => { const code = parseInt(decimal, 10); return code <= 0x10ffff ? String.fromCodePoint(code) : " "; })
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);
}

function safeStoryLink(value: unknown): string {
  try {
    const link = new URL(String(value || ""));
    return link.protocol === "https:" && link.hostname && !link.username && !link.password ? link.href : "";
  } catch { return ""; }
}

function normalizeDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function normalizeStatus(value: unknown): SnapshotStatus {
  return value === "fresh" || value === "stale" ? value : "unavailable";
}

function calendarCategory(title: string): string | null {
  if (/non.?farm|nonfarm payroll|payrolls/i.test(title)) return "NFP";
  if (/consumer price|\bCPI\b/i.test(title)) return "CPI";
  if (/producer price|\bPPI\b/i.test(title)) return "PPI";
  if (/\bADP\b/i.test(title)) return "ADP";
  if (/\bFOMC\b|federal funds rate|fed interest rate|fed rate/i.test(title)) return "FOMC";
  if (/\bGDP\b|gross domestic/i.test(title)) return "GDP";
  if (/unemployment rate/i.test(title)) return "Unemployment";
  if (/jobless claims|unemployment claims|initial claims|continuing claims/i.test(title)) return "Jobless claims";
  return null;
}

function mapImpact(value: unknown): string {
  const text = String(value || "").toLowerCase();
  if (text === "extreme") return "Extreme";
  if (text === "high") return "High";
  if (text === "medium") return "Medium";
  return "Low";
}

function calendarTitleSlug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/g, "") || "event";
}

function mapCalendarEvents(value: unknown): MarketEvent[] {
  if (!Array.isArray(value)) return [];
  const events = value.flatMap((raw): MarketEvent[] => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    const title = plainText(item.title, 120);
    const date = normalizeDate(item.date);
    const suppliedCategory = plainText(item.category, 32);
    const category = calendarCategory(title) || (EVENT_TYPES.includes(suppliedCategory) ? suppliedCategory : null);
    if (!title || !date || !category) return [];
    return [{
      id: plainText(item.id, 220) || `${category}-${date}`,
      title,
      date,
      impact: mapImpact(item.impact),
      forecast: plainText(item.forecast, 40) || null,
      previous: plainText(item.previous, 40) || null,
      actual: plainText(item.actual, 40) || null,
      category,
    }];
  }).sort((a, b) => {
    const dateOrder = Date.parse(a.date) - Date.parse(b.date);
    if (dateOrder) return dateOrder;
    const left = a.title.toLowerCase(), right = b.title.toLowerCase();
    return left < right ? -1 : left > right ? 1 : 0;
  }).slice(0, 24);
  const usedIds = new Set<string>();
  return events.map(event => {
    if (!usedIds.has(event.id)) {
      usedIds.add(event.id);
      return event;
    }
    const prefix = `${event.id}-${calendarTitleSlug(event.title)}`;
    let id = prefix, suffix = 2;
    while (usedIds.has(id)) id = `${prefix}-${suffix++}`;
    usedIds.add(id);
    return { ...event, id };
  });
}

function mapNewsItems(value: unknown, fallbackSource: string): NewsItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): NewsItem[] => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    const title = plainText(item.title, 220);
    const link = safeStoryLink(item.link);
    if (!title || !link) return [];
    return [{
      id: plainText(item.id, 240) || link,
      title,
      link,
      summary: plainText(item.summary, 320),
      publishedAt: normalizeDate(item.publishedAt),
      author: plainText(item.author, 100) || null,
      source: plainText(item.source, 80) || fallbackSource,
      impact: mapImpact(item.impact),
    }];
  });
}

const staticDataUrl = (file: string) => `${import.meta.env.BASE_URL}data/${file}?v=${Date.now()}`;

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`Data source returned HTTP ${response.status}.`);
  try { return await response.json() as T; } catch { throw new Error("Data source returned invalid JSON."); }
}

function Impact({ value }: { value: string }) {
  return <span className={`impact impact-${value.toLowerCase()}`}><span />{value}</span>;
}
function Sentiment({ value }: { value: string }) {
  return <span className={`sentiment sentiment-${value}`}>{value}</span>;
}
function Sparkline({ positive = true }: { positive?: boolean }) {
  return <svg className={`sparkline ${positive ? "up" : "down"}`} viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true"><path className="spark-area" d={positive ? "M0,31 C10,28 12,33 22,24 S40,26 48,20 60,22 70,14 81,22 90,13 104,18 120,5 L120,40 L0,40Z" : "M0,7 C10,11 14,4 22,14 S40,13 48,18 60,14 70,24 81,17 90,25 104,19 120,35 L120,40 L0,40Z"} /><path className="spark-line" d={positive ? "M0,31 C10,28 12,33 22,24 S40,26 48,20 60,22 70,14 81,22 90,13 104,18 120,5" : "M0,7 C10,11 14,4 22,14 S40,13 48,18 60,14 70,24 81,17 90,25 104,19 120,35"} /></svg>;
}

export default function Home() {
  const [section, setSection] = useState<Section>("overview");
  const [quotes, setQuotes] = useState<{ gold: Quote | null; bitcoin: Quote | null; warnings: string[] } | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [news, setNews] = useState<{ gold: NewsItem[]; bitcoin: NewsItem[] }>({ gold: [], bitcoin: [] });
  const [newsSources, setNewsSources] = useState({ gold: "GoldSeek", bitcoin: "CoinDesk" });
  const [newsUpdatedAt, setNewsUpdatedAt] = useState<{ gold: string | null; bitcoin: string | null }>({ gold: null, bitcoin: null });
  const [newsStatus, setNewsStatus] = useState<{ gold: SnapshotStatus; bitcoin: SnapshotStatus }>({ gold: "unavailable", bitcoin: "unavailable" });
  const [calendar, setCalendar] = useState<MarketEvent[]>([]);
  const [calendarSnapshotAt, setCalendarSnapshotAt] = useState<string | null>(null);
  const [calendarStatus, setCalendarStatus] = useState<SnapshotStatus>("unavailable");
  const [feedError, setFeedError] = useState("");
  const [calendarError, setCalendarError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(new Date());
  const [selectedEventId, setSelectedEventId] = useState("");
  const [eventFilter, setEventFilter] = useState("All events");
  const [outlook, setOutlook] = useState<Outlook | null>(null);
  const [newsTab, setNewsTab] = useState<"gold" | "bitcoin">("gold");
  const [forecastInput, setForecastInput] = useState("");
  const [actualInput, setActualInput] = useState("");
  const [alertsOn, setAlertsOn] = useState(() => localStorage.getItem(LS_ALERTS) === "true");
  const [alertLead, setAlertLead] = useState(() => localStorage.getItem(LS_LEAD) || "15");
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>(readHistory);
  const [historyPrediction, setHistoryPrediction] = useState("neutral");
  const [historyActual, setHistoryActual] = useState("neutral");

  const selectedEvent = useMemo(() => calendar.find(item => item.id === selectedEventId) || calendar[0] || null, [calendar, selectedEventId]);
  const filteredCalendar = useMemo(() => calendar.filter(event => eventFilter === "All events" || event.impact === eventFilter), [calendar, eventFilter]);
  const calculation = surpriseFor(actualInput, forecastInput);
  const settled = history.filter(item => item.actual !== null);
  const hitRate = settled.length ? Math.round((settled.filter(item => item.prediction === item.actual).length / settled.length) * 100) : null;
  const nextImportant = calendar.find(item => item.impact === "High" || item.impact === "Extreme") || calendar[0] || null;

  const refreshQuotes = useCallback(async () => {
    const [goldResult, bitcoinResult] = await Promise.allSettled([
      (async (): Promise<Quote> => {
        const data = await getJson<{ price?: number | string; currency?: string; updatedAt?: string }>("https://api.gold-api.com/price/XAU");
        const price = Number(data.price);
        if (!Number.isFinite(price)) throw new Error("Invalid gold quote.");
        return { symbol: "XAU/USD", price, currency: data.currency || "USD", updatedAt: normalizeDate(data.updatedAt), source: "Gold API", sourceUrl: "https://gold-api.com/" };
      })(),
      (async (): Promise<Quote> => {
        const data = await getJson<{ lastPrice?: string; priceChangePercent?: string; closeTime?: number; highPrice?: string; lowPrice?: string }>("https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BTCUSDT");
        const price = Number(data.lastPrice);
        if (!Number.isFinite(price)) throw new Error("Invalid Bitcoin quote.");
        const changePercent = Number(data.priceChangePercent);
        const closeTime = Number(data.closeTime);
        return { symbol: "BTC/USD", price, changePercent: Number.isFinite(changePercent) ? changePercent : undefined, high: Number(data.highPrice), low: Number(data.lowPrice), updatedAt: Number.isFinite(closeTime) ? new Date(closeTime).toISOString() : null, source: "Binance Spot", sourceUrl: "https://developers.binance.com/en/docs/products/spot/rest-api" };
      })(),
    ]);
    const gold = goldResult.status === "fulfilled" ? goldResult.value : null;
    const bitcoin = bitcoinResult.status === "fulfilled" ? bitcoinResult.value : null;
    const warnings = [goldResult, bitcoinResult].flatMap((result, index) => result.status === "rejected" ? [index === 0 ? "Gold quote unavailable" : "Bitcoin quote unavailable"] : []);
    setQuotes({ gold, bitcoin, warnings });
    setQuoteError(warnings.length ? "One or more live quote sources are unavailable." : "");
  }, []);

  const refreshCalendar = useCallback(async () => {
    try {
      const snapshot = await getJson<CalendarSnapshot>(staticDataUrl("calendar.json"));
      const events = mapCalendarEvents(snapshot.events);
      const status = normalizeStatus(snapshot.status);
      setCalendar(events);
      setCalendarStatus(status);
      setCalendarSnapshotAt(normalizeDate(snapshot.generatedAt));
      setCalendarError(status === "fresh" ? "" : status === "stale" ? "Calendar snapshot is stale; showing the last cached events." : "Calendar snapshot is unavailable; waiting for a successful data refresh.");
      setSelectedEventId(current => events.some(event => event.id === current) ? current : events[0]?.id || "");
    } catch {
      setCalendarError("Calendar snapshot could not be loaded.");
    }
  }, []);

  const refreshNews = useCallback(async () => {
    try {
      const snapshot = await getJson<NewsSnapshot>(staticDataUrl("news.json"));
      const goldFeed = snapshot.feeds?.gold;
      const bitcoinFeed = snapshot.feeds?.bitcoin;
      const goldStatus = normalizeStatus(goldFeed?.status);
      const bitcoinStatus = normalizeStatus(bitcoinFeed?.status);
      setNews({ gold: mapNewsItems(goldFeed?.items, "GoldSeek"), bitcoin: mapNewsItems(bitcoinFeed?.items, "CoinDesk") });
      setNewsSources({ gold: plainText(goldFeed?.source, 80) || "GoldSeek", bitcoin: plainText(bitcoinFeed?.source, 80) || "CoinDesk" });
      setNewsUpdatedAt({ gold: normalizeDate(goldFeed?.generatedAt), bitcoin: normalizeDate(bitcoinFeed?.generatedAt) });
      setNewsStatus({ gold: goldStatus, bitcoin: bitcoinStatus });
      const issues = [
        goldStatus !== "fresh" ? `Gold news snapshot ${goldStatus}` : "",
        bitcoinStatus !== "fresh" ? `Bitcoin news snapshot ${bitcoinStatus}` : "",
      ].filter(Boolean);
      setFeedError(issues.join(" · "));
    } catch {
      setFeedError("Newswire snapshot could not be loaded.");
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshQuotes(), refreshCalendar(), refreshNews()]);
      setUpdatedAt(new Date());
    } finally {
      setRefreshing(false);
    }
  }, [refreshQuotes, refreshCalendar, refreshNews]);

  useEffect(() => { void refreshAll(); }, [refreshAll]);
  useEffect(() => {
    const quoteTimer = window.setInterval(() => { void refreshQuotes(); }, 30_000);
    const snapshotTimer = window.setInterval(() => { void refreshCalendar(); void refreshNews(); }, 5 * 60_000);
    return () => { window.clearInterval(quoteTimer); window.clearInterval(snapshotTimer); };
  }, [refreshQuotes, refreshCalendar, refreshNews]);
  useEffect(() => {
    localStorage.setItem(LS_HISTORY, JSON.stringify(history));
  }, [history]);
  useEffect(() => {
    localStorage.setItem(LS_LEAD, alertLead);
  }, [alertLead]);
  useEffect(() => {
    const legacyGroups = new Map<string, MarketEvent[]>();
    calendar.forEach(event => {
      const legacyId = `${event.category}-${event.date}`;
      const group = legacyGroups.get(legacyId) || [];
      group.push(event);
      legacyGroups.set(legacyId, group);
    });
    legacyGroups.forEach((events, legacyId) => {
      const legacyKey = `market-pulse-notified-${legacyId}`;
      if (events.length > 1 && localStorage.getItem(legacyKey)) {
        events.forEach(event => localStorage.setItem(`market-pulse-notified-${event.id}`, "1"));
        localStorage.removeItem(legacyKey);
      }
    });
    const outcomes = new Map(calendar.map(event => [event.id, actualOutcome(event)] as const).filter((entry): entry is readonly [string, "positive" | "negative" | "neutral"] => entry[1] !== null));
    setHistory(current => {
      let changed = false;
      const next = current.map(item => {
        const group = legacyGroups.get(item.id);
        const matches = group?.filter(event => event.title === item.event) || [];
        const migratedId = group && group.length > 1 && matches.length === 1 ? matches[0].id : item.id;
        if (migratedId !== item.id) changed = true;
        const actual = outcomes.get(migratedId);
        if (item.actual !== null || !actual) return migratedId === item.id ? item : { ...item, id: migratedId };
        changed = true;
        return { ...item, id: migratedId, actual };
      });
      return changed ? next : current;
    });
  }, [calendar]);
  useEffect(() => {
    if (!alertsOn || !calendar.length || !("Notification" in window) || Notification.permission !== "granted") return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const leadMs = Number(alertLead) * 60_000;
      calendar.filter(event => event.impact === "High" || event.impact === "Extreme").forEach(event => {
        const releaseAt = Date.parse(event.date);
        const until = releaseAt - now;
        const key = `market-pulse-notified-${event.id}`;
        if (until <= leadMs && until > leadMs - 50_000 && !localStorage.getItem(key)) {
          new Notification(`Upcoming ${event.category} release`, { body: `${event.title} · ${fmtTime(event.date)} · ${event.impact} impact`, tag: key });
          localStorage.setItem(key, "1");
        }
      });
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [alertsOn, alertLead, calendar]);

  const goTo = (to: Section) => {
    setSection(to);
    document.getElementById(to)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const enableAlerts = async () => {
    if (!("Notification" in window)) { setNotice("This browser does not support notifications."); return; }
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission === "granted") {
      setAlertsOn(true); localStorage.setItem(LS_ALERTS, "true");
      setNotice("Browser alerts are on. Keep this page open before a release.");
    } else {
      setAlertsOn(false); localStorage.setItem(LS_ALERTS, "false");
      setNotice("Notification permission was not granted. You can enable it in browser settings.");
    }
  };
  const disableAlerts = () => { setAlertsOn(false); localStorage.setItem(LS_ALERTS, "false"); setNotice("Browser alerts are paused."); };

  const saveHistory = (entry: HistoryItem) => {
    setHistory(current => [entry, ...current].slice(0, 100));
  };
  const addManualComparison = () => {
    const now = new Date().toISOString();
    saveHistory({ id: `manual-${Date.now()}`, event: "Manual comparison", prediction: historyPrediction, actual: historyActual, createdAt: now, method: "Manual" });
  };

  const generateHeuristicOutlook = () => {
    const event = selectedEvent;
    if (!event) return;
    const surprise = surpriseFor(event.actual, event.forecast);
    const classification = surprise ? surprise.delta > 0 ? "positive" : surprise.delta < 0 ? "negative" : "neutral" : "neutral";
    const weakLabor = /unemployment|jobless claims|initial claims|continuing claims/i.test(event.title);
    const hawkish = surprise && Math.abs(surprise.delta) >= 0.0000001 ? (weakLabor ? surprise.delta < 0 : surprise.delta > 0) : null;
    const gold = hawkish === null ? "mixed" : hawkish ? "bearish" : "bullish";
    const dxy = hawkish === null ? "mixed" : hawkish ? "stronger" : "weaker";
    const bitcoin = hawkish === null ? "mixed" : hawkish ? "bearish" : "bullish";
    const delta = surprise ? new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Math.abs(surprise.delta)) : "";
    const rationale = surprise
      ? `${event.category} actual (${event.actual}) was ${surprise.delta > 0 ? "above" : surprise.delta < 0 ? "below" : "in line with"} the forecast (${event.forecast}) by ${delta}. This is a raw data comparison, not a validated market prediction; the local rule treats the surprise as ${hawkish === null ? "neutral" : hawkish ? "potentially hawkish for rates" : "potentially dovish for rates"}.`
      : `${event.category} has no numeric actual-versus-forecast pair yet. The local baseline remains neutral until a comparable release is available; static feeds cannot forecast an unreleased value.`;
    const result: Outlook = {
      classification, confidence: "low", impact: event.impact as Outlook["impact"], gold, dxy, bitcoin,
      rationale,
      bullishCondition: "Conditional BUY scenario: wait for XAU/USD to break and hold above the post-release range, with softer Treasury yields and a weaker USD confirming the move.",
      bearishCondition: "Conditional SELL scenario: wait for a confirmed break below the post-release range, with firmer Treasury yields and USD confirming downside.",
      invalidation: "A reversal through the opposite side of the post-release range invalidates the initial scenario; do not chase a gap.",
      riskWarning: "Unvalidated rule-based context only; no live DXY, yield, order-book or personal-risk data is included. Slippage and reversals can occur.",
      method: "Local heuristic — not AI",
    };
    setOutlook(result);
    if (!surprise && !history.some(item => item.id === event.id)) {
      saveHistory({ id: event.id, event: event.title, prediction: "neutral", actual: null, createdAt: new Date().toISOString(), method: "Rule-based baseline" });
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#overview" onClick={() => goTo("overview")} aria-label="Market Pulse home">
          <span className="brand-mark"><Activity size={19} strokeWidth={2.4} /></span>
          <span className="brand-name">market<span>pulse</span><small>MACRO INTELLIGENCE</small></span>
        </a>
        <nav className="primary-nav" aria-label="Main navigation">
          {([ ["overview", "Overview"], ["calendar", "Calendar"], ["news", "Newswire"], ["accuracy", "Accuracy"] ] as [Section, string][]).map(([id, label]) => <button className={section === id ? "nav-link active" : "nav-link"} key={id} onClick={() => goTo(id)}>{label}</button>)}
        </nav>
        <div className="top-actions">
          <span className="connection"><i /> LIVE QUOTES · SNAPSHOT FEEDS</span>
          <button className="icon-button refresh-btn" onClick={() => void refreshAll()} aria-label="Refresh live data" title="Refresh live data"><RefreshCw size={16} className={refreshing ? "spin" : ""} /></button>
          <span className="user-stamp">MP</span>
        </div>
      </header>

      <main>
        <section className="intro-row" id="overview">
          <div>
            <div className="eyebrow"><span className="eyebrow-line" /> EVENT-DRIVEN MARKET DESK <span className="muted-dot">/</span> US SESSION</div>
            <h1>The catalyst is <em>the signal.</em></h1>
            <p className="intro-copy">Macro releases, gold and Bitcoin news — brought into one transparent workspace.</p>
          </div>
          <div className="update-stamp"><span className="live-dot" /><span>FEEDS UPDATED</span><strong>{updatedAt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</strong><button onClick={() => void refreshAll()} aria-label="Refresh"><RefreshCw size={13} /></button></div>
        </section>

        <section className="market-strip" aria-label="Live market overview">
          <article className="market-card gold-card">
            <div className="market-top"><div className="asset-label"><span className="asset-icon gold-icon">Au</span><span><strong>Gold spot</strong><small>XAU / USD · per troy oz</small></span></div><span className="source-live"><i /> SPOT</span></div>
            <div className="market-value">{quotes?.gold ? fmtMoney(quotes.gold.price, 2) : <span className="skeleton-text">—</span>}</div>
            <div className="market-bottom"><span>{quotes?.gold ? `Updated ${ago(quotes.gold.updatedAt)}` : "Waiting for quote feed"}</span><a href={quotes?.gold?.sourceUrl || "https://gold-api.com/"} target="_blank" rel="noreferrer">{quotes?.gold?.source || "Gold API"}<ExternalLink size={11} /></a></div>
            <div className="market-glow" />
          </article>
          <article className="market-card bitcoin-card">
            <div className="market-top"><div className="asset-label"><span className="asset-icon btc-icon"><Bitcoin size={20} /></span><span><strong>Bitcoin</strong><small>BTC / USD · 24h spot</small></span></div><span className="source-live"><i /> SPOT</span></div>
            <div className="market-value">{quotes?.bitcoin ? fmtMoney(quotes.bitcoin.price, 2) : <span className="skeleton-text">—</span>}</div>
            <div className="market-bottom"><span className={(quotes?.bitcoin?.changePercent ?? 0) >= 0 ? "positive" : "negative"}>{quotes?.bitcoin ? <>{(quotes.bitcoin.changePercent ?? 0) >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{Math.abs(quotes.bitcoin.changePercent ?? 0).toFixed(2)}% <small>24h</small></> : "Waiting for quote feed"}</span><a href={quotes?.bitcoin?.sourceUrl || "https://developers.binance.com/en/docs/products/spot/rest-api"} target="_blank" rel="noreferrer">{quotes?.bitcoin?.source || "Binance Spot"}<ExternalLink size={11} /></a></div>
            <Sparkline positive={quotes?.bitcoin?.changePercent === undefined || quotes.bitcoin.changePercent >= 0} />
          </article>
          <article className="dxy-card">
            <div className="dxy-heading"><span className="dxy-icon"><Landmark size={17} /></span><div><strong>USD lens</strong><small>Rates · yields · dollar</small></div><span className="context-only">CONTEXT</span></div>
            <div className="dxy-state">{outlook ? <>{outlook.dxy === "stronger" ? "USD firming" : outlook.dxy === "weaker" ? "USD easing" : "Two-way risk"}</> : "Event-sensitive"}</div>
            <p>{outlook ? `Local heuristic: ${outlook.dxy}. Watch yields and follow-through.` : "DXY reaction matters. No live DXY quote connected."}</p>
            <div className="dxy-footer"><span className="meter"><i style={{ width: outlook?.dxy === "stronger" ? "72%" : outlook?.dxy === "weaker" ? "33%" : "50%" }} /></span><span>{outlook ? "SCENARIO" : "NO QUOTE"}</span></div>
          </article>
        </section>

        {(quoteError || feedError || calendarError) && <div className="inline-warning"><ShieldAlert size={15} /><span>{[quoteError, calendarError, feedError].filter(Boolean).join(" · ")}. Snapshot updates may be delayed by provider caching or scheduled refreshes.</span><button onClick={() => void refreshAll()}>Retry</button></div>}

        <section className="workbench-grid">
          <div className="main-column">
            <section className="panel calendar-panel" id="calendar">
              <div className="panel-heading">
                <div><div className="section-kicker"><CalendarDays size={14} /> ECONOMIC CALENDAR</div><h2>Next catalysts</h2></div>
                <div className="panel-tools"><span className="data-source-label"><span className={calendarStatus === "fresh" ? "live-dot" : "muted-dot"} /> {calendarStatus.toUpperCase()} · USD</span><button className="quiet-button" onClick={() => void refreshCalendar()} aria-label="Refresh calendar snapshot"><RefreshCw size={14} /></button></div>
              </div>
              <div className="event-type-row">{EVENT_TYPES.map(type => <span key={type} className="event-type">{type}</span>)}</div>
              <div className="filter-row"><span>{calendar.length} tracked releases</span><label className="filter-select"><select value={eventFilter} onChange={e => setEventFilter(e.target.value)}><option>All events</option><option>Extreme</option><option>High</option><option>Medium</option><option>Low</option></select><ChevronDown size={13} /></label></div>
              <div className="event-list">
                {filteredCalendar.length ? filteredCalendar.slice(0, 7).map(event => {
                  const selected = selectedEvent?.id === event.id;
                  const surprise = surpriseFor(event.actual, event.forecast);
                  return <button className={`event-row ${selected ? "selected" : ""}`} key={event.id} onClick={() => { setSelectedEventId(event.id); setOutlook(null); }}>
                    <span className="event-time">{new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(event.date))}<small>{new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(event.date))}</small></span>
                    <span className="event-marker"><i /></span>
                    <span className="event-name"><strong>{event.title}</strong><small><span>{event.category}</span>{event.previous ? ` · Prev ${event.previous}` : " · Forecast pending"}</small></span>
                    <span className="event-data"><small>FORECAST</small><strong>{event.forecast || "—"}</strong></span>
                    <span className="event-data actual-data"><small>ACTUAL</small><strong>{event.actual || "—"}</strong>{surprise && <span className={surprise.delta >= 0 ? "positive" : "negative"}>{surprise.delta > 0 ? "+" : ""}{new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(surprise.delta)} · {surprise.pct === null ? "—" : `${surprise.pct > 0 ? "+" : ""}${surprise.pct.toFixed(2)}%`}</span>}</span>
                    <Impact value={event.impact} />
                  </button>;
                }) : <div className="empty-state"><CalendarDays size={21} /><strong>{calendarError ? "Calendar snapshot unavailable" : "No tracked US releases in this feed window"}</strong><span>The scheduled source snapshot will populate when available.</span></div>}
              </div>
              <div className="calendar-footnote"><span><Radio size={12} /> Forex Factory snapshot · updated {ago(calendarSnapshotAt)}</span><a href="https://www.forexfactory.com/calendar" target="_blank" rel="noreferrer">Calendar source <ExternalLink size={11} /></a></div>
            </section>

            <section className="analysis-panel" id="analysis">
              <div className="analysis-head">
                <div><div className="section-kicker"><Sparkles size={14} /> OUTCOME &amp; REACTION ENGINE</div><h2>{selectedEvent ? selectedEvent.category : "Event"} outlook <span className="beta-pill">SCENARIO</span></h2><p>{selectedEvent ? `Selected: ${selectedEvent.title} · ${fmtTime(selectedEvent.date)}` : "Choose an event from the live calendar to generate a scenario."}</p></div>
                <div className="analysis-actions"><button className="primary-button" disabled={!selectedEvent} onClick={generateHeuristicOutlook}><Sparkles size={15} /> Generate heuristic read</button></div>
              </div>
              <div className="analysis-meta"><span className="model-note"><Sparkles size={12} /> {outlook?.method || "Local heuristic — not AI"}</span><span>No model call or API key is used on Pages</span>{outlook && <span className="confidence-label">{outlook.confidence} confidence</span>}</div>
              {outlook ? <>
                <div className="outlook-summary"><div className="outcome-cell"><small>DATA OUTLOOK</small><Sentiment value={outlook.classification} /><span className="outcome-confidence">{outlook.confidence.toUpperCase()} CONFIDENCE</span></div><div className="outcome-rationale"><p>{outlook.rationale}</p><Impact value={outlook.impact} /></div></div>
                <div className="reaction-grid"><div className="reaction-card gold-reaction"><div className="reaction-title"><span className="reaction-icon">Au</span><span><small>XAU / USD</small><strong>Gold scenario</strong></span><Sentiment value={outlook.gold} /></div><p>{outlook.gold === "bullish" ? "Bullish" : outlook.gold === "bearish" ? "Bearish" : "Mixed"} bias — conditional on yields and DXY follow-through.</p></div><div className="reaction-card dxy-reaction"><div className="reaction-title"><span className="reaction-icon usd"><Landmark size={16} /></span><span><small>DXY / USD</small><strong>Dollar scenario</strong></span><Sentiment value={outlook.dxy === "stronger" ? "positive" : outlook.dxy === "weaker" ? "negative" : "neutral"} /></div><p>USD {outlook.dxy}; validate with Treasury yields and post-release price action.</p></div><div className="reaction-card btc-reaction"><div className="reaction-title"><span className="reaction-icon btc"><Bitcoin size={16} /></span><span><small>BTC / USD</small><strong>Bitcoin scenario</strong></span><Sentiment value={outlook.bitcoin} /></div><p>{outlook.bitcoin === "bullish" ? "Risk-on" : outlook.bitcoin === "bearish" ? "Risk-off" : "Mixed"} impulse possible; watch liquidity and broader risk appetite.</p></div></div>
                <div className="conditional-box"><div><span className="condition-label bullish"><TrendingUp size={13} /> CONDITIONAL BUY SETUP</span><p>{outlook.bullishCondition || "Wait for price confirmation after the release."}</p></div><div><span className="condition-label bearish"><TrendingDown size={13} /> CONDITIONAL SELL SETUP</span><p>{outlook.bearishCondition || "Wait for downside confirmation after the release."}</p></div><div><span className="condition-label neutral"><ShieldAlert size={13} /> INVALIDATION &amp; RISK</span><p>{outlook.invalidation || "Reversal through the post-release range invalidates the thesis."} {outlook.riskWarning}</p></div></div>
              </> : <div className="analysis-empty"><div className="analysis-empty-icon"><Sparkles size={18} /></div><div><strong>{selectedEvent ? "Generate a transparent, event-aware read" : "Calendar snapshot needed"}</strong><p>{selectedEvent ? "Uses actual-versus-forecast data when available; before the release the local baseline is neutral. This is not AI and does not predict unreleased values." : "Calendar results will appear here once a source snapshot is available."}</p></div><span className="empty-state-label">NO FORECAST SAVED</span></div>}
              <div className="risk-footer"><ShieldAlert size={13} /><span>Scenarios are educational context, not investment advice. News can gap through levels; protect against slippage.</span></div>
            </section>

            <section className="panel news-panel" id="news">
              <div className="panel-heading news-heading">
                <div><div className="section-kicker"><Newspaper size={14} /> RSS SNAPSHOTS</div><h2>Market headlines</h2></div>
                <div className="news-controls"><div className="tab-switch"><button className={newsTab === "gold" ? "active" : ""} onClick={() => setNewsTab("gold")}>Gold <span>{news.gold.length}</span></button><button className={newsTab === "bitcoin" ? "active" : ""} onClick={() => setNewsTab("bitcoin")}>Bitcoin <span>{news.bitcoin.length}</span></button></div><button className="quiet-button" onClick={() => void refreshAll()} aria-label="Refresh news"><RefreshCw size={14} /></button></div>
              </div>
              <div className="news-source"><span><span className={newsStatus[newsTab] === "fresh" ? "live-dot" : "muted-dot"} /> RSS · {newsSources[newsTab]} · {newsStatus[newsTab].toUpperCase()}</span><span>Snapshot {ago(newsUpdatedAt[newsTab])}</span></div>
              <div className="news-list">
                {news[newsTab].slice(0, 5).map((item, i) => <article className="news-item" key={item.id}>
                  <div className="news-index">{String(i + 1).padStart(2, "0")}</div><div className="news-content"><a href={item.link} target="_blank" rel="noreferrer" className="news-title">{item.title}<ExternalLink size={12} /></a><p>{item.summary || "Open the source for the complete story."}</p><div className="news-item-meta"><span>{item.source}</span><span>·</span><span>{ago(item.publishedAt)}</span></div></div><span className="news-impact" title="Rule-based headline impact estimate">HEURISTIC · {item.impact.toUpperCase()}</span>
                </article>)}
                {!news[newsTab].length && <div className="empty-state news-empty"><Newspaper size={20} /><strong>{feedError ? "Feed is temporarily unavailable" : "No matching stories yet"}</strong><span>RSS headlines appear when the source responds.</span><button onClick={() => void refreshAll()}>Refresh RSS <RefreshCw size={12} /></button></div>}
              </div>
              <div className="calendar-footnote"><span>Publisher-attributed headlines; snapshots target 15-minute refreshes and may be stale.</span><a href={newsTab === "gold" ? "https://goldseek.com/rss.xml" : "https://www.coindesk.com/coindesk-news/2021/09/17/coindesk-rss"} target="_blank" rel="noreferrer">Feed details <ExternalLink size={11} /></a></div>
            </section>
          </div>

          <aside className="side-column">
            <section className="panel alert-panel">
              <div className="section-kicker"><Bell size={14} /> RELEASE ALERTS</div><h3>Be early to the catalyst.</h3><p className="aside-copy">Local browser alerts for High and Extreme impact US releases.</p>
              <label className="lead-select">Notify me<select value={alertLead} onChange={e => setAlertLead(e.target.value)}><option value="5">5 minutes before</option><option value="15">15 minutes before</option><option value="30">30 minutes before</option><option value="60">1 hour before</option></select><ChevronDown size={13} /></label>
              {alertsOn ? <button className="alert-enabled" onClick={disableAlerts}><BellRing size={15} /> Alerts enabled <span>Pause</span></button> : <button className="alert-button" onClick={() => void enableAlerts()}><Bell size={15} /> Enable browser alerts <ArrowUpRight size={14} /></button>}
              {notice && <div className="notice-message"><Check size={13} />{notice}</div>}
              <div className="alert-next"><span>NEXT HIGH-IMPACT EVENT</span>{nextImportant ? <><strong>{nextImportant.category} <Impact value={nextImportant.impact} /></strong><small>{nextImportant.title}</small><small>{fmtTime(nextImportant.date)}</small></> : <small>{calendarError ? "Waiting for calendar source" : "No high-impact release in the current feed window"}</small>}</div>
              <div className="alert-caveat"><Clock3 size={12} /><span>The page must stay open; alerts are not sent from a background server.</span></div>
            </section>

            <section className="panel calculator-panel">
              <div className="section-kicker"><Gauge size={14} /> SURPRISE CALCULATOR</div><h3>Actual vs. forecast</h3><p className="aside-copy">Enter matched units to calculate the raw surprise.</p>
              <div className="calc-fields"><label>FORECAST<input inputMode="decimal" placeholder="e.g. 3.2" value={forecastInput} onChange={e => setForecastInput(e.target.value)} /></label><span className="calc-vs">VS</span><label>ACTUAL<input inputMode="decimal" placeholder="e.g. 3.0" value={actualInput} onChange={e => setActualInput(e.target.value)} /></label></div>
              {calculation ? <div className="calc-result"><div><small>RAW SURPRISE</small><strong className={calculation.delta > 0 ? "positive" : calculation.delta < 0 ? "negative" : "neutral-text"}>{calculation.delta > 0 ? "+" : ""}{calculation.delta.toFixed(2)}</strong></div><div><small>VS FORECAST</small><strong>{calculation.pct === null ? "—" : `${calculation.pct > 0 ? "+" : ""}${calculation.pct.toFixed(2)}%`}</strong></div></div> : <div className="calc-pending"><span>Δ</span><p>Surprise = actual − forecast<br /><small>Percent compares with absolute forecast.</small></p></div>}
              <div className="calc-note">A positive surprise is not automatically bullish for every asset. Interpret the indicator, revisions and market positioning.</div>
            </section>

            <section className="panel track-panel" id="accuracy">
              <div className="section-kicker"><Activity size={14} /> PREDICTION TRACKER</div><h3>Show your work.</h3><p className="aside-copy">Only recorded outcomes count. History stays on this device.</p>
              <div className="accuracy-stats"><div><strong>{hitRate === null ? "—" : `${hitRate}%`}</strong><small>HIT RATE</small></div><div><strong>{settled.length}</strong><small>RESOLVED</small></div><div><strong>{history.filter(item => item.actual === null).length}</strong><small>PENDING</small></div></div>
              <div className="history-form"><div className="history-form-title">Log a resolved prediction</div><label>Predicted<select value={historyPrediction} onChange={e => setHistoryPrediction(e.target.value)}><option value="positive">Positive</option><option value="negative">Negative</option><option value="neutral">Neutral</option></select></label><label>Actual outcome<select value={historyActual} onChange={e => setHistoryActual(e.target.value)}><option value="positive">Positive</option><option value="negative">Negative</option><option value="neutral">Neutral</option></select></label><button onClick={addManualComparison}><Check size={13} /> Save comparison</button></div>
              <div className="history-list">{history.length ? history.slice(0, 3).map(item => <div className="history-row" key={item.id}><span className="history-dot" /><span><strong>{item.event}</strong><small>{item.method} · {new Date(item.createdAt).toLocaleDateString()}</small></span><span className={item.actual ? item.prediction === item.actual ? "positive" : "negative" : "pending-text"}>{item.actual ? item.prediction === item.actual ? "HIT" : "MISS" : "PENDING"}</span></div>) : <div className="history-empty">No predictions recorded yet.</div>}</div>
              {history.length > 0 && <button className="clear-history" onClick={() => { setHistory([]); localStorage.removeItem(LS_HISTORY); }}>Clear local history</button>}
            </section>

            <section className="method-card"><div className="method-icon"><Flame size={15} /></div><div><strong>Read the method</strong><p>Calendar and RSS data are scheduled snapshots. Scenarios are local rules, not AI; this Pages build has no secure model service or live DXY feed.</p><span><Zap size={11} /> NO PERSONALIZED SIGNALS</span></div></section>
          </aside>
        </section>
      </main>

      <footer className="site-footer"><a className="brand small-brand" href="#overview"><span className="brand-mark"><Activity size={16} /></span><span className="brand-name">market<span>pulse</span></span></a><span>Quotes are polled live; news and calendar are scheduled snapshots. Verify data at its source.</span><span className="footer-links"><a href="https://gold-api.com/" target="_blank" rel="noreferrer">Gold API</a><a href="https://www.coindesk.com/" target="_blank" rel="noreferrer">CoinDesk</a><a href="https://www.forexfactory.com/calendar" target="_blank" rel="noreferrer">Calendar</a></span></footer>
    </div>
  );
}
