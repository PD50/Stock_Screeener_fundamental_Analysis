// api/yahoo.js — Vercel Serverless: Yahoo Finance proxy
// Returns: CMP, PE, Book Value, EPS, 52W range, DMAs, ROE, cash flows, quarterly data

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();

  const { symbol } = req.query;
  if (!symbol) return res.status(400).json({ error: "Missing ?symbol= param" });

  const ticker = symbol.includes(".") ? symbol : `${symbol}.NS`;
  const modules = [
    "price", "summaryDetail", "defaultKeyStatistics", "financialData",
    "balanceSheetHistory", "cashflowStatementHistory", "incomeStatementHistory",
    "balanceSheetHistoryQuarterly", "incomeStatementHistoryQuarterly",
  ].join(",");

  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(ticker)}?modules=${modules}`;

  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" },
    });
    if (!response.ok) return res.status(response.status).json({ error: `Yahoo returned ${response.status}` });

    const data = await response.json();
    const r = data?.quoteSummary?.result?.[0];
    if (!r) return res.status(404).json({ error: "No data found" });

    const price = r.price || {};
    const summary = r.summaryDetail || {};
    const keyStats = r.defaultKeyStatistics || {};
    const financial = r.financialData || {};
    const bsHist = r.balanceSheetHistory?.balanceSheetStatements || [];
    const cfHist = r.cashflowStatementHistory?.cashflowStatements || [];
    const isHist = r.incomeStatementHistory?.incomeStatementHistory || [];
    const isQ = r.incomeStatementHistoryQuarterly?.incomeStatementHistory || [];
    const bsQ = r.balanceSheetHistoryQuarterly?.balanceSheetStatements || [];

    const v = (obj, key) => obj?.[key]?.raw ?? null;
    const toCr = (val) => val !== null && val !== undefined ? +(val / 10000000).toFixed(2) : null;

    // Annual
    const latestIS = isHist[0] || {};
    const latestBS = bsHist[0] || {};
    const latestCF = cfHist[0] || {};
    const totalRev = v(latestIS, "totalRevenue");
    const opIncome = v(latestIS, "operatingIncome");
    const netIncome = v(latestIS, "netIncome");

    // Quarterly
    const qLatest = isQ[0] || {};
    const qYoY = isQ[3] || isQ[4] || {};

    // ROCE calc
    const totalAssets = v(latestBS, "totalAssets");
    const currentLiab = v(latestBS, "totalCurrentLiabilities");
    const capEmployed = totalAssets && currentLiab ? totalAssets - currentLiab : null;
    const roce = opIncome && capEmployed && capEmployed > 0 ? +((opIncome / capEmployed) * 100).toFixed(2) : null;

    // 3Y CAGR
    const calcCAGR = (curr, past, yrs) => {
      if (!curr || !past || past <= 0 || yrs <= 0) return null;
      return +((Math.pow(curr / past, 1 / yrs) - 1) * 100).toFixed(1);
    };
    const oldIS = isHist[Math.min(2, isHist.length - 1)] || {};
    const yrs = Math.min(3, isHist.length - 1);

    const output = {
      source: "yahoo",
      symbol: ticker,
      name: price.longName || price.shortName || ticker,
      sector: price.sector || null,
      cmp: v(price, "regularMarketPrice"),
      marketCap: toCr(v(price, "marketCap")),
      high52: v(summary, "fiftyTwoWeekHigh"),
      low52: v(summary, "fiftyTwoWeekLow"),
      pe: v(summary, "trailingPE") ? +v(summary, "trailingPE").toFixed(2) : null,
      bookValue: v(keyStats, "bookValue"),
      divYield: v(summary, "dividendYield") ? +(v(summary, "dividendYield") * 100).toFixed(2) : null,
      roe: v(financial, "returnOnEquity") ? +(v(financial, "returnOnEquity") * 100).toFixed(2) : null,
      roce,
      eps: v(keyStats, "trailingEps"),
      dma50: v(summary, "fiftyDayAverage") ? +v(summary, "fiftyDayAverage").toFixed(2) : null,
      dma200: v(summary, "twoHundredDayAverage") ? +v(summary, "twoHundredDayAverage").toFixed(2) : null,
      // Annual P&L
      salesLatest: toCr(totalRev),
      opmLatest: totalRev && opIncome ? +((opIncome / totalRev) * 100).toFixed(1) : null,
      npmLatest: totalRev && netIncome ? +((netIncome / totalRev) * 100).toFixed(1) : null,
      epsLatest: v(keyStats, "trailingEps"),
      // Quarterly
      salesQ: toCr(v(qLatest, "totalRevenue")),
      salesQPrev: toCr(v(qYoY, "totalRevenue")),
      npQ: toCr(v(qLatest, "netIncome")),
      npQPrev: toCr(v(qYoY, "netIncome")),
      opmQ: v(qLatest, "totalRevenue") && v(qLatest, "operatingIncome") ? +((v(qLatest, "operatingIncome") / v(qLatest, "totalRevenue")) * 100).toFixed(1) : null,
      // Balance Sheet
      eqCapital: toCr(v(latestBS, "commonStock")),
      reserves: toCr(v(latestBS, "totalStockholderEquity") ? (v(latestBS, "totalStockholderEquity") - (v(latestBS, "commonStock") || 0)) : null),
      borrowings: toCr(v(latestBS, "longTermDebt") ?? v(latestBS, "shortLongTermDebt")),
      totalAssets: toCr(totalAssets),
      // Cash Flows
      cfoLatest: toCr(v(latestCF, "totalCashFromOperatingActivities")),
      cfiLatest: toCr(v(latestCF, "totalCashflowsFromInvestingActivities")),
      cffLatest: toCr(v(latestCF, "totalCashFromFinancingActivities")),
      // Growth (calculated)
      salesG3: calcCAGR(totalRev, v(oldIS, "totalRevenue"), yrs),
      profitG3: calcCAGR(netIncome, v(oldIS, "netIncome"), yrs),
    };

    return res.status(200).json(output);
  } catch (err) {
    return res.status(500).json({ error: "Yahoo fetch failed", details: err.message });
  }
}
