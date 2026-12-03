import { NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser } from "@/lib/akuosplash-auth";

// GET /api/akuosplash/superadmin/vehiculos — lista TODOS los vehículos (superadmin)
// con fotos, documentos y estado de marketplace (pendiente / aprobado / bloqueado).
export async function GET() {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "superadmin") return NextResponse.json({ error: "Solo superadmin" }, { status: 403 });

  const vehiculos = await akuosplashDb.akuoVehiculo.findMany({
    orderBy: { creadoEn: "desc" },
    include: {
      transportista: { select: { id: true, nombre: true, email: true, telefono: true } },
    },
  });

  return NextResponse.json({
    vehiculos: vehiculos.map((v) => ({
      id: v.id,
      patente: v.patente,
      marca: v.marca,
      modelo: v.modelo,
      año: v.año,
      capacidad: v.capacidadLitros,
      creadoEn: v.creadoEn,
      transportistaId: v.transportistaId,
      transportista: v.transportista,
      // 4 fotos del vehículo
      fotoFrenteUrl: v.fotoFrenteUrl,
      fotoAtrasUrl: v.fotoAtrasUrl,
      fotoDerechaUrl: v.fotoDerechaUrl,
      fotoIzquierdaUrl: v.fotoIzquierdaUrl,
      // documentos
      permisoCircUrl: v.permisoCircUrl,
      revisionTecUrl: v.revisionTecUrl,
      seguroUrl: v.seguroUrl,
      // estado marketplace: aprobado (verificado) / bloqueado (rechazado, verificadoPor seteado) / pendiente
      documentosVerificados: v.documentosVerificados,
      verificadoEn: v.verificadoEn,
      verificadoPor: v.verificadoPor,
      estadoMarketplace: v.documentosVerificados
        ? "aprobado"
        : v.verificadoPor
          ? "bloqueado"
          : "pendiente",
    })),
  });
}
