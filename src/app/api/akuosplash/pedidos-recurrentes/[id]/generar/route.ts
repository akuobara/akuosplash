import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";
import { akuoResolveDuenoAljibeId } from "@/lib/akuo-aljibe-link";
import { db } from "@/lib/db";
import { checkDemoBlock } from "@/lib/demo-guard";
import { calcularProximaFechaConDiaPreferido } from "@/lib/helpers";

// POST /api/akuosplash/pedidos-recurrentes/[id]/generar
// Genera un pedido a partir de un pedido recurrente.
//
// Con vínculo a AljibeApp: genera el pedido REAL en la tabla principal Pedido
// (con pedidoRecurrenteId, igual que la app principal y su cron), de modo que
// aparezca en la app de siempre. Sin vínculo: comportamiento Akuo* original
// (AkuoPedido denormalizado, idempotencia por cliente+hoy).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const _demoBlocked = await checkDemoBlock();
  if (_demoBlocked) return _demoBlocked;

  const scope = await akuoGetScope();
  const { id } = await params;
  await req.json().catch(() => ({}));

  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) {
    return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  }

  const duenoAljibeId = await akuoResolveDuenoAljibeId(scope);
  if (duenoAljibeId) {
    const recurrente = await db.pedidoRecurrente.findUnique({
      where: { id },
      include: { cliente: true },
    });
    if (!recurrente) return NextResponse.json({ error: "Pedido recurrente no encontrado" }, { status: 404 });

    // Autorización: el recurrente debe pertenecer al dueño vinculado al scope.
    if (recurrente.duenoId !== duenoAljibeId) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }
    if (!recurrente.activo) {
      return NextResponse.json({ error: "El pedido recurrente está inactivo" }, { status: 400 });
    }

    // Idempotencia: mismo criterio que la app principal (pedidoRecurrenteId + hoy).
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const existente = await db.pedido.findFirst({
      where: { pedidoRecurrenteId: recurrente.id, creadoEn: { gte: hoy } },
    });
    if (existente) {
      return NextResponse.json({ pedido: existente, proximaGeneracion: recurrente.fechaProximaGeneracion, yaExistente: true });
    }

    const cliente = recurrente.cliente;
    const nuevoPedido = await db.pedido.create({
      data: {
        clienteId: cliente.id,
        clienteNombre: cliente.nombre,
        clienteDireccion: cliente.direccion,
        clienteTelefono: cliente.telefono,
        clienteZona: cliente.zona,
        clienteLat: cliente.lat,
        clienteLng: cliente.lng,
        indicacionesAcceso: cliente.indicacionesAcceso,
        litrosSolicitados: recurrente.litrosSolicitados,
        fechaSolicitada: recurrente.fechaProximaGeneracion,
        metodoPagoPreferido: recurrente.metodoPagoPreferido,
        nota: recurrente.nota,
        estado: "programado",
        choferId: null,
        duenoId: recurrente.duenoId,
        asignacionTipo: recurrente.asignacionTipo,
        choferAsignadoId: recurrente.choferAsignadoId,
        publicadoEn: recurrente.asignacionTipo === "publicado" ? new Date() : null,
        prioridadChoferId: cliente.choferPreferidoId,
        prioridadTipo: cliente.choferPreferidoId ? "permanente" : "ninguna",
        pedidoRecurrenteId: recurrente.id,
      },
    });

    // Avanzar fechaProximaGeneracion desde la fecha actual del recurrente (igual que el cron).
    const proxima = calcularProximaFechaConDiaPreferido(
      recurrente.fechaProximaGeneracion,
      recurrente.frecuenciaDias,
      recurrente.diaSemanaPreferido
    );
    await db.pedidoRecurrente.update({
      where: { id: recurrente.id },
      data: { fechaProximaGeneracion: proxima },
    });

    return NextResponse.json({ pedido: nuevoPedido, proximaGeneracion: proxima }, { status: 201 });
  }

  // --- Sin vínculo: comportamiento Akuo* original ---
  const recurrente = await akuosplashDb.akuoPedidoRecurrente.findUnique({
    where: { id },
    include: { cliente: true },
  });
  if (!recurrente) return NextResponse.json({ error: "Pedido recurrente no encontrado" }, { status: 404 });

  // Autorización: el recurrente debe pertenecer al transportista del scope.
  if (recurrente.transportistaId !== scope.transportistaId) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  if (!recurrente.activo) {
    return NextResponse.json({ error: "El pedido recurrente está inactivo" }, { status: 400 });
  }

  // Idempotencia: AkuoPedido no tiene pedidoRecurrenteId, así que verificamos por
  // cliente + creado hoy (evita duplicar el pedido del día para ese cliente).
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const existente = await akuosplashDb.akuoPedido.findFirst({
    where: { clienteId: recurrente.clienteId, creadoEn: { gte: hoy } },
  });
  if (existente) {
    return NextResponse.json({ pedido: existente, proximaGeneracion: recurrente.fechaProximaGeneracion, yaExistiente: true });
  }

  const cliente = recurrente.cliente;
  const nuevoPedido = await akuosplashDb.akuoPedido.create({
    data: {
      transportistaId: recurrente.transportistaId,
      clienteId: cliente.id,
      clienteNombre: cliente.nombre,
      clienteDireccion: cliente.direccion,
      clienteTelefono: cliente.telefono,
      clienteZona: cliente.zona,
      clienteLat: cliente.lat,
      clienteLng: cliente.lng,
      litrosSolicitados: recurrente.litrosSolicitados,
      fechaSolicitada: recurrente.fechaProximaGeneracion,
      metodoPagoPreferido: recurrente.metodoPagoPreferido,
      nota: recurrente.nota,
      estado: "programado",
    },
  });

  // Avanzar fechaProximaGeneracion desde la fecha actual del recurrente (igual que el cron).
  const proxima = calcularProximaFechaConDiaPreferido(
    recurrente.fechaProximaGeneracion,
    recurrente.frecuenciaDias,
    recurrente.diaSemanaPreferido
  );
  await akuosplashDb.akuoPedidoRecurrente.update({
    where: { id: recurrente.id },
    data: { fechaProximaGeneracion: proxima },
  });

  return NextResponse.json({ pedido: nuevoPedido, proximaGeneracion: proxima }, { status: 201 });
}
