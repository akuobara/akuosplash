import fs from "node:fs";
import { createClient } from "@libsql/client";

const SRC = fs.readFileSync("scripts/create-render-service.py", "utf8");
const grab = (re) => { const m = SRC.match(re); return m ? m[1] : null; };
const db = createClient({ url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/), authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/) });

const r = await db.execute({
  sql: `SELECT buyOrder, tokenWs, amount, status, responseCode, paymentTypeCode, installmentsNumber, cardLast4, authorizationCode, createdAt
        FROM TransbankTxLog ORDER BY createdAt DESC LIMIT 20`,
});
console.log("=== TODAS LAS TRANSACCIONES GUARDADAS ===\n");
for (const row of r.rows) {
  const ptc = String(row.paymentTypeCode || "—");
  const tipo =
    ptc === "VN" ? "VN=crédito SIN cuotas" :
    ptc === "VC" ? `VC=crédito CON cuotas (${String(row.installmentsNumber || "?")} cuotas)` :
    ptc === "VD" ? "VD=débito" :
    ptc === "VP" ? "VP=prepago" :
    ptc === "SI" || ptc === "S2" || ptc === "NC" || ptc === "VD2" ? `${ptc}=cuotas sin interés` :
    ptc === "—" ? "(sin datos de commit)" : ptc;
  console.log(
    String(row.createdAt).slice(0, 19),
    "|", String(row.status).slice(0, 12).padEnd(12),
    "| $", String(row.amount).padEnd(7),
    "|", tipo.padEnd(28),
    "| resp:", String(row.responseCode ?? "—").padEnd(3),
    "| ult4:", String(row.cardLast4 ?? "—").padEnd(5),
    "| auth:", String(row.authorizationCode ?? "—")
  );
  console.log("   TOKEN:", String(row.tokenWs));
}
