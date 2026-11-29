// Crea una transacción Webpay fresca vía la API de la app (login superadmin → POST /create).
// Uso: node scripts/create-tx-via-app.mjs [plan] [ciclo]
// Devuelve { token, url, buyOrder, amount }.
import fs from "node:fs";
import { createClient } from "@libsql/client";

const SRC = fs.readFileSync("scripts/create-render-service.py", "utf8");
const grab = (re) => (SRC.match(re) || [])[1];
const db = createClient({
  url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/),
  authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/),
});

const BASE = "https://akuosplash.cl";
const EMAIL = "admin@akuosplash.cl";
const plan = process.argv[2] || "premium";
const ciclo = process.argv[3] || "mensual";

// 1) solicitar-codigo
await fetch(`${BASE}/api/akuosplash/auth/solicitar-codigo`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL }),
});

// 2) leer código de la DB
const cr = await db.execute({
  sql: `SELECT codigo FROM AkuoCodigoLogin WHERE email=? ORDER BY creadoEn DESC LIMIT 1`,
  args: [EMAIL],
});
const codigo = cr.rows[0]?.codigo;
if (!codigo) { console.error("❌ no hay código"); process.exit(1); }

// 3) verificar-codigo → cookie
const r = await fetch(`${BASE}/api/akuosplash/auth/verificar-codigo`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, codigo }),
});
const setCookies = typeof r.headers.getSetCookie === "function"
  ? r.headers.getSetCookie()
  : (r.headers.get("set-cookie") ? [r.headers.get("set-cookie")] : []);
const cookie = setCookies.map((sc) => sc.split(";")[0]).join("; ");
if (!cookie) { console.error("❌ no cookie"); process.exit(1); }

// 4) POST /create
const cr2 = await fetch(`${BASE}/api/akuosplash/subscription/transbank/create`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "Cookie": cookie },
  body: JSON.stringify({ plan, ciclo }),
});
const j = await cr2.json();
if (!j.token) { console.error("❌ create falló:", JSON.stringify(j)); process.exit(1); }

console.log(JSON.stringify({ token: j.token, url: j.url, buyOrder: j.buyOrder, amount: j.amount }, null, 2));
