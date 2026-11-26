// Lee TransbankTxLog (todas las transacciones de prueba) + datos técnicos
// (commerce code, ambiente) + el superadmin, para armar la evidencia de
// certificación Transbank y disparar la Prueba 7 (refund).
import fs from "node:fs";
import { createClient } from "@libsql/client";

const SRC = fs.readFileSync("scripts/create-render-service.py", "utf8");
const grab = (re) => { const m = SRC.match(re); return m ? m[1] : null; };
const db = createClient({
  url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/),
  authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/),
});

const F = (v) => (v == null ? "(null)" : String(v));

// 1) TransbankTxLog — todas las transacciones, ordenadas por createdAt
console.log("=== TransbankTxLog (todas las transacciones) ===\n");
const log = await db.execute({
  sql: `SELECT id, userId, buyOrder, tokenWs, amount, plan, ciclo, status, responseCode,
        authorizationCode, vci, cardType, cardLast4, paymentTypeCode, installmentsNumber,
        transactionDate, refundType, refundResponseCode, refundDate, createdAt, updatedAt
        FROM TransbankTxLog ORDER BY createdAt ASC`,
});
console.log("filas:", log.rows.length, "\n");
let i = 0;
for (const row of log.rows) {
  i++;
  console.log(`--- #${i} ---`);
  console.log("  buyOrder        :", F(row.buyOrder));
  console.log("  tokenWs (FULL)  :", F(row.tokenWs));
  console.log("  amount          :", F(row.amount));
  console.log("  plan/ciclo      :", F(row.plan), "/", F(row.ciclo));
  console.log("  status          :", F(row.status));
  console.log("  responseCode    :", F(row.responseCode));
  console.log("  authorizationCode:", F(row.authorizationCode));
  console.log("  vci             :", F(row.vci));
  console.log("  cardType/last4  :", F(row.cardType), "/", F(row.cardLast4));
  console.log("  paymentTypeCode :", F(row.paymentTypeCode), "(cuotas:", F(row.installmentsNumber), ")");
  console.log("  transactionDate :", F(row.transactionDate));
  console.log("  refundType/rc   :", F(row.refundType), "/", F(row.refundResponseCode));
  console.log("  createdAt       :", F(row.createdAt));
  console.log("  updatedAt       :", F(row.updatedAt));
  console.log("");
}

// 2) AkuoConfig — datos técnicos Transbank
console.log("\n=== AkuoConfig (datos técnicos Transbank) ===");
const cfg = await db.execute({
  sql: `SELECT transbankCommerceCode, transbankEnvironment, transbankApiKey,
        planConfigsJson FROM AkuoConfig LIMIT 1`,
});
const c = cfg.rows[0] || {};
console.log("  commerceCode   :", F(c.transbankCommerceCode));
console.log("  environment    :", F(c.transbankEnvironment));
console.log("  apiKey (len)   :", c.transbankApiKey ? String(c.transbankApiKey).length : "(null)");
try {
  const pc = JSON.parse(c.planConfigsJson || "{}");
  console.log("  planConfigs    :", JSON.stringify(pc));
} catch { console.log("  planConfigs    : (parse error)"); }

// 3) Superadmin (para login + refund)
console.log("\n=== Superadmin (para Prueba 7 refund) ===");
const adm = await db.execute({
  sql: `SELECT id, nombre, email, rol FROM AkuoUsuario WHERE rol='superadmin' LIMIT 5`,
});
for (const a of adm.rows) {
  console.log("  ", F(a.email), "|", F(a.nombre), "| id:", F(a.id));
}
