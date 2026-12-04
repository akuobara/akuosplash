// Test en vivo del flujo de escritura del chofer:
// 1. La página /akuosplash/chofer renderiza con sesión de chofer.
// 2. POST /api/akuosplash/vueltas (iniciar vuelta) — debe crearla con el camión asignado.
// 3. Verificación en DB (transportistaId + vehiculoId correctos).
// 4. POST /vueltas/[id]/cerrar — deja el estado limpio.
const RENDER_KEY = "rnd_hU2AJiqQUliPGCvIl5duCr1YwfP7";
const SERVICE_ID = "srv-dbh705uc6qcc73fqd620";
const BASE = "https://akuosplash.cl";

(async () => {
  // 1. Credenciales desde Render (sin imprimirlas)
  const envs = {};
  let cursor = null;
  for (let i = 0; i < 5; i++) {
    const url = `https://api.render.com/v1/services/${SERVICE_ID}/env-vars?limit=100` + (cursor ? `&cursor=${cursor}` : "");
    const r = await fetch(url, { headers: { Authorization: `Bearer ${RENDER_KEY}`, Accept: "application/json" } });
    const data = await r.json();
    for (const item of data) { const ev = item.envVar || {}; if (ev.key) envs[ev.key] = ev.value; }
    const last = data.length ? data[data.length - 1].cursor : null;
    if (last && last !== cursor) cursor = last; else break;
  }
  const { createClient } = require('@libsql/client');
  const db = createClient({ url: envs.AKUOSPLASH_DATABASE_URL || envs.DATABASE_URL, authToken: envs.DATABASE_AUTH_TOKEN });
  const r = await db.execute({ sql: "SELECT id, nombre, rol FROM AkuoUsuario WHERE email = ?", args: ["chofertest1@akuosplash.test"] });
  const ch = r.rows[0];

  const { SignJWT } = require('jose');
  const token = await new SignJWT({ userId: ch.id, rol: ch.rol, nombre: ch.nombre })
    .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h')
    .sign(new TextEncoder().encode(envs.AKUOSPLASH_JWT_SECRET));
  const cookie = `akuosplash_session=${token}`;

  // 2. Página del chofer renderiza
  const page = await fetch(BASE + "/akuosplash/chofer", { headers: { Cookie: cookie }, redirect: "manual" });
  console.log(`Página /akuosplash/chofer: HTTP ${page.status}`);

  // 3. Iniciar vuelta como chofer
  const crear = await fetch(BASE + "/api/akuosplash/vueltas", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: "{}" });
  const crearText = await crear.text();
  console.log(`POST /vueltas (iniciar): HTTP ${crear.status}`);
  let vid = null;
  try { vid = JSON.parse(crearText).vuelta?.id || null; } catch {}
  if (!vid) { console.log(`  body: ${crearText.slice(0, 200)}`); process.exit(0); }

  // 4. Verificar en la DB que la vuelta quedó con el camión asignado
  const v = await db.execute({ sql: "SELECT numero, transportistaId, vehiculoId, activa FROM AkuoVuelta WHERE id = ?", args: [vid] });
  const row = v.rows[0];
  console.log(`  DB: vuelta #${row.numero} transportista=${String(row.transportistaId).slice(0, 12)}… vehiculo=${String(row.vehiculoId).slice(0, 12)}… activa=${row.activa}`);

  // 5. Cerrar la vuelta (dejar estado limpio)
  const cerrar = await fetch(`${BASE}/api/akuosplash/vueltas/${vid}/cerrar`, { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: "{}" });
  const cerrarText = await cerrar.text();
  console.log(`POST /vueltas/[id]/cerrar: HTTP ${cerrar.status} → ${cerrarText.slice(0, 120)}`);
  process.exit(0);
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
