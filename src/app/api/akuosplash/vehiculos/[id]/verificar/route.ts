import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser, akuoNotificar } from "@/lib/akuosplash-auth";

// POST /api/akuosplash/vehiculos/[id]/verificar — superadmin verifica documentos del vehículo
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "superadmin") return NextResponse.json({ error: "Solo superadmin" }, { status: 403 });

  const { id } = await params;
  const veh = await akuosplashDb.akuoVehiculo.findUnique({ where: { id } });
  if (!veh) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Requisitos para aprobar el vehículo en el marketplace: 4 fotos + documentos.
  const fotosFaltantes: string[] = [];
  if (!veh.fotoFrenteUrl) fotosFaltantes.push("frente");
  if (!veh.fotoAtrasUrl) fotosFaltantes.push("atrás");
  if (!veh.fotoDerechaUrl) fotosFaltantes.push("derecha");
  if (!veh.fotoIzquierdaUrl) fotosFaltantes.push("izquierda");
  if (fotosFaltantes.length > 0) {
    return NextResponse.json({
      error: `No se puede aprobar: faltan fotos del vehículo (${fotosFaltantes.join(", ")}). El transportista debe subirlas desde la ficha del camión.`,
    }, { status: 400 });
  }
  const docsFaltantes: string[] = [];
  if (!veh.permisoCircUrl) docsFaltantes.push("permiso de circulación");
  if (!veh.revisionTecUrl) docsFaltantes.push("revisión técnica");
  if (!veh.seguroUrl) docsFaltantes.push("seguro");
  if (docsFaltantes.length > 0) {
    return NextResponse.json({
      error: `No se puede aprobar: faltan documentos (${docsFaltantes.join(", ")}).`,
    }, { status: 400 });
  }

  const actualizado = await akuosplashDb.akuoVehiculo.update({
    where: { id },
    data: {
      documentosVerificados: true,
      verificadoEn: new Date(),
      verificadoPor: user.id,
    },
  });

  await akuoNotificar(
    veh.transportistaId,
    "vehiculo_verificado",
    "Vehículo verificado",
    `Tu vehículo patente ${veh.patente} fue verificado y aprobado.`,
    "/akuosplash/transportista",
  );

  return NextResponse.json({ ok: true });
}
