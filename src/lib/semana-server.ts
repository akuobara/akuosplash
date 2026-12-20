// Variante server-only de la semana: accede a la DB.
// Se importa DINÁMICAMENTE desde helpers.ts (getRange) para no meter Prisma
// en el bundle del cliente. helpers.ts sólo importa las funciones puras de semana.ts.

import { db } from "@/lib/db";
import { rangoSemana, DEFAULT_SEMANA_CONFIG, type SemanaConfig } from "@/lib/semana";

// Obtiene la config de semana desde la DB (por duenoId).
export async function getSemanaConfig(duenoId: string): Promise<SemanaConfig> {
  try {
    const config = await db.configuracion.findUnique({
      where: { duenoId },
      select: {
        diaCierreSemana: true,
        transicionSemanaInicio: true,
        transicionSemanaFin: true,
      },
    });
    return {
      diaCierreSemana: config?.diaCierreSemana ?? 6,
      transicionSemanaInicio: config?.transicionSemanaInicio ?? null,
      transicionSemanaFin: config?.transicionSemanaFin ?? null,
    };
  } catch {
    // Si las columnas de transición no existen todavía (migración pendiente), cae al default.
    return DEFAULT_SEMANA_CONFIG;
  }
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
