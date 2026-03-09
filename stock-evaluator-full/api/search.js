// api/search.js — Stock symbol search via Yahoo Finance
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();

  const { q } = req.query;
  if (!q) return res.status(400).json({ error: "Missing ?q= param" });

  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0&enableFuzzyQuery=false&region=IN&lang=en-IN`;

  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" },
    });
    const data = await response.json();

    const results = (data.quotes || [])
      .filter(q => q.symbol?.endsWith(".NS") || q.symbol?.endsWith(".BO") || q.exchDisp === "NSI" || q.exchDisp === "BSE")
      .map(q => ({
        symbol: q.symbol,
        name: q.longname || q.shortname || q.symbol,
        exchange: q.exchDisp || q.exchange,
        // Generate screener slug from symbol: RELIANCE.NS → RELIANCE
        screenerSlug: (q.symbol || "").replace(/\.(NS|BO)$/i, "").replace(/-/g, ""),
      }))
      .slice(0, 8);

    return res.status(200).json({ results });
  } catch (err) {
    return res.status(500).json({ error: "Search failed", details: err.message });
  }
}
