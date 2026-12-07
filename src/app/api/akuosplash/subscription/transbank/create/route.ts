import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser } from "@/lib/akuosplash-auth";
import { createTransaction, generateBuyOrder } from "@/lib/akuosplash-transbank";
import { TRIAL_MONTO_VALIDACION_CLP, puedeUsarTrial } from "@/lib/akuosplash-plans";

// POST /api/akuosplash/subscription/transbank/create
// Inicia una transacción Webpay para el pago de una subscripción.
// Body: { plan: "premium" | "pro", ciclo: "mensual" | "anual" | "semanal" | "diario" }
// Devuelve: { token, url, buyOrder, amount, trial }
export async function POST(req: NextRequest) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") {
    return NextResponse.json({ error: "Solo transportistas pueden subscribirse" }, { status: 403 });
  }

  const body = await req.json();
  const plan = body.plan || "premium";
  const ciclo = body.ciclo || "mensual";
  if (plan !== "premium" && plan !== "pro") {
    return NextResponse.json({ error: "Plan inválido (debe ser premium o pro)" }, { status: 400 });
  }

  // Precio desde planConfigsJson (fuente real de precios de la app, igual que MP)
  const config = await akuosplashDb.akuoConfig.findFirst();
  if (!config) return NextResponse.json({ error: "Config no encontrada" }, { status: 500 });

  let precio: number;
  try {
    const configs = JSON.parse(config.planConfigsJson || "{}");
    const cfg = configs[plan];
    if (!cfg) throw new Error(`plan ${plan} no está en planConfigsJson`);
    precio = ciclo === "anual" ? cfg.precioAnual
      : ciclo === "semanal" ? cfg.precioSemanal
      : ciclo === "diario" ? cfg.precioDiario
      : cfg.precioMensual;
    if (!precio || precio <= 0) throw new Error(`precio ${ciclo} no configurado para ${plan}`);
  } catch (e: any) {
    return NextResponse.json({ error: `Precio no disponible para ${plan}/${ciclo}: ${e.message}` }, { status: 400 });
  }

  // Mes de prueba gratis: primera contratación (ciclo mensual, nunca pagó ni usó trial).
  // Se cobra solo el cargo de validación de tarjeta, que se reembolsa al confirmar.
  const trialAplica = ciclo === "mensual" && (await puedeUsarTrial(user.id));
  const amount = trialAplica ? TRIAL_MONTO_VALIDACION_CLP : precio;

  const buyOrder = generateBuyOrder(user.id);
  const sessionId = user.id;

  // URL de retorno: dominio real de la app (el env apunta a dominios viejos)
  const returnUrl = `https://akuosplash.cl/api/akuosplash/subscription/transbank/return`;

  try {
    const result = await createTransaction({
      buyOrder,
      sessionId,
      amount,
      returnUrl,
    });

    // Guardar la transacción pendiente en la DB para tracking
    await akuosplashDb.akuoUsuario.update({
      where: { id: user.id },
      data: {
        transbankBuyOrder: buyOrder,
        transbankTokenWs: result.token,
        transbankStatus: trialAplica ? "INITIALIZED_TRIAL" : "INITIALIZED",
        transbankAmount: amount,
        transbankPlanSolicitado: plan,
        transbankCiclo: ciclo,
        transbankIniciadoEn: new Date(),
      },
    });

    // Log a TransbankTxLog (no pisa transacciones anteriores — para certificación Transbank)
    const nowIso = new Date().toISOString();
    await akuosplashDb.$executeRawUnsafe(
      `INSERT OR REPLACE INTO TransbankTxLog (id, userId, buyOrder, tokenWs, amount, plan, ciclo, status, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'INITIALIZED', ?, ?)`,
      buyOrder, user.id, buyOrder, result.token, amount, plan, ciclo, nowIso, nowIso
    ).catch((e) => console.error("[transbank log insert]", e));

    return NextResponse.json({
      token: result.token,
      url: result.url,
      buyOrder,
      amount,
      trial: trialAplica,
    });
  } catch (e: any) {
    console.error("[transbank create]", e);
    return NextResponse.json({ error: e.message || "No se pudo iniciar la transacción" }, { status: 500 });
  }
}
