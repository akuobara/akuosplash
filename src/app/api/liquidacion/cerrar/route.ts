import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession, getDuenoId } from "@/lib/auth";
import { checkDemoBlock } from "@/lib/demo-guard";
import { clearCierreCache } from "@/lib/periodo-cerrado";
import { rangoSemanaActual } from "@/lib/semana-server";

// Helper para calcular el rango del período (esquema configurable vía semana-server)
async function getPeriodoRange(offsetNum: number, duenoId: string): Promise<{ start: Date; end: Date }> {
  const config = await db.configuracion.findUnique({
    where: { duenoId },
    select: { periodoLiquidacion: true },
  });
  const periodo = config?.periodoLiquidacion || "mensual";
  if (periodo === "semanal") {
    const r = await rangoSemanaActual(duenoId, offsetNum);
    return { start: r.start, end: r.end };
  }
  // Mensual
  const nowCL = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const adjustedDate = new Date(nowCL.getFullYear(), nowCL.getMonth() + offsetNum, 1);
  const start = new Date(Date.UTC(adjustedDate.getFullYear(), adjustedDate.getMonth(), 1, 4, 0, 0));
  const end = new Date(Date.UTC(adjustedDate.getFullYear(), adjustedDate.getMonth() + 1, 1, 4, 0, 0));
  return { start, end };
}

// POST /api/liquidacion/cerrar
// Cierra el período actual, registrando la fecha de cierre.
// Solo el dueño puede cerrar períodos.
export async function POST(req: NextRequest) {
  const _demoBlocked = await checkDemoBlock();
  if (_demoBlocked) return _demoBlocked;

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const duenoId = await getDuenoId();
  if (!duenoId) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  // Solo el dueño puede cerrar períodos
  if (session.role !== "dueno") {
    return NextResponse.json({ error: "Solo el administrador puede cerrar períodos" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const fechaCierre = body.fechaCierre ? new Date(body.fechaCierre) : new Date();

  // === Calcular el saldo final del período que se cierra ===
  // Buscar el saldo del período actual
  const { start, end } = await getPeriodoRange(0, duenoId);
  // (usamos el mismo cálculo que /api/liquidacion/periodo pero simplificado)
  const entregas = await db.entrega.findMany({
    where: { duenoId, fecha: { gte: start, lt: end } },
    select: { total: true, montoEfectivo: true, montoTransferencia: true, descuento: true, descuentoPor: true },
  });
  const gastos = await db.gasto.findMany({
    where: { duenoId, fecha: { gte: start, lt: end } },
    select: { monto: true, pagadoPor: true },
  });
  const pagos = await db.pago.findMany({
    where: { duenoId, fecha: { gte: start, lt: end } },
    select: { monto: true, metodoPago: true, descripcion: true },
  });

  const totalVentas = entregas.reduce((s, e) => s + e.total, 0);
  const totalGastos = gastos.reduce((s, g) => s + g.monto, 0);
  const gastosChofer = gastos.filter(g => g.pagadoPor === "chofer").reduce((s, g) => s + g.monto, 0);
  const descuentosChofer = entregas.filter(e => e.descuentoPor === "chofer").reduce((s, e) => s + (e.descuento || 0), 0);
  const totalEfectivoEntregas = entregas.reduce((s, e) => s + e.montoEfectivo, 0);
  const pagosSueltosEfectivo = pagos.filter(p => p.metodoPago === "efectivo").reduce((s, p) => s + p.monto, 0);
  const efectivoTotal = totalEfectivoEntregas + pagosSueltosEfectivo;
  const utilidadBruta = totalVentas - totalGastos;

  // Calcular pagoChofer
  let pagoChofer = 0;
  const configActual = await db.configuracion.findUnique({ where: { duenoId } });
  if (configActual?.modoLiquidacion === "vuelta") {
    const vueltas = await db.vuelta.findMany({
      where: { duenoId, OR: [{ activa: false, cerradaEn: { gte: start, lt: end } }, { activa: true, iniciadaEn: { gte: start, lt: end } }] },
      include: { camion: { select: { capacidad: true } }, entregas: { select: { litros: true } } },
    });
    const umbral = configActual?.umbralCompletacionVuelta ?? 0.975;
    for (const v of vueltas) {
      const litros = v.entregas.reduce((s, e) => s + e.litros, 0);
      const cap = v.camion?.capacidad ?? configActual?.capacidadCamion ?? 17000;
      if (litros >= cap * umbral) {
        pagoChofer += v.entregas.length > 1 ? (configActual?.montoPorVueltaMultiple ?? 25000) : (configActual?.montoPorVueltaUnicoCliente ?? 20000);
      }
    }
  } else {
    pagoChofer = (utilidadBruta * (configActual?.porcentajeComisionChofer ?? 50)) / 100;
  }

  const impuesto = configActual?.tipoTributo === "ninguno" ? 0 :
    (Math.max(0, configActual?.aplicaImpuestoSobre === "pago_chofer" ? pagoChofer : configActual?.aplicaImpuestoSobre === "utilidad_bruta" ? utilidadBruta : totalVentas) * (configActual?.porcentajeImpuesto ?? 0)) / 100;

  const liquidoChofer = Math.max(0, pagoChofer) + gastosChofer - impuesto - descuentosChofer;
  // El saldo final NO incluye automáticamente el saldo arrastrado del período anterior.
  // Solo se suma lo que el chofer "cobró" explícitamente (via "Cobrar saldo anterior").
  // El cobro se registra como un Pago con descripcion "Cobro de saldo anterior..."
  // y se EXCLUYE del efectivoTotal. En el cálculo, se suma el monto cobrado.
  const saldoArrastradoAnterior = configActual?.saldoPendienteLiquidacion || 0;
  // Detectar cobros de saldo anterior en este período
  const esCobroSaldoAnteriorCerrar = (descripcion: string | null) => {
    if (!descripcion) return false;
    const d = descripcion.toLowerCase();
    return (
      d.includes("cobro de saldo anterior") ||
      d.includes("pago de saldo") ||
      (d.includes("saldo") && (d.includes("anterior") || d.includes("liquidación") || d.includes("liquidacion")))
    );
  };
  const cobrosSaldoAnteriorCerrar = pagos
    .filter(p => esCobroSaldoAnteriorCerrar(p.descripcion))
    .reduce((s, p) => s + p.monto, 0);
  const saldoFinal = liquidoChofer - efectivoTotal + cobrosSaldoAnteriorCerrar;
  // El saldo arrastrado para el próximo período = saldo anterior + saldo final de este período
  // (si el chofer no cobró, el saldo anterior se mantiene + el nuevo saldo se acumula)
  const saldoParaProximoPeriodo = saldoArrastradoAnterior + saldoFinal;

  // Actualizar ultimoCierre + guardar el saldo final como arrastre para el próximo período
  const config = await db.configuracion.update({
    where: { duenoId },
    data: {
      ultimoCierre: fechaCierre,
      saldoPendienteLiquidacion: saldoParaProximoPeriodo,
    },
  });

  return NextResponse.json({
    ok: true,
    ultimoCierre: config.ultimoCierre,
    saldoArrastrado: saldoFinal,
    message: `Período cerrado el ${fechaCierre.toLocaleDateString("es-CL")}. Saldo arrastrado al próximo período: ${saldoFinal >= 0 ? "Te deben" : "Debés"} ${Math.abs(saldoFinal)}.`,
  });
}
