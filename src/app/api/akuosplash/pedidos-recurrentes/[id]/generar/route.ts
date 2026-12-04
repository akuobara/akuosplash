import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";
import { checkDemoBlock } from "@/lib/demo-guard";
import { calcularProximaFechaConDiaPreferido } from "@/lib/helpers";

// POST /api/akuosplash/pedidos-recurrentes/[id]/generar
// Genera un pedido a partir de un pedido recurrente.
// Adaptado al schema real de akuosplash: AkuoPedido no tiene `pedidoRecurrenteId`,
// `indicacionesAcceso`, `choferId`, `asignacionTipo`, etc. — sólo los campos denormalizados
// del cliente + litros + fecha + estado + metodoPago + nota.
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
    return NextResponse.json({ pedido: existente, proximaGeneracion: recurrente.fechaProximaGeneracion, yaExistente: true });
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
