import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";
import { getPeriodRange } from "@/lib/akuosplash-period";

// GET /api/akuosplash/reportes/resumen?period=hoy — resumen de stats para el dashboard
// (transportista o chofer — el chofer ve el resumen del transportista al que pertenece)
export async function GET(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  if (!tid) {
    // Chofer sin transportista — resumen vacío
    return NextResponse.json({
      period: "hoy", totalVentas: 0, totalEfectivoRecibido: 0, totalTransferenciaRecibida: 0,
      totalRecibido: 0, totalPorCobrar: 0, totalLitros: 0, totalGastos: 0, utilidadBruta: 0,
      cantidadEntregas: 0, cantidadVueltas: 0, gastosPorTipo: {}, vueltas: [],
    });
  }

  const { searchParams } = new URL(req.url);
  const period = searchParams.get("period") || "hoy";
  const { start, end } = getPeriodRange(period);

  // Filtro por chofer: el chofer ve solo sus vueltas/entregas/gastos.
  // - Para entregas/gastos (vía vuelta.choferId): SUS vueltas + legacy (choferId NULL de sus camiones).
  // - Para vueltas (choferId directo): lo mismo.
  const choferVueltaFiltro = scope.esChofer
    ? { OR: [
        { vuelta: { choferId: scope.user.id } },
        { vuelta: { choferId: null, vehiculoId: { in: scope.camionesAsignadosIds } } },
        { vueltaId: null, vehiculoId: { in: scope.camionesAsignadosIds } },
      ] }
    : {};
  const choferDirectoFiltro = scope.esChofer
    ? { OR: [
        { choferId: scope.user.id },
        { choferId: null, vehiculoId: { in: scope.camionesAsignadosIds } },
      ] }
    : {};

  // Buscar todas las entregas del período
  const entregas = await akuosplashDb.akuoEntrega.findMany({
    where: {
      transportistaId: tid,
      creadoEn: { gte: start, lte: end },
      ...choferVueltaFiltro,
    },
    select: {
      litros: true,
      total: true,
      montoEfectivo: true,
      montoTransferencia: true,
      montoRecibido: true,
      estadoPago: true,
      descuento: true,
    },
  });

  const totalVentas = entregas.reduce((s, e) => s + e.total, 0);
  const totalEfectivoRecibido = entregas.reduce((s, e) => s + (e.montoEfectivo || 0), 0);
  const totalTransferenciaRecibida = entregas.reduce((s, e) => s + (e.montoTransferencia || 0), 0);
  const totalRecibido = entregas.reduce((s, e) => s + (e.montoRecibido || 0), 0);
  const totalLitros = entregas.reduce((s, e) => s + e.litros, 0);
  const totalPorCobrar = totalVentas - totalRecibido;
  const cantidadEntregas = entregas.length;

  // Gastos del período
  const gastos = await akuosplashDb.akuoGasto.findMany({
    where: {
      transportistaId: tid,
      fecha: { gte: start, lte: end },
      ...choferVueltaFiltro,
    },
    select: { monto: true, tipo: true },
  });
  const totalGastos = gastos.reduce((s, g) => s + g.monto, 0);

  // Gastos por tipo
  const gastosPorTipo: Record<string, number> = {};
  gastos.forEach(g => {
    gastosPorTipo[g.tipo] = (gastosPorTipo[g.tipo] || 0) + g.monto;
  });

  // Vueltas del período
  const vueltas = await akuosplashDb.akuoVuelta.findMany({
    where: {
      transportistaId: tid,
      iniciadaEn: { gte: start, lte: end },
      ...choferDirectoFiltro,
    },
    select: { id: true, numero: true, iniciadaEn: true, cerradaEn: true, activa: true },
  });

  return NextResponse.json({
    period,
    totalVentas,
    totalEfectivoRecibido,
    totalTransferenciaRecibida,
    totalRecibido,
    totalPorCobrar,
    totalLitros,
    totalGastos,
    utilidadBruta: totalVentas - totalGastos,
    cantidadEntregas,
    cantidadVueltas: vueltas.length,
    gastosPorTipo,
    vueltas: vueltas.map(v => ({
      id: v.id,
      numero: v.numero,
      iniciadaEn: v.iniciadaEn,
      cerradaEn: v.cerradaEn,
      activa: v.activa,
    })),
  });
}
