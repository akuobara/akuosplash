import fs from "node:fs";
import { createClient } from "@libsql/client";

const SRC = fs.readFileSync("scripts/create-render-service.py", "utf8");
const grab = (re) => { const m = SRC.match(re); return m ? m[1] : null; };
const db = createClient({ url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/), authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/) });

const r = await db.execute({
  sql: "SELECT buyOrder, tokenWs, amount, status, createdAt FROM TransbankTxLog WHERE status = ? ORDER BY createdAt DESC",
  args: ["AUTHORIZED"],
});
for (const row of r.rows) {
  console.log("amount:", String(row.amount), "| fecha:", String(row.createdAt).slice(0, 19), "| buyOrder:", String(row.buyOrder));
  console.log("TOKEN COMPLETO:", String(row.tokenWs));
  console.log("");
}
