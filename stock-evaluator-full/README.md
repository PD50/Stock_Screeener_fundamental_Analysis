# Stock Fundamental Evaluator v2 📊

**One search → 100% auto-fill** from Yahoo Finance + Screener.in scraping.

## Architecture

```
User searches "RELIANCE"
        │
        ▼
  /api/fetch?symbol=RELIANCE.NS&screener=RELIANCE
        │
        ├── /api/yahoo?symbol=RELIANCE.NS (parallel)
        │     └── Yahoo Finance quoteSummary API
        │         → CMP, PE, Book Value, DMAs, Cash Flows, Quarterly P&L
        │
        └── /api/screener?symbol=RELIANCE (parallel)
              └── Scrapes screener.in/company/RELIANCE/
                  → ROCE, ROE, Growth CAGRs, Peer Median, Debtor Days, OPM
        │
        ▼
  Merged response (Screener wins for overlapping fields)
        │
        ▼
  React frontend auto-fills all 40+ fields
```

## Deploy to Vercel (5 minutes)

```bash
# 1. Extract project
cd ~/Desktop
tar -xzf ~/Downloads/stock-evaluator-full.tar.gz
cd stock-evaluator-full

# 2. Install
npm install

# 3. Test locally (manual mode only - APIs need Vercel)
npm run dev

# 4. Deploy
npm i -g vercel
vercel login
vercel          # follow prompts → done
vercel --prod   # push to production

# You get: https://stock-evaluator-xxx.vercel.app
```

## What Each Source Provides

### Yahoo Finance (YF) — real-time, no API key
- Live CMP, Market Cap
- 52-week High/Low
- P/E, Book Value, EPS, Dividend Yield
- ROE (from financials)
- 50-DMA, 200-DMA ← exclusive
- Annual Income Statement → OPM, NPM
- Balance Sheet → Equity, Reserves, Borrowings, Total Assets
- Cash Flows → CFO, CFI, CFF ← more reliable
- Quarterly P&L (latest + YoY)
- 3Y Sales/Profit CAGR (calculated)

### Screener.in (SCR) — scraped HTML, all fundamental data
- ROCE, ROE ← more accurate for Indian stocks
- Face Value, Dividend Payout %
- 10Y/5Y/3Y Sales & Profit CAGR ← exclusive
- Stock Price CAGR (10Y/5Y/3Y/1Y) ← exclusive
- ROE history (10Y/5Y/3Y/Last) ← exclusive
- Debtor Days, Cash Conversion Cycle, Working Capital Days ← exclusive
- Peer Median P/E & ROCE ← exclusive
- Quarterly results (matches screener's display)

### Priority: Screener > Yahoo for overlapping fields
Screener values match what you see on screener.in (in Crores, same calculation method).
Yahoo fills gaps where Screener doesn't have data (DMAs, real-time price).

## API Endpoints

| Endpoint | Purpose | Timeout |
|----------|---------|---------|
| `/api/search?q=HDFC` | Symbol search | 5s |
| `/api/yahoo?symbol=HDFCBANK.NS` | Yahoo Finance data | 10s |
| `/api/screener?symbol=HDFCBANK` | Screener.in scrape | 15s |
| `/api/fetch?symbol=HDFCBANK.NS&screener=HDFCBANK` | Combined (both) | 25s |

## Screener Scraping Notes

- **No API key needed** — scrapes public HTML pages
- **Fragile** — if screener.in changes their HTML structure, parsing may break
- **Rate limits** — don't hammer it. Normal usage (a few stocks/minute) is fine
- **Slug matching** — the screener URL slug must match. For most stocks, it's the BSE/NSE symbol (RELIANCE, TCS, HDFCBANK). For some, it's different (INDRAPRASTHA for Indraprastha Medical)
- **Fallback** — if screener fails, Yahoo data still fills ~60% of fields

## Troubleshooting

**"Screener failed"** → The symbol slug might not match. Open screener.in, search the stock, and check the URL. Use that slug in the search.

**"Both sources failed"** → Check if you're running locally (APIs only work on Vercel). Deploy first.

**Different numbers from screener.in** → Screener shows standalone vs consolidated. The scraper tries consolidated first, then standalone.

**Slow fetch** → Combined endpoint waits for both sources (up to 15s). This is normal for first load.

## Project Structure
```
stock-evaluator-full/
├── api/
│   ├── fetch.js      ← Combined orchestrator (hits yahoo + screener in parallel)
│   ├── yahoo.js      ← Yahoo Finance proxy
│   ├── screener.js   ← Screener.in HTML scraper + parser
│   └── search.js     ← Symbol search
├── src/
│   ├── App.jsx       ← Full React app with dual source UI
│   └── main.jsx
├── index.html
├── package.json
├── vercel.json
└── vite.config.js
```

## Disclaimer
Educational/informational only. Not financial advice. Scraping screener.in is for personal use — don't redistribute their data commercially. Always consult a SEBI-registered advisor.
