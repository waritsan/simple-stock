const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const PORT = Number(process.env.PORT || 4173);
const ROOT = process.cwd();
const API_KEY = process.env.FMP_API_KEY || "";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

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
]);

function fallbackHolding(symbol) {
  return DEFAULT_PORTFOLIO.get(String(symbol).toUpperCase()) ?? null;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function sendText(res, statusCode, text, contentType = "text/plain; charset=utf-8") {
  res.writeHead(statusCode, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
  });
  res.end(text);
}

function contentType(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

async function readFileIfExists(filePath) {
  try {
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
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
  const normalizedSymbol = String(symbol).toUpperCase();
  const fallback = fallbackHolding(normalizedSymbol);

  try {
    const payload = await fetchJson(makeYahooUrl(normalizedSymbol));
    const yahooQuote = normalizeYahooQuote(payload, normalizedSymbol);
    if (yahooQuote) {
      return yahooQuote;
    }
  } catch {
    // Fall back to the built-in values below.
  }

  if (!API_KEY) {
    return {
      symbol: normalizedSymbol,
      name: fallback?.name ?? normalizedSymbol,
      currentPrice: fallback?.history?.week ?? 0,
    };
  }

  try {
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
      currency: String(match.currency ?? match.currencyCode ?? "USD").toUpperCase(),
    };
  }

  return {
    symbol: trimmed.toUpperCase(),
    name: trimmed,
    currency: "USD",
  };
}

async function handleApiResolve(res, url) {
  if (!API_KEY) {
    sendJson(res, 503, { error: "Set FMP_API_KEY to enable live market data." });
    return;
  }

  const query = url.searchParams.get("query") || "";
  try {
    const resolved = await resolveSymbol(query);
    sendJson(res, 200, resolved ?? { symbol: null });
  } catch (error) {
    sendJson(res, 502, { error: error.message });
  }
}

async function handleApiPortfolio(res, url) {
  if (!API_KEY) {
    sendJson(res, 503, { error: "Set FMP_API_KEY to enable live market data." });
    return;
  }

  const symbols = String(url.searchParams.get("symbols") || "")
    .split(",")
    .map((symbol) => symbol.trim().toUpperCase())
    .filter(Boolean);

  if (!symbols.length) {
    sendJson(res, 400, { error: "Provide at least one symbol." });
    return;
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
        currentPrice: Number(currentPrice) || 0,
        history,
      };
    });

    sendJson(res, 200, {
      updatedAt: new Date().toISOString(),
      bySymbol,
    });
  } catch (error) {
    sendJson(res, 502, { error: error.message });
  }
}

async function serveStatic(req, res, url) {
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  const candidatePath = path.normalize(path.join(ROOT, pathname));

  if (!candidatePath.startsWith(ROOT)) {
    sendText(res, 403, "Forbidden");
    return;
  }

  const file = await readFileIfExists(candidatePath);
  if (!file) {
    sendText(res, 404, "Not found");
    return;
  }

  res.writeHead(200, {
    "Content-Type": contentType(candidatePath),
    "Cache-Control": "no-store",
  });
  res.end(file);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);

    if (url.pathname === "/api/resolve") {
      await handleApiResolve(res, url);
      return;
    }

    if (url.pathname === "/api/portfolio") {
      await handleApiPortfolio(res, url);
      return;
    }

    await serveStatic(req, res, url);
  } catch (error) {
    sendJson(res, 500, { error: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`PulsePortfolio running at http://127.0.0.1:${PORT}`);
  if (!API_KEY) {
    console.log("Live market data is disabled until FMP_API_KEY is set.");
  }
});
