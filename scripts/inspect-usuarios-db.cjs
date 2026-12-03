// Panorama completo de usuarios + asignaciones (emails visibles, ids recortados).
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

const short = (v) => (v == null ? "(null)" : String(v).length > 14 ? String(v).slice(0, 11) + "…" : String(v));

(async () => {
  const envs = await getRenderEnvs();
  const dbUrl = envs.AKUOSPLASH_DATABASE_URL || envs.DATABASE_URL;
  const dbToken = envs.DATABASE_AUTH_TOKEN || envs.AKUOSPLASH_DATABASE_AUTH_TOKEN;
  const { createClient } = require('@libsql/client');
  const client = createClient({ url: dbUrl, authToken: dbToken });
  const q = (sql, args = []) => client.execute({ sql, args });

  console.log("== TODOS los AkuoUsuario (email, rol, estado) ==");
  const users = await q("SELECT id, email, nombre, rol, activo, aprobado, transportistaId, estadoAprobacion, plan FROM AkuoUsuario ORDER BY rol, creadoEn");
  for (const u of users.rows) {
    console.log(`  [${u.rol}] ${u.email}`);
    console.log(`     activo=${u.activo} aprobado=${u.aprobado} estadoAprobacion=${u.estadoAprobacion || "—"} plan=${u.plan || "—"} transportistaId=${short(u.transportistaId)}`);
  }

  console.log("\n== AkuoVehiculoChofer con emails ==");
  const asig = await q(`
    SELECT vc.id, vc.vehiculoId, vc.choferId, vc.asignadoEn,
           c.email AS choferEmail, v.patente, v.activo AS vehActivo, v.transportistaId AS vehTransportistaId
    FROM AkuoVehiculoChofer vc
    LEFT JOIN AkuoUsuario c ON c.id = vc.choferId
    LEFT JOIN AkuoVehiculo v ON v.id = vc.vehiculoId
  `);
  for (const a of asig.rows) {
    console.log(`  ${a.choferEmail || short(a.choferId)} → ${a.patente || short(a.vehiculoId)} (vehActivo=${a.vehActivo}, asignado ${a.asignadoEn})`);
  }

  console.log("\n== Vueltas recientes ==");
  const vu = await q(`
    SELECT vu.id, vu.numero, vu.activa, vu.iniciadaEn, vu.transportistaId, vu.vehiculoId, v.patente
    FROM AkuoVuelta vu LEFT JOIN AkuoVehiculo v ON v.id = vu.vehiculoId
    ORDER BY vu.iniciadaEn DESC LIMIT 10
  `);
  if (vu.rows.length === 0) console.log("  (ninguna)");
  for (const v of vu.rows) {
    console.log(`  vuelta #${v.numero} ${v.activa ? "[ACTIVA]" : "[cerrada]"} ${v.patente || "—"} iniciada ${v.iniciadaEn} transportista=${short(v.transportistaId)}`);
  }

  console.log("\n== Sesiones recientes (quién anduvo logueado) ==");
  const ses = await q(`
    SELECT s.usuarioId, u.email, u.rol, s.creadoEn, s.expiraEn, s.userAgent
    FROM AkuoSesion s LEFT JOIN AkuoUsuario u ON u.id = s.usuarioId
    ORDER BY s.creadoEn DESC LIMIT 10
  `);
  for (const s of ses.rows) {
    const ua = String(s.userAgent || "").slice(0, 60);
    console.log(`  ${s.email || short(s.usuarioId)} (${s.rol}) sesión ${s.creadoEn} · ${ua}`);
  }
  process.exit(0);
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
