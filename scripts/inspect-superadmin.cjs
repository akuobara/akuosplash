// Estado completo de la cuenta superadmin (¿por qué dice "bloqueada"?).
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

  // Superadmin: todos los campos relevantes de bloqueo/estado
  const r = await db.execute({
    sql: `SELECT id, email, nombre, rol, activo, aprobado, banned, banRazon,
                 estadoAprobacion, estadoAprobacionNota, estadoAprobacionActualizadoEn, estadoAprobacionActualizadoPor,
                 creadoEn, ultimoLoginEn, passwordHash IS NOT NULL AS tienePassword, googleId IS NOT NULL AS tieneGoogle
          FROM AkuoUsuario WHERE rol = 'superadmin' OR email LIKE '%admin%'`,
  });
  console.log("== Cuentas admin/superadmin ==");
  for (const u of r.rows) {
    console.log(`  ${u.email} (rol=${u.rol})`);
    console.log(`    activo=${u.activo} aprobado=${u.aprobado} banned=${u.banned} banRazon=${u.banRazon || "(null)"}`);
    console.log(`    estadoAprobacion=${u.estadoAprobacion || "—"} nota=${u.estadoAprobacionNota || "—"} actualizado=${u.estadoAprobacionActualizadoEn || "—"} por=${u.estadoAprobacionActualizadoPor || "—"}`);
    console.log(`    creadoEn=${u.creadoEn} ultimoLoginEn=${u.ultimoLoginEn || "(nunca)"} tienePassword=${u.tienePassword} tieneGoogle=${u.tieneGoogle}`);
  }

  // ¿Hay audit log de quién la baneó?
  console.log("\n== AkuoAuditLog recientes (últimos 15) ==");
  try {
    const a = await db.execute({
      sql: `SELECT creadoEn, accion, entidadId, actorEmail, detalles
            FROM AkuoAuditLog ORDER BY creadoEn DESC LIMIT 15`,
    });
    if (a.rows.length === 0) console.log("  (tabla vacía o no existe)");
    for (const row of a.rows) {
      const det = String(row.detalles || "").slice(0, 100);
      console.log(`  ${row.creadoEn} ${row.accion} actor=${row.actorEmail || "—"} entidad=${String(row.entidadId || "").slice(0, 10)} ${det}`);
    }
  } catch (e) { console.log("  AkuoAuditLog: " + e.message); }
  process.exit(0);
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
