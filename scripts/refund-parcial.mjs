// Reembolso PARCIAL — caso portal "Transacción reembolsada monto parcial".
// Uso:  node scripts/refund-parcial.mjs [tokenWs] [monto]
// Sin args: toma la última transacción AUTHORIZED VN de la DB y reembolsa $1.000.
// Flujo igual a refund-prueba7.mjs: login superadmin vía código (DB) → POST /refund con cookie.
import fs from "node:fs";
import { createClient } from "@libsql/client";

const SRC = fs.readFileSync("scripts/create-render-service.py", "utf8");
const grab = (re) => { const m = SRC.match(re); return m ? m[1] : null; };
const db = createClient({
  url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/),
  authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/),
});

const BASE = "https://akuosplash.cl";
const EMAIL = "admin@akuosplash.cl";

// Token y monto: por args o automáticos
let TOKEN_WS = process.argv[2] || null;
let AMOUNT = process.argv[3] ? Number(process.argv[3]) : 1000;

if (!TOKEN_WS) {
  const r = await db.execute({
    sql: `SELECT tokenWs, amount FROM TransbankTxLog
          WHERE status='AUTHORIZED' AND paymentTypeCode='VN'
          ORDER BY createdAt DESC LIMIT 1`,
  });
  if (!r.rows.length) { console.error("❌ no hay transacción AUTHORIZED VN en la DB"); process.exit(1); }
  TOKEN_WS = String(r.rows[0].tokenWs);
  const total = Number(r.rows[0].amount);
  console.log("→ Último pago AUTHORIZED VN: $" + total + " | token:", TOKEN_WS.slice(0, 18) + "…");
  if (AMOUNT >= total) { AMOUNT = Math.floor(total / 2); console.log("→ monto parcial ajustado a $" + AMOUNT + " (la mitad)"); }
}
console.log("→ Reembolsar $" + AMOUNT + " del token:", TOKEN_WS);

// 1) Solicitar código de login
console.log("→ POST solicitar-codigo para", EMAIL);
let r = await fetch(`${BASE}/api/akuosplash/auth/solicitar-codigo`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL }),
});
console.log("  status:", r.status);
const sj = await r.json().catch(() => ({}));
console.log("  body:", JSON.stringify(sj));

// 2) Leer el código de la DB
const cr = await db.execute({
  sql: `SELECT codigo, expiraEn, usado FROM AkuoCodigoLogin
        WHERE email=? ORDER BY creadoEn DESC LIMIT 1`,
  args: [EMAIL],
});
const codigo = cr.rows[0]?.codigo;
console.log("→ código desde DB:", codigo);
if (!codigo) { console.error("❌ no hay código en la DB"); process.exit(1); }

// 3) Verificar código → cookie de sesión
r = await fetch(`${BASE}/api/akuosplash/auth/verificar-codigo`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, codigo }),
});
console.log("→ verificar-codigo status:", r.status);
const setCookies = typeof r.headers.getSetCookie === "function"
  ? r.headers.getSetCookie()
  : (r.headers.get("set-cookie") ? [r.headers.get("set-cookie")] : []);
const cookie = setCookies.map((sc) => sc.split(";")[0]).join("; ");
if (!cookie) { console.error("❌ no se obtuvo cookie de sesión"); process.exit(1); }

// 4) POST /refund (parcial)
console.log("→ POST /refund (PARCIAL $" + AMOUNT + ")");
r = await fetch(`${BASE}/api/akuosplash/subscription/transbank/refund`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "Cookie": cookie },
  body: JSON.stringify({ tokenWs: TOKEN_WS, amount: AMOUNT }),
});
console.log("  status:", r.status);
const rj = await r.json().catch(() => ({}));
console.log("  body:", JSON.stringify(rj, null, 2));

// 5) Log
const refund = rj.refund || {};
const nowIso = new Date().toISOString();
await db.execute({
  sql: `UPDATE TransbankTxLog SET refundType=?, refundResponseCode=?, refundDate=?, refundAmount=?, updatedAt=?
        WHERE tokenWs=?`,
  args: [refund.type || "(desconocido)", String(refund.response_code ?? "(null)"), nowIso, String(AMOUNT), nowIso, TOKEN_WS],
});

console.log("\n═══ RESULTADO ═══");
console.log("TOKEN para el portal (reembolsada monto parcial):");
console.log(TOKEN_WS);
console.log("Estado esperado en Transbank: PARTIALLY_REVERSED (reembolso parcial de $" + AMOUNT + ")");
