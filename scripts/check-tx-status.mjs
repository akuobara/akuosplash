// Verifica el estado real de una transacción en Transbank vía GET /commit (getStatus).
// Login superadmin vía código (leo de la DB) → GET /commit?tokenWs=...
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
// Token a verificar (Prueba 7 — #6 del log)
const TOKENS = [
  "01aba997cf7d3ed5d79b489ce3c97257a637a20c3124ec02e05d771493ff1ba0", // #6 Prueba 7
  "01abb54b4dfdde4f75c2d07fb1194b59a4ea5ece032bda2f7b7168b41e3fa849", // Prueba 1 (pre-log)
];

const F = (v) => (v == null ? "(null)" : String(v));

// 1) Login superadmin
console.log("→ solicitando código para", EMAIL);
await fetch(`${BASE}/api/akuosplash/auth/solicitar-codigo`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL }),
});
const cr = await db.execute({
  sql: `SELECT codigo FROM AkuoCodigoLogin WHERE email=? ORDER BY creadoEn DESC LIMIT 1`,
  args: [EMAIL],
});
const codigo = cr.rows[0]?.codigo;
console.log("  código:", codigo);

let r = await fetch(`${BASE}/api/akuosplash/auth/verificar-codigo`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, codigo }),
});
const setCookies = typeof r.headers.getSetCookie === "function"
  ? r.headers.getSetCookie()
  : (r.headers.get("set-cookie") ? [r.headers.get("set-cookie")] : []);
const cookie = setCookies.map((sc) => sc.split(";")[0]).join("; ");
console.log("  login ok, cookie:", cookie ? "sí" : "no");
if (!cookie) { console.error("❌ no cookie"); process.exit(1); }

// 2) getStatus para cada token
for (const tokenWs of TOKENS) {
  console.log("\n=== getStatus token:", tokenWs.slice(0, 18) + "… ===");
  r = await fetch(`${BASE}/api/akuosplash/subscription/transbank/commit?tokenWs=${tokenWs}`, {
    method: "GET",
    headers: { "Cookie": cookie },
  });
  console.log("  HTTP:", r.status);
  const j = await r.json().catch(() => ({}));
  console.log("  body:", JSON.stringify(j, null, 2));
}
