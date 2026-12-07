import { NextResponse } from "next/server";
import { akuoGetScope } from "@/lib/akuo-scope";

// GET /api/akuosplash/chofer/data — camiones asignados + vueltas recientes del chofer logueado.
// Las vueltas se asignan al camión (no al chofer directo), así que traemos las vueltas de los
// camiones que el chofer tiene asignados vía AkuoVehiculoChofer.
// OJO: AkuoVehiculo NO tiene columna "nombre" — el nombre se arma con marca/modelo o patente.
export async function GET() {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.esChofer) return NextResponse.json({ error: "Solo choferes" }, { status: 403 });

  if (!scope.transportistaId) {
    // Chofer sin transportista (nunca terminó la vinculación) — vacío, sin error.
    return NextResponse.json({ camiones: [], vueltas: [] });
  }

  const { createClient } = await import("@libsql/client");
  const client = createClient({
    url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });

  try {
    const camiones = await client.execute({
      sql: `SELECT v.id, v.patente, v.marca, v.modelo, v.capacidadLitros
            FROM AkuoVehiculoChofer vc
            JOIN AkuoVehiculo v ON vc.vehiculoId = v.id
            WHERE vc.choferId = ? AND v.activo = 1
            ORDER BY v.patente`,
      args: [scope.user.id],
    });

    const vueltas = await client.execute({
      sql: `SELECT vu.id, vu.numero, vu.iniciadaEn, vu.cerradaEn, vu.activa, vu.nota,
                   v.patente as vehiculoPatente, v.marca as vehiculoMarca, v.modelo as vehiculoModelo,
                   (SELECT COUNT(*) FROM AkuoEntrega e WHERE e.vueltaId = vu.id) as entregasCount
            FROM AkuoVuelta vu
            LEFT JOIN AkuoVehiculo v ON vu.vehiculoId = v.id
            WHERE vu.choferId = ?
               OR (vu.choferId IS NULL AND vu.vehiculoId IN (SELECT vehiculoId FROM AkuoVehiculoChofer WHERE choferId = ?))
            ORDER BY vu.iniciadaEn DESC LIMIT 20`,
      args: [scope.user.id, scope.user.id],
    });

    const nombreVehiculo = (marca: any, modelo: any, patente: any) =>
      `${marca ?? ""} ${modelo ?? ""}`.trim() || (patente ? String(patente) : "Camión");

    return NextResponse.json({
      camiones: camiones.rows.map((r: any) => ({
        id: r.id,
        nombre: nombreVehiculo(r.marca, r.modelo, r.patente),
        patente: r.patente,
        marca: r.marca,
        modelo: r.modelo,
        capacidadLitros: r.capacidadLitros,
      })),
      vueltas: vueltas.rows.map((r: any) => ({
        id: r.id,
        numero: r.numero,
        iniciadaEn: r.iniciadaEn,
        cerradaEn: r.cerradaEn,
        activa: !!Number(r.activa),
        nota: r.nota,
        vehiculoNombre: nombreVehiculo(r.vehiculoMarca, r.vehiculoModelo, r.vehiculoPatente),
        vehiculoPatente: r.vehiculoPatente,
        entregasCount: r.entregasCount,
      })),
    });
  } catch (e: any) {
    console.error("[chofer/data] error:", e);
    return NextResponse.json({ error: e?.message || "Error" }, { status: 500 });
  }
}
