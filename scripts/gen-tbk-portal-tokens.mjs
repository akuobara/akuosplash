// Genera tokens de transaccion Webpay Plus para el portal de certificacion de Transbank (cuenta transtest3).
// Crea una transaccion por cada caso requerido por el portal y devuelve {token, url} + la tarjeta a usar.
//
// IMPORTANTE: Transbank bloquea con WAF (Incapsula 403) los llamados directos a la API desde IPs de
// datacenter/sandbox. Por eso este script HAY que ejecutarlo desde tu servidor deployado (Render) o
// tu dev local (next dev), NO desde el sandbox de z.ai. Ahi si funciona (tu IP no esta bloqueada).
//
// Uso (en tu servidor):
//   DATABASE_URL=... DATABASE_AUTH_TOKEN=... node scripts/gen-tbk-portal-tokens.mjs
// O si las vars ya estan en el entorno de Render, simplemente:
//   node scripts/gen-tbk-portal-tokens.mjs
//
// Salida: download/tbk-portal-tokens.json + tabla legible en consola.

import fs from "node:fs";
import { createClient } from "@libsql/client";

// --- creds DB: primero env (Render/local), fallback al extract de create-render-service.py ---
let dbUrl = process.env.DATABASE_URL;
let dbAuth = process.env.DATABASE_AUTH_TOKEN;
if (!dbUrl) {
  const SRC = fs.readFileSync("scripts/create-render-service.py", "utf8");
  const grab = (re) => { const m = SRC.match(re); return m ? m[1] : null; };
  dbUrl = grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/);
  dbAuth = grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/);
}
if (!dbUrl) { console.error("❌ Falta DATABASE_URL"); process.exit(1); }

const db = createClient({ url: dbUrl, authToken: dbAuth });
const r = await db.execute({
  sql: "SELECT transbankCommerceCode, transbankApiKey, transbankEnvironment FROM AkuoConfig LIMIT 1",
});
const row = r.rows[0];
if (!row || !row.transbankCommerceCode || !row.transbankApiKey) {
  console.error("❌ No hay creds de Webpay Plus en AkuoConfig"); process.exit(1);
}
const code = String(row.transbankCommerceCode);
const key = String(row.transbankApiKey);
const env = String(row.transbankEnvironment || "INTEGRACION");
const base = env === "PRODUCCION" ? "https://webpay3g.transbank.cl" : "https://webpay3gint.transbank.cl";
console.log(`env=${env}  commerce=${code.slice(0,6)}… (${code.length}c)  key=${key.slice(0,8)}… (${key.length}c)`);

// --- casos del portal (los visibles en la captura) ---
const RETURN_URL = process.env.TBK_RETURN_URL || "https://akuosplash.cl/api/akuosplash/subscription/transbank/return";
const AMOUNT = Number(process.env.TBK_AMOUNT || 7990);
const CASES = [
  { caso: "Aprobada crédito",        card: "VISA 4051 8856 0044 6623 (crédito, sin cuotas)",        cuotas: "Sin cuotas", expect: "AUTHORIZED, resp 0" },
  { caso: "Aprobada con cuotas",     card: "VISA 4051 8856 0044 6623 (crédito, elegir 3 o 6 cuotas)", cuotas: "3 o 6 cuotas", expect: "AUTHORIZED, resp 0, NC" },
  { caso: "Aprobada débito",         card: "Redcompra 4051 8842 3993 7763 (débito)",                cuotas: "Sin cuotas", expect: "AUTHORIZED, resp 0, VD" },
  { caso: "Rechazada crédito",       card: "Mastercard 5186 0595 5959 0568 (crédito, rechazada)",    cuotas: "Sin cuotas", expect: "FAILED, resp -1" },
];

async function createTx(casoLabel) {
  const body = {
    buy_order: "PORTAL-" + Date.now().toString().slice(-10) + Math.floor(Math.random()*9),
    session_id: "portal-cert-" + casoLabel.slice(0,3),
    amount: AMOUNT,
    return_url: RETURN_URL,
  };
  const res = await fetch(`${base}/rswebpaytransaction/api/webpay/v1.2/transactions`, {
    method: "POST",
    headers: { "Tbk-Api-Key-Id": code, "Tbk-Api-Key-Secret": key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  if (res.status === 403 && raw.includes("Incapsula")) {
    return { error: "WAF_403", status: 403, detail: "Bloqueado por Incapsula. Ejecutá este script desde tu servidor deployado (Render) o dev local, no desde el sandbox." };
  }
  if (!res.ok) return { error: "HTTP_" + res.status, status: res.status, detail: raw.slice(0, 300) };
  const j = JSON.parse(raw);
  return { token: j.token, url: j.url, buy_order: body.buy_order };
}

const out = [];
console.log(`\nCreando ${CASES.length} transacciones (amount=${AMOUNT}, return=${RETURN_URL})…\n`);
let wafHit = false;
for (const c of CASES) {
  process.stdout.write(`• ${c.caso}… `);
  const r = await createTx(c.caso);
  if (r.error === "WAF_403") { wafHit = true; console.log("❌ 403 Incapsula (WAF)"); out.push({ ...c, ...r }); continue; }
  if (r.error) { console.log(`❌ ${r.error}: ${r.detail.slice(0,80)}`); out.push({ ...c, ...r }); continue; }
  console.log("✅ token=" + String(r.token).slice(0, 12) + "…");
  out.push({ ...c, ...r });
}

// guardar + imprimir tabla
const OUT_DIR = process.env.OUT_DIR || ".";
const OUT_JSON = `${OUT_DIR}/tbk-portal-tokens.json`;
fs.writeFileSync(OUT_JSON, JSON.stringify({ generated: new Date().toISOString(), env, commerce_code_prefix: code.slice(0,6), amount: AMOUNT, return_url: RETURN_URL, tokens: out }, null, 2));

console.log("\n" + "=".repeat(90));
console.log("TOKENS PARA EL PORTAL DE TRANSBANK (cuenta transtest3)");
console.log("=".repeat(90));
for (const o of out) {
  console.log(`\n■ ${o.caso}`);
  if (o.token) {
    console.log(`   TOKEN (pegar en el portal) : ${o.token}`);
    console.log(`   URL (abrir y pagar)        : ${o.url}`);
    console.log(`   buy_order                  : ${o.buy_order}`);
  } else {
    console.log(`   ❌ ${o.error} — ${o.detail.slice(0,100)}`);
  }
  console.log(`   Tarjeta a usar             : ${o.card}`);
  console.log(`   Cuotas                     : ${o.cuotas}`);
  console.log(`   Resultado esperado         : ${o.expect}`);
}
console.log("\nGuardado en: " + OUT_JSON);
if (wafHit) {
  console.log("\n⚠️  Hubo bloqueo WAF (Incapsula 403). Ejecutá el script desde tu servidor Render o dev local:");
  console.log("    DATABASE_URL=$DATABASE_URL DATABASE_AUTH_TOKEN=$DATABASE_AUTH_TOKEN node scripts/gen-tbk-portal-tokens.mjs");
}
