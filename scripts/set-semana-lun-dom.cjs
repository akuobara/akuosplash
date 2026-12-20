// Setea el periodo semanal de trabajo a Lun-Dom (domingo como día de cierre)
// + ventana de transición 8 días (Dom 13-dic → Dom 20-dic 2026) para no perder días.
//
// Uso:
//   node scripts/set-semana-lun-dom.cjs                 # usa DATABASE_URL del .env (local)
//   node scripts/set-semana-lun-dom.cjs akuosplash      # creds del servicio 'akuosplash' en Render
//   node scripts/set-semana-lun-dom.cjs aljibe          # creds del servicio 'aljibe-app-prod' en Render
//   node scripts/set-semana-lun-dom.cjs akuosplash 2026-12-13 2026-12-20   # fechas custom
//
// Idempotente: crea las columnas si no existen (ALTER ADD COLUMN) y luego UPDATE.
// No toca datos históricos.

const RENDER_KEY = "rnd_hU2AJiqQUliPGCvIl5duCr1YwfP7";
const SERVICES = {
  akuosplash: "srv-dbh705uc6qcc73fqd620",
  aljibe: "srv-dbmc157f3r2c73873oog",
};

const target = process.argv[2] || "";
const argInicio = process.argv[3];
const argFin = process.argv[4];

// Fechas de transición default: Dom 13-dic-2026 → Dom 20-dic-2026 (8 días).
const INICIO_DEFAULT = "2026-12-13";
const FIN_DEFAULT = "2026-12-20";

function toChileMidnightISO(yyyy_mm_dd) {
  const [y, m, d] = yyyy_mm_dd.split("-").map(Number);
  // 00:00 Chile = 04:00 UTC
  return new Date(Date.UTC(y, m - 1, d, 4, 0, 0)).toISOString();
}

async function getRenderEnvs(serviceId) {
  const envs = {};
  let cursor = null;
  for (let i = 0; i < 5; i++) {
    const url = `https://api.render.com/v1/services/${serviceId}/env-vars?limit=100` + (cursor ? `&cursor=${cursor}` : "");
    const r = await fetch(url, { headers: { Authorization: `Bearer ${RENDER_KEY}`, Accept: "application/json" } });
    if (!r.ok) throw new Error(`Render API HTTP ${r.status} para servicio ${serviceId}`);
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
  // 1) Resolver creds de la DB
  let dbUrl, dbToken;
  if (target && SERVICES[target]) {
    console.log(`→ Obteniendo creds del servicio Render '${target}' (${SERVICES[target]})…`);
    const envs = await getRenderEnvs(SERVICES[target]);
    dbUrl = envs.AKUOSPLASH_DATABASE_URL || envs.DATABASE_URL;
    dbToken = envs.DATABASE_AUTH_TOKEN || envs.AKUOSPLASH_DATABASE_AUTH_TOKEN;
  } else {
    console.log("→ Usando DATABASE_URL del entorno (local)…");
    dbUrl = process.env.DATABASE_URL;
    dbToken = process.env.DATABASE_AUTH_TOKEN;
  }
  console.log(`DB url: ${dbUrl ? "<set>" : "<NULL>"} · token: ${dbToken ? "<set>" : "<NULL>"}`);
  if (!dbUrl) throw new Error("No hay DATABASE_URL. Pasá 'akuosplash' | 'aljibe' como arg o seteá DATABASE_URL.");

  // 2) Conectar
  const { createClient } = require("@libsql/client");
  const client = createClient({ url: dbUrl, authToken: dbToken });
  const q = (sql, args = []) => client.execute({ sql, args });

  // 3) Crear columnas de transición si no existen (idempotente)
  for (const col of ["transicionSemanaInicio", "transicionSemanaFin"]) {
    try {
      await q(`ALTER TABLE "Configuracion" ADD COLUMN "${col}" DATETIME;`);
      console.log(`  ✓ columna "${col}" creada`);
    } catch (e) {
      const msg = String(e.message || e);
      if (/duplicate column|already exists/i.test(msg)) {
        console.log(`  · columna "${col}" ya existe (ok)`);
      } else {
        // Algunos drivers envuelven el error en "SQLITE_ERROR: ..." — lo mostramos pero seguimos.
        console.log(`  ⚠ ADD COLUMN "${col}": ${msg}`);
      }
    }
  }

  // 4) Setear diaCierreSemana=0 (domingo → Lun-Dom) + ventana de transición
  const inicio = argInicio || INICIO_DEFAULT;
  const fin = argFin || FIN_DEFAULT;
  const inicioISO = toChileMidnightISO(inicio);
  const finISO = toChileMidnightISO(fin);
  console.log(`→ Seteando diaCierreSemana=0 (Lun-Dom), transicion ${inicio} → ${fin}…`);

  const res = await q(
    `UPDATE "Configuracion" SET "diaCierreSemana" = ?, "transicionSemanaInicio" = ?, "transicionSemanaFin" = ?;`,
    [0, inicioISO, finISO]
  );
  console.log(`  ✓ filas actualizadas: ${res.rowsAffected ?? res.changes ?? "?"}`);

  // 5) Verificar
  const rows = await q(`SELECT "duenoId", "diaCierreSemana", "transicionSemanaInicio", "transicionSemanaFin" FROM "Configuracion";`);
  console.log("\n== Configuracion actual ==");
  for (const r of rows.rows) {
    console.log(`  dueno=${r.duenoId} · diaCierre=${r.diaCierreSemana} · transicionInicio=${r.transicionSemanaInicio ?? "<null>"} · transicionFin=${r.transicionSemanaFin ?? "<null>"}`);
  }

  await client.close();
  console.log("\n✅ Listo. La semana ahora es Lun-Dom con transición 8 días.");
})().catch((e) => {
  console.error("❌", e);
  process.exit(1);
});
