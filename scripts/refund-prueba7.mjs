// Prueba 7 — Anulación total (reembolso) de la transacción VISA nueva sin cuotas (#6 del log).
// Flujo: login superadmin vía código (leo el código de akuoCodigoLogin desde la DB)
//        → POST /refund { tokenWs, amount } con la cookie de sesión.
// Luego UPDATEA el log con el resultado del refund.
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
// Prueba 7 — transacción VISA nueva sin cuotas (#6 del log)
const TOKEN_WS = "01aba997cf7d3ed5d79b489ce3c97257a637a20c3124ec02e05d771493ff1ba0";
const AMOUNT = 23990;

const F = (v) => (v == null ? "(null)" : String(v));

// 1) Solicitar código de login (se guarda en akuoCodigoLogin)
console.log("→ POST solicitar-codigo para", EMAIL);
let r = await fetch(`${BASE}/api/akuosplash/auth/solicitar-codigo`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL }),
});
console.log("  status:", r.status);
const sj = await r.json().catch(() => ({}));
console.log("  body:", JSON.stringify(sj));

// 2) Leer el código de la DB (tabla AkuoCodigoLogin)
const cr = await db.execute({
  sql: `SELECT codigo, expiraEn, usado FROM AkuoCodigoLogin
        WHERE email=? ORDER BY creadoEn DESC LIMIT 1`,
  args: [EMAIL],
});
const codigo = cr.rows[0]?.codigo;
console.log("→ código desde DB:", codigo, "(expiraEn:", F(cr.rows[0]?.expiraEn), "usado:", F(cr.rows[0]?.usado), ")");
if (!codigo) { console.error("❌ no hay código en la DB"); process.exit(1); }

// 3) Verificar código → capturar cookie de sesión
console.log("→ POST verificar-codigo");
r = await fetch(`${BASE}/api/akuosplash/auth/verificar-codigo`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, codigo }),
});
console.log("  status:", r.status);
const vj = await r.json().catch(() => ({}));
console.log("  body:", JSON.stringify(vj));
const setCookies = typeof r.headers.getSetCookie === "function"
  ? r.headers.getSetCookie()
  : (r.headers.get("set-cookie") ? [r.headers.get("set-cookie")] : []);
const cookie = setCookies.map((sc) => sc.split(";")[0]).join("; ");
console.log("  cookie:", cookie ? cookie.slice(0, 60) + "…" : "(none)");
if (!cookie) { console.error("❌ no se obtuvo cookie de sesión"); process.exit(1); }

// 4) POST /refund (anulación total)
console.log("→ POST /refund token:", TOKEN_WS.slice(0, 18) + "… amount:", AMOUNT);
r = await fetch(`${BASE}/api/akuosplash/subscription/transbank/refund`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "Cookie": cookie },
  body: JSON.stringify({ tokenWs: TOKEN_WS, amount: AMOUNT }),
});
console.log("  status:", r.status);
const rj = await r.json().catch(() => ({}));
console.log("  body:", JSON.stringify(rj, null, 2));

// 5) UPDATE TransbankTxLog con el resultado del refund
const refund = rj.refund || {};
const refundType = refund.type || "(desconocido)";
const refundRc = refund.response_code ?? "(null)";
const nowIso = new Date().toISOString();
await db.execute({
  sql: `UPDATE TransbankTxLog SET refundType=?, refundResponseCode=?, refundDate=?, updatedAt=?
        WHERE tokenWs=?`,
  args: [refundType, String(refundRc), nowIso, nowIso, TOKEN_WS],
});
console.log("\n→ Log actualizado: refundType=", refundType, "refundResponseCode=", refundRc);
