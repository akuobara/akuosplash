import { akuoGetCurrentUser } from "./akuosplash-auth";
import { createClient } from "@libsql/client";

// Cliente libsql directo (bypass Prisma) — la columna transportistaId de AkuoUsuario
// y la tabla AkuoVehiculoChofer no están en el schema Prisma (auto-migración).
function getDirectClient() {
  const url = process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "";
  const isTurso = url.startsWith("libsql://");
  const authToken = isTurso ? process.env.DATABASE_AUTH_TOKEN : undefined;
  return createClient({ url, authToken });
}

export interface AkuoScope {
  user: any;
  rol: string;
  esChofer: boolean;
  /** Id del transportista dueño de los datos (null si el chofer no está vinculado a ninguno). */
  transportistaId: string | null;
  /** Para choferes: ids de los camiones asignados (AkuoVehiculoChofer). */
  camionesAsignadosIds: string[];
}

/**
 * Resuelve el scope de datos del usuario logueado:
 * - transportista/superadmin → sus propios datos.
 * - chofer → los del transportista al que pertenece: columna transportistaId de
 *   AkuoUsuario, o derivada del camión que tiene asignado (AkuoVehiculoChofer).
 *
 * Devuelve null solo si no hay sesión (401). Un chofer sin transportista devuelve
 * scope con transportistaId=null: las lecturas responden vacías y las escrituras
 * deben rechazar con 400 y un mensaje claro.
 */
export async function akuoGetScope(): Promise<AkuoScope | null> {
  const user = await akuoGetCurrentUser();
  if (!user) return null;
  if (user.rol !== "chofer") {
    return { user, rol: user.rol, esChofer: false, transportistaId: user.id, camionesAsignadosIds: [] };
  }

  let transportistaId: string | null = null;
  let camionesAsignadosIds: string[] = [];
  try {
    const client = getDirectClient();
    // 1) Columna transportistaId del chofer
    try {
      const r = await client.execute({ sql: "SELECT transportistaId FROM AkuoUsuario WHERE id = ?", args: [user.id] });
      transportistaId = (r.rows[0] as any)?.transportistaId ?? null;
    } catch { /* columna puede no existir aún */ }
    // 2) Camiones asignados — y transportista derivado si la columna está vacía
    const asig = await client.execute({
      sql: `SELECT vc.vehiculoId, v.transportistaId
            FROM AkuoVehiculoChofer vc
            JOIN AkuoVehiculo v ON v.id = vc.vehiculoId
            WHERE vc.choferId = ?`,
      args: [user.id],
    });
    camionesAsignadosIds = asig.rows.map((r: any) => String(r.vehiculoId));
    if (!transportistaId && asig.rows.length > 0) {
      transportistaId = String((asig.rows[0] as any).transportistaId ?? "") || null;
    }
  } catch (e) {
    console.error("[akuo-scope] error:", e);
  }

  return { user, rol: user.rol, esChofer: true, transportistaId, camionesAsignadosIds };
}

/** Id del primer camión asignado del chofer (o null). */
export function akuoPrimerCamionAsignado(scope: AkuoScope): string | null {
  return scope.camionesAsignadosIds[0] ?? null;
}
