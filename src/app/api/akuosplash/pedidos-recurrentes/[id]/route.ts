import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";
import { akuoResolveDuenoAljibeId } from "@/lib/akuo-aljibe-link";
import { db } from "@/lib/db";

// PATCH /api/akuosplash/pedidos-recurrentes/[id] — editar
// Con vínculo a AljibeApp: edita el recurrente REAL (tabla principal) del dueño vinculado.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;

  const { id } = await params;
  const body = await req.json();

  const duenoAljibeId = await akuoResolveDuenoAljibeId(scope);
  if (duenoAljibeId) {
    // Ownership: el recurrente debe pertenecer al dueño vinculado.
    const existente = await db.pedidoRecurrente.findUnique({ where: { id } });
    if (!existente || existente.duenoId !== duenoAljibeId) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    const data: any = {};
    if (body.litrosSolicitados !== undefined) data.litrosSolicitados = Number(body.litrosSolicitados);
    if (body.metodoPagoPreferido !== undefined) data.metodoPagoPreferido = body.metodoPagoPreferido;
    if (body.nota !== undefined) data.nota = body.nota || null;
    if (body.frecuenciaDias !== undefined) data.frecuenciaDias = Number(body.frecuenciaDias);
    if (body.fechaProximaGeneracion !== undefined) data.fechaProximaGeneracion = new Date(body.fechaProximaGeneracion);
    if (body.activo !== undefined) data.activo = !!body.activo;
    if (body.diaSemanaPreferido !== undefined) data.diaSemanaPreferido = body.diaSemanaPreferido != null ? Number(body.diaSemanaPreferido) : null;
    if (body.asignacionTipo !== undefined) data.asignacionTipo = body.asignacionTipo;
    if (body.choferAsignadoId !== undefined) data.choferAsignadoId = body.choferAsignadoId || null;

    try {
      const updated = await db.pedidoRecurrente.update({ where: { id }, data });
      return NextResponse.json({ ok: true, pedidoRecurrente: updated });
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || "No se pudo editar" }, { status: 500 });
    }
  }

  // Sin vínculo: comportamiento Akuo* original.
  const existente = await akuosplashDb.akuoPedidoRecurrente.findUnique({ where: { id } });
  if (!existente || existente.transportistaId !== tid) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const data: any = {};
  if (body.litrosSolicitados !== undefined) data.litrosSolicitados = Number(body.litrosSolicitados);
  if (body.metodoPagoPreferido !== undefined) data.metodoPagoPreferido = body.metodoPagoPreferido;
  if (body.nota !== undefined) data.nota = body.nota || null;
  if (body.frecuenciaDias !== undefined) data.frecuenciaDias = Number(body.frecuenciaDias);
  if (body.fechaProximaGeneracion !== undefined) data.fechaProximaGeneracion = new Date(body.fechaProximaGeneracion);
  if (body.activo !== undefined) data.activo = !!body.activo;
  if (body.diaSemanaPreferido !== undefined) data.diaSemanaPreferido = body.diaSemanaPreferido != null ? Number(body.diaSemanaPreferido) : null;
  if (body.asignacionTipo !== undefined) data.asignacionTipo = body.asignacionTipo;

  try {
    const updated = await akuosplashDb.akuoPedidoRecurrente.update({ where: { id }, data });
    return NextResponse.json({ ok: true, pedidoRecurrente: updated });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "No se pudo editar" }, { status: 500 });
  }
}

// DELETE /api/akuosplash/pedidos-recurrentes/[id] — eliminar
// Con vínculo a AljibeApp: elimina el recurrente REAL del dueño vinculado.
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;

  const { id } = await params;

  const duenoAljibeId = await akuoResolveDuenoAljibeId(scope);
  if (duenoAljibeId) {
    const existente = await db.pedidoRecurrente.findUnique({ where: { id } });
    if (!existente || existente.duenoId !== duenoAljibeId) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }
    try {
      await db.pedidoRecurrente.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    } catch (e: any) {
      // PedidoRecurrente tiene pedidos generados a cuestas (FK) — desactivar en vez de borrar.
      if (String(e?.code).startsWith("P2")) {
        await db.pedidoRecurrente.update({ where: { id }, data: { activo: false } });
        return NextResponse.json({ ok: true, desactivado: true });
      }
      return NextResponse.json({ error: e?.message || "No se pudo eliminar" }, { status: 500 });
    }
  }

  // Sin vínculo: comportamiento Akuo* original.
  const existente = await akuosplashDb.akuoPedidoRecurrente.findUnique({ where: { id } });
  if (!existente || existente.transportistaId !== tid) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    await akuosplashDb.akuoPedidoRecurrente.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "No se pudo eliminar" }, { status: 500 });
  }
}
