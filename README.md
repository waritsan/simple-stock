# PulsePortfolio

Stock portfolio dashboard with cloud-cost style comparisons.

## What it does

- Tracks holdings and compares current price against last week, last month, 3 months, 6 months, and 1 year
- Highlights the largest position by current market value
- Uses live market data from Financial Modeling Prep when configured
- Falls back to demo values if the API is unavailable

## Run

Set your API key and start the local proxy server:

```bash
FMP_API_KEY=your_key_here node server.js
```

Then open:

```text
http://127.0.0.1:4173
```

If you do not set `FMP_API_KEY`, the app still opens, but it will stay on demo values instead of live market data.

## API used

- [Financial Modeling Prep search-symbol](https://site.financialmodelingprep.com/developer/docs/stable/search-symbol)
- [Financial Modeling Prep search-name](https://site.financialmodelingprep.com/developer/docs/stable/search-name)
- [Financial Modeling Prep quote](https://site.financialmodelingprep.com/developer/docs/stable/quote)
- [Financial Modeling Prep historical-price-eod](https://site.financialmodelingprep.com/developer/docs/stable/historical-price-eod)
