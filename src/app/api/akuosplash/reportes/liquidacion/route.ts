import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";
import { getRange, labelTipoGasto, esVueltaCompletada } from "@/lib/helpers";

// GET /api/akuosplash/reportes/liquidacion?period=mes|hoy|semana|todo
// Devuelve la liquidación completa (LiquidacionData) que espera el LiquidacionTab.
// Adaptado de aljibeapp al schema real de akuosplash:
//  - AkuoEntrega usa `creadoEn` (no `fecha`).
//  - AkuoGasto NO tiene `pagadoPor` → gastosChofer=0, gastosDueno=totalGastos.
//  - AkuoVuelta tiene `vehiculo` (no `camion`/`chofer`).
//  - AkuoConfig sólo tiene `comisionPorcentaje` → el resto de cfg son defaults.
//  - Scope por transportistaId (el chofer ve la liquidación del transportista).
export async function GET(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  if (!tid) {
    return NextResponse.json({
      period: "mes", config: null, resumen: null, vueltas: [], vueltasExcluidas: [],
      gastosPorTipo: [], topClientes: [], cantidadEntregas: 0, cantidadGastos: 0,
      entregas: [], gastos: [],
    });
  }

  const { searchParams } = new URL(req.url);
  const period = (searchParams.get("period") || "mes") as string;
  const { start, end } = await getRange(period);

  // Where inline (sin AND:[{},{}]) — el adaptador libsql de Prisma no filtra bien
  // con arrays AND que contienen objetos vacíos: /vueltas sin AND devuelve las 2
  // vueltas del chofer, con AND devolvía 0.
  const entregaWhere: any = { transportistaId: tid };
  if (start || end) entregaWhere.creadoEn = { ...(start ? { gte: start } : {}), ...(end ? { lt: end } : {}) };
  const gastoWhere: any = { transportistaId: tid };
  if (start || end) gastoWhere.fecha = { ...(start ? { gte: start } : {}), ...(end ? { lt: end } : {}) };
  const vueltaWhere: any = { transportistaId: tid };
  if (start || end) vueltaWhere.iniciadaEn = { ...(start ? { gte: start } : {}), ...(end ? { lt: end } : {}) };

  const [entregas, gastos, vueltas, configRow] = await Promise.all([
    akuosplashDb.akuoEntrega.findMany({ where: entregaWhere, orderBy: { creadoEn: "desc" }, include: { vuelta: true } }),
    akuosplashDb.akuoGasto.findMany({ where: gastoWhere, orderBy: { fecha: "desc" } }),
    akuosplashDb.akuoVuelta.findMany({
      where: vueltaWhere,
      include: {
        vehiculo: { select: { id: true, patente: true, capacidadLitros: true, marca: true, modelo: true } },
        entregas: { select: { id: true, litros: true, total: true, montoEfectivo: true, montoTransferencia: true, montoRecibido: true, clienteNombre: true, metodoPago: true } },
      },
      orderBy: { iniciadaEn: "desc" },
    }),
    akuosplashDb.akuoConfig.findFirst({ where: { id: "default" } }).catch(() => null),
  ]);

  // Defaults de config (campos que no existen en AkuoConfig de akuosplash).
  const comisionPct = configRow?.comisionPorcentaje ?? 50;
  const cfg: any = {
    nombreChofer: scope.user.nombre || "Chofer",
    nombreDueno: scope.user.nombre || "Dueño",
    capacidadCamion: 17000,
    modoLiquidacion: "porcentaje",
    porcentajeComisionChofer: comisionPct,
    porcentajeComisionDueno: 100 - comisionPct,
    montoPorVueltaUnicoCliente: 20000,
    montoPorVueltaMultiple: 25000,
    precioEfectivoPorLitro: 0,
    precioTransferenciaPorLitro: 0,
    tipoTributo: "ninguno",
    porcentajeImpuesto: 0,
    aplicaImpuestoSobre: "pago_chofer",
  };

  const totalVentas = entregas.reduce((s, e) => s + e.total, 0);
  const totalEfectivoRecibido = entregas.reduce((s, e) => s + (e.montoEfectivo || 0), 0);
  const totalTransferenciaRecibida = entregas.reduce((s, e) => s + (e.montoTransferencia || 0), 0);
  const totalRecibido = totalEfectivoRecibido + totalTransferenciaRecibida;
  const totalPorCobrar = totalVentas - totalRecibido;
  const totalGastos = gastos.reduce((s, g) => s + g.monto, 0);
  // akuosplash no tiene `pagadoPor` en gastos → todo es del dueño.
  const gastosChofer = 0;
  const gastosDueno = totalGastos;

  const descuentosChofer = entregas.filter((e) => e.descuentoPor === "chofer").reduce((s, e) => s + (e.descuento || 0), 0);
  const descuentosDueno = entregas.filter((e) => e.descuentoPor === "dueno").reduce((s, e) => s + (e.descuento || 0), 0);

  const utilidadBruta = totalVentas - totalGastos;

  let pagoChofer = 0;
  let pagoDueno = 0;
  let vueltasDetalle: any[] = [];
  let vueltasExcluidas: any[] = [];

  if (cfg.modoLiquidacion === "vuelta") {
    vueltasDetalle = vueltas.map((v) => {
      const numEntregas = v.entregas.length;
      const esMultiple = numEntregas > 1;
      const monto = esMultiple ? cfg.montoPorVueltaMultiple : cfg.montoPorVueltaUnicoCliente;
      const litros = v.entregas.reduce((s, e) => s + e.litros, 0);
      const ventas = v.entregas.reduce((s, e) => s + e.total, 0);
      const efectivo = v.entregas.reduce((s, e) => s + e.montoEfectivo, 0);
      const transferencia = v.entregas.reduce((s, e) => s + e.montoTransferencia, 0);
      const capacidadCamion = v.vehiculo?.capacidadLitros ?? cfg.capacidadCamion ?? 0;
      const umbral = 0.975;
      const completadaAuto = esVueltaCompletada(litros, capacidadCamion, numEntregas, umbral, v.validadaManualmente ?? false);
      const validadaManualmente = v.validadaManualmente;
      const esValida = validadaManualmente === true || completadaAuto;
      return {
        id: v.id, numero: v.numero, iniciadaEn: v.iniciadaEn, cerradaEn: v.cerradaEn,
        camion: v.vehiculo ? { id: v.vehiculo.id, nombre: v.vehiculo.patente, patente: v.vehiculo.patente, capacidad: v.vehiculo.capacidadLitros } : null,
        chofer: null,
        cantidadEntregas: numEntregas, esMultiple, litros,
        litrosRestantes: Math.max(0, capacidadCamion - litros), capacidadCamion,
        ventas, efectivo, transferencia, montoPago: monto,
        completada: esValida, completadaAuto, validadaManualmente,
        porcentajeCompletado: capacidadCamion > 0 ? (litros / capacidadCamion) * 100 : 0,
      };
    });
    const vueltasValidas = vueltasDetalle.filter((v) => v.completada && v.cantidadEntregas > 0);
    vueltasExcluidas = vueltasDetalle.filter((v) => !v.completada || v.cantidadEntregas === 0);
    vueltasDetalle = vueltasValidas;
    pagoChofer = vueltasValidas.reduce((s, v) => s + v.montoPago, 0);
  } else {
    pagoChofer = (utilidadBruta * cfg.porcentajeComisionChofer) / 100;
    pagoDueno = (utilidadBruta * cfg.porcentajeComisionDueno) / 100;
  }

  // La imposición del chofer (retención de boleta de honorarios) siempre se calcula sobre
  // el pago al chofer (sus honorarios), nunca sobre las ventas o la utilidad del camión
  // (eso sería un impuesto del negocio, no del chofer). Se normaliza cualquier valor viejo
  // (utilidad_bruta / ventas_brutas) al base correcto.
  const baseImponible = pagoChofer;
  const baseImponiblePositiva = Math.max(0, baseImponible);
  const impuesto = cfg.tipoTributo === "ninguno" ? 0 : (baseImponiblePositiva * cfg.porcentajeImpuesto) / 100;
  const pagoChoferPositivo = Math.max(0, pagoChofer);
  const liquidoChoferAntesDeEfectivo = pagoChoferPositivo + gastosChofer - impuesto - descuentosChofer;
  const saldoChofer = liquidoChoferAntesDeEfectivo - totalEfectivoRecibido;

  // Gastos por tipo — todos (akuosplash no distingue pagadoPor).
  const gastosPorTipo: Record<string, number> = {};
  for (const g of gastos) {
    gastosPorTipo[g.tipo] = (gastosPorTipo[g.tipo] ?? 0) + g.monto;
  }

  const porCliente: Record<string, { nombre: string; litros: number; total: number; entregas: number }> = {};
  for (const e of entregas) {
    const key = e.clienteNombre || "Sin nombre";
    if (!porCliente[key]) porCliente[key] = { nombre: key, litros: 0, total: 0, entregas: 0 };
    porCliente[key].litros += e.litros;
    porCliente[key].total += e.total;
    porCliente[key].entregas += 1;
  }
  const topClientes = Object.values(porCliente).sort((a, b) => b.total - a.total).slice(0, 10);

  return NextResponse.json({
    period,
    config: cfg,
    resumen: {
      totalVentas, totalEfectivoRecibido, totalTransferenciaRecibida, totalRecibido,
      totalPorCobrar, totalGastos, gastosChofer, gastosDueno, utilidadBruta,
      descuentosChofer, descuentosDueno,
      pagoChofer, pagoDueno, baseImponible, impuesto, liquidoChoferAntesDeEfectivo,
      saldoChofer,
      cantidadVueltas: vueltas.length,
      vueltasValidas: vueltasDetalle.length,
      vueltasExcluidas: vueltasExcluidas.length,
      vueltasUnicoCliente: vueltasDetalle.filter((v) => !v.esMultiple).length,
      vueltasMultiple: vueltasDetalle.filter((v) => v.esMultiple).length,
    },
    vueltas: vueltasDetalle,
    vueltasExcluidas,
    gastosPorTipo: Object.entries(gastosPorTipo).map(([tipo, monto]) => ({ tipo, label: labelTipoGasto(tipo), monto })),
    topClientes,
    cantidadEntregas: entregas.length,
    cantidadGastos: gastos.length,
    entregas,
    gastos,
  });
}
