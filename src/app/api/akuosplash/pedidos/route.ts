import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";

// GET /api/akuosplash/pedidos — lista de pedidos internos del transportista
export async function GET() {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;
  const pedidos = await akuosplashDb.akuoPedido.findMany({
    where: { transportistaId: tid },
    orderBy: { creadoEn: "desc" },
    include: { cliente: { select: { id: true, nombre: true, direccion: true } } },
  });
  return NextResponse.json({ pedidos: pedidos.map(p => ({
    id: p.id, clienteNombre: p.clienteNombre, clienteId: p.clienteId,
    litrosSolicitados: p.litrosSolicitados, metodoPagoPreferido: p.metodoPagoPreferido,
    fechaSolicitada: p.fechaSolicitada?.toISOString() || null, estado: p.estado,
  })) });
}

// POST /api/akuosplash/pedidos — crear pedido
export async function POST(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;
  const body = await req.json();
  if (!body.clienteNombre?.trim()) return NextResponse.json({ error: "Cliente obligatorio" }, { status: 400 });
  const pedido = await akuosplashDb.akuoPedido.create({
    data: {
      transportistaId: tid,
      clienteId: body.clienteId || null,
      clienteNombre: body.clienteNombre.trim(),
      clienteDireccion: body.clienteDireccion || null,
      clienteTelefono: body.clienteTelefono || null,
      clienteZona: body.clienteZona || null,
      litrosSolicitados: Number(body.litrosSolicitados) || 1000,
      fechaSolicitada: body.fechaSolicitada ? new Date(body.fechaSolicitada) : null,
      estado: body.estado || "pendiente",
      metodoPagoPreferido: body.metodoPagoPreferido || "credito",
      nota: body.nota || null,
    },
  });
  return NextResponse.json({ ok: true, pedido }, { status: 201 });
}
