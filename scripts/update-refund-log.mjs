// Actualiza el log interno de la DB con el reembolso parcial YA realizado
// (el refund en Transbank ya ocurrió — esto solo registra el resultado).
import fs from "node:fs";
import { createClient } from "@libsql/client";

const SRC = fs.readFileSync("scripts/create-render-service.py", "utf8");
const grab = (re) => (SRC.match(re) || [])[1];
const db = createClient({
  url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/),
  authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/),
});

const TOKEN_WS = "01ab06486fee1a590133f5a46fe05fbe7e6ef22ed904290c431dfb98355a8909";
const nowIso = new Date().toISOString();
await db.execute({
  sql: `UPDATE TransbankTxLog SET refundType=?, refundResponseCode=?, refundDate=?, updatedAt=?
        WHERE tokenWs=?`,
  args: ["NULLIFIED", "0", nowIso, nowIso, TOKEN_WS],
});
const r = await db.execute({ sql: "SELECT tokenWs, status, refundType, refundResponseCode FROM TransbankTxLog WHERE tokenWs=?", args: [TOKEN_WS] });
const row = r.rows[0];
console.log("Log actualizado:", JSON.stringify(row));
