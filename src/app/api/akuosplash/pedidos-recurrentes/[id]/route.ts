import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";

// PATCH /api/akuosplash/pedidos-recurrentes/[id] — editar
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;

  const { id } = await params;

  // Verificar ownership: el recurrente debe pertenecer al transportista del scope.
  const existente = await akuosplashDb.akuoPedidoRecurrente.findUnique({ where: { id } });
  if (!existente || existente.transportistaId !== tid) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const body = await req.json();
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
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;

  const { id } = await params;

  // Verificar ownership: el recurrente debe pertenecer al transportista del scope.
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
