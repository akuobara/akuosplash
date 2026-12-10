import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";
import { ensureAkuoConfigColumns } from "@/lib/akuosplash-plans";

// Cliente libsql directo (la tabla AkuoBitacoraVehiculo no está en el schema Prisma).
function getDirectClient() {
  const { createClient } = require("@libsql/client");
  const url = process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "";
  const isTurso = url.startsWith("libsql://");
  const authToken = isTurso ? process.env.DATABASE_AUTH_TOKEN : undefined;
  return createClient({ url, authToken });
}

const TIPOS_VALIDOS = [
  // Mantenimiento
  "cambio_aceite", "cambio_filtros", "cambio_plumillas", "frenos",
  "neumaticos", "revision_tecnica",
  // Falla
  "falla_motor", "falla_frenos", "falla_electrica", "falla_hidraulica", "fuga",
  // Observación / otro
  "observacion", "otro",
  // Retrocompatibilidad
  "mantenimiento", "falla_mecanica",
];
const SEVERIDADES_VALIDAS = ["baja", "media", "alta", "critica"];

/** Verifica que el usuario (transportista dueño, superadmin, o chofer asignado) tiene acceso al vehículo. */
async function autorizarVehiculo(id: string, scope: any) {
  const veh = await akuosplashDb.akuoVehiculo.findUnique({ where: { id } });
  if (!veh) return { ok: false, status: 404, msg: "Vehículo no encontrado" };
  if (scope.esChofer) {
    if (!scope.camionesAsignadosIds.includes(id)) {
      return { ok: false, status: 403, msg: "No tienes acceso a este vehículo" };
    }
  } else if (veh.transportistaId !== scope.transportistaId && scope.rol !== "superadmin") {
    return { ok: false, status: 403, msg: "No autorizado" };
  }
  return { ok: true, veh };
}

// GET /api/akuosplash/vehiculos/[id]/bitacora — lista entradas de bitácora.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const auth = await autorizarVehiculo(id, scope);
  if (!auth.ok) return NextResponse.json({ error: auth.msg }, { status: auth.status });

  await ensureAkuoConfigColumns(); // crea la tabla si no existe (idempotente)
  try {
    const client = getDirectClient();
    const r = await client.execute({
      sql: `SELECT b.*, autor.nombre AS autorNombre, autor.rol AS autorRol,
                   resueltaPor.nombre AS resueltaPorNombre
            FROM AkuoBitacoraVehiculo b
            LEFT JOIN AkuoUsuario autor ON b.autorId = autor.id
            LEFT JOIN AkuoUsuario resueltaPor ON b.resueltaPorId = resueltaPor.id
            WHERE b.vehiculoId = ?
            ORDER BY b.creadoEn DESC`,
      args: [id],
    });
    const entradas = r.rows.map((row: any) => ({
      id: row.id,
      camionId: row.vehiculoId,
      autorId: row.autorId,
      autor: row.autorNombre ? { id: row.autorId, nombre: row.autorNombre, role: row.autorRol } : null,
      tipo: row.tipo,
      descripcion: row.descripcion,
      monto: row.monto ?? null,
      fecha: row.fecha,
      kilometraje: row.kilometraje ?? null,
      severidad: row.severidad ?? null,
      resuelta: !!row.resuelta,
      resueltaEn: row.resueltaEn ?? null,
      resueltaPorId: row.resueltaPorId ?? null,
      resueltaPor: row.resueltaPorNombre ? { id: row.resueltaPorId, nombre: row.resueltaPorNombre } : null,
      creadoEn: row.creadoEn,
    }));
    return NextResponse.json({ entradas });
  } catch (e: any) {
    console.error("[bitacora GET]", e?.message);
    return NextResponse.json({ entradas: [] });
  }
}

// POST /api/akuosplash/vehiculos/[id]/bitacora — registra una entrada.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const auth = await autorizarVehiculo(id, scope);
  if (!auth.ok) return NextResponse.json({ error: auth.msg }, { status: auth.status });

  await ensureAkuoConfigColumns();
  try {
    const body = await req.json();
    if (!body.descripcion?.trim()) {
      return NextResponse.json({ error: "La descripción es obligatoria" }, { status: 400 });
    }
    const tipo = body.tipo?.trim() || "observacion";
    if (!TIPOS_VALIDOS.includes(tipo)) {
      return NextResponse.json({ error: "Tipo no válido" }, { status: 400 });
    }
    const severidad = body.severidad?.trim() || null;
    if (severidad && !SEVERIDADES_VALIDAS.includes(severidad)) {
      return NextResponse.json({ error: "Severidad no válida" }, { status: 400 });
    }
    // Severidad automática para fallas sin severidad explícita
    let severidadFinal = severidad;
    if (!severidadFinal && (tipo.startsWith("falla_") || tipo === "fuga")) {
      severidadFinal = "media";
    }
    let monto: number | null = null;
    if (body.monto !== undefined && body.monto !== null && body.monto !== "") {
      const parsed = Number(body.monto);
      if (!Number.isNaN(parsed) && parsed >= 0) monto = parsed;
    }
    let kilometraje: number | null = null;
    if (body.kilometraje !== undefined && body.kilometraje !== null && body.kilometraje !== "") {
      const parsed = Number(body.kilometraje);
      if (!Number.isNaN(parsed) && parsed >= 0) kilometraje = Math.floor(parsed);
    }
    let fecha: string;
    if (body.fecha) {
      const parsed = new Date(body.fecha);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json({ error: "Fecha no válida" }, { status: 400 });
      }
      fecha = parsed.toISOString();
    } else {
      fecha = new Date().toISOString();
    }

    const client = getDirectClient();
    const entradaId = `cmx${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const creadoEn = new Date().toISOString();
    await client.execute({
      sql: `INSERT INTO AkuoBitacoraVehiculo
            (id, creadoEn, vehiculoId, autorId, tipo, descripcion, monto, fecha, kilometraje, severidad, resuelta)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      args: [entradaId, creadoEn, id, scope.user.id, tipo, body.descripcion.trim(), monto, fecha, kilometraje, severidadFinal],
    });
    return NextResponse.json({
      entrada: {
        id: entradaId, camionId: id, autorId: scope.user.id,
        autor: { id: scope.user.id, nombre: scope.user.nombre, role: scope.rol },
        tipo, descripcion: body.descripcion.trim(), monto, fecha, kilometraje,
        severidad: severidadFinal, resuelta: false, resueltaEn: null, resueltaPorId: null, resueltaPor: null,
        creadoEn,
      },
    }, { status: 201 });
  } catch (e: any) {
    console.error("[bitacora POST]", e?.message);
    return NextResponse.json({ error: "No se pudo registrar la entrada" }, { status: 500 });
  }
}

// PATCH /api/akuosplash/vehiculos/[id]/bitacora?entradaId=X — toggle resuelta.
// Solo el transportista dueño (o superadmin) puede marcar como resuelta.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  if (scope.esChofer) {
    return NextResponse.json({ error: "Solo el dueño puede marcar entradas como resueltas" }, { status: 403 });
  }
  const auth = await autorizarVehiculo(id, scope);
  if (!auth.ok) return NextResponse.json({ error: auth.msg }, { status: auth.status });

  const { searchParams } = new URL(req.url);
  const entradaId = searchParams.get("entradaId");
  if (!entradaId) return NextResponse.json({ error: "Falta entradaId" }, { status: 400 });

  const body = await req.json();
  const resuelta = !!body.resuelta;

  try {
    const client = getDirectClient();
    if (resuelta) {
      const ahora = new Date().toISOString();
      await client.execute({
        sql: `UPDATE AkuoBitacoraVehiculo SET resuelta = 1, resueltaEn = ?, resueltaPorId = ? WHERE id = ? AND vehiculoId = ?`,
        args: [ahora, scope.user.id, entradaId, id],
      });
    } else {
      await client.execute({
        sql: `UPDATE AkuoBitacoraVehiculo SET resuelta = 0, resueltaEn = NULL, resueltaPorId = NULL WHERE id = ? AND vehiculoId = ?`,
        args: [entradaId, id],
      });
    }
    return NextResponse.json({ ok: true, resuelta });
  } catch (e: any) {
    console.error("[bitacora PATCH]", e?.message);
    return NextResponse.json({ error: "No se pudo actualizar" }, { status: 500 });
  }
}
