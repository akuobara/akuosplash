import { NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";

// GET /api/akuosplash/vueltas/activa — devuelve la vuelta activa
// (transportista: la suya; chofer: la del transportista al que pertenece)
export async function GET() {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  if (!tid) return NextResponse.json({ vuelta: null });

  // Buscar vuelta activa (no cerrada). Chofer → la SUYA (choferId). Transportista → la más
  // reciente de cualquier chofer (para el widget del admin; el detalle por chofer vive en el
  // Dashboard vía /api/akuosplash/vueltas?activa=true).
  const activaWhere: any = { transportistaId: tid, activa: true, cerradaEn: null };
  if (scope.esChofer) activaWhere.choferId = scope.user.id;
  const vuelta = await akuosplashDb.akuoVuelta.findFirst({
    where: activaWhere,
    orderBy: { iniciadaEn: "desc" },
    include: {
      vehiculo: { select: { id: true, patente: true, capacidadLitros: true, marca: true, modelo: true } },
      chofer: { select: { id: true, nombre: true } },
      _count: { select: { entregas: true } },
    },
  });

  // Calcular litros y ventas de la vuelta
  let litros = 0;
  let ventas = 0;
  let efectivo = 0;
  let transferencia = 0;
  let entregasList: any[] = [];
  if (vuelta) {
    entregasList = await akuosplashDb.akuoEntrega.findMany({
      where: { vueltaId: vuelta.id },
      select: {
        id: true,
        creadoEn: true,
        litros: true,
        total: true,
        montoEfectivo: true,
        montoTransferencia: true,
        montoRecibido: true,
        clienteId: true,
        clienteNombre: true,
        clienteDireccion: true,
        clienteZona: true,
        clienteTelefono: true,
        clienteLat: true,
        clienteLng: true,
        metodoPago: true,
        estadoPago: true,
        fotoMedidorUrl: true,
      },
      orderBy: { creadoEn: "asc" },
    });
    litros = entregasList.reduce((s, e) => s + e.litros, 0);
    ventas = entregasList.reduce((s, e) => s + e.total, 0);
    efectivo = entregasList.reduce((s, e) => s + (e.montoEfectivo || 0), 0);
    transferencia = entregasList.reduce((s, e) => s + (e.montoTransferencia || 0), 0);
  }

  return NextResponse.json({
    vuelta: vuelta ? {
      id: vuelta.id,
      numero: vuelta.numero,
      iniciadaEn: vuelta.iniciadaEn,
      cerradaEn: vuelta.cerradaEn,
      nota: vuelta.nota,
      chofer: vuelta.chofer ? { id: vuelta.chofer.id, nombre: vuelta.chofer.nombre } : null,
      vehiculo: vuelta.vehiculo ? {
        id: vuelta.vehiculo.id,
        nombre: `${vuelta.vehiculo.marca || ""} ${vuelta.vehiculo.modelo || ""}`.trim() || vuelta.vehiculo.patente,
        patente: vuelta.vehiculo.patente,
        capacidadLitros: vuelta.vehiculo.capacidadLitros,
      } : null,
      litros,
      ventas,
      efectivo,
      transferencia,
      capacidadCamion: vuelta.vehiculo?.capacidadLitros ?? 0,
      litrosRestantes: Math.max(0, (vuelta.vehiculo?.capacidadLitros ?? 0) - litros),
      cantidadEntregas: entregasList.length,
      entregas: entregasList,
    } : null,
  });
}
