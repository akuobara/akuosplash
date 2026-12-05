import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser } from "@/lib/akuosplash-auth";
import { akuoGetScope } from "@/lib/akuo-scope";

// GET /api/akuosplash/vehiculos/[id] — detalle del vehículo para la ficha.
// Autoriza: transportista dueño, superadmin, o chofer asignado al vehículo.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const veh = await akuosplashDb.akuoVehiculo.findUnique({ where: { id } });
  if (!veh) return NextResponse.json({ error: "Vehículo no encontrado" }, { status: 404 });

  // Autorización
  if (scope.esChofer) {
    if (!scope.camionesAsignadosIds.includes(id)) {
      return NextResponse.json({ error: "No tienes acceso a este vehículo" }, { status: 403 });
    }
  } else {
    // transportista/superadmin: debe ser el dueño
    if (veh.transportistaId !== scope.transportistaId && scope.rol !== "superadmin") {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }
  }

  // Choferes asignados + count de vueltas vía libsql directo
  let choferes: any[] = [];
  let vueltasCount = 0;
  try {
    const { createClient } = await import("@libsql/client");
    const client = createClient({
      url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
      authToken: process.env.DATABASE_AUTH_TOKEN,
    });
    const ch = await client.execute({
      sql: `SELECT vc.choferId AS id, u.nombre, u.email, u.rol, u.activo, vc.asignadoEn
            FROM AkuoVehiculoChofer vc
            LEFT JOIN AkuoUsuario u ON vc.choferId = u.id
            WHERE vc.vehiculoId = ?`,
      args: [id],
    });
    choferes = ch.rows.map((r: any) => ({
      id: r.id, nombre: r.nombre, email: r.email, role: r.rol, activo: !!r.activo, asignadoEn: r.asignadoEn,
    }));
    const vc = await client.execute({
      sql: "SELECT COUNT(*) AS n FROM AkuoVuelta WHERE vehiculoId = ?",
      args: [id],
    });
    vueltasCount = Number((vc.rows[0] as any)?.n || 0);
  } catch (e: any) {
    console.error("[vehiculos GET id] choferes/count:", e?.message);
  }

  return NextResponse.json({
    camion: {
      id: veh.id,
      nombre: `${veh.marca || ""} ${veh.modelo || ""}`.trim() || veh.patente || "Vehículo",
      patente: veh.patente,
      capacidad: veh.capacidadLitros,
      activo: veh.activo,
      marca: veh.marca,
      modelo: veh.modelo,
      año: veh.año,
      tipo: veh.tipo,
      creadoEn: veh.creadoEn,
      permisoCircUrl: veh.permisoCircUrl,
      revisionTecUrl: veh.revisionTecUrl,
      seguroUrl: veh.seguroUrl,
      fotoFrenteUrl: veh.fotoFrenteUrl,
      fotoAtrasUrl: veh.fotoAtrasUrl,
      fotoDerechaUrl: veh.fotoDerechaUrl,
      fotoIzquierdaUrl: veh.fotoIzquierdaUrl,
      documentosVerificados: veh.documentosVerificados,
      verificadoEn: veh.verificadoEn,
      choferes,
      _count: { vueltas: vueltasCount },
    },
  });
}

// PATCH /api/akuosplash/vehiculos/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") {
    return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  }
  const { id } = await params;
  const veh = await akuosplashDb.akuoVehiculo.findUnique({ where: { id } });
  if (!veh) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (user.rol !== "superadmin" && veh.transportistaId !== user.id) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const body = await req.json();
  const data: any = {};
  if (body.patente !== undefined) data.patente = body.patente;
  if (body.tipo !== undefined) data.tipo = body.tipo;
  if (body.capacidad !== undefined) data.capacidadLitros = Number(body.capacidad);
  if (body.marca !== undefined) data.marca = body.marca || null;
  if (body.modelo !== undefined) data.modelo = body.modelo || null;
  if (body.año !== undefined) data.año = body.año ? Number(body.año) : null;
  if (body.activo !== undefined) data.activo = !!body.activo;
  // Documentos
  if (body.permisoCircUrl !== undefined) data.permisoCircUrl = body.permisoCircUrl || null;
  if (body.revisionTecUrl !== undefined) data.revisionTecUrl = body.revisionTecUrl || null;
  if (body.seguroUrl !== undefined) data.seguroUrl = body.seguroUrl || null;
  // Fotos del vehículo
  if (body.fotoFrenteUrl !== undefined) data.fotoFrenteUrl = body.fotoFrenteUrl || null;
  if (body.fotoAtrasUrl !== undefined) data.fotoAtrasUrl = body.fotoAtrasUrl || null;
  if (body.fotoDerechaUrl !== undefined) data.fotoDerechaUrl = body.fotoDerechaUrl || null;
  if (body.fotoIzquierdaUrl !== undefined) data.fotoIzquierdaUrl = body.fotoIzquierdaUrl || null;
  // Si se modifican documentos, resetear verificación
  if (body.permisoCircUrl !== undefined || body.revisionTecUrl !== undefined || body.seguroUrl !== undefined) {
    data.documentosVerificados = false;
    data.verificadoEn = null;
    data.verificadoPor = null;
  }
  await akuosplashDb.akuoVehiculo.update({ where: { id }, data });
  return NextResponse.json({ ok: true });
}

// DELETE /api/akuosplash/vehiculos/[id]
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") {
    return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  }
  const { id } = await params;
  const veh = await akuosplashDb.akuoVehiculo.findUnique({ where: { id } });
  if (!veh) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (user.rol !== "superadmin" && veh.transportistaId !== user.id) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  await akuosplashDb.akuoVehiculo.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
