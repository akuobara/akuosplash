import { NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser, akuoNotificar } from "@/lib/akuosplash-auth";
import { getPlanConfigs, PLAN_ORDER, puedeUsarTrial } from "@/lib/akuosplash-plans";

// GET /api/akuosplash/subscription/info
// Devuelve el estado de subscripción del usuario logueado (transportista) + configs de los 3 planes.
export async function GET() {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") {
    return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  }

  // Recargar usuario para tener campos de transbank + mpSub*
  const u = await akuosplashDb.akuoUsuario.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      plan: true,
      planActivoDesde: true,
      planActivoHasta: true,
      transbankBuyOrder: true,
      transbankStatus: true,
      transbankAmount: true,
      transbankPlanSolicitado: true,
      transbankCiclo: true,
      transbankIniciadoEn: true,
      transbankAutorizadoEn: true,
      transbankAuthorizationCode: true,
      // Oneclick
      tbkUsername: true,
      tbkUser: true,
      tbkCardType: true,
      tbkCardLast4: true,
      tbkInscriptionStatus: true,
      tbkSubscriptionActive: true,
      tbkLastCobroBuyOrder: true,
      tbkLastCobroEn: true,
      tbkLastCobroAuthCode: true,
      mpSubPreapprovalId: true,
      mpSubPlanSolicitado: true,
      mpSubCiclo: true,
      mpSubStatus: true,
      mpSubIniciadoEn: true,
      mpSubAutorizadoEn: true,
      mpSubAmount: true,
    },
  });

  if (!u) return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });

  // ¿Puede tomar el mes de prueba gratis? (una sola vez, solo si nunca pagó)
  const trialDisponible = await puedeUsarTrial(user.id);

  // Trial activo: plan activo pagado vía la validación de tarjeta
  const esTrial = u.transbankStatus === "TRIAL" && !!u.planActivoHasta && u.planActivoHasta > new Date();

  // Regalo de lanzamiento: plan pagado activo que NO pagó nada ni inscribió tarjeta
  // (PRO gratis hasta fin de mes al registrarse, sin datos de pago)
  const esRegalo =
    !esTrial &&
    !!u.plan && u.plan !== "gratis" && u.plan !== "free" &&
    !!u.planActivoHasta && u.planActivoHasta > new Date() &&
    !u.transbankAuthorizationCode &&
    !u.mpSubPreapprovalId &&
    !u.tbkSubscriptionActive;

  // Recordar que la prueba termina pronto (una sola vez, faltando 5 días)
  if (esTrial && u.planActivoHasta) {
    const diasRestantes = Math.ceil((u.planActivoHasta.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (diasRestantes > 0 && diasRestantes <= 5) {
      const previa = await akuosplashDb.akuoNotificacion.findFirst({
        where: { usuarioId: u.id, tipo: "trial_fin" },
      }).catch(() => null);
      if (!previa) {
        await akuoNotificar(
          u.id,
          "trial_fin",
          "⏳ Tu prueba gratis termina pronto",
          `Tu mes de prueba del plan ${u.plan} termina en ${diasRestantes} día${diasRestantes === 1 ? "" : "s"} (el ${u.planActivoHasta.toLocaleDateString("es-CL")}). Renová ahora para no perder los beneficios.`,
          "/akuosplash/transportista?tab=subscripcion"
        ).catch(() => {});
      }
    }
  }


  // Todos los planes disponibles (para que el transportista pueda ver y elegir)
  const configs = await getPlanConfigs();

  // Construir orden dinámico: PLAN_ORDER + planes custom de la DB
  const ordenDinamico: string[] = [...PLAN_ORDER];
  try {
    const { createClient } = await import("@libsql/client");
    const client = createClient({
      url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
      authToken: process.env.DATABASE_AUTH_TOKEN,
    });
    const r = await client.execute("SELECT id FROM AkuoPlanConfig WHERE activo = 1 AND id NOT IN ('gratis','premium','pro') ORDER BY orden ASC");
    for (const row of r.rows) {
      const id = (row as any).id;
      if (!ordenDinamico.includes(id)) ordenDinamico.push(id);
    }
  } catch {}

  return NextResponse.json({
    subscripcion: {
      plan: u.plan,
      planActivoDesde: u.planActivoDesde,
      planActivoHasta: u.planActivoHasta,
      // Mes de prueba gratis
      trialDisponible,
      esTrial,
      esRegalo,
      transbankBuyOrder: u.transbankBuyOrder,
      transbankStatus: u.transbankStatus,
      transbankAmount: u.transbankAmount,
      transbankPlanSolicitado: u.transbankPlanSolicitado,
      transbankCiclo: u.transbankCiclo,
      transbankIniciadoEn: u.transbankIniciadoEn,
      transbankAutorizadoEn: u.transbankAutorizadoEn,
      transbankAuthorizationCode: u.transbankAuthorizationCode,
      // Oneclick
      tbkUsername: u.tbkUsername,
      tbkUser: u.tbkUser,
      tbkCardType: u.tbkCardType,
      tbkCardLast4: u.tbkCardLast4,
      tbkInscriptionStatus: u.tbkInscriptionStatus,
      tbkSubscriptionActive: u.tbkSubscriptionActive,
      tbkLastCobroBuyOrder: u.tbkLastCobroBuyOrder,
      tbkLastCobroEn: u.tbkLastCobroEn,
      tbkLastCobroAuthCode: u.tbkLastCobroAuthCode,
      mpSubPreapprovalId: u.mpSubPreapprovalId,
      mpSubPlanSolicitado: u.mpSubPlanSolicitado,
      mpSubCiclo: u.mpSubCiclo,
      mpSubStatus: u.mpSubStatus,
      mpSubIniciadoEn: u.mpSubIniciadoEn,
      mpSubAutorizadoEn: u.mpSubAutorizadoEn,
      mpSubAmount: u.mpSubAmount,
    },
    planes: configs,
    orden: ordenDinamico,
  });
}
