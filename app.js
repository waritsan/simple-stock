const STORAGE_KEY = "pulse-portfolio-data-v3";
const API_REFRESH_MS = 5 * 60 * 1000;

const PERIODS = {
  week: { label: "Last week", copy: "Measured against the most recent weekly snapshot." },
  month: { label: "Last month", copy: "This is the clearest cloud-cost style comparison." },
  threeMonths: { label: "3 months", copy: "Useful for spotting sustained trend shifts." },
  sixMonths: { label: "6 months", copy: "Shows the mid-term impact on the portfolio." },
  year: { label: "1 year", copy: "Highlights the long-term spread in your holdings." },
};

const WINDOW_DAYS = {
  week: 7,
  month: 30,
  threeMonths: 90,
  sixMonths: 180,
  year: 365,
};

const DEFAULT_PORTFOLIO = [
  {
    id: "aapl",
    symbol: "AAPL",
    name: "Apple Inc.",
    shares: 24,
    currentPrice: 214.12,
    history: { week: 210.04, month: 202.8, threeMonths: 189.42, sixMonths: 175.66, year: 162.31 },
  },
  {
    id: "msft",
    symbol: "MSFT",
    name: "Microsoft Corp.",
    shares: 12,
    currentPrice: 468.55,
    history: { week: 462.18, month: 450.08, threeMonths: 425.62, sixMonths: 401.15, year: 374.92 },
  },
  {
    id: "nvda",
    symbol: "NVDA",
    name: "NVIDIA Corp.",
    shares: 18,
    currentPrice: 126.77,
    history: { week: 122.41, month: 115.82, threeMonths: 104.28, sixMonths: 92.76, year: 78.54 },
  },
  {
    id: "amzn",
    symbol: "AMZN",
    name: "Amazon.com Inc.",
    shares: 16,
    currentPrice: 197.88,
    history: { week: 194.44, month: 189.13, threeMonths: 180.22, sixMonths: 170.37, year: 151.04 },
  },
  {
    id: "googl",
    symbol: "GOOGL",
    name: "Alphabet Inc.",
    shares: 20,
    currentPrice: 182.44,
    history: { week: 180.11, month: 173.92, threeMonths: 167.08, sixMonths: 155.4, year: 137.82 },
  },
];

const FALLBACK_BY_SYMBOL = new Map(DEFAULT_PORTFOLIO.map((holding) => [holding.symbol, holding]));

const formatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

function money(value, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "USD",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

const state = {
  period: "week",
  portfolio: loadPortfolio(),
  liveStatus: "loading",
  liveMessage: "Loading live market data...",
  liveError: "",
  lastUpdated: null,
  syncInFlight: false,
};

const elements = {
  current: document.getElementById("portfolio-current"),
  currentNote: document.getElementById("portfolio-current-note"),
  delta: document.getElementById("portfolio-delta"),
  deltaNote: document.getElementById("portfolio-delta-note"),
  largestPosition: document.getElementById("largest-position"),
  largestPositionNote: document.getElementById("largest-position-note"),
  selectedPeriodTitle: document.getElementById("selected-period-title"),
  selectedPeriodCopy: document.getElementById("selected-period-copy"),
  selectedPeriodValue: document.getElementById("selected-period-value"),
  selectedPeriodDelta: document.getElementById("selected-period-delta"),
  portfolioBody: document.getElementById("portfolio-body"),
  rankingList: document.getElementById("ranking-list"),
  periodTabs: document.getElementById("period-tabs"),
  holdingForm: document.getElementById("holding-form"),
  resetDemo: document.getElementById("reset-demo"),
  liveStatus: document.getElementById("live-status"),
  refreshLive: document.getElementById("refresh-live"),
};

function clone(value) {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value));
}

function fallbackHolding(symbol) {
  return FALLBACK_BY_SYMBOL.get(String(symbol).toUpperCase()) ?? null;
}

function loadPortfolio() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return clone(DEFAULT_PORTFOLIO);
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return clone(DEFAULT_PORTFOLIO);
    }

    const normalized = parsed.map(normalizeHolding).filter(Boolean);
    return normalized.length > 0 ? normalized : clone(DEFAULT_PORTFOLIO);
  } catch {
    return clone(DEFAULT_PORTFOLIO);
  }
}

function normalizeHolding(holding) {
  if (!holding || typeof holding !== "object") {
    return null;
  }

  const symbol = String(holding.symbol ?? "").trim().toUpperCase();
  const fallback = fallbackHolding(symbol);
  const history = holding.history ?? {};

  const normalized = {
    id: String(holding.id ?? `${symbol || "stock"}-${Date.now()}`),
    symbol,
    name: String(holding.name ?? fallback?.name ?? symbol).trim(),
    currency: String(holding.currency ?? fallback?.currency ?? "USD").toUpperCase(),
    shares: Number.isFinite(Number(holding.shares)) ? Number(holding.shares) : 0,
    currentPrice: Number.isFinite(Number(holding.currentPrice))
      ? Number(holding.currentPrice)
      : Number(fallback?.currentPrice ?? 0),
    history: {
      week: Number.isFinite(Number(history.week)) ? Number(history.week) : Number(fallback?.history?.week ?? 0),
      month: Number.isFinite(Number(history.month)) ? Number(history.month) : Number(fallback?.history?.month ?? 0),
      threeMonths: Number.isFinite(Number(history.threeMonths))
        ? Number(history.threeMonths)
        : Number(fallback?.history?.threeMonths ?? 0),
      sixMonths: Number.isFinite(Number(history.sixMonths))
        ? Number(history.sixMonths)
        : Number(fallback?.history?.sixMonths ?? 0),
      year: Number.isFinite(Number(history.year)) ? Number(history.year) : Number(fallback?.history?.year ?? 0),
    },
  };

  if (!normalized.symbol) {
    return null;
  }

  return normalized;
}

function savePortfolio() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.portfolio));
  } catch {
    // Ignore storage errors; the app still works for the session.
  }
}

function signedMoney(value, currency = "USD") {
  return `${value >= 0 ? "+" : "-"}${money(Math.abs(value), currency)}`;
}

function portfolioDisplayCurrency() {
  const currencies = [...new Set(state.portfolio.map((holding) => String(holding.currency || "USD").toUpperCase()))];
  return currencies.length === 1 ? currencies[0] : "USD";
}

function percentChange(current, previous) {
  if (!previous) {
    return 0;
  }

  return ((current - previous) / previous) * 100;
}

function deltaClass(delta) {
  if (Math.abs(delta) < 0.005) {
    return "neutral";
  }

  return delta >= 0 ? "positive" : "negative";
}

function buildSeries(holding) {
  return [
    holding.history.year,
    holding.history.sixMonths,
    holding.history.threeMonths,
    holding.history.month,
    holding.history.week,
    holding.currentPrice,
  ];
}

function sparkPath(values, width = 120, height = 36) {
  const safeValues = values.map((value) => Number(value) || 0);
  const min = Math.min(...safeValues);
  const max = Math.max(...safeValues);
  const spread = max - min || 1;
  const step = width / Math.max(safeValues.length - 1, 1);

  return safeValues
    .map((value, index) => {
      const x = (index * step).toFixed(2);
      const y = (height - ((value - min) / spread) * (height - 4) - 2).toFixed(2);
      return `${index === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");
}

function dateAtDaysAgo(daysAgo) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return date;
}

function parseHistoricalRecords(raw) {
  const records = Array.isArray(raw) ? raw : raw?.historical ?? raw?.data ?? [];

  return records
    .map((record) => {
      const close = Number(record.close ?? record.adjClose ?? record.price ?? record.value);
      const date = record.date ?? record.datetime ?? record.timestamp;
      return { close, date };
    })
    .filter((record) => record.date && Number.isFinite(record.close))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

function closestHistoricalPrice(records, daysAgo) {
  if (!records.length) {
    return 0;
  }

  const target = dateAtDaysAgo(daysAgo);
  let candidate = records[0].close;

  for (const record of records) {
    const date = new Date(record.date);
    if (date <= target) {
      candidate = record.close;
      continue;
    }

    break;
  }

  return candidate;
}

function buildHistoricalSnapshot(records, fallbackHistory) {
  if (!records.length) {
    return clone(fallbackHistory);
  }

  const latestClose = records[records.length - 1].close;
  const nextHistory = {
    week: closestHistoricalPrice(records, WINDOW_DAYS.week),
    month: closestHistoricalPrice(records, WINDOW_DAYS.month),
    threeMonths: closestHistoricalPrice(records, WINDOW_DAYS.threeMonths),
    sixMonths: closestHistoricalPrice(records, WINDOW_DAYS.sixMonths),
    year: closestHistoricalPrice(records, WINDOW_DAYS.year),
  };

  return Object.fromEntries(
    Object.entries(nextHistory).map(([key, value]) => [key, value || latestClose || Number(fallbackHistory?.[key] ?? 0)]),
  );
}

function mergeLiveHolding(holding, live) {
  return normalizeHolding({
    ...holding,
    symbol: live.symbol ?? holding.symbol,
    name: live.name ?? holding.name,
    currency: live.currency ?? holding.currency,
    currentPrice: Number.isFinite(Number(live.currentPrice)) ? Number(live.currentPrice) : holding.currentPrice,
    history: live.history ?? holding.history,
  });
}

function computeHoldingSnapshot(holding, period) {
  const currentValue = holding.currentPrice * holding.shares;
  const periodPrice = holding.history[period] ?? 0;
  const periodValue = periodPrice * holding.shares;
  const delta = currentValue - periodValue;

  return {
    currentValue,
    periodPrice,
    periodValue,
    delta,
    percent: percentChange(currentValue, periodValue),
  };
}

function computePortfolioSnapshot(period) {
  return state.portfolio.reduce(
    (acc, holding) => {
      const snapshot = computeHoldingSnapshot(holding, period);
      acc.currentValue += snapshot.currentValue;
      acc.periodValue += snapshot.periodValue;
      acc.delta += snapshot.delta;
      if (!acc.largestPosition || snapshot.currentValue > acc.largestPosition.currentValue) {
        acc.largestPosition = {
          symbol: holding.symbol,
          name: holding.name,
          shares: holding.shares,
          currentValue: snapshot.currentValue,
        };
      }
      return acc;
    },
    {
      currentValue: 0,
      periodValue: 0,
      delta: 0,
      largestPosition: null,
    },
  );
}

function statusMessage() {
  if (state.liveStatus === "live" && state.lastUpdated) {
    return `Live data synced ${new Date(state.lastUpdated).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  }

  if (state.liveStatus === "demo") {
    return "Using demo values until live data is configured.";
  }

  if (state.liveStatus === "stale") {
    return "Showing cached live values for now.";
  }

  if (state.syncInFlight) {
    return "Refreshing live market data...";
  }

  return state.liveMessage;
}

function renderLiveStatus() {
  const text = statusMessage();
  elements.liveStatus.textContent = text;
  elements.liveStatus.dataset.state = state.liveStatus;

  if (state.liveStatus === "live") {
    elements.liveStatus.style.background = "rgba(102, 212, 184, 0.13)";
    elements.liveStatus.style.borderColor = "rgba(102, 212, 184, 0.22)";
    elements.liveStatus.style.color = "var(--positive)";
  } else if (state.liveStatus === "stale") {
    elements.liveStatus.style.background = "rgba(255, 202, 122, 0.14)";
    elements.liveStatus.style.borderColor = "rgba(255, 202, 122, 0.25)";
    elements.liveStatus.style.color = "var(--warning)";
  } else {
    elements.liveStatus.style.background = "rgba(255, 255, 255, 0.05)";
    elements.liveStatus.style.borderColor = "rgba(162, 188, 222, 0.14)";
    elements.liveStatus.style.color = "var(--muted)";
  }
}

function render() {
  const snapshot = computePortfolioSnapshot(state.period);
  const periodLabel = PERIODS[state.period].label;
  const periodCopy = PERIODS[state.period].copy;
  const portfolioCurrency = portfolioDisplayCurrency();

  elements.current.textContent = money(snapshot.currentValue, portfolioCurrency);
  elements.currentNote.textContent = `${state.portfolio.length} holdings tracked. ${statusMessage()}`;
  elements.delta.textContent = signedMoney(snapshot.delta, portfolioCurrency);
  elements.delta.className = `metric-value ${deltaClass(snapshot.delta)}`;
  elements.deltaNote.textContent = `${periodLabel} snapshot value: ${money(snapshot.periodValue, portfolioCurrency)}`;

  if (snapshot.largestPosition) {
    elements.largestPosition.textContent = money(snapshot.largestPosition.currentValue, portfolioCurrency);
    elements.largestPositionNote.textContent = `${snapshot.largestPosition.symbol} · ${snapshot.largestPosition.shares} shares`;
  }

  elements.selectedPeriodTitle.textContent = periodLabel;
  elements.selectedPeriodCopy.textContent = periodCopy;
  elements.selectedPeriodValue.textContent = money(snapshot.periodValue, portfolioCurrency);
  elements.selectedPeriodDelta.textContent = signedMoney(snapshot.delta, portfolioCurrency);
  elements.selectedPeriodDelta.className = deltaClass(snapshot.delta);

  renderPortfolioTable();
  renderRanking(snapshot);
  renderTabs();
  renderLiveStatus();
}

function renderPortfolioTable() {
  const sorted = [...state.portfolio].sort((a, b) => b.currentPrice * b.shares - a.currentPrice * a.shares);

  elements.portfolioBody.innerHTML = sorted
    .map((holding) => {
      const metrics = Object.fromEntries(
        Object.keys(PERIODS).map((period) => [period, computeHoldingSnapshot(holding, period)]),
      );
      const trendPath = sparkPath(buildSeries(holding));
      const symbolInitials = holding.symbol.slice(0, 2);

      return `
        <tr>
          <td>
            <div class="stock-cell">
              <div class="stock-badge">${symbolInitials}</div>
              <div class="stock-meta">
                <strong>${holding.symbol}</strong>
                <span>${holding.name}</span>
              </div>
            </div>
          </td>
          <td class="numeric">${holding.shares.toFixed(2)}</td>
          <td class="numeric">
            <div class="price-stack">
              <strong>${money(holding.currentPrice, holding.currency || "USD")}</strong>
              <span class="delta ${deltaClass(metrics[state.period].delta)}">${signedMoney(metrics[state.period].delta, holding.currency || "USD")}</span>
            </div>
          </td>
          ${Object.entries(metrics)
            .map(([period, metric]) => {
              const selected = period === state.period ? "is-selected" : "";
              const change = metric.percent >= 0 ? `+${metric.percent.toFixed(1)}%` : `${metric.percent.toFixed(1)}%`;
              return `
                <td class="numeric">
                  <div class="period-chip ${selected}">
                    <strong>${money(metric.periodPrice, holding.currency || "USD")}</strong>
                    <span class="${deltaClass(metric.delta)}">${change}</span>
                  </div>
                </td>
              `;
            })
            .join("")}
        </tr>
        <tr class="spark-row">
          <td colspan="8">
            <svg class="sparkline" viewBox="0 0 120 36" aria-label="${holding.symbol} trend line" role="img">
              <path d="${trendPath}"></path>
            </svg>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderRanking(snapshot) {
  const portfolioCurrency = portfolioDisplayCurrency();
  const ranking = [...state.portfolio]
    .map((holding) => {
      const currentValue = holding.currentPrice * holding.shares;
      const periodValue = holding.history[state.period] * holding.shares;
      return {
        holding,
        currentValue,
        periodValue,
      };
    })
    .sort((a, b) => b.currentValue - a.currentValue)
    .slice(0, 4);

  elements.rankingList.innerHTML = ranking
    .map(({ holding, currentValue, periodValue }) => {
      const delta = currentValue - periodValue;
      const deltaPercent = percentChange(currentValue, periodValue);
      return `
        <article class="ranking-item">
          <div class="ranking-row">
            <div>
              <strong>${holding.symbol}</strong>
              <div class="rank-subtext">${holding.name}</div>
            </div>
            <div class="numeric">
              <span class="ranking-value">${money(currentValue, holding.currency || "USD")}</span>
              <div class="delta ${deltaClass(delta)}">
                ${delta >= 0 ? "+" : ""}${money(delta, holding.currency || "USD")} (${deltaPercent >= 0 ? "+" : ""}${deltaPercent.toFixed(1)}%)
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  elements.largestPosition.textContent = snapshot.largestPosition ? money(snapshot.largestPosition.currentValue, portfolioCurrency) : money(0, "USD");
}

function renderTabs() {
  elements.periodTabs.querySelectorAll("[data-period]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.period === state.period);
  });
}

function updatePeriod(period) {
  state.period = period;
  render();
}

const API_BASE_URL = window.__API_BASE_URL__ || "/";

function buildApiUrl(path) {
  const normalizedPath = String(path).startsWith("/") ? String(path) : `/${path}`;
  return `${API_BASE_URL.replace(/\/$/, "")}${normalizedPath}`;
}

async function apiJson(path) {
  const response = await fetch(buildApiUrl(path), { headers: { Accept: "application/json" } });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || payload.message || `Request failed: ${response.status}`);
  }

  return payload;
}

async function resolveHolding(query) {
  try {
    const payload = await apiJson(`/api/resolve?query=${encodeURIComponent(query)}`);
    if (payload?.symbol) {
      return {
        symbol: String(payload.symbol).toUpperCase(),
        name: payload.name ?? payload.symbol,
        currency: String(payload.currency ?? "USD").toUpperCase(),
      };
    }
  } catch {
    // Fall through to local fallback.
  }

  return {
    symbol: query.trim().toUpperCase(),
    name: query.trim(),
  };
}

function applyLivePortfolioData(payload) {
  const bySymbol = payload.bySymbol ?? {};
  state.portfolio = state.portfolio.map((holding) => {
    const live = bySymbol[holding.symbol];
    if (!live) {
      return holding;
    }

    return mergeLiveHolding(holding, live) ?? holding;
  });
  state.lastUpdated = payload.updatedAt ?? new Date().toISOString();
  state.liveStatus = "live";
  state.liveMessage = "Live market data loaded.";
  state.liveError = "";
  savePortfolio();
  render();
}

async function syncPortfolio() {
  if (state.syncInFlight) {
    return;
  }

  state.syncInFlight = true;
  state.liveMessage = "Refreshing live market data...";
  render();

  const symbols = [...new Set(state.portfolio.map((holding) => holding.symbol).filter(Boolean))];
  if (!symbols.length) {
    state.liveStatus = "demo";
    state.liveMessage = "No holdings to sync.";
    state.syncInFlight = false;
    render();
    return;
  }

  try {
    const payload = await apiJson(`/api/portfolio?symbols=${encodeURIComponent(symbols.join(","))}`);
    applyLivePortfolioData(payload);
  } catch (error) {
    state.liveStatus = state.lastUpdated ? "stale" : "demo";
    state.liveMessage = state.lastUpdated
      ? "Showing cached live values."
      : "Live API unavailable. Showing demo values.";
    state.liveError = error.message;
    render();
  } finally {
    state.syncInFlight = false;
    renderLiveStatus();
  }
}

async function handleHoldingSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget ?? elements.holdingForm;
  if (!(form instanceof HTMLFormElement)) {
    return;
  }

  const formData = new FormData(form);
  const query = String(formData.get("query") ?? "").trim();
  const shares = Number(formData.get("shares"));

  if (!query || !Number.isFinite(shares) || shares <= 0) {
    return;
  }

  try {
    const resolved = await resolveHolding(query);
    const fallback = fallbackHolding(resolved.symbol);
    const holding = normalizeHolding({
      id: `${resolved.symbol.toLowerCase()}-${Date.now()}`,
      symbol: resolved.symbol,
      name: resolved.name || fallback?.name || resolved.symbol,
      currency: resolved.currency || fallback?.currency || "USD",
      shares,
      currentPrice: fallback?.currentPrice ?? 0,
      history: fallback?.history ?? { week: 0, month: 0, threeMonths: 0, sixMonths: 0, year: 0 },
    });

    if (!holding) {
      return;
    }

    state.portfolio = [holding, ...state.portfolio.filter((item) => item.symbol !== holding.symbol)];
    savePortfolio();
    form.reset();
    render();
    await syncPortfolio();
  } catch (error) {
    state.liveStatus = state.lastUpdated ? "stale" : "demo";
    state.liveMessage = `Could not add ${query}.`;
    state.liveError = error.message;
    render();
  }
}

function resetDemoData() {
  state.portfolio = clone(DEFAULT_PORTFOLIO);
  savePortfolio();
  render();
  syncPortfolio();
}

elements.periodTabs.addEventListener("click", (event) => {
  const button = event.target.closest("[data-period]");
  if (!button) {
    return;
  }

  updatePeriod(button.dataset.period);
});

elements.holdingForm.addEventListener("submit", handleHoldingSubmit);
elements.resetDemo.addEventListener("click", resetDemoData);
elements.refreshLive.addEventListener("click", syncPortfolio);

render();
syncPortfolio();
window.setInterval(syncPortfolio, API_REFRESH_MS);
