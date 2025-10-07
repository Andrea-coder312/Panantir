
import React, { useState, useEffect, useRef } from "react";
import ReactDOM from "react-dom/client";

export default function App() {
  // --- Constants / seed data ---
  const DEFAULT_PASSWORD = "admin"; // prototype

  const seedProducts = Array.from({ length: 20 }).map((_, i) => ({
    id: `p${i + 1}`,
    name: `Pane ${i + 1}`,
    defaultWeightKg: 1,
  }));

  const seedShops = Array.from({ length: 25 }).map((_, i) => ({
    id: `s${i + 1}`,
    name: `Negozio ${i + 1}`,
  }));

  // --- State ---
  const [logged, setLogged] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [products, setProducts] = useState(() => {
    const raw = localStorage.getItem("pp_products");
    return raw ? JSON.parse(raw) : seedProducts;
  });
  const [shops, setShops] = useState(() => {
    const raw = localStorage.getItem("pp_shops");
    return raw ? JSON.parse(raw) : seedShops;
  });
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [distribution, setDistribution] = useState(() => {
    const raw = localStorage.getItem("pp_distribution");
    return raw ? JSON.parse(raw) : {};
  });
  const [selectedShop, setSelectedShop] = useState(shops[0]?.id || "");
  const [view, setView] = useState("edit"); // edit / totals / manage
  const [searchShop, setSearchShop] = useState("");
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(() => {
    const raw = localStorage.getItem("pp_auto_backup_enabled");
    return raw ? JSON.parse(raw) : true;
  });
  const [backupIntervalMin, setBackupIntervalMin] = useState(() => {
    const raw = localStorage.getItem("pp_backup_interval_min");
    return raw ? Number(raw) : 10; // default 10 minutes
  });
  const backupTimerRef = useRef(null);

  useEffect(() => localStorage.setItem("pp_products", JSON.stringify(products)), [products]);
  useEffect(() => localStorage.setItem("pp_shops", JSON.stringify(shops)), [shops]);
  useEffect(() => localStorage.setItem("pp_distribution", JSON.stringify(distribution)), [distribution]);
  useEffect(() => localStorage.setItem("pp_auto_backup_enabled", JSON.stringify(autoBackupEnabled)), [autoBackupEnabled]);
  useEffect(() => localStorage.setItem("pp_backup_interval_min", String(backupIntervalMin)), [backupIntervalMin]);

  useEffect(() => {
    if (backupTimerRef.current) {
      clearInterval(backupTimerRef.current);
      backupTimerRef.current = null;
    }
    if (autoBackupEnabled) {
      const ms = Math.max(1, backupIntervalMin) * 60 * 1000;
      generateExcelBackup();
      backupTimerRef.current = setInterval(generateExcelBackup, ms);
    }
    return () => { if (backupTimerRef.current) clearInterval(backupTimerRef.current); };
  }, [autoBackupEnabled, backupIntervalMin, products, shops, distribution]);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      const swCode = `
        const CACHE_NAME = 'pp-cache-v1';
        const ASSETS = ['/', '/index.html'];
        self.addEventListener('install', (e) => {
          self.skipWaiting();
          e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(()=>{}));
        });
        self.addEventListener('activate', (e) => {
          e.waitUntil(self.clients.claim());
        });
        self.addEventListener('fetch', (e) => {
          e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).catch(()=>caches.match('/'))));
        });
      `;
      try {
        const blob = new Blob([swCode], { type: 'application/javascript' });
        const swUrl = URL.createObjectURL(blob);
        navigator.serviceWorker.register(swUrl).catch(() => {});
      } catch (e) {}
    }
    const manifest = {
      name: 'Piattaforma Produzione Pane',
      short_name: 'ProduzionePane',
      start_url: '.',
      display: 'standalone',
      background_color: '#ffffff',
      description: 'Gestione produzione e distribuzione pane - prototipo',
      icons: [
        { src: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><rect width="100%" height="100%" fill="#F3F4F6"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="32" fill="#111">PP</text></svg>'), sizes: '192x192', type: 'image/svg+xml' }
      ]
    };
    const manifestBlob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
    const manifestURL = URL.createObjectURL(manifestBlob);
    let link = document.querySelector('link[rel="manifest"]');
    if (!link) { link = document.createElement('link'); link.rel = 'manifest'; document.head.appendChild(link); }
    link.href = manifestURL;
    return () => { try { URL.revokeObjectURL(manifestURL); } catch(e){} };
  }, []);

  function ensureDatePath(d) {
    if (!distribution[d]) { setDistribution(prev => ({ ...prev, [d]: {} })); }
  }
  function getQty(d, shopId, productId) { return distribution?.[d]?.[shopId]?.[productId] ?? 0; }
  function setQty(d, shopId, productId, qty) {
    const q = Number(qty) || 0;
    setDistribution(prev => {
      const next = { ...prev };
      if (!next[d]) next[d] = {};
      if (!next[d][shopId]) next[d][shopId] = {};
      next[d][shopId][productId] = q;
      return next;
    });
  }
  function totalsForDate(d) {
    const totals = {}; products.forEach(p => totals[p.id]=0);
    const day = distribution?.[d] || {};
    Object.keys(day).forEach(shopId => {
      const shopData = day[shopId] || {};
      Object.keys(shopData).forEach(pid => totals[pid] = (totals[pid]||0)+Number(shopData[pid]||0));
    });
    return totals;
  }
  function exportCSV(d) {
    const header = ["Shop", ...products.map(p=>p.name), "Totale(kgs)"];
    const lines = [];
    const day = distribution?.[d] || {};
    shops.forEach(s => {
      const row = [s.name]; let shopTotal=0;
      products.forEach(p=>{ const q=Number(day[s.id]?.[p.id]||0); row.push(q); shopTotal+=q*(p.defaultWeightKg||1); });
      row.push(shopTotal.toFixed(2));
      lines.push(row.join(","));
    });
    const totals = totalsForDate(d);
    const totalWeight = Object.keys(totals).reduce((acc,pid)=>{ const w = products.find(x=>x.id===pid)?.defaultWeightKg||1; return acc+totals[pid]*w; },0);
    const totalsRowArr = ["TOTALE", ...products.map(p=>totals[p.id]||0), totalWeight.toFixed(2)];
    const csv = [header.join(","), ...lines, totalsRowArr.join(",")].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a=document.createElement("a"); a.href=url; a.download=`scheda_produzione_${d}.csv`; a.click(); URL.revokeObjectURL(url);
  }
  function printProduction(d) { const totals = totalsForDate(d); let html=`<h1>Scheda di produzione - ${d}</h1><table border='1'><thead><tr><th>Prodotto</th><th>Quantità</th></tr></thead><tbody>`; products.forEach(p=>html+=`<tr><td>${p.name}</td><td>${totals[p.id]||0}</td></tr>`); html+="</tbody></table>"; const w=window.open("","_blank","width=800,height=600"); w.document.write(html); w.document.close(); w.print(); }

  function login(e){e.preventDefault(); if(passwordInput===DEFAULT_PASSWORD)setLogged(true); else alert("Password errata (prototype: usa 'admin')");}
  function logout(){setLogged(false); setPasswordInput("");}
  function addProduct(name){const id=`p${Date.now()}`; setProducts(p=>[...p,{id,name,defaultWeightKg:1}]);}
  function removeProduct(id){if(!confirm("Eliminare il prodotto?"))return; setProducts(p=>p.filter(x=>x.id!==id)); setDistribution(prev=>{const next={}; Object.keys(prev).forEach(d=>{next[d]={}; Object.keys(prev[d]).forEach(shopId=>{ const shopData={...prev[d][shopId]}; delete shopData[id]; next[d][shopId]=shopData;});}); return next;});}
  function addShop(name){const id=`s${Date.now()}`; setShops(s=>[...s,{id,name}]);}
  function removeShop(id){if(!confirm("Eliminare il negozio?"))return; setShops(s=>s.filter(x=>x.id!==id)); setDistribution(prev=>{const next={}; Object.keys(prev).forEach(d=>{next[d]={...prev[d]}; delete next[d][id];}); return next;});}

  function generateExcelBackup(){try{const timestamp=new Date().toISOString().replace(/[:.]/g,"-");let html=`<!doctype html><html><head><meta charset="utf-8"></head><body>`; html+=`<h2>Products</h2><table border="1"><tr><th>id</th><th>name</th><th>defaultWeightKg</th></tr>`; products.forEach(p=>html+=`<tr><td>${p.id}</td><td>${p.name}</td><td>${p.defaultWeightKg}</td></tr>`); html+="</table>"; html+=`<h2>Shops</h2><table border="1"><tr><th>id</th><th>name</th></tr>`; shops.forEach(s=>html+=`<tr><td>${s.id}</td><td>${s.name}</td></tr>`); html+="</table>"; html+=`<h2>Distribution</h2>`; Object.keys(distribution).forEach(d=>{ html+=`<h3>Date: ${d}</h3><table border="1"><tr><th>ShopId</th><th>ShopName</th>`; products.forEach(p=>{html+=`<th>${p.name}</th>`}); html+="</tr>"; const day=distribution[d]||{}; shops.forEach(s=>{ html+=`<tr><td>${s.id}</td><td>${s.name}</td>`; products.forEach(p=>{const q=Number(day[s.id]?.[p.id]||0); html+=`<td>${q}</td>`}); html+="</tr>"}); html+="</table>"; }); html+="</body></html>"; const blob=new Blob([html],{type:'application/vnd.ms-excel'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`pp_backup_${timestamp}.xls`; a.click(); URL.revokeObjectURL(url);}catch(e){console.error('Backup failed',e);}}

  if(!logged){return(<div style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100vh"}}><form onSubmit={login}><h2>Login</h2><input type="password" value={passwordInput} onChange={e=>setPasswordInput(e.target.value)} placeholder="admin"/><button>Accedi</button></form></div>);}

  return <div style={{padding:"1rem"}}><h1>Piattaforma Produzione Pane</h1><p>Data attiva: {date}</p></div>;
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
