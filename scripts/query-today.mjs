import fs from "node:fs";
import { createClient } from "@libsql/client";
const SRC = fs.readFileSync("scripts/create-render-service.py","utf8");
const grab = (re) => (SRC.match(re)||[])[1];
const db = createClient({ url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/), authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/) });
const r = await db.execute({ sql: `SELECT buyOrder, tokenWs, amount, status, responseCode, paymentTypeCode, installmentsNumber, cardLast4, authorizationCode, createdAt FROM TransbankTxLog WHERE createdAt >= '2026-12-01' ORDER BY createdAt ASC` });
console.log("=== TRANSACCIONES DE HOY (01-dic) ===\n");
for (const row of r.rows) {
  const ptc = String(row.paymentTypeCode || "—");
  const tipo = ptc==="VN"?"VN crédito s/cuotas":ptc==="VC"||ptc==="NC"||ptc==="SI"||ptc==="S2"?`VC/NC cuotas (${row.installmentsNumber||"?"})`:ptc==="VD"?"VD débito":ptc==="VP"?"VP prepago":ptc==="—"?"(sin commit)":ptc;
  console.log(String(row.createdAt).slice(0,19), "|", String(row.status).padEnd(12), "| $"+String(row.amount).padEnd(6), "|", tipo.padEnd(20), "| ult4:", String(row.cardLast4||"—").padEnd(5), "| resp:", String(row.responseCode?? "—"));
  console.log("   ", String(row.tokenWs));
}
console.log("\nTotal hoy:", r.rows.length);
