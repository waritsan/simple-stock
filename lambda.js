const API_KEY = process.env.FMP_API_KEY || "";

const SYMBOL_FALLBACKS = new Map([
  ["AAPL", { symbol: "AAPL", name: "Apple Inc." }],
  ["VZ", { symbol: "VZ", name: "Verizon Communications Inc." }],
  ["VERIZON", { symbol: "VZ", name: "Verizon Communications Inc." }],
  ["MSFT", { symbol: "MSFT", name: "Microsoft Corp." }],
  ["NVDA", { symbol: "NVDA", name: "NVIDIA Corp." }],
  ["AMZN", { symbol: "AMZN", name: "Amazon.com Inc." }],
  ["GOOGL", { symbol: "GOOGL", name: "Alphabet Inc." }],
  ["GOOG", { symbol: "GOOG", name: "Alphabet Inc." }],
  ["META", { symbol: "META", name: "Meta Platforms Inc." }],
  ["TSLA", { symbol: "TSLA", name: "Tesla Inc." }],
  ["NFLX", { symbol: "NFLX", name: "Netflix Inc." }],
  ["AMD", { symbol: "AMD", name: "Advanced Micro Devices Inc." }],
  ["INTC", { symbol: "INTC", name: "Intel Corp." }],
  ["IBM", { symbol: "IBM", name: "International Business Machines Corp." }],
  ["ORCL", { symbol: "ORCL", name: "Oracle Corp." }],
  ["DIS", { symbol: "DIS", name: "The Walt Disney Co." }],
  ["PYPL", { symbol: "PYPL", name: "PayPal Holdings Inc." }],
  ["SHOP", { symbol: "SHOP", name: "Shopify Inc." }],
  ["SNOW", { symbol: "SNOW", name: "Snowflake Inc." }],
  ["CRM", { symbol: "CRM", name: "Salesforce Inc." }],
  ["UBER", { symbol: "UBER", name: "Uber Technologies Inc." }],
  ["SPY", { symbol: "SPY", name: "SPDR S&P 500 ETF Trust" }],
  ["QQQ", { symbol: "QQQ", name: "Invesco NASDAQ 100 ETF" }],
  ["7203.T", { symbol: "7203.T", name: "Toyota Motor Corporation", currency: "JPY" }],
  ["005930.KS", { symbol: "005930.KS", name: "Samsung Electronics Co., Ltd.", currency: "KRW" }],
  ["AOT", { symbol: "AOT.BK", name: "Airports of Thailand Public Company Limited", currency: "THB" }],
  ["AOT.BK", { symbol: "AOT.BK", name: "Airports of Thailand Public Company Limited", currency: "THB" }],
  ["PTT", { symbol: "PTT.BK", name: "PTT Public Company Limited", currency: "THB" }],
  ["PTT.BK", { symbol: "PTT.BK", name: "PTT Public Company Limited", currency: "THB" }],
]);

const DEFAULT_PORTFOLIO = new Map([
  [
    "AAPL",
    {
      name: "Apple Inc.",
      history: { week: 210.04, month: 202.8, threeMonths: 189.42, sixMonths: 175.66, year: 162.31 },
    },
  ],
  [
    "MSFT",
    {
      name: "Microsoft Corp.",
      history: { week: 462.18, month: 450.08, threeMonths: 425.62, sixMonths: 401.15, year: 374.92 },
    },
  ],
  [
    "NVDA",
    {
      name: "NVIDIA Corp.",
      history: { week: 122.41, month: 115.82, threeMonths: 104.28, sixMonths: 92.76, year: 78.54 },
    },
  ],
  [
    "AMZN",
    {
      name: "Amazon.com Inc.",
      history: { week: 194.44, month: 189.13, threeMonths: 180.22, sixMonths: 170.37, year: 151.04 },
    },
  ],
  [
    "GOOGL",
    {
      name: "Alphabet Inc.",
      history: { week: 180.11, month: 173.92, threeMonths: 167.08, sixMonths: 155.4, year: 137.82 },
    },
  ],
  [
    "VZ",
    {
      name: "Verizon Communications Inc.",
      history: { week: 42.12, month: 40.88, threeMonths: 38.74, sixMonths: 35.61, year: 31.52 },
    },
  ],
  [
    "VERIZON",
    {
      name: "Verizon Communications Inc.",
      history: { week: 42.12, month: 40.88, threeMonths: 38.74, sixMonths: 35.61, year: 31.52 },
    },
  ],
]);

function fallbackHolding(symbol) {
  return DEFAULT_PORTFOLIO.get(String(symbol).toUpperCase()) ?? null;
}

function fallbackResolvedSymbol(input) {
  const trimmed = String(input ?? "").trim();
  if (!trimmed) {
    return null;
  }

  const normalized = trimmed.toUpperCase();
  const knownTicker = SYMBOL_FALLBACKS.get(normalized);
  if (knownTicker) {
    return knownTicker;
  }

  const portfolioEntry = DEFAULT_PORTFOLIO.get(normalized);
  if (portfolioEntry) {
    return { symbol: normalized, name: portfolioEntry.name };
  }

  if (/^[A-Z.]{1,5}$/.test(normalized)) {
    const maybeTicker = normalized.replace(/\./g, "");
    if (SYMBOL_FALLBACKS.has(maybeTicker)) {
      return SYMBOL_FALLBACKS.get(maybeTicker);
    }
  }

  const byName = Array.from(SYMBOL_FALLBACKS.values()).find((item) => item.name.toUpperCase() === normalized);
  if (byName) {
    return byName;
  }

  const byQuery = Array.from(SYMBOL_FALLBACKS.entries()).find(([symbol, item]) => {
    const name = item.name.toUpperCase();
    const normalizedName = name.replace(/ INC\.?| CORP\.?| CO\.?| LTD\.?| LIMITED| LLC\.?| PLC\.?/g, "").trim();
    return name.includes(normalized) || normalized.includes(name) || normalizedName.includes(normalized) || normalized.includes(normalizedName) || symbol.includes(normalized);
  });

  if (byQuery) {
    return byQuery[1];
  }

  const simpleMatch = Array.from(SYMBOL_FALLBACKS.entries()).find(([symbol, item]) => {
    const name = item.name.toUpperCase();
    const baseName = name.replace(/ INC\.?| CORP\.?| CO\.?| LLC\.?| LTD\.?| PLC\.?/g, "").trim();
    return baseName.includes(normalized) || normalized.includes(baseName);
  });

  return simpleMatch ? simpleMatch[1] : null;
}

async function resolveSymbolWithFallback(query, fetcher) {
  try {
    return await fetcher();
  } catch (error) {
    const message = String(error?.message || error || "");
    const shouldFallback = message.includes("429") || message.includes("rate") || message.includes("Too Many Requests");
    if (!shouldFallback) {
      throw error;
    }

    const fallback = fallbackResolvedSymbol(query);
    if (fallback) {
      return {
        ...fallback,
        currency: fallback.currency || "USD",
      };
    }

    return {
      symbol: String(query ?? "").trim().toUpperCase(),
      name: String(query ?? "").trim(),
    };
  }
}

function jsonResponse(statusCode, payload, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type,Authorization",
      "Access-Control-Allow-Methods": "GET,OPTIONS",
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
  };
}

function textResponse(statusCode, text, contentType = "text/plain; charset=utf-8") {
  return {
    statusCode,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type,Authorization",
      "Access-Control-Allow-Methods": "GET,OPTIONS",
    },
    body: text,
  };
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
    },
  });

  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }

  if (!response.ok) {
    const message = payload?.error ?? payload?.message ?? `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return payload;
}

function makeYahooUrl(symbol, range = "1d", interval = "1d") {
  const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
  url.searchParams.set("interval", interval);
  url.searchParams.set("range", range);
  url.searchParams.set("includeAdjustedClose", "true");
  return url;
}

function normalizeYahooQuote(payload, fallbackSymbol) {
  const result = payload?.chart?.result?.[0];
  const meta = result?.meta || {};
  const quoteSymbol = String(meta.symbol || fallbackSymbol || "").toUpperCase();
  if (!quoteSymbol) {
    return null;
  }

  const quoteSeries = result?.indicators?.quote?.[0];
  const lastClose = Array.isArray(quoteSeries?.close) ? quoteSeries.close[quoteSeries.close.length - 1] : undefined;
  const price = Number(meta.regularMarketPrice ?? meta.previousClose ?? lastClose ?? 0);

  return {
    symbol: quoteSymbol,
    name: String(meta.shortName || meta.longName || quoteSymbol),
    currency: String(meta.currency || "USD"),
    currentPrice: Number.isFinite(price) ? price : 0,
  };
}

function extractYahooHistoricalRecords(payload) {
  const result = payload?.chart?.result?.[0];
  const timestamps = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const quoteSeries = result?.indicators?.quote?.[0];
  const closes = Array.isArray(quoteSeries?.close) ? quoteSeries.close : [];

  return timestamps
    .map((timestamp, index) => {
      const close = Number(closes[index]);
      const date = timestamp ? new Date(Number(timestamp) * 1000).toISOString() : null;
      return { close, date };
    })
    .filter((record) => record.date && Number.isFinite(record.close))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

function makeFmpUrl(route, params = {}) {
  if (!API_KEY) {
    throw new Error("Set FMP_API_KEY to enable live market data.");
  }

  const url = new URL(`https://financialmodelingprep.com${route}`);
  url.searchParams.set("apikey", API_KEY);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value).length > 0) {
      url.searchParams.set(key, value);
    }
  }

  return url;
}

function normalizeQuote(quote) {
  if (!quote || typeof quote !== "object") {
    return null;
  }

  const symbol = String(quote.symbol ?? "").toUpperCase();
  if (!symbol) {
    return null;
  }

  const fallback = fallbackHolding(symbol);
  const price = Number(quote.price ?? quote.lastPrice ?? quote.previousClose ?? quote.close ?? fallback?.history?.week ?? 0);

  return {
    symbol,
    name: String(quote.name ?? fallback?.name ?? symbol),
    currency: String(quote.currency ?? quote.currencyCode ?? "USD"),
    currentPrice: Number.isFinite(price) ? price : 0,
  };
}

function extractHistoricalRecords(raw) {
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

function dateAtDaysAgo(daysAgo) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return date;
}

function priceAtOrBefore(records, daysAgo) {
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

function buildHistory(records, fallbackHistory) {
  if (!records.length) {
    return fallbackHistory ?? { week: 0, month: 0, threeMonths: 0, sixMonths: 0, year: 0 };
  }

  const latestClose = records[records.length - 1].close;
  const history = {
    week: priceAtOrBefore(records, 7),
    month: priceAtOrBefore(records, 30),
    threeMonths: priceAtOrBefore(records, 90),
    sixMonths: priceAtOrBefore(records, 180),
    year: priceAtOrBefore(records, 365),
  };

  return Object.fromEntries(
    Object.entries(history).map(([period, value]) => [period, value || latestClose || Number(fallbackHistory?.[period] ?? 0)]),
  );
}

async function fetchQuote(symbol) {
  const fallback = fallbackHolding(symbol);
  const normalizedSymbol = String(symbol).toUpperCase();

  try {
    const payload = await fetchJson(makeYahooUrl(normalizedSymbol));
    const yahooQuote = normalizeYahooQuote(payload, normalizedSymbol);
    if (yahooQuote) {
      return yahooQuote;
    }
  } catch {
    // Fall back to the built-in values below.
  }

  try {
    if (!API_KEY) {
      throw new Error("FMP API key is not configured.");
    }

    const url = makeFmpUrl("/stable/quote", { symbol: normalizedSymbol });
    const payload = await fetchJson(url);
    const list = Array.isArray(payload) ? payload : payload?.data ?? [];
    return normalizeQuote(list[0]) ?? {
      symbol: normalizedSymbol,
      name: fallback?.name ?? normalizedSymbol,
      currentPrice: fallback?.history?.week ?? 0,
    };
  } catch {
    return {
      symbol: normalizedSymbol,
      name: fallback?.name ?? normalizedSymbol,
      currency: "USD",
      currency: "USD",
      currentPrice: fallback?.history?.week ?? 0,
    };
  }
}

async function fetchQuotes(symbols) {
  const results = await Promise.allSettled(symbols.map((symbol) => fetchQuote(symbol)));
  return new Map(
    results
      .map((result, index) => [symbols[index], result.status === "fulfilled" ? result.value : null])
      .filter(([symbol, quote]) => symbol && quote),
  );
}

async function fetchHistorical(symbol) {
  const normalizedSymbol = String(symbol).toUpperCase();

  try {
    const payload = await fetchJson(makeYahooUrl(normalizedSymbol, "5y", "1d"));
    const records = extractYahooHistoricalRecords(payload);
    if (records.length) {
      return records;
    }
  } catch {
    // Fall back to FMP if Yahoo is unavailable.
  }

  if (!API_KEY) {
    return [];
  }

  const url = makeFmpUrl("/stable/historical-price-eod/full", { symbol: normalizedSymbol });
  const payload = await fetchJson(url);
  return extractHistoricalRecords(payload);
}

function chooseBestSearchMatch(list, query) {
  const normalizedQuery = String(query).toUpperCase();
  const usExchanges = new Set(["NASDAQ", "NYSE", "AMEX"]);

  return (
    list.find((item) => String(item.symbol ?? "").toUpperCase() === normalizedQuery) ||
    list.find((item) => item.currency === "USD" && usExchanges.has(item.exchange)) ||
    list.find(Boolean)
  );
}

async function resolveSymbol(query) {
  const trimmed = String(query ?? "").trim();
  if (!trimmed) {
    return null;
  }

  const fallback = fallbackResolvedSymbol(trimmed);
  if (fallback) {
    return {
      ...fallback,
      currency: fallback.currency || "USD",
    };
  }

  if (!API_KEY) {
    return {
      symbol: trimmed.toUpperCase(),
      name: trimmed,
    };
  }

  return resolveSymbolWithFallback(trimmed, async () => {
    const symbolPayload = await fetchJson(makeFmpUrl("/stable/search-symbol", { query: trimmed }));
    const symbolList = Array.isArray(symbolPayload) ? symbolPayload : symbolPayload?.data ?? [];
    let match = chooseBestSearchMatch(symbolList, trimmed);

    if (!match) {
      const namePayload = await fetchJson(makeFmpUrl("/stable/search-name", { query: trimmed }));
      const nameList = Array.isArray(namePayload) ? namePayload : namePayload?.data ?? [];
      match = chooseBestSearchMatch(nameList, trimmed);
    }

    if (match && match.symbol) {
      return {
        symbol: String(match.symbol).toUpperCase(),
        name: String(match.name ?? match.companyName ?? match.symbol),
      };
    }

    return {
      symbol: trimmed.toUpperCase(),
      name: trimmed,
    };
  });
}

async function handleResolve(query) {
  try {
    const resolved = await resolveSymbol(query);
    console.log("RESOLVE_DEBUG", query, resolved);
    return jsonResponse(200, resolved ?? { symbol: null });
  } catch (error) {
    return jsonResponse(502, { error: error.message });
  }
}

async function handlePortfolio(symbols) {
  if (!symbols.length) {
    return jsonResponse(400, { error: "Provide at least one symbol." });
  }

  try {
    const [quoteMap, historyResults] = await Promise.all([
      fetchQuotes(symbols),
      Promise.allSettled(symbols.map((symbol) => fetchHistorical(symbol))),
    ]);

    const bySymbol = {};
    symbols.forEach((symbol, index) => {
      const quote = quoteMap.get(symbol);
      const historyResult = historyResults[index];
      const records = historyResult.status === "fulfilled" ? historyResult.value : [];
      const fallback = fallbackHolding(symbol);
      const history = buildHistory(records, fallback?.history);
      const currentPrice = quote?.currentPrice || records[records.length - 1]?.close || fallback?.history?.week || 0;

      bySymbol[symbol] = {
        symbol,
        name: quote?.name || fallback?.name || symbol,
        currency: quote?.currency || "USD",
        currentPrice: Number(currentPrice) || 0,
        history,
      };
    });

    return jsonResponse(200, {
      updatedAt: new Date().toISOString(),
      bySymbol,
    });
  } catch (error) {
    return jsonResponse(502, { error: error.message });
  }
}

exports.handler = async (event) => {
  const requestPath = event.rawPath || event.path || "/";
  const method = event.requestContext?.http?.method || event.httpMethod || "GET";

  if (method === "OPTIONS") {
    return textResponse(200, "", "text/plain; charset=utf-8");
  }

  if (method !== "GET") {
    return jsonResponse(405, { error: "Method not allowed." });
  }

  if (requestPath === "/api/resolve") {
    const query = event.queryStringParameters?.query || "";
    return handleResolve(query);
  }

  if (requestPath === "/api/portfolio") {
    const symbols = String(event.queryStringParameters?.symbols || "")
      .split(",")
      .map((symbol) => symbol.trim().toUpperCase())
      .filter(Boolean);
    return handlePortfolio(symbols);
  }

  return textResponse(404, "Not found");
};

exports.resolveSymbolWithFallback = resolveSymbolWithFallback;
exports.normalizeYahooQuote = normalizeYahooQuote;
