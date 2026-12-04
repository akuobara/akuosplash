// Cuentas chofer/transportista para planear verificación visual de los tabs.
const RENDER_KEY = "rnd_hU2AJiqQUliPGCvIl5duCr1YwfP7";
const SERVICE_ID = "srv-dbh705uc6qcc73fqd620";
async function getEnvs() {
  const envs = {}; let cursor = null;
  for (let i = 0; i < 5; i++) {
    const url = `https://api.render.com/v1/services/${SERVICE_ID}/env-vars?limit=100` + (cursor ? `&cursor=${cursor}` : "");
    const r = await fetch(url, { headers: { Authorization: `Bearer ${RENDER_KEY}`, Accept: "application/json" } });
    const data = await r.json();
    for (const item of data) { const ev = item.envVar || {}; if (ev.key) envs[ev.key] = ev.value; }
    const last = data.length ? data[data.length - 1].cursor : null;
    if (last && last !== cursor) cursor = last; else break;
  }
  return envs;
}
(async () => {
  const envs = await getEnvs();
  const { createClient } = require('@libsql/client');
  const db = createClient({ url: envs.AKUOSPLASH_DATABASE_URL || envs.DATABASE_URL, authToken: envs.DATABASE_AUTH_TOKEN });
  const r = await db.execute({
    sql: `SELECT email, rol, activo, transportistaId, passwordHash IS NOT NULL AS tienePass, googleId IS NOT NULL AS tieneGoogle
          FROM AkuoUsuario WHERE rol IN ('chofer','transportista') ORDER BY rol, email`,
  });
  console.log("== choferes y transportistas ==");
  for (const u of r.rows) {
    console.log(`  [${u.rol}] ${u.email}  activo=${u.activo} transportistaId=${u.transportistaId || "(null)"} pass=${u.tienePass ? "sí" : "no"} google=${u.tieneGoogle ? "sí" : "no"}`);
  }
  process.exit(0);
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
