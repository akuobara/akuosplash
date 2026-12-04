// Prueba en vivo de la API del chofer contra el deploy de producción.
// 1. Obtiene AKUOSPLASH_JWT_SECRET de Render (sin imprimirlo).
// 2. Firma un JWT de sesión para el chofer indicado.
// 3. Llama a /api/akuosplash/auth/me y /api/akuosplash/chofer/data con la cookie.
const RENDER_KEY = "rnd_hU2AJiqQUliPGCvIl5duCr1YwfP7";
const SERVICE_ID = "srv-dbh705uc6qcc73fqd620";
const BASE = "https://akuosplash.cl";
const EMAIL_CHOFER = process.argv[2] || "chofertest1@akuosplash.test";

async function getRenderEnvs() {
  const envs = {};
  let cursor = null;
  for (let i = 0; i < 5; i++) {
    const url = `https://api.render.com/v1/services/${SERVICE_ID}/env-vars?limit=100` + (cursor ? `&cursor=${cursor}` : "");
    const r = await fetch(url, { headers: { Authorization: `Bearer ${RENDER_KEY}`, Accept: "application/json" } });
    if (!r.ok) throw new Error(`Render API HTTP ${r.status}`);
    const data = await r.json();
    for (const item of data) { const ev = item.envVar || {}; if (ev.key) envs[ev.key] = ev.value; }
    const last = data.length ? data[data.length - 1].cursor : null;
    if (last && last !== cursor) cursor = last; else break;
  }
  return envs;
}

(async () => {
  const envs = await getRenderEnvs();
  const jwtSecret = envs.AKUOSPLASH_JWT_SECRET;
  const dbUrl = envs.AKUOSPLASH_DATABASE_URL || envs.DATABASE_URL;
  const dbToken = envs.DATABASE_AUTH_TOKEN;
  if (!jwtSecret || !dbUrl) throw new Error("Faltan AKUOSPLASH_JWT_SECRET o DB URL en Render");

  // Buscar el userId del chofer en la DB
  const { createClient } = require('@libsql/client');
  const db = createClient({ url: dbUrl, authToken: dbToken });
  const r = await db.execute({ sql: "SELECT id, nombre, rol, activo, transportistaId FROM AkuoUsuario WHERE email = ?", args: [EMAIL_CHOFER] });
  if (!r.rows.length) throw new Error(`No existe ${EMAIL_CHOFER} en la DB`);
  const ch = r.rows[0];
  console.log(`Chofer: ${EMAIL_CHOFER} (id=${String(ch.id).slice(0, 12)}…, rol=${ch.rol}, activo=${ch.activo}, transportistaId=${ch.transportistaId ? String(ch.transportistaId).slice(0, 12) + "…" : "(null)"})`);

  // Firmar JWT de sesión (mismo formato que akuoSignToken)
  const { SignJWT } = require('jose');
  const secret = new TextEncoder().encode(jwtSecret);
  const token = await new SignJWT({ userId: ch.id, rol: ch.rol, nombre: ch.nombre })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(secret);

  // Llamar a las APIs con la cookie de sesión
  const cookie = `akuosplash_session=${token}`;
  for (const path of ["/api/akuosplash/auth/me", "/api/akuosplash/auth/me?perfil=true", "/api/akuosplash/chofer/data", "/api/akuosplash/vueltas/activa", "/api/akuosplash/vehiculos", "/api/akuosplash/clientes", "/api/akuosplash/configuracion", "/api/akuosplash/reportes/resumen?period=hoy", "/api/akuosplash/vueltas?cerradas=true&limit=5"]) {
    const res = await fetch(BASE + path, { headers: { Cookie: cookie }, redirect: "manual" });
    const text = (await res.text()).slice(0, 600);
    console.log(`\n→ GET ${path}: HTTP ${res.status}`);
    console.log(`  ${text}`);
  }
  process.exit(0);
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
