import { useState, useMemo, useCallback, useRef, useEffect } from "react";

const API = import.meta.env.VITE_API_BASE || "";

// ── Helpers ──
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function scoreRange(val, bad, good, inv = false) {
  if (val == null || isNaN(val)) return null;
  if (inv) [bad, good] = [good, bad];
  if (good === bad) return 50;
  return clamp(Math.round(((val - bad) / (good - bad)) * 100), 0, 100);
}
function getGrade(s) {
  if (s >= 85) return { g: "A+", c: "#10b981", bg: "#064e3b", t: "Excellent" };
  if (s >= 70) return { g: "A", c: "#34d399", bg: "#065f46", t: "Strong Buy" };
  if (s >= 55) return { g: "B", c: "#fbbf24", bg: "#78350f", t: "Accumulate" };
  if (s >= 40) return { g: "C", c: "#f97316", bg: "#7c2d12", t: "Hold" };
  if (s >= 25) return { g: "D", c: "#ef4444", bg: "#7f1d1d", t: "Weak" };
  return { g: "F", c: "#dc2626", bg: "#450a0a", t: "Avoid" };
}
function arrAvg(a) { const v = a.filter(x => x != null); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null; }
function N(v) { return v !== "" && v != null && !isNaN(+v) ? +v : null; }

// ── Sector benchmarks: [bad, good] ──
const SEC = {
  "Hospital / Healthcare": { pe:[40,15], pbv:[8,1.5], roce:[5,25], roe:[5,25], dy:[0,3], opm:[5,20], npm:[2,15], sg3:[5,20], pg3:[10,35], ccc:[60,15] },
  "Banking & NBFC": { pe:[25,10], pbv:[4,1], roce:[5,15], roe:[5,20], dy:[0,3], opm:[10,35], npm:[5,25], sg3:[5,15], pg3:[5,20], ccc:[null,null] },
  "IT & Technology": { pe:[35,18], pbv:[12,3], roce:[15,40], roe:[15,35], dy:[0,3], opm:[15,30], npm:[10,22], sg3:[5,18], pg3:[5,20], ccc:[90,30] },
  "Automobile": { pe:[30,10], pbv:[6,1.5], roce:[5,22], roe:[5,20], dy:[0,3], opm:[5,18], npm:[2,12], sg3:[5,18], pg3:[5,25], ccc:[60,10] },
  "FMCG & Consumer": { pe:[60,25], pbv:[20,5], roce:[15,45], roe:[15,40], dy:[0,3], opm:[10,25], npm:[5,18], sg3:[3,15], pg3:[5,18], ccc:[50,10] },
  "Steel & Metals": { pe:[25,5], pbv:[3,0.5], roce:[3,18], roe:[3,18], dy:[0,4], opm:[5,20], npm:[2,12], sg3:[0,15], pg3:[0,20], ccc:[60,20] },
  "Hotels & Tourism": { pe:[50,18], pbv:[10,2], roce:[3,20], roe:[3,20], dy:[0,2], opm:[5,25], npm:[2,18], sg3:[5,25], pg3:[10,40], ccc:[40,5] },
  "Pharma": { pe:[35,15], pbv:[8,2], roce:[8,25], roe:[8,22], dy:[0,2.5], opm:[10,25], npm:[5,18], sg3:[5,18], pg3:[5,22], ccc:[90,30] },
  "Infrastructure": { pe:[35,12], pbv:[6,1.5], roce:[5,20], roe:[5,18], dy:[0,2.5], opm:[5,18], npm:[2,12], sg3:[5,20], pg3:[5,25], ccc:[100,30] },
  "Energy & Oil": { pe:[18,6], pbv:[3,0.8], roce:[5,18], roe:[5,16], dy:[0,5], opm:[5,18], npm:[3,12], sg3:[0,12], pg3:[0,15], ccc:[60,15] },
  "Defence": { pe:[60,20], pbv:[10,2], roce:[8,25], roe:[8,22], dy:[0,2], opm:[8,22], npm:[5,15], sg3:[8,25], pg3:[10,30], ccc:[120,30] },
  "Telecom": { pe:[40,12], pbv:[5,1], roce:[2,15], roe:[2,15], dy:[0,3], opm:[20,45], npm:[2,20], sg3:[3,15], pg3:[5,30], ccc:[40,10] },
  "Real Estate": { pe:[30,10], pbv:[5,1], roce:[3,18], roe:[3,16], dy:[0,2], opm:[10,30], npm:[5,20], sg3:[5,25], pg3:[10,35], ccc:[200,60] },
  "Other": { pe:[30,12], pbv:[6,1.5], roce:[5,20], roe:[5,18], dy:[0,3], opm:[8,20], npm:[3,14], sg3:[5,15], pg3:[5,20], ccc:[80,25] },
};

const SECTOR_MAP = {
  Healthcare:"Hospital / Healthcare", Banking:"Banking & NBFC", "Financial Services":"Banking & NBFC",
  Technology:"IT & Technology", Software:"IT & Technology", IT:"IT & Technology",
  Automobile:"Automobile", "Consumer Defensive":"FMCG & Consumer", Consumer:"FMCG & Consumer", FMCG:"FMCG & Consumer",
  Steel:"Steel & Metals", Metal:"Steel & Metals", "Basic Materials":"Steel & Metals",
  Hotel:"Hotels & Tourism", Tourism:"Hotels & Tourism", Pharma:"Pharma",
  Infrastructure:"Infrastructure", "Capital Goods":"Infrastructure", Industrials:"Infrastructure",
  Energy:"Energy & Oil", Oil:"Energy & Oil", Gas:"Energy & Oil",
  Defence:"Defence", Telecom:"Telecom", "Communication Services":"Telecom",
  "Real Estate":"Real Estate",
};

const INIT_D = { name:"", sector:"Other", marketCap:"", cmp:"", high52:"", low52:"", pe:"", bookValue:"", divYield:"",
  roce:"", roe:"", faceValue:"", dma50:"", dma200:"", salesG10:"", salesG5:"", salesG3:"", salesTTM:"",
  profitG10:"", profitG5:"", profitG3:"", profitTTM:"", priceG10:"", priceG5:"", priceG3:"", priceG1:"",
  roe10:"", roe5:"", roe3:"", roeLast:"", salesLatest:"", opmLatest:"", npmLatest:"", epsLatest:"", dpLatest:"",
  salesQ:"", salesQPrev:"", npQ:"", npQPrev:"", opmQ:"", eqCapital:"", reserves:"", borrowings:"", totalAssets:"",
  cfoLatest:"", cfiLatest:"", cffLatest:"", debtorDays:"", ccc:"", wcd:"", peerMedianPE:"", peerMedianROCE:"" };

// ── UI Components ──
const M = "var(--m)"; // mono font reference
function Pill({ children, color = "#6366f1" }) {
  return <span style={{ fontSize:7, color, fontFamily:M, background:`${color}22`, padding:"1px 5px", borderRadius:3, marginLeft:4, verticalAlign:"middle" }}>{children}</span>;
}
function Field({ label, val, set, ph, sfx, half, tip, src }) {
  const [showTip, setShowTip] = useState(false);
  return (
    <div style={{ flex:half?"0 0 48%":"0 0 100%", position:"relative" }}>
      <div style={{ display:"flex", alignItems:"center", gap:3, marginBottom:3 }}>
        <label style={{ fontSize:10, color:"#7a8499", fontFamily:M, textTransform:"uppercase", letterSpacing:.8 }}>{label}</label>
        {src && <Pill color={src === "screener" ? "#f59e0b" : "#6366f1"}>{src === "screener" ? "SCR" : "YF"}</Pill>}
        {tip && <span onMouseEnter={()=>setShowTip(true)} onMouseLeave={()=>setShowTip(false)} style={{ cursor:"help", fontSize:10, color:"#475569", fontWeight:700 }}>ⓘ</span>}
      </div>
      {showTip && tip && <div style={{ position:"absolute", top:-30, left:50, background:"#1e293b", border:"1px solid #334155", borderRadius:6, padding:"5px 9px", fontSize:10, color:"#cbd5e1", zIndex:30, maxWidth:240 }}>{tip}</div>}
      <div style={{ display:"flex", background:src?"#0c1330":"#0c1322", border:`1px solid ${src?"#1e2a5b":"#1a2236"}`, borderRadius:6, overflow:"hidden" }}>
        <input type="number" step="any" value={val??""}  onChange={e=>set(e.target.value)} placeholder={ph}
          style={{ flex:1, padding:"8px 10px", background:"transparent", border:"none", color:"#e8ecf2", fontSize:13, fontFamily:M, outline:"none", width:"100%" }}/>
        {sfx && <span style={{ padding:"0 8px", color:"#475569", fontSize:11, fontFamily:M }}>{sfx}</span>}
      </div>
    </div>
  );
}
function Bar({ label, score }) {
  if (score == null) return null;
  const g = getGrade(score);
  return (<div style={{ marginBottom:10 }}>
    <div style={{ display:"flex", justifyContent:"space-between", marginBottom:3 }}>
      <span style={{ fontSize:12, color:"#b0b8c8" }}>{label}</span>
      <span style={{ fontSize:11, fontFamily:M, color:g.c }}>{score}<span style={{ color:"#475569" }}>/100</span></span>
    </div>
    <div style={{ height:5, background:"#111827", borderRadius:3 }}>
      <div style={{ height:"100%", width:`${score}%`, background:`linear-gradient(90deg, ${g.c}88, ${g.c})`, borderRadius:3, transition:"width 0.5s" }}/>
    </div>
  </div>);
}
function Stat({ label, value, sfx="", good, neutral }) {
  const v = N(value);
  let c = "#94a3b8";
  if (v != null && good) c = good(v) ? "#34d399" : (neutral?.(v)) ? "#fbbf24" : "#f87171";
  return (<div style={{ background:"#0d1525", borderRadius:8, padding:"10px 14px", border:"1px solid #151f32" }}>
    <div style={{ fontSize:10, color:"#5a657a", fontFamily:M, textTransform:"uppercase", letterSpacing:.5, marginBottom:4 }}>{label}</div>
    <div style={{ fontSize:18, fontWeight:700, fontFamily:M, color:c }}>{v!=null?`${v}${sfx}`:"—"}</div>
  </div>);
}
function SectionScore({ label, score }) {
  return (<div style={{ marginTop:8, padding:"8px 12px", background:"#0d1525", borderRadius:8, display:"flex", justifyContent:"space-between" }}>
    <span style={{ color:"#94a3b8", fontSize:13 }}>{label}</span>
    <span style={{ fontFamily:M, fontWeight:700, color:score!=null?getGrade(score).c:"#475569", fontSize:15 }}>{score??"—"}/100</span>
  </div>);
}
function Gauge({ score, size=180 }) {
  const g = getGrade(score??0), r=(size-24)/2, circ=Math.PI*r, prog=((score??0)/100)*circ;
  return (<svg width={size} height={size/2+30} viewBox={`0 0 ${size} ${size/2+30}`}>
    <path d={`M 12,${size/2+5} A ${r},${r} 0 0 1 ${size-12},${size/2+5}`} fill="none" stroke="#111827" strokeWidth="12" strokeLinecap="round"/>
    <path d={`M 12,${size/2+5} A ${r},${r} 0 0 1 ${size-12},${size/2+5}`} fill="none" stroke={g.c} strokeWidth="12" strokeLinecap="round" strokeDasharray={`${prog} ${circ}`} style={{transition:"stroke-dasharray 0.8s"}}/>
    <text x={size/2} y={size/2-5} textAnchor="middle" fill={g.c} fontSize="28" fontWeight="800" fontFamily={M}>{score??"—"}</text>
    <text x={size/2} y={size/2+16} textAnchor="middle" fill="#64748b" fontSize="11" fontFamily={M}>/100</text>
    <text x={size/2} y={size/2+32} textAnchor="middle" fill={g.c} fontSize="13" fontWeight="600">{score?g.t:"Enter Data"}</text>
  </svg>);
}

// ── Search Bar ──
function Search({ onSelect, loading }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const timer = useRef(null);
  const ref = useRef(null);
  useEffect(() => {
    const h = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, []);

  const search = useCallback(async (term) => {
    if (term.length < 2) { setResults([]); return; }
    setSearching(true);
    try {
      const r = await fetch(`${API}/api/search?q=${encodeURIComponent(term)}`);
      const d = await r.json();
      setResults(d.results || []);
      setOpen(true);
    } catch { setResults([{ symbol: term.toUpperCase()+".NS", name: term.toUpperCase(), screenerSlug: term.toUpperCase() }]); setOpen(true); }
    setSearching(false);
  }, []);

  return (
    <div ref={ref} style={{ position:"relative", marginBottom:16 }}>
      <div style={{ display:"flex", gap:8 }}>
        <div style={{ flex:1, position:"relative" }}>
          <input value={q} onChange={e => { setQ(e.target.value); clearTimeout(timer.current); timer.current = setTimeout(() => search(e.target.value), 350); }}
            placeholder="Search stock... e.g. HDFC, Reliance, TCS" onFocus={() => results.length && setOpen(true)}
            onKeyDown={e => { if (e.key === "Enter" && q) { const sym = q.toUpperCase().includes(".") ? q.toUpperCase() : q.toUpperCase()+".NS"; onSelect(sym, q.toUpperCase().replace(/\.(NS|BO)/i,"")); }}}
            style={{ width:"100%", padding:"12px 14px 12px 38px", background:"#0c1322", border:"1px solid #1e2a5b", borderRadius:8, color:"#f1f5f9", fontSize:14, outline:"none", boxSizing:"border-box" }}/>
          <svg style={{ position:"absolute", left:12, top:14, opacity:.4 }} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        </div>
        <button onClick={() => { const sym = q.toUpperCase().includes(".") ? q.toUpperCase() : q.toUpperCase()+".NS"; onSelect(sym, q.toUpperCase().replace(/\.(NS|BO)/i,"")); }} disabled={loading || !q}
          style={{ padding:"0 20px", background:loading?"#1e293b":"linear-gradient(135deg,#6366f1,#7c3aed)", color:loading?"#475569":"#fff", border:"none", borderRadius:8, fontWeight:600, cursor:loading?"default":"pointer", fontSize:13, whiteSpace:"nowrap" }}>
          {loading ? <span>Fetching<span style={{animation:"pulse 1s infinite"}}>...</span></span> : "Fetch ↵"}
        </button>
      </div>
      {open && results.length > 0 && (
        <div style={{ position:"absolute", top:"100%", left:0, right:0, background:"#111827", border:"1px solid #1e293b", borderRadius:8, marginTop:4, zIndex:50, maxHeight:240, overflow:"auto" }}>
          {results.map((r, i) => (
            <button key={i} onClick={() => { onSelect(r.symbol, r.screenerSlug || r.symbol.replace(/\.(NS|BO)/i,"")); setQ(r.name); setOpen(false); }}
              style={{ display:"flex", justifyContent:"space-between", width:"100%", padding:"10px 14px", background:"none", border:"none", borderBottom:"1px solid #151f32", color:"#e8ecf2", cursor:"pointer", textAlign:"left", fontSize:13 }}>
              <span>{r.name}</span>
              <span style={{ fontFamily:M, fontSize:11, color:"#6366f1" }}>{r.symbol}</span>
            </button>
          ))}
        </div>
      )}
      {searching && <div style={{ position:"absolute", top:"100%", padding:"8px 14px", fontSize:11, color:"#475569" }}>Searching...</div>}
    </div>
  );
}

// ── Main App ──
const TABS = ["Overview", "Profitability", "Growth", "Balance Sheet", "Cash Flow", "Valuation", "Peer Edge", "Verdict"];

export default function App() {
  const [tab, setTab] = useState(0);
  const [d, setD] = useState({...INIT_D});
  const [srcMap, setSrcMap] = useState({}); // field → "yahoo" | "screener"
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [showGuide, setShowGuide] = useState(false);

  const s = useCallback((k, v) => { setD(p => ({...p, [k]: v})); setSrcMap(p => { const n = {...p}; delete n[k]; return n; }); }, []);
  const sec = SEC[d.sector] || SEC.Other;
  const src = (k) => srcMap[k] || null;

  // ── Combined Fetch ──
  const fetchStock = useCallback(async (yahooSymbol, screenerSlug) => {
    setLoading(true);
    setStatus("Fetching from Yahoo Finance + Screener.in...");
    try {
      const res = await fetch(`${API}/api/fetch?symbol=${encodeURIComponent(yahooSymbol)}&screener=${encodeURIComponent(screenerSlug)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      const updates = {};
      const sources = {};

      // Map all fields from API response
      const fields = [
        "name","cmp","marketCap","high52","low52","pe","bookValue","divYield","roce","roe","faceValue",
        "dma50","dma200","salesG10","salesG5","salesG3","salesTTM","profitG10","profitG5","profitG3","profitTTM",
        "priceG10","priceG5","priceG3","priceG1","roe10","roe5","roe3","roeLast",
        "salesLatest","opmLatest","npmLatest","epsLatest","dpLatest",
        "salesQ","salesQPrev","npQ","npQPrev","opmQ",
        "eqCapital","reserves","borrowings","totalAssets",
        "cfoLatest","cfiLatest","cffLatest",
        "debtorDays","ccc","wcd","peerMedianPE","peerMedianROCE",
      ];

      fields.forEach(k => {
        if (data[k] != null) {
          updates[k] = data[k];
          // Determine source: screener-only fields, yahoo-only fields, or both
          const scrOnly = ["salesG10","salesG5","salesTTM","profitG10","profitG5","profitTTM","priceG10","priceG5","priceG3","priceG1","roe10","roe5","roe3","roeLast","dpLatest","debtorDays","ccc","wcd","peerMedianPE","peerMedianROCE","faceValue"];
          const yahooOnly = ["dma50","dma200"];
          if (scrOnly.includes(k)) sources[k] = "screener";
          else if (yahooOnly.includes(k)) sources[k] = "yahoo";
          else sources[k] = data.sources?.screener ? "screener" : "yahoo";
        }
      });

      // Sector detection
      if (data.sector) {
        const mapped = SECTOR_MAP[data.sector];
        if (mapped) { updates.sector = mapped; sources.sector = "screener"; }
      }

      setD(p => ({...p, ...updates}));
      setSrcMap(sources);

      const filled = Object.keys(updates).filter(k => updates[k] != null && updates[k] !== "").length;
      const srcYahoo = data.sources?.yahoo;
      const srcScr = data.sources?.screener;
      setStatus(`✓ ${filled} fields filled — ${srcYahoo ? "Yahoo Finance" : ""}${srcYahoo && srcScr ? " + " : ""}${srcScr ? "Screener.in" : ""}${!srcScr ? " (Screener failed — fill remaining manually)" : ""}`);
    } catch (err) {
      setStatus(`✗ ${err.message}. Deploy on Vercel first for API endpoints.`);
    }
    setLoading(false);
  }, []);

  // ── Scores ──
  const scores = useMemo(() => {
    const pe=N(d.pe), cmp=N(d.cmp), bv=N(d.bookValue), roce=N(d.roce), roe=N(d.roe), dy=N(d.divYield);
    const opm=N(d.opmLatest), npm=N(d.npmLatest), sg3=N(d.salesG3), pg3=N(d.profitG3), sg5=N(d.salesG5), pg5=N(d.profitG5);
    const borr=N(d.borrowings), eq=N(d.eqCapital), res=N(d.reserves), cfo=N(d.cfoLatest), ccc=N(d.ccc);
    const pbv = cmp&&bv ? +(cmp/bv).toFixed(2) : null;
    const de = borr!=null&&eq!=null&&res!=null&&(eq+res)>0 ? +(borr/(eq+res)).toFixed(2) : null;
    const qSG = N(d.salesQ)&&N(d.salesQPrev)&&N(d.salesQPrev)>0 ? +((N(d.salesQ)-N(d.salesQPrev))/N(d.salesQPrev)*100).toFixed(1) : null;
    const qPG = N(d.npQ)!=null&&N(d.npQPrev)!=null&&N(d.npQPrev)>0 ? +((N(d.npQ)-N(d.npQPrev))/N(d.npQPrev)*100).toFixed(1) : null;

    const vPE = pe!=null?scoreRange(pe,sec.pe[0],sec.pe[1],true):null;
    const vPBV = pbv!=null?scoreRange(pbv,sec.pbv[0],sec.pbv[1],true):null;
    const vDY = dy!=null?scoreRange(dy,sec.dy[0],sec.dy[1]):null;
    const valuation = arrAvg([vPE,vPBV,vDY]);

    const pROCE = roce!=null?scoreRange(roce,sec.roce[0],sec.roce[1]):null;
    const pROE = roe!=null?scoreRange(roe,sec.roe[0],sec.roe[1]):null;
    const pOPM = opm!=null?scoreRange(opm,sec.opm[0],sec.opm[1]):null;
    const pNPM = npm!=null?scoreRange(npm,sec.npm[0],sec.npm[1]):null;
    const profitability = arrAvg([pROCE,pROE,pOPM,pNPM]);

    const gS3=sg3!=null?scoreRange(sg3,sec.sg3[0],sec.sg3[1]):null;
    const gS5=sg5!=null?scoreRange(sg5,sec.sg3[0],sec.sg3[1]):null;
    const gP3=pg3!=null?scoreRange(pg3,sec.pg3[0],sec.pg3[1]):null;
    const gP5=pg5!=null?scoreRange(pg5,sec.pg3[0],sec.pg3[1]):null;
    const gQS=qSG!=null?scoreRange(qSG,-5,25):null;
    const gQP=qPG!=null?scoreRange(qPG,-10,40):null;
    const growth = arrAvg([gS3,gS5,gP3,gP5,gQS,gQP]);

    const bDE=de!=null?scoreRange(de,2,0,true):null;
    const bCFO=cfo!=null?(cfo>0?clamp(Math.round((cfo/Math.max(1,N(d.salesLatest)||1))*500),30,100):15):null;
    const bCCC=sec.ccc[0]!=null&&ccc!=null?scoreRange(ccc,sec.ccc[0],sec.ccc[1],true):null;
    const balance = arrAvg([bDE,bCFO,bCCC]);

    const t50=cmp&&N(d.dma50)?(cmp>=N(d.dma50)?70:30):null;
    const t200=cmp&&N(d.dma200)?(cmp>=N(d.dma200)?70:30):null;
    const tR=cmp&&N(d.high52)&&N(d.low52)?scoreRange(cmp,N(d.low52),N(d.high52)):null;
    const tech = arrAvg([t50,t200,tR]);

    const ppPE=pe!=null&&N(d.peerMedianPE)?scoreRange(pe/N(d.peerMedianPE),1.5,0.4,true):null;
    const ppROCE=roce!=null&&N(d.peerMedianROCE)?scoreRange(roce/N(d.peerMedianROCE),0.5,2):null;
    const peer = arrAvg([ppPE,ppROCE]);

    const sects = [{s:valuation,w:20},{s:profitability,w:25},{s:growth,w:25},{s:balance,w:20},{s:tech,w:5},{s:peer,w:5}];
    const valid = sects.filter(x=>x.s!=null);
    const tw = valid.reduce((a,x)=>a+x.w,0);
    const overall = tw>0?Math.round(valid.reduce((a,x)=>a+x.s*x.w,0)/tw):null;

    return { pbv,de,qSG,qPG, vPE,vPBV,vDY,valuation, pROCE,pROE,pOPM,pNPM,profitability, gS3,gS5,gP3,gP5,gQS,gQP,growth, bDE,bCFO,bCCC,balance, t50,t200,tR,tech, ppPE,ppROCE,peer, overall };
  }, [d, sec]);

  // ── Flags ──
  const flags = useMemo(() => {
    const f = [];
    const pe=N(d.pe),roce=N(d.roce),roe=N(d.roe),pg3=N(d.profitG3),cfo=N(d.cfoLatest);
    if (scores.de!=null&&scores.de<0.1) f.push({t:"green",m:"Almost debt-free"});
    if (scores.de!=null&&scores.de>1.5) f.push({t:"red",m:"High leverage — risky in downturns"});
    if (roce&&roce>25) f.push({t:"green",m:`Excellent ROCE of ${roce}%`});
    if (roe&&roe>20) f.push({t:"green",m:`Strong ROE of ${roe}%`});
    if (pg3&&pg3>25) f.push({t:"green",m:`Profit CAGR ${pg3}% (3Y) — strong momentum`});
    if (pg3!=null&&pg3<0) f.push({t:"red",m:"Profit declining — investigate"});
    if (pe&&N(d.peerMedianPE)&&pe<N(d.peerMedianPE)*0.5) f.push({t:"green",m:"Significant discount to peer PE"});
    if (cfo!=null&&cfo>0) f.push({t:"green",m:"Positive operating cash flow"});
    if (cfo!=null&&cfo<0) f.push({t:"red",m:"Negative operating cash flow"});
    if (N(d.cmp)&&N(d.dma200)&&N(d.cmp)<N(d.dma200)*0.9) f.push({t:"yellow",m:">10% below 200-DMA — correction zone"});
    if (N(d.divYield)>2) f.push({t:"green",m:`Dividend yield ${d.divYield}%`});
    if (scores.qPG!=null&&scores.qPG>20) f.push({t:"green",m:`Qtr profit +${scores.qPG}% YoY`});
    if (scores.qPG!=null&&scores.qPG<-15) f.push({t:"red",m:`Qtr profit ${scores.qPG}% YoY`});
    return f;
  }, [d, scores]);

  const save = () => {
    if (!d.name||scores.overall==null) return;
    setHistory(p=>[{name:d.name,sector:d.sector,score:scores.overall,grade:getGrade(scores.overall).g,time:new Date().toLocaleTimeString()},...p.filter(h=>h.name!==d.name)].slice(0,15));
  };

  // ── Tab Renderers ──
  const R = () => { switch(tab){
    case 0: return (<div>
      <Search onSelect={fetchStock} loading={loading}/>
      {status && <div style={{ padding:"8px 12px", marginBottom:14, borderRadius:6, fontSize:12, fontFamily:M,
        background:status.startsWith("✓")?"#064e3b33":"#7f1d1d33", color:status.startsWith("✓")?"#34d399":"#f87171",
        border:`1px solid ${status.startsWith("✓")?"#065f4655":"#7f1d1d55"}` }}>{status}</div>}
      <Field label="Stock Name" val={d.name} set={v=>s("name",v)} ph="Auto-filled" src={src("name")}/>
      <div style={{marginTop:10,marginBottom:12}}>
        <div style={{display:"flex",alignItems:"center",gap:4,marginBottom:3}}>
          <label style={{fontSize:10,color:"#7a8499",fontFamily:M,textTransform:"uppercase",letterSpacing:.8}}>Sector</label>
          {src("sector")&&<Pill color="#f59e0b">SCR</Pill>}
        </div>
        <select value={d.sector} onChange={e=>s("sector",e.target.value)}
          style={{display:"block",width:"100%",padding:"8px 10px",background:"#0c1322",border:"1px solid #1a2236",borderRadius:6,color:"#e8ecf2",fontSize:13}}>
          {Object.keys(SEC).map(k=><option key={k}>{k}</option>)}
        </select>
      </div>
      <div style={{display:"flex",flexWrap:"wrap",gap:10}}>
        <Field half label="Market Cap (Cr)" val={d.marketCap} set={v=>s("marketCap",v)} ph="3605" sfx="Cr" src={src("marketCap")}/>
        <Field half label="CMP ₹" val={d.cmp} set={v=>s("cmp",v)} ph="393" sfx="₹" src={src("cmp")}/>
        <Field half label="52W High" val={d.high52} set={v=>s("high52",v)} ph="641" sfx="₹" src={src("high52")}/>
        <Field half label="52W Low" val={d.low52} set={v=>s("low52",v)} ph="307" sfx="₹" src={src("low52")}/>
        <Field half label="Stock P/E" val={d.pe} set={v=>s("pe",v)} ph="19.7" sfx="x" src={src("pe")}/>
        <Field half label="Book Value" val={d.bookValue} set={v=>s("bookValue",v)} ph="71.8" sfx="₹" src={src("bookValue")}/>
        <Field half label="Dividend Yield" val={d.divYield} set={v=>s("divYield",v)} ph="1.15" sfx="%" src={src("divYield")}/>
        <Field half label="ROCE %" val={d.roce} set={v=>s("roce",v)} ph="39.1" sfx="%" src={src("roce")}/>
        <Field half label="ROE %" val={d.roe} set={v=>s("roe",v)} ph="30.0" sfx="%" src={src("roe")}/>
        <Field half label="Face Value" val={d.faceValue} set={v=>s("faceValue",v)} ph="10" sfx="₹" src={src("faceValue")}/>
      </div>
      <p style={{fontSize:11,color:"#475569",margin:"14px 0 8px",fontFamily:M}}>TECHNICAL:</p>
      <div style={{display:"flex",flexWrap:"wrap",gap:10}}>
        <Field half label="50 DMA" val={d.dma50} set={v=>s("dma50",v)} ph="430" sfx="₹" src={src("dma50")} tip="From Yahoo Finance"/>
        <Field half label="200 DMA" val={d.dma200} set={v=>s("dma200",v)} ph="450" sfx="₹" src={src("dma200")} tip="From Yahoo Finance"/>
      </div>
    </div>);
    case 1: return (<div>
      <p style={{fontSize:11,color:"#475569",margin:"0 0 10px",fontFamily:M}}>ANNUAL P&L + QUARTERLY:</p>
      <div style={{display:"flex",flexWrap:"wrap",gap:10,marginBottom:16}}>
        <Field half label="Sales (Cr)" val={d.salesLatest} set={v=>s("salesLatest",v)} ph="1451" sfx="Cr" src={src("salesLatest")}/>
        <Field half label="OPM %" val={d.opmLatest} set={v=>s("opmLatest",v)} ph="18" sfx="%" src={src("opmLatest")}/>
        <Field half label="Net Profit Margin %" val={d.npmLatest} set={v=>s("npmLatest",v)} ph="12.6" sfx="%" src={src("npmLatest")}/>
        <Field half label="EPS" val={d.epsLatest} set={v=>s("epsLatest",v)} ph="19.95" sfx="₹" src={src("epsLatest")}/>
        <Field half label="Dividend Payout %" val={d.dpLatest} set={v=>s("dpLatest",v)} ph="26" sfx="%" src={src("dpLatest")}/>
      </div>
      <p style={{fontSize:11,color:"#475569",margin:"0 0 10px",fontFamily:M}}>QUARTERLY (latest vs year-ago):</p>
      <div style={{display:"flex",flexWrap:"wrap",gap:10}}>
        <Field half label="Sales Qtr" val={d.salesQ} set={v=>s("salesQ",v)} ph="372" sfx="Cr" src={src("salesQ")}/>
        <Field half label="Sales Qtr YoY" val={d.salesQPrev} set={v=>s("salesQPrev",v)} ph="310" sfx="Cr" src={src("salesQPrev")}/>
        <Field half label="Profit Qtr" val={d.npQ} set={v=>s("npQ",v)} ph="41" sfx="Cr" src={src("npQ")}/>
        <Field half label="Profit Qtr YoY" val={d.npQPrev} set={v=>s("npQPrev",v)} ph="49" sfx="Cr" src={src("npQPrev")}/>
        <Field half label="OPM % Qtr" val={d.opmQ} set={v=>s("opmQ",v)} ph="17" sfx="%" src={src("opmQ")}/>
      </div>
      <div style={{marginTop:16}}>
        <Bar label="ROCE" score={scores.pROCE}/><Bar label="ROE" score={scores.pROE}/><Bar label="OPM" score={scores.pOPM}/><Bar label="NPM" score={scores.pNPM}/>
        <SectionScore label="Profitability" score={scores.profitability}/>
      </div>
    </div>);
    case 2: return (<div>
      <p style={{fontSize:11,color:"#475569",margin:"0 0 10px",fontFamily:M}}>COMPOUNDED GROWTH (all auto-filled from Screener):</p>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:6,fontSize:10,color:"#5a657a",fontFamily:M,marginBottom:4}}><span></span><span>10Y</span><span>5Y</span><span>3Y</span></div>
      {[{l:"Sales Gr",k:["salesG10","salesG5","salesG3"]},{l:"Profit Gr",k:["profitG10","profitG5","profitG3"]},{l:"Price CAGR",k:["priceG10","priceG5","priceG3"]},{l:"ROE",k:["roe10","roe5","roe3"]}].map(r=>(
        <div key={r.l} style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:6,marginBottom:6,alignItems:"center"}}>
          <span style={{fontSize:11,color:"#8892a4"}}>{r.l}</span>
          {r.k.map(k=>(
            <div key={k} style={{position:"relative"}}>
              <input type="number" step="any" value={d[k]??""} onChange={e=>s(k,e.target.value)} placeholder="%"
                style={{padding:"6px 8px",background:src(k)?"#0c1330":"#0c1322",border:`1px solid ${src(k)?"#1e2a5b":"#1a2236"}`,borderRadius:5,color:"#e8ecf2",fontSize:12,fontFamily:M,width:"100%",boxSizing:"border-box"}}/>
              {src(k)&&<span style={{position:"absolute",top:2,right:3,fontSize:6,color:src(k)==="screener"?"#f59e0b":"#6366f1"}}>●</span>}
            </div>
          ))}
        </div>
      ))}
      <div style={{display:"flex",flexWrap:"wrap",gap:10,marginTop:10}}>
        <Field half label="Sales TTM" val={d.salesTTM} set={v=>s("salesTTM",v)} ph="9" sfx="%" src={src("salesTTM")}/>
        <Field half label="Profit TTM" val={d.profitTTM} set={v=>s("profitTTM",v)} ph="21" sfx="%" src={src("profitTTM")}/>
        <Field half label="Price 1Y" val={d.priceG1} set={v=>s("priceG1",v)} ph="17" sfx="%" src={src("priceG1")}/>
        <Field half label="ROE Last" val={d.roeLast} set={v=>s("roeLast",v)} ph="30" sfx="%" src={src("roeLast")}/>
      </div>
      <div style={{marginTop:16}}>
        <Bar label="Sales 3Y" score={scores.gS3}/><Bar label="Sales 5Y" score={scores.gS5}/><Bar label="Profit 3Y" score={scores.gP3}/><Bar label="Profit 5Y" score={scores.gP5}/>
        <Bar label="Qtr Sales" score={scores.gQS}/><Bar label="Qtr Profit" score={scores.gQP}/>
        <SectionScore label="Growth" score={scores.growth}/>
      </div>
    </div>);
    case 3: return (<div>
      <div style={{display:"flex",flexWrap:"wrap",gap:10,marginBottom:16}}>
        <Field half label="Equity Capital (Cr)" val={d.eqCapital} set={v=>s("eqCapital",v)} ph="92" sfx="Cr" src={src("eqCapital")}/>
        <Field half label="Reserves (Cr)" val={d.reserves} set={v=>s("reserves",v)} ph="567" sfx="Cr" src={src("reserves")}/>
        <Field half label="Borrowings (Cr)" val={d.borrowings} set={v=>s("borrowings",v)} ph="31" sfx="Cr" src={src("borrowings")}/>
        <Field half label="Total Assets (Cr)" val={d.totalAssets} set={v=>s("totalAssets",v)} ph="954" sfx="Cr" src={src("totalAssets")}/>
      </div>
      <p style={{fontSize:11,color:"#475569",margin:"0 0 10px",fontFamily:M}}>RATIOS (from Screener):</p>
      <div style={{display:"flex",flexWrap:"wrap",gap:10}}>
        <Field half label="Debtor Days" val={d.debtorDays} set={v=>s("debtorDays",v)} ph="20" src={src("debtorDays")}/>
        <Field half label="Cash Conversion Cycle" val={d.ccc} set={v=>s("ccc",v)} ph="20" src={src("ccc")}/>
        <Field half label="Working Capital Days" val={d.wcd} set={v=>s("wcd",v)} ph="-19" src={src("wcd")}/>
      </div>
      <div style={{marginTop:16,display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10,marginBottom:14}}>
        <Stat label="D/E Ratio" value={scores.de} sfx="x" good={v=>v<0.5} neutral={v=>v<1}/>
        <Stat label="P/B Value" value={scores.pbv} sfx="x" good={v=>v<3} neutral={v=>v<6}/>
        <Stat label="WC Days" value={d.wcd} good={v=>v<0} neutral={v=>v<30}/>
      </div>
      <Bar label="Debt/Equity" score={scores.bDE}/><Bar label="Cash Flow Quality" score={scores.bCFO}/><Bar label="CCC" score={scores.bCCC}/>
      <SectionScore label="Balance Sheet" score={scores.balance}/>
    </div>);
    case 4: return (<div>
      <div style={{display:"flex",flexWrap:"wrap",gap:10,marginBottom:16}}>
        <Field label="Cash from Operations (Cr)" val={d.cfoLatest} set={v=>s("cfoLatest",v)} ph="157" sfx="Cr" src={src("cfoLatest")}/>
        <Field label="Cash from Investing (Cr)" val={d.cfiLatest} set={v=>s("cfiLatest",v)} ph="-111" sfx="Cr" src={src("cfiLatest")}/>
        <Field label="Cash from Financing (Cr)" val={d.cffLatest} set={v=>s("cffLatest",v)} ph="-46" sfx="Cr" src={src("cffLatest")}/>
      </div>
      {(N(d.cfoLatest)!=null||N(d.cfiLatest)!=null)&&(
        <div style={{background:"#0d1525",borderRadius:10,padding:16,border:"1px solid #151f32"}}>
          {[{l:"Operating",v:N(d.cfoLatest),h:"Should be +"},{l:"Investing",v:N(d.cfiLatest),h:"Usually −"},{l:"Financing",v:N(d.cffLatest),h:"Ideally −"}].map(cf=>(
            <div key={cf.l} style={{display:"flex",justifyContent:"space-between",padding:"8px 0",borderBottom:"1px solid #111827"}}>
              <span style={{color:"#b0b8c8",fontSize:13}}>{cf.l} <span style={{color:"#475569",fontSize:10}}>{cf.h}</span></span>
              <span style={{fontFamily:M,fontSize:15,fontWeight:700,color:cf.v==null?"#334155":cf.l==="Operating"?(cf.v>0?"#34d399":"#f87171"):cf.v<0?"#fbbf24":"#94a3b8"}}>{cf.v!=null?`₹${cf.v} Cr`:"—"}</span>
            </div>))}
          {N(d.cfoLatest)&&N(d.salesLatest)&&<div style={{marginTop:10,fontSize:12,color:"#8892a4"}}>CFO/Sales: <span style={{fontFamily:M,color:(N(d.cfoLatest)/N(d.salesLatest))>0.1?"#34d399":"#fbbf24"}}>{((N(d.cfoLatest)/N(d.salesLatest))*100).toFixed(1)}%</span></div>}
        </div>
      )}
    </div>);
    case 5: return (<div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10,marginBottom:16}}>
        <Stat label="P/E" value={d.pe} sfx="x" good={v=>v<sec.pe[1]*1.2} neutral={v=>v<sec.pe[0]}/><Stat label="P/B" value={scores.pbv} sfx="x" good={v=>v<sec.pbv[1]*1.2} neutral={v=>v<sec.pbv[0]}/><Stat label="Div Yield" value={d.divYield} sfx="%" good={v=>v>1.5} neutral={v=>v>0.5}/>
      </div>
      <Bar label="P/E vs Sector" score={scores.vPE}/><Bar label="P/B vs Sector" score={scores.vPBV}/><Bar label="Dividend Yield" score={scores.vDY}/>
      <SectionScore label="Valuation" score={scores.valuation}/>
      {N(d.cmp)&&N(d.high52)&&N(d.low52)&&(<div style={{marginTop:14,background:"#0d1525",borderRadius:8,padding:14}}>
        <div style={{fontSize:11,color:"#5a657a",fontFamily:M,marginBottom:6}}>52-WEEK POSITION</div>
        <div style={{height:8,background:"#111827",borderRadius:4,position:"relative"}}>
          <div style={{position:"absolute",left:`${((N(d.cmp)-N(d.low52))/(N(d.high52)-N(d.low52)))*100}%`,top:-4,width:16,height:16,borderRadius:"50%",background:"#6366f1",border:"2px solid #818cf8",transform:"translateX(-50%)"}}/>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",marginTop:6,fontSize:11,fontFamily:M}}><span style={{color:"#34d399"}}>₹{d.low52}</span><span style={{color:"#8892a4"}}>₹{d.cmp}</span><span style={{color:"#f87171"}}>₹{d.high52}</span></div>
      </div>)}
    </div>);
    case 6: return (<div>
      <p style={{fontSize:11,color:"#475569",margin:"0 0 10px",fontFamily:M}}>PEER COMPARISON (auto-filled from Screener median row):</p>
      <div style={{display:"flex",flexWrap:"wrap",gap:10,marginBottom:16}}>
        <Field half label="Peer Median P/E" val={d.peerMedianPE} set={v=>s("peerMedianPE",v)} ph="43.39" sfx="x" src={src("peerMedianPE")}/>
        <Field half label="Peer Median ROCE %" val={d.peerMedianROCE} set={v=>s("peerMedianROCE",v)} ph="16.23" sfx="%" src={src("peerMedianROCE")}/>
      </div>
      <Bar label="P/E Advantage" score={scores.ppPE}/><Bar label="ROCE Advantage" score={scores.ppROCE}/>
      <SectionScore label="Peer Edge" score={scores.peer}/>
      {N(d.pe)&&N(d.peerMedianPE)&&(<div style={{marginTop:14,padding:14,background:"#0d1525",borderRadius:8,fontSize:12,color:"#8892a4",lineHeight:1.7}}>
        PE ({d.pe}x) is <strong style={{color:N(d.pe)<N(d.peerMedianPE)?"#34d399":"#f87171"}}>{N(d.pe)<N(d.peerMedianPE)?`${((1-N(d.pe)/N(d.peerMedianPE))*100).toFixed(0)}% cheaper`:`${((N(d.pe)/N(d.peerMedianPE)-1)*100).toFixed(0)}% pricier`}</strong> than peers.
        {N(d.roce)&&N(d.peerMedianROCE)&&<><br/>ROCE ({d.roce}%) is <strong style={{color:N(d.roce)>N(d.peerMedianROCE)?"#34d399":"#f87171"}}>{N(d.roce)>N(d.peerMedianROCE)?`${((N(d.roce)/N(d.peerMedianROCE)-1)*100).toFixed(0)}% better`:`${((1-N(d.roce)/N(d.peerMedianROCE))*100).toFixed(0)}% weaker`}</strong> than peers.</>}
      </div>)}
    </div>);
    case 7: { const o=scores.overall, g=o!=null?getGrade(o):null; return (<div>
      <div style={{textAlign:"center",marginBottom:20}}><Gauge score={o} size={200}/>{d.name&&<div style={{color:"#b0b8c8",fontSize:14,marginTop:4}}>{d.name}</div>}</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8,marginBottom:18}}>
        {[{l:"Valuation",s:scores.valuation,w:"20%"},{l:"Profitability",s:scores.profitability,w:"25%"},{l:"Growth",s:scores.growth,w:"25%"},{l:"Balance Sheet",s:scores.balance,w:"20%"},{l:"Technical",s:scores.tech,w:"5%"},{l:"Peer Edge",s:scores.peer,w:"5%"}].map(x=>(
          <div key={x.l} style={{background:"#0d1525",borderRadius:8,padding:"10px 12px",border:"1px solid #151f32",textAlign:"center"}}>
            <div style={{fontSize:10,color:"#5a657a",fontFamily:M,textTransform:"uppercase"}}>{x.l} <span style={{color:"#334155"}}>{x.w}</span></div>
            <div style={{fontSize:22,fontWeight:800,fontFamily:M,color:x.s!=null?getGrade(x.s).c:"#1e293b",marginTop:2}}>{x.s??"—"}</div>
          </div>))}
      </div>
      {o!=null&&(<div style={{padding:16,background:g.bg+"44",border:`1px solid ${g.c}33`,borderRadius:10,marginBottom:14}}>
        <div style={{fontSize:15,fontWeight:700,color:g.c,marginBottom:8}}>{o>=70?"STRONG BUY — Solid fundamentals for long-term.":o>=55?"ACCUMULATE — Buy on dips.":o>=40?"HOLD — Don't add fresh capital.":"AVOID — Wait for improvement."}</div>
        {flags.map((f,i)=><div key={i} style={{fontSize:12,marginBottom:4,color:f.t==="green"?"#34d399":f.t==="red"?"#f87171":"#fbbf24"}}>{f.t==="green"?"✓":f.t==="red"?"✗":"⚠"} {f.m}</div>)}
      </div>)}
      <button onClick={save} disabled={!d.name||o==null} style={{width:"100%",padding:"11px 0",background:o!=null?"linear-gradient(135deg,#6366f1,#7c3aed)":"#1e293b",color:o!=null?"#fff":"#475569",border:"none",borderRadius:8,fontWeight:600,cursor:o!=null?"pointer":"default",fontSize:13}}>Save to Comparison</button>
      {history.length>0&&(<div style={{marginTop:16,background:"#0d1525",borderRadius:10,overflow:"hidden",border:"1px solid #151f32"}}>
        <div style={{padding:"10px 14px",borderBottom:"1px solid #151f32",display:"flex",justifyContent:"space-between"}}><span style={{fontSize:11,fontFamily:M,color:"#6366f1"}}>COMPARISON</span><button onClick={()=>setHistory([])} style={{background:"none",border:"none",color:"#334155",cursor:"pointer",fontSize:10}}>Clear</button></div>
        {history.sort((a,b)=>b.score-a.score).map((h,i)=>{const hg=getGrade(h.score);return(
          <div key={i} style={{display:"flex",justifyContent:"space-between",padding:"9px 14px",borderBottom:"1px solid #111827"}}>
            <div><span style={{color:"#e8ecf2",fontSize:13,fontWeight:600}}>{h.name}</span><span style={{color:"#475569",fontSize:10,marginLeft:8}}>{h.sector}</span></div>
            <div style={{display:"flex",alignItems:"center",gap:10}}><span style={{fontFamily:M,fontSize:14,color:hg.c,fontWeight:700}}>{h.score}</span><span style={{background:hg.bg,color:hg.c,padding:"2px 7px",borderRadius:4,fontSize:11,fontWeight:700}}>{h.grade}</span></div>
          </div>);})}
      </div>)}
    </div>);} default: return null; }};

  return (
    <div style={{"--m":"'JetBrains Mono','SF Mono',monospace",minHeight:"100vh",background:"#080d18",color:"#e2e8f0",fontFamily:"'Inter',-apple-system,sans-serif"}}>
      <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet"/>
      <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:.3}}`}</style>
      {/* Header */}
      <div style={{background:"linear-gradient(180deg,#0e1528 0%,#080d18 100%)",borderBottom:"1px solid #151f32",padding:"16px 20px 12px"}}>
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
          <div style={{width:32,height:32,borderRadius:6,background:"linear-gradient(135deg,#6366f1,#a855f7)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,fontWeight:800,color:"#fff"}}>₹</div>
          <div><h1 style={{margin:0,fontSize:17,fontWeight:700,color:"#f1f5f9",letterSpacing:"-.3px"}}>Stock Fundamental Evaluator</h1>
            <p style={{margin:0,fontSize:9,color:"#6366f1",fontFamily:M,letterSpacing:1.5}}>YAHOO FINANCE + SCREENER.IN AUTO-FILL</p>
          </div>
        </div>
        <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
          <button onClick={()=>setShowGuide(!showGuide)} style={{background:"none",border:"1px solid #1e293b",color:"#5a657a",borderRadius:5,padding:"4px 10px",fontSize:10,cursor:"pointer"}}>{showGuide?"Hide":"?"} Guide</button>
          <button onClick={()=>{setD({...INIT_D});setSrcMap({});setStatus("");}} style={{background:"none",border:"1px solid #1e293b",color:"#5a657a",borderRadius:5,padding:"4px 10px",fontSize:10,cursor:"pointer"}}>Clear All</button>
          {Object.keys(srcMap).length>0&&<span style={{fontSize:10,fontFamily:M,padding:"3px 8px",borderRadius:5}}>
            <span style={{color:"#6366f1"}}>{Object.values(srcMap).filter(v=>v==="yahoo").length} YF</span>
            <span style={{color:"#334155",margin:"0 4px"}}>+</span>
            <span style={{color:"#f59e0b"}}>{Object.values(srcMap).filter(v=>v==="screener").length} SCR</span>
          </span>}
        </div>
      </div>
      {showGuide&&(<div style={{margin:"12px 16px",padding:14,background:"#0e1528",border:"1px solid #151f32",borderRadius:10,fontSize:11,color:"#8892a4",lineHeight:1.8}}>
        <strong style={{color:"#a5b4fc"}}>One search fills everything:</strong><br/>
        Search any stock → hit <strong style={{color:"#e8ecf2"}}>Fetch</strong> → backend hits Yahoo Finance <Pill>YF</Pill> + Screener.in <Pill color="#f59e0b">SCR</Pill> simultaneously.<br/>
        Fields show their source: <Pill>YF</Pill> = Yahoo Finance (live price, DMAs, cash flows), <Pill color="#f59e0b">SCR</Pill> = Screener.in (ROCE, growth CAGRs, peer data, ratios).<br/>
        <strong style={{color:"#e8ecf2"}}>Override any field</strong> manually — it removes the source tag.<br/>
        <span style={{color:"#475569"}}>If Screener scraping fails (it can), Yahoo data still fills ~60% and you add the rest manually.</span>
      </div>)}
      {/* Tabs */}
      <div style={{display:"flex",overflowX:"auto",borderBottom:"1px solid #151f32",padding:"0 12px",background:"#0a1020"}}>
        {TABS.map((t,i)=>(
          <button key={t} onClick={()=>setTab(i)} style={{padding:"10px 12px",background:"none",border:"none",borderBottom:tab===i?"2px solid #6366f1":"2px solid transparent",
            color:tab===i?"#e8ecf2":"#475569",fontSize:11,fontWeight:tab===i?600:400,cursor:"pointer",whiteSpace:"nowrap",fontFamily:M,
          }}>{i===7&&scores.overall!=null?`${t} (${scores.overall})`:t}</button>))}
      </div>
      <div style={{padding:"16px 18px 40px",maxWidth:700,margin:"0 auto"}}>{R()}</div>
    </div>
  );
}
