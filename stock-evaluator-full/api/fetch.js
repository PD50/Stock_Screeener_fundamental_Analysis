// api/fetch.js — Combined: fetches from Yahoo + Screener.in in parallel, merges results
// Usage: /api/fetch?symbol=RELIANCE&screener=RELIANCE
// Priority: Screener.in data wins for most fields (more accurate for Indian stocks)
// Yahoo fills gaps (DMAs, cash flows, quarterly P&L if screener fails)

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();

  const { symbol, screener } = req.query;
  if (!symbol) return res.status(400).json({ error: "Missing ?symbol= param" });

  const yahooTicker = symbol.includes(".") ? symbol : `${symbol}.NS`;
  const screenerSlug = screener || symbol.replace(/\.(NS|BO)$/i, "");

  // Build internal URLs (works in Vercel serverless)
  const baseUrl = `https://${req.headers.host}`;

  // Fetch both in parallel
  const [yahooRes, screenerRes] = await Promise.allSettled([
    fetch(`${baseUrl}/api/yahoo?symbol=${encodeURIComponent(yahooTicker)}`).then(r => r.json()),
    fetch(`${baseUrl}/api/screener?symbol=${encodeURIComponent(screenerSlug)}`).then(r => r.json()),
  ]);

  const yahoo = yahooRes.status === "fulfilled" && !yahooRes.value.error ? yahooRes.value : null;
  const scr = screenerRes.status === "fulfilled" && !screenerRes.value.error ? screenerRes.value : null;

  if (!yahoo && !scr) {
    return res.status(404).json({
      error: "Both sources failed",
      yahooError: yahooRes.status === "rejected" ? yahooRes.reason?.message : yahooRes.value?.error,
      screenerError: screenerRes.status === "rejected" ? screenerRes.reason?.message : screenerRes.value?.error,
    });
  }

  // Merge: Screener wins for fundamental data, Yahoo fills live price + gaps
  const pick = (scrVal, yahooVal) => scrVal !== null && scrVal !== undefined ? scrVal : yahooVal ?? null;

  const merged = {
    sources: {
      yahoo: !!yahoo,
      screener: !!scr,
    },
    symbol: yahooTicker,
    name: scr?.name || yahoo?.name || yahooTicker,
    sector: scr?.detectedSector || yahoo?.sector || null,

    // Overview — Screener preferred for PE/BookValue (more accurate), Yahoo for live CMP
    cmp: yahoo?.cmp || scr?.cmp, // Yahoo has real-time price
    marketCap: pick(scr?.marketCap, yahoo?.marketCap),
    high52: pick(scr?.high52, yahoo?.high52),
    low52: pick(scr?.low52, yahoo?.low52),
    pe: pick(scr?.pe, yahoo?.pe),
    bookValue: pick(scr?.bookValue, yahoo?.bookValue),
    divYield: pick(scr?.divYield, yahoo?.divYield),
    roce: pick(scr?.roce, yahoo?.roce),
    roe: pick(scr?.roe, yahoo?.roe),
    faceValue: scr?.faceValue || null,

    // Technical — Yahoo only
    dma50: yahoo?.dma50 || null,
    dma200: yahoo?.dma200 || null,

    // Growth — Screener only (Yahoo doesn't have 5Y/10Y)
    salesG10: scr?.salesG10 || null,
    salesG5: scr?.salesG5 || null,
    salesG3: pick(scr?.salesG3, yahoo?.salesG3),
    salesTTM: scr?.salesTTM || null,
    profitG10: scr?.profitG10 || null,
    profitG5: scr?.profitG5 || null,
    profitG3: pick(scr?.profitG3, yahoo?.profitG3),
    profitTTM: scr?.profitTTM || null,
    priceG10: scr?.priceG10 || null,
    priceG5: scr?.priceG5 || null,
    priceG3: scr?.priceG3 || null,
    priceG1: scr?.priceG1 || null,
    roe10: scr?.roe10 || null,
    roe5: scr?.roe5 || null,
    roe3: scr?.roe3 || null,
    roeLast: scr?.roeLast || null,

    // P&L — Screener preferred (values in Cr, matches screener.in)
    salesLatest: pick(scr?.salesLatest, yahoo?.salesLatest),
    opmLatest: pick(scr?.opmLatest, yahoo?.opmLatest),
    npmLatest: pick(scr?.npmLatest, yahoo?.npmLatest),
    epsLatest: pick(scr?.epsLatest, yahoo?.eps),
    dpLatest: scr?.dpLatest || null,

    // Quarterly — Screener preferred
    salesQ: pick(scr?.salesQ, yahoo?.salesQ),
    salesQPrev: pick(scr?.salesQPrev, yahoo?.salesQPrev),
    npQ: pick(scr?.npQ, yahoo?.npQ),
    npQPrev: pick(scr?.npQPrev, yahoo?.npQPrev),
    opmQ: pick(scr?.opmQ, yahoo?.opmQ),

    // Balance Sheet — Screener preferred
    eqCapital: pick(scr?.eqCapital, yahoo?.eqCapital),
    reserves: pick(scr?.reserves, yahoo?.reserves),
    borrowings: pick(scr?.borrowings, yahoo?.borrowings),
    totalAssets: pick(scr?.totalAssets, yahoo?.totalAssets),

    // Cash Flow — Screener preferred, Yahoo fallback
    cfoLatest: pick(scr?.cfoLatest, yahoo?.cfoLatest),
    cfiLatest: pick(scr?.cfiLatest, yahoo?.cfiLatest),
    cffLatest: pick(scr?.cffLatest, yahoo?.cffLatest),

    // Ratios — Screener only
    debtorDays: scr?.debtorDays || null,
    ccc: scr?.ccc || null,
    wcd: scr?.wcd || null,

    // Peer — Screener only
    peerMedianPE: scr?.peerMedianPE || null,
    peerMedianROCE: scr?.peerMedianROCE || null,

    _meta: {
      fetchedAt: new Date().toISOString(),
      screenerUrl: scr?.url || null,
    },
  };

  // Count filled fields
  const filled = Object.entries(merged).filter(([k, v]) => !k.startsWith("_") && k !== "sources" && k !== "symbol" && k !== "name" && k !== "sector" && v !== null).length;
  merged._meta.filledFields = filled;
  merged._meta.totalFields = 42;

  return res.status(200).json(merged);
}
