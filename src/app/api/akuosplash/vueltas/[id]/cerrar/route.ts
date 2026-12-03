import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";

// POST /api/akuosplash/vueltas/[id]/cerrar — cerrar vuelta activa
// (transportista o chofer del mismo transportista)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;

  const { id } = await params;
  const vuelta = await akuosplashDb.akuoVuelta.findUnique({ where: { id } });
  if (!vuelta) return NextResponse.json({ error: "Vuelta no encontrada" }, { status: 404 });
  if (!tid || vuelta.transportistaId !== tid) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  if (vuelta.cerradaEn) {
    return NextResponse.json({ error: "La vuelta ya está cerrada" }, { status: 400 });
  }

  const actualizada = await akuosplashDb.akuoVuelta.update({
    where: { id },
    data: { cerradaEn: new Date(), activa: false },
  });

  return NextResponse.json({ ok: true, vuelta: actualizada });
}
