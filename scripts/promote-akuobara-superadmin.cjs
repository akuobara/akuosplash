// Promover akuobara@gmail.com a superadmin + activarla (entrada por Google).
const RENDER_KEY = "rnd_hU2AJiqQUliPGCvIl5duCr1YwfP7";
const SERVICE_ID = "srv-dbh705uc6qcc73fqd620";

async function getRenderEnvs() {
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
  return envs;
}

(async () => {
  const envs = await getRenderEnvs();
  const { createClient } = require('@libsql/client');
  const db = createClient({ url: envs.AKUOSPLASH_DATABASE_URL || envs.DATABASE_URL, authToken: envs.DATABASE_AUTH_TOKEN });

  const EMAIL = "akuobara@gmail.com";

  // Estado ANTES
  const before = await db.execute({ sql: "SELECT id, email, rol, activo, banned, aprobado, googleId, transportistaId FROM AkuoUsuario WHERE email = ?", args: [EMAIL] });
  if (before.rows.length === 0) { console.log(`No existe la cuenta ${EMAIL}`); process.exit(1); }
  const b = before.rows[0];
  console.log("ANTES:", { rol: b.rol, activo: b.activo, banned: b.banned, aprobado: b.aprobado, googleId: b.googleId ? "sí" : "no", transportistaId: b.transportistaId });

  // Promover + activar + aprobar + des-banear (por las dudas) + plan free→? (superadmin usa 999 vehiculos)
  await db.execute({
    sql: `UPDATE AkuoUsuario
          SET rol = 'superadmin', activo = 1, aprobado = 1, banned = 0, banRazon = NULL,
              vehiculosPermitidos = 999, ultimoLoginEn = NULL
          WHERE email = ?`,
    args: [EMAIL],
  });
  console.log("UPDATE ejecutado.");

  // Estado DESPUÉS
  const after = await db.execute({ sql: "SELECT id, email, rol, activo, banned, aprobado, googleId, vehiculosPermitidos FROM AkuoUsuario WHERE email = ?", args: [EMAIL] });
  const a = after.rows[0];
  console.log("DESPUÉS:", { id: a.id, email: a.email, rol: a.rol, activo: a.activo, banned: a.banned, aprobado: a.aprobado, googleId: a.googleId ? "sí" : "no", vehiculosPermitidos: a.vehiculosPermitidos });

  // Confirmar que no quedó otro superadmin raro — listar todos los superadmins
  const sups = await db.execute({ sql: "SELECT email, activo, banned, googleId IS NOT NULL AS google FROM AkuoUsuario WHERE rol = 'superadmin'" });
  console.log("\nSuperadmins ahora:");
  for (const s of sups.rows) console.log(`  ${s.email}  activo=${s.activo} banned=${s.banned} google=${s.google ? "sí" : "no"}`);

  process.exit(0);
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
