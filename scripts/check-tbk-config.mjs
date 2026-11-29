import fs from "node:fs";
import { createClient } from "@libsql/client";
const SRC = fs.readFileSync("scripts/create-render-service.py","utf8");
const grab = (re) => (SRC.match(re)||[])[1];
const db = createClient({ url: grab(/"key":\s*"DATABASE_URL"[^}]*?"value":\s*"([^"]+)"/), authToken: grab(/"key":\s*"DATABASE_AUTH_TOKEN"[^}]*?"value":\s*"([^"]+)"/) });
const r = await db.execute({ sql: "SELECT * FROM AkuoConfig LIMIT 1" });
const row = r.rows[0];
if (!row) { console.log("❌ No hay fila en AkuoConfig"); process.exit(0); }
const mask = (s) => s ? String(s).slice(0,6) + "…" + String(s).slice(-4) + ` (${String(s).length} chars)` : "(vacío)";
console.log("=== Transbank en AkuoConfig (DB) ===");
console.log("transbankCommerceCode:    ", row.transbankCommerceCode || "(vacío)");
console.log("transbankApiKey:          ", mask(row.transbankApiKey));
console.log("transbankEnvironment:     ", row.transbankEnvironment || "(vacío)");
console.log("transbankOneclickMallCode:", row.transbankOneclickMallCode || "(vacío)");
console.log("transbankOneclickChildCode:",row.transbankOneclickChildCode|| "(vacío)");
console.log("");
console.log("⚠️  Si transbankCommerceCode NO está vacío, la DB tiene prioridad sobre las env vars.");
console.log("   Para pasar a producción hay que actualizar la DB (o borrarla y usar solo env vars).");
