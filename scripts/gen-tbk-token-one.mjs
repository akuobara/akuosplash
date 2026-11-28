// Crea UNA transacción Webpay Plus con la cuenta transtest3 (commerce 597055555532)
// y devuelve el token_ws para pegar en el portal de certificación.
//
// Caso: "Aprobada crédito" (VISA 4051 8856 0044 6623, sin cuotas).
//
// IMPORTANTE: Transbank bloquea con WAF (Incapsula 403) los llamados desde IPs de datacenter/sandbox.
// Ejecutá esto desde TU máquina local o tu server Render (ahí funciona):
//
//   DATABASE_URL=tu_db_url DATABASE_AUTH_TOKEN=tu_token node scripts/gen-tbk-token-one.mjs
//
// (en Render las vars ya están en el entorno; localmente exportalas desde tu .env)

import fs from "node:fs";
import { createClient } from "@libsql/client";

// --- creds DB: env primero, fallback al extract de create-render-service.py ---
let dbUrl = process.env.DATABASE_URL;
let dbAuth = process.env.DATABASE_AUTH_TOKEN;
if (!dbUrl) {
  const SRC = fs.readFileSync("scripts/create-render-service.py", "utf8");
  const grab = (re) => { const m = SRC.match(re); return m ? m[1] : null; };
  dbUrl = grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/);
  dbAuth = grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/);
}
if (!dbUrl) { console.error("❌ Falta DATABASE_URL (exportala o corre en Render)"); process.exit(1); }

const db = createClient({ url: dbUrl, authToken: dbAuth });
const r = await db.execute({
  sql: "SELECT transbankCommerceCode, transbankApiKey, transbankEnvironment FROM AkuoConfig LIMIT 1",
});
const row = r.rows[0];
if (!row || !row.transbankCommerceCode || !row.transbankApiKey) {
  console.error("❌ No hay creds en AkuoConfig"); process.exit(1);
}
const code = String(row.transbankCommerceCode);
const key = String(row.transbankApiKey);
const env = String(row.transbankEnvironment || "INTEGRACION");
const base = env === "PRODUCCION" ? "https://webpay3g.transbank.cl" : "https://webpay3gint.transbank.cl";

console.log(`Cuenta transtest3 confirmada: commerce=${code}  env=${env}  key=${key.slice(0,8)}…`);
if (code !== "597055555532") console.log("⚠️  El commerce code no es 597055555532 — verificá que sea transtest3.");

// --- crear UNA transacción ---
const RETURN_URL = process.env.TBK_RETURN_URL || "https://akuosplash.cl/api/akuosplash/subscription/transbank/return";
const body = {
  buy_order: "PORTAL1-" + Date.now().toString().slice(-10),
  session_id: "portal-cert-aprobada-credito",
  amount: 7990,
  return_url: RETURN_URL,
};

console.log(`\nCreando transacción (amount=7990, return=${RETURN_URL})…`);
const res = await fetch(`${base}/rswebpaytransaction/api/webpay/v1.2/transactions`, {
  method: "POST",
  headers: { "Tbk-Api-Key-Id": code, "Tbk-Api-Key-Secret": key, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const raw = await res.text();

if (res.status === 403 && raw.includes("Incapsula")) {
  console.error("\n❌ HTTP 403 — Bloqueado por Incapsula (WAF). Estás corriendo desde una IP bloqueada (sandbox/datacenter).");
  console.error("   Ejecutá el script desde tu máquina local o tu server Render:");
  console.error("   DATABASE_URL=$DATABASE_URL DATABASE_AUTH_TOKEN=$DATABASE_AUTH_TOKEN node scripts/gen-tbk-token-one.mjs");
  process.exit(2);
}
if (!res.ok) {
  console.error(`\n❌ HTTP ${res.status}: ${raw.slice(0, 400)}`);
  process.exit(3);
}
const j = JSON.parse(raw);

// --- guardar + imprimir ---
const out = {
  caso: "Aprobada crédito",
  cuenta: "transtest3",
  commerce_code: code,
  env,
  buy_order: body.buy_order,
  amount: body.amount,
  token: j.token,
  url: j.url,
  tarjeta_a_usar: "VISA 4051 8856 0044 6623 (crédito, sin cuotas)",
  cvv: "123 (cualquiera de 3 dígitos)",
  vencimiento: "12/30 (cualquier fecha futura)",
  resultado_esperado: "AUTHORIZED, responseCode 0, paymentType VN",
  generado: new Date().toISOString(),
};
const OUT = (process.env.OUT_DIR || ".") + "/tbk-token-one.json";
fs.writeFileSync(OUT, JSON.stringify(out, null, 2));

console.log("\n" + "=".repeat(80));
console.log("✅ TRANSACCIÓN CREADA CON TRANSTEST3 — token para el portal:");
console.log("=".repeat(80));
console.log(`\nTOKEN (pegar en el campo "Aprobada crédito" del portal):`);
console.log(`  ${j.token}`);
console.log(`\nURL del checkout (abrir en el navegador y pagar con la tarjeta):`);
console.log(`  ${j.url}`);
console.log(`\nTarjeta: VISA 4051 8856 0044 6623 | CVV 123 | Venc 12/30 | Sin cuotas`);
console.log(`buy_order: ${body.buy_order}`);
console.log(`\nGuardado en: ${OUT}`);
console.log("\nPróximos pasos:");
console.log(" 1. Abrí la URL del checkout en el navegador.");
console.log(" 2. Pagá con VISA 4051 8856 0044 6623, CVV 123, venc 12/30, sin cuotas.");
console.log(" 3. Volvés a akuosplash.cl/.../return → el commit deja la tx AUTHORIZED.");
console.log(" 4. Pegá el TOKEN en el campo 'Aprobada crédito' del portal transtest3.");
console.log(" 5. Si valida ✅, corré scripts/gen-tbk-portal-tokens.mjs para las demás.");
