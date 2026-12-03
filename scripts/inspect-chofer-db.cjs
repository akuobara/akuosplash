// Inspección del chofer en la DB de producción.
// Obtiene las credenciales desde la API de Render (sin imprimirlas) y consulta las tablas Akuo*.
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
    for (const item of data) {
      const ev = item.envVar || {};
      if (ev.key) envs[ev.key] = ev.value;
    }
    const last = data.length ? data[data.length - 1].cursor : null;
    if (last && last !== cursor) cursor = last; else break;
  }
  return envs;
}

(async () => {
  const envs = await getRenderEnvs();
  const dbUrl = envs.AKUOSPLASH_DATABASE_URL || envs.DATABASE_URL;
  const dbToken = envs.DATABASE_AUTH_TOKEN || envs.AKUOSPLASH_DATABASE_AUTH_TOKEN;
  console.log(`DB url obtenida: ${dbUrl ? "<set>" : "<NULL>"} · token: ${dbToken ? "<set>" : "<NULL>"}`);
  if (!dbUrl) throw new Error("No hay DB url en Render");

  const { createClient } = require('@libsql/client');
  const client = createClient({ url: dbUrl, authToken: dbToken });
  const q = (sql, args = []) => client.execute({ sql, args });

  const tablas = await q("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'Akuo%' ORDER BY name");
  console.log("\n== Tablas Akuo* ==");
  for (const t of tablas.rows) console.log("  " + t.name);

  console.log("\n== AkuoUsuario: columnas relevantes ==");
  const cols = await q("PRAGMA table_info(AkuoUsuario)");
  for (const c of cols.rows) {
    if (/rol|activo|aprobad|transportista|licencia|estadoaprob/i.test(String(c.name))) console.log(`  ${c.name} (${c.type})`);
  }

  console.log("\n== Usuarios con rol=chofer ==");
  const choferes = await q("SELECT id, email, nombre, rol, activo, aprobado, transportistaId FROM AkuoUsuario WHERE rol = 'chofer'");
  if (choferes.rows.length === 0) console.log("  (ninguno)");
  for (const ch of choferes.rows) {
    console.log(`  ${ch.email} id=${String(ch.id).slice(0, 12)}…`);
    console.log(`    activo=${ch.activo} aprobado=${ch.aprobado} transportistaId=${ch.transportistaId ? String(ch.transportistaId).slice(0, 12) + "…" : "(null)"}`);
  }

  console.log("\n== AkuoVehiculoChofer (todas las filas) ==");
  try {
    const asig = await q("SELECT * FROM AkuoVehiculoChofer LIMIT 50");
    if (asig.rows.length === 0) console.log("  (tabla vacía)");
    for (const a of asig.rows) {
      const s = JSON.stringify(a).replace(/"([a-zA-Z0-9]{20,})"/g, '"…"');
      console.log("  " + s);
    }
  } catch (e) {
    console.log("  ERROR: " + e.message);
  }

  console.log("\n== AkuoVehiculo ==");
  let veh;
  try {
    veh = await q("SELECT id, nombre, patente, activo, transportistaId FROM AkuoVehiculo LIMIT 50");
  } catch {
    veh = await q("SELECT id, patente, activo, transportistaId FROM AkuoVehiculo LIMIT 50");
  }
  for (const v of veh.rows) {
    const s = JSON.stringify(v).replace(/"([a-zA-Z0-9]{20,})"/g, '"…"');
    console.log("  " + s);
  }

  console.log("\n== Join API: chofer → camión asignado ==");
  for (const ch of choferes.rows) {
    const j = await q(
      `SELECT v.id, v.patente, v.activo FROM AkuoVehiculoChofer vc JOIN AkuoVehiculo v ON vc.vehiculoId = v.id WHERE vc.choferId = ?`,
      [ch.id]
    );
    console.log(`  ${ch.email}: ${j.rows.length} camión(es)` + (j.rows.length ? " → " + j.rows.map(r => `${r.patente} (activo=${r.activo})`).join(", ") : " ← PROBLEMA: sin asignación"));
  }
  process.exit(0);
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
