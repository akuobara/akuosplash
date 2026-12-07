import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope, akuoPrimerCamionAsignado } from "@/lib/akuo-scope";
import { getPeriodRange } from "@/lib/akuosplash-period";

// GET /api/akuosplash/entregas?period=hoy — lista de entregas
// (transportista: las suyas; chofer: las del transportista al que pertenece)
export async function GET(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  if (!tid) return NextResponse.json({ entregas: [] });

  const { searchParams } = new URL(req.url);
  const period = searchParams.get("period") || "hoy";
  const { start, end } = getPeriodRange(period);

  const entregasWhere: any = {
    transportistaId: tid,
    creadoEn: { gte: start, lte: end },
  };
  if (scope.esChofer) {
    // Chofer: solo entregas de SUS vueltas (vuelta.choferId) + legacy (vueltas sin choferId de sus camiones)
    entregasWhere.OR = [
      { vuelta: { choferId: scope.user.id } },
      { vuelta: { choferId: null, vehiculoId: { in: scope.camionesAsignadosIds } } },
    ];
  }

  const entregas = await akuosplashDb.akuoEntrega.findMany({
    where: entregasWhere,
    orderBy: { creadoEn: "desc" },
    include: {
      cliente: { select: { id: true, nombre: true, direccion: true, telefono: true, zona: true } },
      vuelta: { select: { id: true, numero: true } },
    },
    take: period === "todo" ? 500 : 100,
  });

  return NextResponse.json({ entregas });
}

// POST /api/akuosplash/entregas — crear nueva entrega
export async function POST(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  if (!tid) {
    return NextResponse.json({ error: "No tenés un transportista asignado. Pedile al administrador que te asigne un camión." }, { status: 400 });
  }

  const body = await req.json();

  // Validaciones básicas
  if (!body.clienteNombre?.trim()) return NextResponse.json({ error: "Cliente es obligatorio" }, { status: 400 });
  if (!body.litros || Number(body.litros) <= 0) return NextResponse.json({ error: "Litros obligatorios" }, { status: 400 });

  // Calcular total si no viene
  const litros = Number(body.litros);
  const precioPorLitro = body.precioPorLitro ? Number(body.precioPorLitro) : 0;
  const total = body.total !== undefined ? Number(body.total) : Math.round(litros * precioPorLitro);

  // Si hay vuelta activa, asociar la entrega a ella
  let vueltaId: string | null = body.vueltaId || null;
  if (!vueltaId) {
    const vueltaActiva = await akuosplashDb.akuoVuelta.findFirst({
      where: { transportistaId: tid, activa: true, cerradaEn: null },
    });
    if (vueltaActiva) vueltaId = vueltaActiva.id;
  }

  // Chofer: si no eligió camión, usar el primero que tiene asignado
  let vehiculoId = body.vehiculoId || null;
  if (scope.esChofer && !vehiculoId) {
    vehiculoId = akuoPrimerCamionAsignado(scope);
  }

  const entrega = await akuosplashDb.akuoEntrega.create({
    data: {
      transportistaId: tid,
      clienteId: body.clienteId || null,
      clienteNombre: body.clienteNombre.trim(),
      clienteDireccion: body.clienteDireccion || null,
      clienteTelefono: body.clienteTelefono || null,
      clienteZona: body.clienteZona || null,
      clienteLat: body.clienteLat ? Number(body.clienteLat) : null,
      clienteLng: body.clienteLng ? Number(body.clienteLng) : null,
      vehiculoId,
      vueltaId,
      litros,
      total,
      montoEfectivo: Number(body.montoEfectivo) || 0,
      montoTransferencia: Number(body.montoTransferencia) || 0,
      montoRecibido: Number(body.montoRecibido) || 0,
      metodoPago: body.metodoPago || "credito",
      estadoPago: body.estadoPago || "pendiente",
      descuento: Number(body.descuento) || 0,
      descuentoPor: body.descuentoPor || null,
      fotoMedidorUrl: body.fotoMedidorUrl || null,
      nota: body.nota || null,
      detalleEstanquesJson: body.detalleEstanquesJson || null,
      lecturaAnterior: body.lecturaAnterior != null ? Number(body.lecturaAnterior) : null,
      lecturaActual: body.lecturaActual != null ? Number(body.lecturaActual) : null,
    },
  });

  return NextResponse.json({ ok: true, entrega }, { status: 201 });
}
