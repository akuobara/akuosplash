// Diagnostico del create de Webpay Plus: muestra status, headers y body sin imprimir creds.
import fs from "node:fs";
import { createClient } from "@libsql/client";

const SRC = fs.readFileSync("scripts/create-render-service.py", "utf8");
const grab = (re) => { const m = SRC.match(re); return m ? m[1] : null; };
const db = createClient({
  url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/),
  authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/),
});

const r = await db.execute({
  sql: "SELECT transbankCommerceCode, transbankApiKey, transbankEnvironment FROM AkuoConfig LIMIT 1",
});
const row = r.rows[0];
if (!row || !row.transbankCommerceCode || !row.transbankApiKey) {
  console.log("❌ No hay creds en DB"); process.exit(1);
}
const code = String(row.transbankCommerceCode);
const key = String(row.transbankApiKey);
const env = String(row.transbankEnvironment || "INTEGRACION");
const base = env === "PRODUCCION" ? "https://webpay3g.transbank.cl" : "https://webpay3gint.transbank.cl";
console.log(`env=${env}  commerce_code=${code.length}c  api_key=${key.length}c  base=${base}`);
console.log(`code prefix=${code.slice(0,6)}…  key prefix=${key.slice(0,8)}…`);

const body = {
  buy_order: "DIAG-" + Date.now().toString().slice(-10),
  session_id: "diag-session",
  amount: 50,
  return_url: "https://akuosplash.cl/api/akuosplash/subscription/transbank/return",
};

// intento 1: headers minimos (como antes)
for (const variant of [
  { name: "minimal", headers: { "Tbk-Api-Key-Id": code, "Tbk-Api-Key-Secret": key, "Content-Type": "application/json" } },
  { name: "browser-UA", headers: { "Tbk-Api-Key-Id": code, "Tbk-Api-Key-Secret": key, "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36" } },
]) {
  console.log(`\n=== variante: ${variant.name} ===`);
  try {
    const res = await fetch(`${base}/rswebpaytransaction/api/webpay/v1.2/transactions`, {
      method: "POST", headers: variant.headers, body: JSON.stringify(body),
    });
    const raw = await res.text();
    console.log("HTTP:", res.status, res.statusText);
    console.log("  server:", res.headers.get("server"), "| cf-ray:", res.headers.get("cf-ray"), "| content-type:", res.headers.get("content-type"));
    console.log("  body[:600]:", raw.slice(0, 600).replace(/\s+/g, " "));
    if (res.ok) {
      try { const j = JSON.parse(raw); console.log("  token:", String(j.token||"").slice(0,16)+"…", "url:", j.url); } catch(e) {}
    }
  } catch (e) { console.log("  fetch ERR:", e.message); }
}
