// api/screener.js — Vercel Serverless: Screener.in HTML scraper
// Extracts: ROCE, ROE, growth CAGRs, peer data, ratios, quarterly, P&L, balance sheet, cash flows
// Usage: /api/screener?symbol=INDRAPRASTHA (or full slug like INDRAPRASTHA-MEDICAL)

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();

  const { symbol } = req.query;
  if (!symbol) return res.status(400).json({ error: "Missing ?symbol= param" });

  // Screener uses slug-based URLs. Try multiple URL patterns.
  const slug = symbol.toUpperCase().replace(/\.NS|\.BO/g, "").replace(/\s+/g, "");
  const urls = [
    `https://www.screener.in/company/${slug}/consolidated/`,
    `https://www.screener.in/company/${slug}/`,
  ];

  let html = null;
  let finalUrl = null;

  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "follow",
      });
      if (response.ok) {
        html = await response.text();
        finalUrl = url;
        // Check if we actually got a stock page (not a search/404)
        if (html.includes("company-ratios") || html.includes("Stock P/E") || html.includes("Market Cap")) {
          break;
        }
      }
    } catch (e) {
      continue;
    }
  }

  if (!html || (!html.includes("company-ratios") && !html.includes("Market Cap"))) {
    return res.status(404).json({
      error: "Stock not found on screener.in",
      hint: `Tried: ${urls.join(", ")}. Use the exact slug from the screener.in URL, e.g., for https://www.screener.in/company/INDRAPRASTHA/ use symbol=INDRAPRASTHA`,
      tried: urls,
    });
  }

  try {
    const data = parseScreenerHTML(html);
    data.source = "screener";
    data.url = finalUrl;
    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: "Parse failed", details: err.message });
  }
}

function parseScreenerHTML(html) {
  const result = {};

  // ─── HELPER: extract number from text ───
  const num = (str) => {
    if (!str) return null;
    const cleaned = str.replace(/,/g, "").replace(/₹/g, "").replace(/%/g, "").trim();
    const n = parseFloat(cleaned);
    return isNaN(n) ? null : n;
  };

  // ─── HELPER: find value next to a label in the ratios table ───
  const findRatio = (label) => {
    // Pattern: <span class="name">Label</span> ... <span class="number">Value</span>
    const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Try multiple patterns screener uses
    const patterns = [
      new RegExp(`<span[^>]*class="name"[^>]*>\\s*${escapedLabel}\\s*</span>\\s*<span[^>]*class="nowrap value"[^>]*>\\s*<span[^>]*class="number"[^>]*>([^<]+)</span>`, "i"),
      new RegExp(`<span[^>]*class="name"[^>]*>\\s*${escapedLabel}\\s*</span>[\\s\\S]*?<span[^>]*class="number"[^>]*>([^<]+)</span>`, "i"),
      new RegExp(`>${escapedLabel}</(?:span|td)>[\\s\\S]*?<(?:span|td)[^>]*class="[^"]*number[^"]*"[^>]*>([^<]+)<`, "i"),
      new RegExp(`${escapedLabel}[\\s\\S]*?<(?:span|td)[^>]*>\\s*([\\d,.]+)\\s*(?:%|Cr\\.?)?\\s*<`, "i"),
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m) return num(m[1]);
    }
    return null;
  };

  // ─── COMPANY NAME ───
  const nameMatch = html.match(/<h1[^>]*>([^<]+)</);
  result.name = nameMatch ? nameMatch[1].trim() : null;

  // ─── TOP RATIOS (the header section) ───
  result.marketCap = findRatio("Market Cap");
  result.cmp = findRatio("Current Price");
  result.pe = findRatio("Stock P/E");
  result.bookValue = findRatio("Book Value");
  result.divYield = findRatio("Dividend Yield");
  result.roce = findRatio("ROCE");
  result.roe = findRatio("ROE");
  result.faceValue = findRatio("Face Value");

  // High / Low
  const hlMatch = html.match(/High\s*\/\s*Low[^]*?<span[^>]*class="[^"]*number[^"]*"[^>]*>\s*([^<]+)<[^]*?\/\s*([^<]+)</i) ||
                  html.match(/High\s*\/\s*Low[^]*?>\s*([\d,.]+)\s*\/\s*([\d,.]+)/i);
  if (hlMatch) {
    result.high52 = num(hlMatch[1]);
    result.low52 = num(hlMatch[2]);
  }

  // ─── COMPOUNDED GROWTH TABLES (bottom of P&L) ───
  const parseGrowthBlock = (blockLabel) => {
    const out = {};
    // Find the section with the block label
    const blockRe = new RegExp(`${blockLabel}[\\s\\S]*?<table[^>]*>([\\s\\S]*?)</table>`, "i");
    const blockMatch = html.match(blockRe);
    if (blockMatch) {
      const tableHtml = blockMatch[1];
      const rows = tableHtml.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
      for (const row of rows) {
        const cells = row.match(/<td[^>]*>([\s\S]*?)<\/td>/gi) || [];
        if (cells.length >= 2) {
          const label = cells[0].replace(/<[^>]+>/g, "").trim();
          const value = num(cells[1].replace(/<[^>]+>/g, ""));
          if (label.includes("10")) out.y10 = value;
          else if (label.includes("5")) out.y5 = value;
          else if (label.includes("3")) out.y3 = value;
          else if (label.includes("TTM") || label.includes("1")) out.ttm = value;
          else if (label.includes("Last")) out.last = value;
        }
      }
    }
    return out;
  };

  const salesGrowth = parseGrowthBlock("Compounded Sales Growth");
  const profitGrowth = parseGrowthBlock("Compounded Profit Growth");
  const priceCAGR = parseGrowthBlock("Stock Price CAGR");
  const roeHistory = parseGrowthBlock("Return on Equity");

  result.salesG10 = salesGrowth.y10;
  result.salesG5 = salesGrowth.y5;
  result.salesG3 = salesGrowth.y3;
  result.salesTTM = salesGrowth.ttm;
  result.profitG10 = profitGrowth.y10;
  result.profitG5 = profitGrowth.y5;
  result.profitG3 = profitGrowth.y3;
  result.profitTTM = profitGrowth.ttm;
  result.priceG10 = priceCAGR.y10;
  result.priceG5 = priceCAGR.y5;
  result.priceG3 = priceCAGR.y3;
  result.priceG1 = priceCAGR.ttm;
  result.roe10 = roeHistory.y10;
  result.roe5 = roeHistory.y5;
  result.roe3 = roeHistory.y3;
  result.roeLast = roeHistory.last || roeHistory.ttm;

  // ─── ANNUAL P&L (latest column) ───
  const parseLatestColumn = (sectionId) => {
    // Find the section, then get the last numeric column from each row
    const sectionRe = new RegExp(`id="${sectionId}"[\\s\\S]*?<table[^>]*>([\\s\\S]*?)</table>`, "i");
    const altRe = new RegExp(`${sectionId}[\\s\\S]*?<table[^>]*class="[^"]*data-table[^"]*"[^>]*>([\\s\\S]*?)</table>`, "i");
    const match = html.match(sectionRe) || html.match(altRe);
    if (!match) return {};

    const tableHtml = match[1];
    const rows = tableHtml.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    const out = {};

    for (const row of rows) {
      const cells = row.match(/<td[^>]*>([\s\S]*?)<\/td>/gi) || [];
      if (cells.length < 2) continue;
      const label = cells[0].replace(/<[^>]+>/g, "").replace(/\+/g, "").trim();
      // Get the last cell (TTM/latest)
      const lastVal = num(cells[cells.length - 1].replace(/<[^>]+>/g, ""));
      // Get second-to-last (previous year)
      const prevVal = cells.length > 2 ? num(cells[cells.length - 2].replace(/<[^>]+>/g, "")) : null;
      out[label] = { latest: lastVal, prev: prevVal };
    }
    return out;
  };

  // P&L data
  const pl = parseLatestColumn("profit-loss");
  if (pl["Sales"]) result.salesLatest = pl["Sales"].latest;
  if (pl["OPM %"]) result.opmLatest = pl["OPM %"].latest;
  if (pl["Net Profit"]) result.npmLatest = (result.salesLatest && pl["Net Profit"].latest) ? +((pl["Net Profit"].latest / result.salesLatest) * 100).toFixed(1) : null;
  if (pl["EPS in Rs"]) result.epsLatest = pl["EPS in Rs"].latest;
  if (pl["Dividend Payout %"]) result.dpLatest = pl["Dividend Payout %"].latest;

  // ─── QUARTERLY RESULTS ───
  const qr = parseLatestColumn("quarters");
  if (qr["Sales"]) {
    result.salesQ = qr["Sales"].latest;
    result.salesQPrev = qr["Sales"].prev;
  }
  if (qr["Net Profit"]) {
    result.npQ = qr["Net Profit"].latest;
    result.npQPrev = qr["Net Profit"].prev;
  }
  if (qr["OPM %"]) result.opmQ = qr["OPM %"].latest;

  // ─── BALANCE SHEET ───
  const bs = parseLatestColumn("balance-sheet");
  if (bs["Equity Capital"]) result.eqCapital = bs["Equity Capital"].latest;
  if (bs["Reserves"]) result.reserves = bs["Reserves"].latest;
  if (bs["Borrowings"]) result.borrowings = bs["Borrowings"].latest;
  if (bs["Total Liabilities"]) result.totalLiabilities = bs["Total Liabilities"].latest;
  if (bs["Total Assets"]) result.totalAssets = bs["Total Assets"].latest;
  if (bs["Fixed Assets"]) result.fixedAssets = bs["Fixed Assets"].latest;

  // ─── CASH FLOWS ───
  const cf = parseLatestColumn("cash-flow");
  if (cf["Cash from Operating Activity"]) result.cfoLatest = cf["Cash from Operating Activity"].latest;
  if (cf["Cash from Investing Activity"]) result.cfiLatest = cf["Cash from Investing Activity"].latest;
  if (cf["Cash from Financing Activity"]) result.cffLatest = cf["Cash from Financing Activity"].latest;

  // ─── RATIOS ───
  const ratios = parseLatestColumn("ratios");
  if (ratios["Debtor Days"]) result.debtorDays = ratios["Debtor Days"].latest;
  if (ratios["Cash Conversion Cycle"]) result.ccc = ratios["Cash Conversion Cycle"].latest;
  if (ratios["Working Capital Days"]) result.wcd = ratios["Working Capital Days"].latest;
  if (ratios["ROCE %"]) result.roceLatest = ratios["ROCE %"].latest;

  // ─── PEER COMPARISON (Median row) ───
  const peerSection = html.match(/Peer comparison[\s\S]*?<table[^>]*>([\s\S]*?)<\/table>/i);
  if (peerSection) {
    const peerTable = peerSection[1];
    // Find the "Median" row
    const medianRow = peerTable.match(/Median[\s\S]*?<\/tr>/i);
    if (medianRow) {
      const cells = medianRow[0].match(/<td[^>]*>([\s\S]*?)<\/td>/gi) || [];
      // Typical screener peer columns: S.No, Name, CMP, P/E, Mar Cap, Div Yld, NP Qtr, Qtr Profit Var, Sales Qtr, Qtr Sales Var, ROCE
      if (cells.length >= 4) {
        // PE is typically the 3rd-4th column after Name
        const peerValues = cells.map(c => num(c.replace(/<[^>]+>/g, "")));
        // Find PE (usually index 2 or 3) and ROCE (last column)
        result.peerMedianPE = peerValues[2]; // P/E column
        result.peerMedianROCE = peerValues[peerValues.length - 1]; // ROCE is last column
      }
    }

    // Also get our company's row position data for Qtr Profit Var
    const companySlug = result.name ? result.name.split(" ")[0].toLowerCase() : "";
    const allRows = peerTable.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    // Look for our stock's highlighted row
    for (const row of allRows) {
      if (row.includes("font-weight") || row.includes("current-company") || row.includes("strong")) {
        const cells = row.match(/<td[^>]*>([\s\S]*?)<\/td>/gi) || [];
        const vals = cells.map(c => num(c.replace(/<[^>]+>/g, "")));
        if (vals.length >= 6) {
          result.companyQProfitVar = vals[5]; // Qtr Profit Var column
        }
        break;
      }
    }
  }

  // ─── SECTOR/INDUSTRY from breadcrumb ───
  const sectorMatch = html.match(/Healthcare|Banking|Automobile|FMCG|Consumer|Steel|Metal|Pharma|IT|Software|Hotel|Tourism|Energy|Oil|Gas|Infrastructure|Capital Goods|Defence|Telecom|Real Estate/i);
  if (sectorMatch) result.detectedSector = sectorMatch[0];

  return result;
}
