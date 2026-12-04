// GET /api/akuosplash/reportes/liquidacion-pdf?formato=pdf|excel&offset=0
// Descarga el resumen de liquidación del período (mes = actual + offset).
// Versión funcional adaptada al schema real de akuosplash:
//  - AkuoEntrega.creadoEn, AkuoGasto.fecha, AkuoVuelta.iniciadaEn + vehiculo.
//  - Sin `pagadoPor` en gastos ni `chofer` en vueltas.
//  - pagoChofer = 50% de utilidad (default, coincide con /liquidacion/periodo).
import { NextRequest, NextResponse } from "next/server";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";
import { formatCurrency, formatNumber, formatDateTime, labelTipoGasto } from "@/lib/helpers";

const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];

export async function GET(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  if (!tid) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const formato = (searchParams.get("formato") || "pdf") as "pdf" | "excel";
  const offset = Number(searchParams.get("offset") || 0);

  const now = new Date();
  const inicio = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const fin = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0, 23, 59, 59, 999);
  const label = `${MESES[inicio.getMonth()]} ${inicio.getFullYear()}`;

  // Filtro de fecha inline (sin AND:[{},{}]) — mismo fix que /reportes/liquidacion.
  const fechaFiltro = (campo: string): any =>
    (inicio || fin) ? { [campo]: { ...(inicio ? { gte: inicio } : {}), ...(fin ? { lte: fin } : {}) } } : {};

  const [entregas, gastos, vueltas] = await Promise.all([
    akuosplashDb.akuoEntrega.findMany({ where: { transportistaId: tid, ...fechaFiltro("creadoEn") }, orderBy: { creadoEn: "desc" } }),
    akuosplashDb.akuoGasto.findMany({ where: { transportistaId: tid, ...fechaFiltro("fecha") }, orderBy: { fecha: "desc" } }),
    akuosplashDb.akuoVuelta.findMany({
      where: { transportistaId: tid, ...fechaFiltro("iniciadaEn") },
      include: { vehiculo: { select: { patente: true, capacidadLitros: true } }, entregas: { select: { litros: true, total: true } } },
      orderBy: { iniciadaEn: "desc" },
    }),
  ]);

  const totalVentas = entregas.reduce((s, e) => s + e.total, 0);
  const totalLitros = entregas.reduce((s, e) => s + e.litros, 0);
  const totalEfectivo = entregas.reduce((s, e) => s + (e.montoEfectivo || 0), 0);
  const totalTransferencia = entregas.reduce((s, e) => s + (e.montoTransferencia || 0), 0);
  const totalGastos = gastos.reduce((s, g) => s + g.monto, 0);
  const utilidad = totalVentas - totalGastos;
  const pagoChofer = Math.round(utilidad * 0.5);
  const saldoChofer = pagoChofer - totalEfectivo;

  const vueltasRows = vueltas.map((v) => {
    const litros = v.entregas.reduce((s, e) => s + e.litros, 0);
    const ventas = v.entregas.reduce((s, e) => s + e.total, 0);
    return {
      numero: v.numero, fecha: formatDateTime(v.iniciadaEn),
      camion: v.vehiculo?.patente || "—", entregas: v.entregas.length,
      litros: formatNumber(litros, 0) + " L", ventas: formatCurrency(ventas),
    };
  });

  const gastosPorTipo: Record<string, number> = {};
  for (const g of gastos) gastosPorTipo[g.tipo] = (gastosPorTipo[g.tipo] ?? 0) + g.monto;
  const gastosRows = Object.entries(gastosPorTipo).map(([tipo, monto]) => ({ tipo: labelTipoGasto(tipo), monto: formatCurrency(monto) }));

  const resumen = [
    ["Período", label],
    ["Total ventas", formatCurrency(totalVentas)],
    ["Litros entregados", formatNumber(totalLitros, 0) + " L"],
    ["Efectivo recibido", formatCurrency(totalEfectivo)],
    ["Transferencia recibida", formatCurrency(totalTransferencia)],
    ["Total gastos", formatCurrency(totalGastos)],
    ["Utilidad bruta", formatCurrency(utilidad)],
    ["Pago chofer (50%)", formatCurrency(pagoChofer)],
    ["Saldo chofer", formatCurrency(saldoChofer)],
    ["Cantidad vueltas", String(vueltas.length)],
    ["Cantidad entregas", String(entregas.length)],
  ];

  if (formato === "excel") {
    // HTML table que Excel abre nativamente.
    const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const filas = (rows: any[], cols: string[]) =>
      `<tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>` +
      rows.map((r) => `<tr>${cols.map((c) => `<td>${esc(String(r[c]))}</td>`).join("")}</tr>`).join("");
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body>` +
      `<h3>Liquidación — ${esc(label)}</h3>` +
      `<table border="1">${resumen.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>` +
      `<h4>Vueltas</h4><table border="1">${filas(vueltasRows, ["numero","fecha","camion","entregas","litros","ventas"])}</table>` +
      `<h4>Gastos por tipo</h4><table border="1">${filas(gastosRows, ["tipo","monto"])}</table>` +
      `</body></html>`;
    return new NextResponse(html, {
      headers: { "Content-Type": "application/vnd.ms-excel; charset=utf-8", "Content-Disposition": `attachment; filename="liquidacion-${label.replace(/\s/g, "-")}.xlsx"` },
    });
  }

  // PDF
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text(`Liquidación — ${label}`, 14, 18);
  doc.setFontSize(10);
  doc.text(`Transportista: ${scope.user.nombre || ""}`, 14, 25);

  autoTable(doc, { startY: 30, head: [["Concepto", "Valor"]], body: resumen.map(([k, v]) => [k, v]), theme: "striped", headStyles: { fillColor: [37, 99, 235] } });

  autoTable(doc, { startY: (doc as any).lastAutoTable.finalY + 10, head: [["Vuelta", "Fecha", "Camión", "Entregas", "Litros", "Ventas"]], body: vueltasRows.map((r) => [r.numero, r.fecha, r.camion, r.entregas, r.litros, r.ventas]), theme: "grid", headStyles: { fillColor: [37, 99, 235] } });

  autoTable(doc, { startY: (doc as any).lastAutoTable.finalY + 10, head: [["Gasto", "Monto"]], body: gastosRows.map((r) => [r.tipo, r.monto]), theme: "grid", headStyles: { fillColor: [37, 99, 235] } });

  const pdf = doc.output("arraybuffer");
  return new NextResponse(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="liquidacion-${label.replace(/\s/g, "-")}.pdf"`,
    },
  });
}
