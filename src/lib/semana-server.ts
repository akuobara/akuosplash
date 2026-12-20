// Variante server-only de la semana: accede a la DB.
// Se importa DINÁMICAMENTE desde helpers.ts (getRange) para no meter Prisma
// en el bundle del cliente. helpers.ts sólo importa las funciones puras de semana.ts.
//
// Todas las consultas usan SQL crudo ($queryRawUnsafe / $executeRawUnsafe):
// inmunes a un cliente Prisma desactualizado (p.ej. un build que no
// regeneró @prisma/client) y, junto con la auto-migración de db.ts
// (ensureSemanaColumns), a columnas de transición faltantes en la DB
// (deploy sin `prisma db push`).

import { db, ensureSemanaColumns } from "@/lib/db";
import { rangoSemana, DEFAULT_SEMANA_CONFIG, type SemanaConfig } from "@/lib/semana";

// Obtiene la config de semana (por duenoId) vía SQL crudo.
export async function getSemanaConfig(duenoId: string): Promise<SemanaConfig> {
  try {
    await ensureSemanaColumns();
    const rows = (await db.$queryRawUnsafe(
      `SELECT "diaCierreSemana", "transicionSemanaInicio", "transicionSemanaFin" FROM "Configuracion" WHERE "duenoId" = ?`,
      duenoId
    )) as any[];
    const r = rows && rows[0];
    if (!r) return DEFAULT_SEMANA_CONFIG;
    return {
      diaCierreSemana: Number(r.diaCierreSemana ?? 6),
      transicionSemanaInicio: r.transicionSemanaInicio ? new Date(r.transicionSemanaInicio) : null,
      transicionSemanaFin: r.transicionSemanaFin ? new Date(r.transicionSemanaFin) : null,
    };
  } catch {
    // DB caída o sin permisos de ALTER → esquema viejo Dom-Sáb.
    return DEFAULT_SEMANA_CONFIG;
  }
}

// Lectura de la ventana de transición (ISO strings o null) — para GET /api/configuracion.
export async function rawGetTransicion(
  duenoId: string
): Promise<{ transicionSemanaInicio: string | null; transicionSemanaFin: string | null }> {
  try {
    await ensureSemanaColumns();
    const rows = (await db.$queryRawUnsafe(
      `SELECT "transicionSemanaInicio", "transicionSemanaFin" FROM "Configuracion" WHERE "duenoId" = ?`,
      duenoId
    )) as any[];
    const r = rows && rows[0];
    return {
      transicionSemanaInicio: r?.transicionSemanaInicio ?? null,
      transicionSemanaFin: r?.transicionSemanaFin ?? null,
    };
  } catch {
    return { transicionSemanaInicio: null, transicionSemanaFin: null };
  }
}

// Escritura de la ventana de transición (ISO strings o null) — para PUT /api/configuracion.
export async function rawSetTransicion(
  duenoId: string,
  inicioISO: string | null,
  finISO: string | null
): Promise<void> {
  await ensureSemanaColumns();
  await db.$executeRawUnsafe(
    `UPDATE "Configuracion" SET "transicionSemanaInicio" = ?, "transicionSemanaFin" = ? WHERE "duenoId" = ?`,
    inicioISO,
    finISO,
    duenoId
  );
}

// Rango del periodo semanal usando config de la DB.
// offset=0 → semana actual; offset=-1 → anterior; etc.
export async function rangoSemanaActual(
  duenoId: string,
  offset: number = 0
): Promise<{ start: Date; end: Date; label: string }> {
  const cfg = await getSemanaConfig(duenoId);
  return rangoSemana(offset, cfg);
}
