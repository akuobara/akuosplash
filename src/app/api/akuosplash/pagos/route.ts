import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";

// GET /api/akuosplash/pagos?clienteId=...
// Lista pagos del transportista. Nota: AkuoPago en akuosplash NO tiene `clienteId`
// (es un pago genérico del transportista), así que el parámetro clienteId se acepta
// por compatibilidad del ClientesTab pero no filtra. Ordenado por `creadoEn`.
export async function GET(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ pagos: [] });
  const transportistaId = scope.transportistaId;

  const pagos = await akuosplashDb.akuoPago.findMany({
    where: { transportistaId },
    orderBy: { creadoEn: "desc" },
  });

  return NextResponse.json({ pagos });
}

// POST /api/akuosplash/pagos — registrar pago (sin entrega, ej: abono a deuda)
export async function POST(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) {
    return NextResponse.json({ error: "No tenés un transportista asignado. Pedile al administrador que te asigne un camión." }, { status: 400 });
  }

  const body = await req.json();
  if (!body.monto || Number(body.monto) <= 0) return NextResponse.json({ error: "Monto obligatorio" }, { status: 400 });
  const pago = await akuosplashDb.akuoPago.create({
    data: {
      transportistaId: scope.transportistaId,
      monto: Number(body.monto),
      concepto: body.concepto || "Pago",
      metodoPago: body.metodoPago || "efectivo",
      estado: "confirmado",
    },
  });
  return NextResponse.json({ ok: true, pago }, { status: 201 });
}
