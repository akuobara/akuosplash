import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";

// DELETE /api/akuosplash/gastos/[id] — eliminar gasto
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  const { id } = await params;
  const gasto = await akuosplashDb.akuoGasto.findUnique({ where: { id } });
  if (!gasto || !tid || gasto.transportistaId !== tid) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  await akuosplashDb.akuoGasto.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
