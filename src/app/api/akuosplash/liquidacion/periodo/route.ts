import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";

// GET /api/akuosplash/liquidacion/periodo?offset=0
// Devuelve datos de liquidación con la estructura que espera el LiquidacionTab de Aljibe:
// { periodo: { label, cerrado }, resumen: { ... }, config: { ... } }
export async function GET(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  if (!tid) return NextResponse.json({ entregas: [], gastos: [], vueltas: [], resumen: null });

  const { searchParams } = new URL(req.url);
  const offset = Number(searchParams.get("offset") || 0);

  const now = new Date();
  const inicio = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  inicio.setHours(0, 0, 0, 0);
  const fin = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
  fin.setHours(23, 59, 59, 999);

  const [entregas, gastos, vueltas] = await Promise.all([
    akuosplashDb.akuoEntrega.findMany({
      where: { transportistaId: tid, creadoEn: { gte: inicio, lte: fin } },
      select: { litros: true, total: true, montoEfectivo: true, montoTransferencia: true, montoRecibido: true, estadoPago: true, descuento: true },
    }),
    akuosplashDb.akuoGasto.findMany({
      where: { transportistaId: tid, fecha: { gte: inicio, lte: fin } },
      select: { monto: true, tipo: true },
    }),
    akuosplashDb.akuoVuelta.findMany({
      where: { transportistaId: tid, iniciadaEn: { gte: inicio, lte: fin } },
      select: { id: true, numero: true, iniciadaEn: true, cerradaEn: true, validadaManualmente: true },
    }),
  ]);

  const totalVentas = entregas.reduce((s, e) => s + e.total, 0);
  const totalEfectivo = entregas.reduce((s, e) => s + (e.montoEfectivo || 0), 0);
  const totalTransferencia = entregas.reduce((s, e) => s + (e.montoTransferencia || 0), 0);
  const totalRecibido = entregas.reduce((s, e) => s + (e.montoRecibido || 0), 0);
  const totalLitros = entregas.reduce((s, e) => s + e.litros, 0);
  const totalGastos = gastos.reduce((s, g) => s + g.monto, 0);
  const saldoPeriodo = totalVentas - totalRecibido;
  const utilidad = totalVentas - totalGastos;

  const vueltasCompletadas = vueltas.filter(v => v.cerradaEn !== null).length;
  const vueltasTotal = vueltas.length;

  // Pago al chofer (50% de utilidad en modo porcentaje)
  const porcentajeChofer = 50;
  const pagoChofer = Math.round(utilidad * porcentajeChofer / 100);
  const gastosChofer = Math.round(totalGastos * porcentajeChofer / 100);
  const gastosDueno = totalGastos - gastosChofer;
  const saldoChofer = pagoChofer - gastosChofer;

  // Config para el frontend: si es chofer, los datos del dueño son los del transportista
  let nombreChoferCfg = scope.user.nombre;
  let nombreDuenoCfg = scope.user.nombre;
  let capacidadCfg = (scope.user as any).capacidadVehiculoKg || 5000;
  if (scope.esChofer) {
    try {
      const d = await akuosplashDb.akuoUsuario.findUnique({
        where: { id: tid },
        select: { nombre: true, capacidadVehiculoKg: true },
      });
      if (d) {
        nombreDuenoCfg = d.nombre;
        capacidadCfg = (d as any).capacidadVehiculoKg || 5000;
      }
    } catch { /* defaults */ }
  }

  return NextResponse.json({
    periodo: {
      inicio: inicio.toISOString(),
      fin: fin.toISOString(),
      label: inicio.toLocaleDateString("es-CL", { month: "long", year: "numeric" }),
      cerrado: false,
      offset,
    },
    resumen: {
      totalVentas,
      totalEfectivoRecibido: totalEfectivo,
      totalTransferenciaRecibida: totalTransferencia,
      totalRecibido,
      totalLitros,
      totalGastos,
      utilidadBruta: utilidad,
      saldoPeriodo,
      saldoArrastrado: 0,
      saldoCobrado: 0,
      cantidadEntregas: entregas.length,
      gastosChofer,
      gastosDueno,
      vueltasCompletadas,
      vueltasTotal,
      vueltasUnicoCliente: 0,
      vueltasMultiple: vueltasCompletadas,
      pagoChofer,
      saldoChofer,
      cantidadVueltas: vueltas.length,
    },
    config: {
      nombreChofer: nombreChoferCfg,
      nombreDueno: nombreDuenoCfg,
      modoLiquidacion: "porcentaje",
      porcentajeComisionChofer: porcentajeChofer,
      porcentajeComisionDueno: 100 - porcentajeChofer,
      montoPorVueltaUnicoCliente: 0,
      montoPorVueltaMultiple: 0,
      capacidadCamion: capacidadCfg,
      periodoLiquidacion: "mensual",
    },
    vueltas: vueltas.map(v => ({ id: v.id, numero: v.numero, iniciadaEn: v.iniciadaEn, cerradaEn: v.cerradaEn })),
  });
}
