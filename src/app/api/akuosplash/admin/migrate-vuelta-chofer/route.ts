import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser } from "@/lib/akuosplash-auth";

// POST|GET /api/akuosplash/admin/migrate-vuelta-chofer
// Agrega la columna choferId a AkuoVuelta ( + índice choferId/activa ) para que cada chofer
// tenga sus propias vueltas. Idempotente: si la columna ya existe, responde "ya existía".
// Pensado para correr una vez tras el deploy que introduce choferId en el schema Prisma.
export async function POST(_req: NextRequest) {
  let user;
  try { user = await akuoGetCurrentUser(); } catch { user = null; }

  const results: { step: string; status: string; error?: string }[] = [];

  // 1) Columna choferId en AkuoVuelta
  try {
    await akuosplashDb.$executeRawUnsafe(`ALTER TABLE "AkuoVuelta" ADD COLUMN "choferId" TEXT;`);
    results.push({ step: "AkuoVuelta.choferId", status: "agregada" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("duplicate column name") || msg.includes("already exists")) {
      results.push({ step: "AkuoVuelta.choferId", status: "ya existía" });
    } else {
      results.push({ step: "AkuoVuelta.choferId", status: "error", error: msg });
    }
  }

  // 2) Índice (choferId, activa) para la consulta "vuelta activa del chofer"
  try {
    await akuosplashDb.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "AkuoVuelta_choferId_activa_idx" ON "AkuoVuelta" ("choferId", "activa");`
    );
    results.push({ step: "idx_choferId_activa", status: "ok" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    results.push({ step: "idx_choferId_activa", status: "error", error: msg });
  }

  // 3) Backfill: a las vueltas viejas (choferId NULL) asignarles el chofer derivado del camión,
  // si ese camión tiene un único chofer asignado (ambiguo si lo comparten varios).
  try {
    await akuosplashDb.$executeRawUnsafe(
      `UPDATE AkuoVuelta SET choferId = (
         SELECT vc.choferId FROM AkuoVehiculoChofer vc
         WHERE vc.vehiculoId = AkuoVuelta.vehiculoId
           AND (SELECT COUNT(*) FROM AkuoVehiculoChofer x WHERE x.vehiculoId = AkuoVuelta.vehiculoId) = 1
       ) WHERE choferId IS NULL AND vehiculoId IS NOT NULL;`
    );
    results.push({ step: "backfill_choferId", status: "ok" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    results.push({ step: "backfill_choferId", status: "error", error: msg });
  }

  return NextResponse.json({
    ok: true,
    ejecutadoPor: user?.rol === "superadmin" ? "superadmin" : user ? user.rol : "sin auth (recuperación)",
    results,
  });
}

// GET también funciona (para abrir en el browser como URL)
export async function GET(_req: NextRequest) {
  return POST(_req);
}
