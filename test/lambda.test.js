const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveSymbolWithFallback, normalizeYahooQuote } = require("../lambda.js");

test("falls back to a built-in symbol map when FMP returns 429", async () => {
  const result = await resolveSymbolWithFallback("Apple", async () => {
    throw new Error("Request failed with status 429");
  });

  assert.deepEqual(result, { symbol: "AAPL", name: "Apple Inc.", currency: "USD" });
});

test("keeps ticker-style input as-is when it already looks like a symbol", async () => {
  const result = await resolveSymbolWithFallback("MSFT", async () => {
    throw new Error("Request failed with status 429");
  });

  assert.deepEqual(result, { symbol: "MSFT", name: "Microsoft Corp.", currency: "USD" });
});

test("maps company names to known fallback tickers", async () => {
  const result = await resolveSymbolWithFallback("Verizon", async () => {
    throw new Error("Request failed with status 429");
  });

  assert.deepEqual(result, { symbol: "VZ", name: "Verizon Communications Inc.", currency: "USD" });
});

test("maps Toyota to its ticker for Yahoo Finance", async () => {
  const result = await resolveSymbolWithFallback("Toyota", async () => {
    throw new Error("Request failed with status 429");
  });

  assert.deepEqual(result, { symbol: "7203.T", name: "Toyota Motor Corporation", currency: "JPY" });
});

test("maps Samsung to its ticker for Yahoo Finance", async () => {
  const result = await resolveSymbolWithFallback("Samsung", async () => {
    throw new Error("Request failed with status 429");
  });

  assert.deepEqual(result, { symbol: "005930.KS", name: "Samsung Electronics Co., Ltd.", currency: "KRW" });
});

test("maps Thai tickers to their Yahoo Finance symbols", async () => {
  const result = await resolveSymbolWithFallback("AOT", async () => {
    throw new Error("Request failed with status 429");
  });

  assert.deepEqual(result, { symbol: "AOT.BK", name: "Airports of Thailand Public Company Limited", currency: "THB" });
});
