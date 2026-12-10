import { db } from "./db";
import { createClient } from "@libsql/client";
import type { AkuoScope } from "./akuo-scope";

// Cliente libsql directo (mismo patrón que akuo-scope) — bypass Prisma para
// columnas que viven en la DB pero no en el schema (auto-migración).
function getDirectClient() {
  const url = process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "";
  const isTurso = url.startsWith("libsql://");
  const authToken = isTurso ? process.env.DATABASE_AUTH_TOKEN : undefined;
  return createClient({ url, authToken });
}

// Cache en memoria: transportistaId (portal) → duenoId de AljibeApp | null
const linkCache = new Map<string, string | null>();
const linkTs = new Map<string, number>();
const CACHE_MS = 60_000;

function normalizarNombre(n: unknown): string {
  return String(n || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Resuelve el dueno de la app principal (AljibeApp) vinculado al transportista
 * del scope del portal. NO copia datos: las rutas del portal usan este id para
 * leer y escribir directamente las tablas principales (PedidoRecurrente, Pedido,
 * Cliente), de modo que el usuario ve SUS recurrentes reales desde el portal.
 *
 * Orden de resolución:
 * 1. Columna `duenoAljibeId` de AkuoUsuario (link explícito, seteable por admin).
 * 2. Match por nombre de negocio normalizado contra Usuario (role=dueno, activo).
 *
 * Devuelve null si no hay vínculo (las rutas caen al comportamiento Akuo* propio).
 */
export async function akuoResolveDuenoAljibeId(scope: AkuoScope): Promise<string | null> {
  const tid = scope.transportistaId;
  if (!tid) return null;

  const now = Date.now();
  if (linkCache.has(tid) && now - (linkTs.get(tid) ?? 0) < CACHE_MS) {
    return linkCache.get(tid)!;
  }

  let duenoId: string | null = null;

  // 1) Columna explícita duenoAljibeId (puede no existir aún en la DB)
  try {
    const client = getDirectClient();
    try {
      const r = await client.execute({ sql: "SELECT duenoAljibeId FROM AkuoUsuario WHERE id = ?", args: [tid] });
      const v = (r.rows[0] as any)?.duenoAljibeId;
      if (v) duenoId = String(v);
    } catch { /* columna inexistente — seguir con el fallback */ }
  } catch { /* sin conexión — seguir */ }

  // 2) Fallback: mismo nombre de negocio que un dueño activo de la app principal
  if (!duenoId) {
    const nombrePortal = normalizarNombre(scope.user?.nombre);
    if (nombrePortal) {
      try {
        const duenos = await db.usuario.findMany({
          where: { role: "dueno", activo: true },
          select: { id: true, nombre: true },
          take: 200,
        });
        const match = duenos.find((d) => normalizarNombre(d.nombre) === nombrePortal);
        if (match) duenoId = match.id;
      } catch { /* ignore */ }
    }
  }

  linkCache.set(tid, duenoId);
  linkTs.set(tid, now);
  return duenoId;
}
