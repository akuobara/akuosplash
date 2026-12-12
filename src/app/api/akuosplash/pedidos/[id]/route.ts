import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser } from "@/lib/akuosplash-auth";
import { akuoGetScope } from "@/lib/akuo-scope";
import { akuoResolveDuenoAljibeId } from "@/lib/akuo-aljibe-link";
import { db } from "@/lib/db";

// PATCH /api/akuosplash/pedidos/[id]
//
// Con vínculo a AljibeApp: el id es de la tabla principal Pedido → se edita
// ahí (validando que pertenezca al dueño vinculado). Sin vínculo: AkuoPedido.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  const { id } = await params;

  const scope = await akuoGetScope();
  const duenoAljibeId = scope ? await akuoResolveDuenoAljibeId(scope) : null;

  if (duenoAljibeId) {
    const pedido = await db.pedido.findUnique({ where: { id } });
    if (!pedido || pedido.duenoId !== duenoAljibeId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const body = await req.json();
    const data: Record<string, unknown> = {};
    if (body.estado !== undefined) data.estado = body.estado;
    if (body.litrosSolicitados !== undefined) data.litrosSolicitados = Number(body.litrosSolicitados);
    if (body.metodoPagoPreferido !== undefined) data.metodoPagoPreferido = body.metodoPagoPreferido;
    if (body.nota !== undefined) data.nota = body.nota || null;
    if (body.fechaSolicitada !== undefined) data.fechaSolicitada = body.fechaSolicitada ? new Date(body.fechaSolicitada) : null;
    const actualizado = await db.pedido.update({ where: { id }, data });
    return NextResponse.json({ ok: true, pedido: actualizado });
  }

  // --- Sin vínculo: Akuo* original ---
  const pedido = await akuosplashDb.akuoPedido.findUnique({ where: { id } });
  if (!pedido || pedido.transportistaId !== user.id) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const body = await req.json();
  const data: Record<string, unknown> = {};
  if (body.estado !== undefined) data.estado = body.estado;
  if (body.litrosSolicitados !== undefined) data.litrosSolicitados = Number(body.litrosSolicitados);
  if (body.metodoPagoPreferido !== undefined) data.metodoPagoPreferido = body.metodoPagoPreferido;
  if (body.nota !== undefined) data.nota = body.nota || null;
  if (body.fechaSolicitada !== undefined) data.fechaSolicitada = body.fechaSolicitada ? new Date(body.fechaSolicitada) : null;
  const actualizado = await akuosplashDb.akuoPedido.update({ where: { id }, data });
  return NextResponse.json({ ok: true, pedido: actualizado });
}

// DELETE /api/akuosplash/pedidos/[id]
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  const { id } = await params;

  const scope = await akuoGetScope();
  const duenoAljibeId = scope ? await akuoResolveDuenoAljibeId(scope) : null;

  if (duenoAljibeId) {
    const pedido = await db.pedido.findUnique({ where: { id } });
    if (!pedido || pedido.duenoId !== duenoAljibeId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    await db.pedido.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  }

  // --- Sin vínculo: Akuo* original ---
  const pedido = await akuosplashDb.akuoPedido.findUnique({ where: { id } });
  if (!pedido || pedido.transportistaId !== user.id) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  await akuosplashDb.akuoPedido.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
