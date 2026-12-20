// Smoke test de la auto-migración + helpers de semana contra la DB local.
// Run: bun scripts/test-semana-db.ts
//
// Escenario: simula un deploy donde la DB NO tiene las columnas de transición
// (como pasaría en aljibe-app-prod sin correr prisma db push):
//   1. DROP de las columnas (antes de tocar el modelo → flag de la guarda en 0)
//   2. La primera op de "configuracion" debe auto-crearlas ($extends en db.ts)
//   3. create tipado debe funcionar (sin P2022) → prueba de que migró
//   4. getSemanaConfig (raw) → default Dom-Sáb
//   5. rawSetTransicion → getSemanaConfig → semana de transición de 8 días
import { db } from "../src/lib/db";
import { getSemanaConfig, rawSetTransicion, rawGetTransicion } from "../src/lib/semana-server";
import { rangoSemana } from "../src/lib/semana";

const D = "test-semana-smoke";

(async () => {
  let ok = true;
  const step = (name: string, pass: boolean, extra = "") => {
    if (!pass) ok = false;
    console.log(`${pass ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  };

  // 1) Simular DB sin columnas (raw → no dispara la guarda)
  for (const col of ["transicionSemanaInicio", "transicionSemanaFin"]) {
    try {
      await db.$executeRawUnsafe(`ALTER TABLE "Configuracion" DROP COLUMN "${col}"`);
      console.log(`   · columna "${col}" dropeada`);
    } catch (e: any) {
      console.log(`   · drop "${col}": ${e.message}`);
    }
  }

  // 2) Primera op de modelo → guarda dispara auto-migración
  await db.configuracion.deleteMany({ where: { duenoId: D } }).catch(() => {});
  await db.usuario.deleteMany({ where: { id: D } }).catch(() => {});
  await db.usuario.create({
    data: { id: D, email: `smoke-${D}@test.local`, passwordHash: "x", nombre: "Smoke", role: "dueno" },
  });

  // 3) create tipado: sin P2022 implica que las columnas existen (migró)
  try {
    await db.configuracion.create({
      data: { duenoId: D, nombreDueno: "Test D", nombreChofer: "Test C" },
    });
    step("auto-migración: create tipado sin P2022", true);
  } catch (e: any) {
    step("auto-migración: create tipado sin P2022", false, e.message);
  }

  // 3b) PRAGMA: las columnas existen realmente
  const cols = (await db.$queryRawUnsafe('PRAGMA table_info("Configuracion")')) as any[];
  const names = cols.map((c) => c.name);
  step(
    "auto-migración: columnas presentes en la tabla",
    names.includes("transicionSemanaInicio") && names.includes("transicionSemanaFin")
  );

  // 4) getSemanaConfig con DB limpia → default Dom-Sáb
  let cfg = await getSemanaConfig(D);
  step("getSemanaConfig default diaCierreSemana=6", cfg.diaCierreSemana === 6, `diaCierre=${cfg.diaCierreSemana}`);
  step("getSemanaConfig default sin transición", !cfg.transicionSemanaInicio && !cfg.transicionSemanaFin);

  // 5) Escritura raw + lectura
  await rawSetTransicion(D, "2026-12-13T04:00:00.000Z", "2026-12-20T04:00:00.000Z");
  cfg = await getSemanaConfig(D);
  step("rawSetTransicion + getSemanaConfig lee transición", !!cfg.transicionSemanaInicio && !!cfg.transicionSemanaFin);
  const tr = await rawGetTransicion(D);
  // El driver devuelve datetime como Date o string según el motor — normalizar.
  const trIso = tr.transicionSemanaInicio ? new Date(tr.transicionSemanaInicio as any).toISOString() : null;
  step("rawGetTransicion devuelve fecha 2026-12-13", !!trIso && trIso.startsWith("2026-12-13"), trIso ?? "");

  // 6) Semana actual (hoy Sáb 19-dic Chile) con Lun-Dom + transición → 8 días
  await db.$executeRawUnsafe(`UPDATE "Configuracion" SET "diaCierreSemana" = 0 WHERE "duenoId" = ?`, D);
  cfg = await getSemanaConfig(D);
  const r = rangoSemana(0, cfg, new Date(Date.UTC(2026, 11, 19, 4, 0, 0)));
  const dias = Math.round((r.end.getTime() - r.start.getTime()) / 86400000);
  step("semana actual = transición 13→20 dic (8 días)", dias === 8 && r.label.includes("transición"), `${dias}d | ${r.label}`);

  // Limpieza
  await db.configuracion.deleteMany({ where: { duenoId: D } }).catch(() => {});
  await db.usuario.deleteMany({ where: { id: D } }).catch(() => {});

  console.log(`\n${ok ? "✅ SMOKE TEST OK" : "❌ SMOKE TEST FALLÓ"}`);
  process.exit(ok ? 0 : 1);
})();
