// Inspección de columnas reales de las tablas operativas (AkuoVehiculo, AkuoVuelta, AkuoEntrega, AkuoGasto, AkuoCliente, AkuoConfig).
const RENDER_KEY = "rnd_hU2AJiqQUliPGCvIl5duCr1YwfP7";
const SERVICE_ID = "srv-dbh705uc6qcc73fqd620";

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
  const dbUrl = envs.AKUOSPLASH_DATABASE_URL || envs.DATABASE_URL;
  const dbToken = envs.DATABASE_AUTH_TOKEN;
  const { createClient } = require('@libsql/client');
  const db = createClient({ url: dbUrl, authToken: dbToken });

  for (const t of ["AkuoVehiculo", "AkuoVehiculoChofer", "AkuoVuelta", "AkuoEntrega", "AkuoGasto", "AkuoCliente", "AkuoConfig"]) {
    const cols = await db.execute(`PRAGMA table_info(${t})`);
    console.log(`== ${t} ==`);
    console.log("  " + cols.rows.map(c => `${c.name}`).join(", "));
  }
  process.exit(0);
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
