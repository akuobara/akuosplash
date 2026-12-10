import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";
import { akuoResolveDuenoAljibeId } from "@/lib/akuo-aljibe-link";
import { db } from "@/lib/db";

// GET /api/akuosplash/pedidos-recurrentes — lista de pedidos recurrentes
//
// Si el transportista del portal está vinculado a un dueño de AljibeApp
// (link duenoAljibeId o match de nombre de negocio), se devuelven SUS
// recurrentes reales de la tabla principal PedidoRecurrente — sin copiar datos.
// La respuesta incluye además los clientes y el equipo de ese dueño, para que
// el formulario del tab funcione aunque las tablas Akuo* del portal estén vacías.
// Sin vínculo: comportamiento anterior (tablas Akuo*).
export async function GET() {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;

  try {
    const duenoAljibeId = await akuoResolveDuenoAljibeId(scope);
    if (duenoAljibeId) {
      const recurrentes = await db.pedidoRecurrente.findMany({
        where: { duenoId: duenoAljibeId },
        include: {
          cliente: {
            select: { id: true, nombre: true, direccion: true, telefono: true, zona: true, lat: true, lng: true, indicacionesAcceso: true },
          },
          choferAsignado: { select: { id: true, nombre: true } },
          _count: { select: { pedidos: true } },
        },
        orderBy: { fechaProximaGeneracion: "asc" },
      });
      const clientes = await db.cliente.findMany({
        where: { duenoId: duenoAljibeId },
        select: { id: true, nombre: true, zona: true, direccion: true },
        orderBy: { nombre: "asc" },
      });
      const choferes = await db.usuario.findMany({
        where: { duenoId: duenoAljibeId, role: { in: ["chofer", "dueno"] }, activo: true },
        select: { id: true, nombre: true },
        orderBy: { nombre: "asc" },
      });
      return NextResponse.json({ recurrentes, clientes, choferes });
    }

    const recurrentes = await akuosplashDb.akuoPedidoRecurrente.findMany({
      where: { transportistaId: tid, activo: true },
      include: {
        cliente: { select: { id: true, nombre: true, direccion: true, telefono: true, zona: true, lat: true, lng: true } },
      },
      orderBy: { fechaProximaGeneracion: "asc" },
    });
    return NextResponse.json({ recurrentes });
  } catch (e) {
    console.error("GET pedidos-recurrentes:", e);
    return NextResponse.json({ recurrentes: [] });
  }
}

// POST /api/akuosplash/pedidos-recurrentes — crear pedido recurrente
// Con vínculo: crea en la tabla principal PedidoRecurrente del dueño vinculado.
export async function POST(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;

  try {
    const body = await req.json();
    if (!body.clienteId || !body.litrosSolicitados || !body.frecuenciaDias) {
      return NextResponse.json({ error: "Faltan campos obligatorios" }, { status: 400 });
    }

    const fechaInicio = body.fechaInicio ? new Date(body.fechaInicio) : new Date();
    const fechaProxima = body.fechaProximaGeneracion ? new Date(body.fechaProximaGeneracion) : fechaInicio;

    const duenoAljibeId = await akuoResolveDuenoAljibeId(scope);
    if (duenoAljibeId) {
      // El cliente debe pertenecer al dueño vinculado (catálogo real de AljibeApp)
      const cliente = await db.cliente.findFirst({ where: { id: body.clienteId, duenoId: duenoAljibeId } });
      if (!cliente) {
        return NextResponse.json({ error: "Cliente no encontrado" }, { status: 400 });
      }
      const recurrente = await db.pedidoRecurrente.create({
        data: {
          duenoId: duenoAljibeId,
          clienteId: body.clienteId,
          litrosSolicitados: Number(body.litrosSolicitados),
          metodoPagoPreferido: body.metodoPagoPreferido || "credito",
          nota: body.nota || null,
          frecuenciaDias: Number(body.frecuenciaDias),
          fechaInicio,
          fechaProximaGeneracion: fechaProxima,
          activo: true,
          diaSemanaPreferido: body.diaSemanaPreferido != null ? Number(body.diaSemanaPreferido) : null,
          asignacionTipo: body.asignacionTipo || "manual",
          choferAsignadoId: body.choferAsignadoId || null,
        },
      });
      return NextResponse.json({ ok: true, pedidoRecurrente: recurrente }, { status: 201 });
    }

    const recurrente = await akuosplashDb.akuoPedidoRecurrente.create({
      data: {
        transportistaId: tid,
        clienteId: body.clienteId,
        litrosSolicitados: Number(body.litrosSolicitados),
        metodoPagoPreferido: body.metodoPagoPreferido || "credito",
        nota: body.nota || null,
        frecuenciaDias: Number(body.frecuenciaDias),
        fechaInicio,
        fechaProximaGeneracion: fechaProxima,
        activo: true,
        diaSemanaPreferido: body.diaSemanaPreferido != null ? Number(body.diaSemanaPreferido) : null,
        asignacionTipo: body.asignacionTipo || "manual",
      },
    });
    return NextResponse.json({ ok: true, pedidoRecurrente: recurrente }, { status: 201 });
  } catch (e: any) {
    console.error("POST pedidos-recurrentes:", e);
    return NextResponse.json({ error: e?.message || "No se pudo crear" }, { status: 500 });
  }
}
