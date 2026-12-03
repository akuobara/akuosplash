import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";
import { akuoGetCurrentUser } from "@/lib/akuosplash-auth";

// GET /api/akuosplash/configuracion — devuelve la configuración
// (transportista: la suya; chofer: la del transportista al que pertenece)
// En Aljibe cada admin tiene su propia Configuracion. En AkuoSplash, usamos
// los campos del AkuoUsuario + defaults
export async function GET() {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  if (!tid) return NextResponse.json({ configuracion: null });

  // Para el chofer, leer los datos del transportista (nombre, capacidad)
  let nombreDueno = scope.user.nombre;
  let capacidadCamion = (scope.user as any).capacidadVehiculoKg || 5000;
  if (scope.esChofer) {
    try {
      const dueno = await akuosplashDb.akuoUsuario.findUnique({
        where: { id: tid },
        select: { nombre: true, capacidadVehiculoKg: true },
      });
      if (dueno) {
        nombreDueno = dueno.nombre;
        capacidadCamion = (dueno as any).capacidadVehiculoKg || 5000;
      }
    } catch { /* defaults */ }
  }

  return NextResponse.json({
    configuracion: {
      id: tid,
      nombreChofer: scope.user.nombre,
      nombreDueno,
      capacidadCamion,
      modoLiquidacion: "porcentaje",
      porcentajeComisionChofer: 50,
      porcentajeComisionDueno: 50,
      montoPorVueltaUnicoCliente: 0,
      montoPorVueltaMultiple: 0,
      precioEfectivoPorLitro: 50,
      precioTransferenciaPorLitro: 50,
      precioCamionCompleto: 0,
      tipoTributo: "iva",
      porcentajeImpuesto: 19,
      aplicaImpuestoSobre: "ventas",
      choferesPuedenEditarClientes: true,
      choferesPuedenCrearPedidos: true,
      umbralCompletacionVuelta: 0.975,
    },
  });
}

// PATCH /api/akuosplash/configuracion — actualizar configuración
export async function PATCH(req: NextRequest) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") {
    return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  }
  const body = await req.json();
  const data: any = {};
  if (body.nombreChofer !== undefined) data.nombre = body.nombreChofer;
  if (body.capacidadCamion !== undefined) data.capacidadVehiculoKg = Number(body.capacidadCamion);

  if (Object.keys(data).length > 0) {
    await akuosplashDb.akuoUsuario.update({ where: { id: user.id }, data });
  }
  return NextResponse.json({ ok: true });
}
