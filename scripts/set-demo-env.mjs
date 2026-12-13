// Setea AKUOSPLASH_DEMO_PASSWORD en Render preservando el resto de las env vars.
// GET lista completa -> agrega/actualiza la demo -> PUT (reemplaza) -> GET verifica.
import { execSync } from "node:child_process";

const RENDER_KEY = execSync("git show main:scripts/create-render-service.py")
  .toString().match(/RENDER_KEY\s*=\s*"([^"]+)"/)[1];
const SID = "srv-dbh705uc6qcc73fqd620";
const NEW_PWD = "AkuoSplash2026!";
const KEY = "AKUOSPLASH_DEMO_PASSWORD";

// 1) GET env vars actuales (Render devuelve [{envVar:{key,value}}, ...])
const r1 = await fetch(`https://api.render.com/v1/services/${SID}/env-vars?limit=100`, {
  headers: { Authorization: `Bearer ${RENDER_KEY}`, Accept: "application/json" },
});
const cur = await r1.json();
const list = cur.map((e) => e.envVar || e).map((e) => ({ key: e.key, value: e.value ?? "" }));
console.log(`→ ${list.length} env vars actuales`);

// 2) Agregar/actualizar la demo password (PUT reemplaza todo, así que conservamos el resto)
const filtered = list.filter((e) => e.key !== KEY);
filtered.push({ key: KEY, value: NEW_PWD });

// 3) PUT (reemplaza la lista completa)
const r2 = await fetch(`https://api.render.com/v1/services/${SID}/env-vars`, {
  method: "PUT",
  headers: { Authorization: `Bearer ${RENDER_KEY}`, "Content-Type": "application/json", Accept: "application/json" },
  body: JSON.stringify(filtered),
});
console.log("PUT status:", r2.status);
if (!r2.ok) { console.error("PUT failed:", await r2.text()); process.exit(1); }

// 4) Verificar
const r3 = await fetch(`https://api.render.com/v1/services/${SID}/env-vars?limit=100`, {
  headers: { Authorization: `Bearer ${RENDER_KEY}`, Accept: "application/json" },
});
const after = await r3.json();
const demo = (after.map((e) => e.envVar || e)).find((e) => e.key === KEY);
console.log(`✓ ${KEY} presente: ${!!demo} | valor seteado: ${demo ? (demo.value === NEW_PWD ? "correcto" : "DISTINTO") : "no existe"}`);
console.log(`✓ total env vars tras PUT: ${after.length} (antes ${list.length})`);
process.exit(0);
