// Actualiza AkuoConfig con credenciales de PRODUCCIÓN de Transbank Webpay Plus.
// Uso: node scripts/set-tbk-production.mjs <commerceCode> <apiKey>
// Las credenciales se pasan por CLI (no se escriben en el archivo).
// Solo actualiza Webpay Plus (commerceCode, apiKey, environment=PRODUCCION).
// No toca Oneclick (requiere credenciales Mall separadas).
import fs from "node:fs";
import { createClient } from "@libsql/client";

const commerceCode = process.argv[2];
const apiKey = process.argv[3];
if (!commerceCode || !apiKey) {
  console.error("Uso: node scripts/set-tbk-production.mjs <commerceCode> <apiKey>");
  process.exit(1);
}

const SRC = fs.readFileSync("scripts/create-render-service.py", "utf8");
const grab = (re) => (SRC.match(re) || [])[1];
const db = createClient({
  url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/),
  authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/),
});

const before = await db.execute({ sql: "SELECT transbankCommerceCode, transbankEnvironment FROM AkuoConfig LIMIT 1" });
console.log("ANTES:", before.rows[0]?.transbankCommerceCode, "|", before.rows[0]?.transbankEnvironment);

await db.execute({
  sql: `UPDATE AkuoConfig SET transbankCommerceCode=?, transbankApiKey=?, transbankEnvironment='PRODUCCION'`,
  args: [commerceCode, apiKey],
});

const after = await db.execute({ sql: "SELECT transbankCommerceCode, transbankEnvironment FROM AkuoConfig LIMIT 1" });
const mask = (s) => String(s).slice(0, 4) + "…" + String(s).slice(-4);
console.log("DESPUÉS:", after.rows[0]?.transbankCommerceCode, "|", after.rows[0]?.transbankEnvironment);
console.log("API key:", mask(apiKey), `(${apiKey.length} chars)`);
console.log("\n✅ Webpay Plus ahora en PRODUCCIÓN.");
console.log("⚠️  Oneclick Mall NO se tocó (sigue con códigos de integración).");
