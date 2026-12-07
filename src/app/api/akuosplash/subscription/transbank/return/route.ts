import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { commitTransaction, refundTransaction } from "@/lib/akuosplash-transbank";
import { enviarConfirmacionPago, enviarTrialIniciado } from "@/lib/akuosplash-email";
import { akuoNotificar } from "@/lib/akuosplash-auth";
import { fechaFinTrial } from "@/lib/akuosplash-plans";

// GET /api/akuosplash/subscription/transbank/return
// Transbank redirige acá después de que el usuario paga o cancela.
// Query params: token_ws (siempre), TBK_TOKEN (alternativo), TBK_ORDEN_COMPRA, TBK_ID_SESION
// Si NO hay token_ws → el usuario abortó (cerró la ventana).
// Si hay token_ws → hay que hacer commit para confirmar.
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const tokenWs = url.searchParams.get("token_ws") || url.searchParams.get("TBK_TOKEN");

  // IMPORTANTE: url.origin dentro de Render resuelve al hostname INTERNO
  // (srv-xxx-yyy:10000), no al dominio público. Usar el host forwarded (akuosplash.cl)
  // con fallback al dominio de producción.
  const fwdHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const origin = fwdHost && !fwdHost.startsWith("srv-") ? `https://${fwdHost}` : "https://akuosplash.cl";

  if (!tokenWs) {
    // Usuario abortó — marcar la última INITIALIZED como ABORTED en el log (para certificación)
    const tbkSesion = url.searchParams.get("TBK_ID_SESION");
    if (tbkSesion) {
      await akuosplashDb.$executeRawUnsafe(
        `UPDATE TransbankTxLog SET status='ABORTED', updatedAt=?
         WHERE userId=? AND status='INITIALIZED'
         AND createdAt=(SELECT MAX(createdAt) FROM TransbankTxLog WHERE userId=? AND status='INITIALIZED')`,
        new Date().toISOString(), tbkSesion, tbkSesion
      ).catch((e) => console.error("[transbank log abort]", e));
    }
    return NextResponse.redirect(
      new URL("/akuosplash/transportista?tab=subscripcion&transbank=abortado", origin)
    );
  }

  // Buscar el usuario por el token_ws (debería estar guardado en AkuoUsuario.transbankTokenWs)
  const usuario = await akuosplashDb.akuoUsuario.findFirst({
    where: { transbankTokenWs: tokenWs },
  });

  if (!usuario) {
    return NextResponse.redirect(
      new URL("/akuosplash/transportista?tab=subscripcion&transbank=error&msg=token_no_encontrado", origin)
    );
  }

  // Hacer el commit
  try {
    const commit = await commitTransaction(tokenWs);

    // Log: actualizar TransbankTxLog con el resultado del commit (status, auth, response_code, card, etc.)
    await akuosplashDb.$executeRawUnsafe(
      `UPDATE TransbankTxLog SET status=?, authorizationCode=?, responseCode=?, vci=?, cardType=?, cardLast4=?, paymentTypeCode=?, installmentsNumber=?, transactionDate=?, updatedAt=?
       WHERE tokenWs=?`,
      commit.status ?? null,
      commit.authorization_code ?? null,
      commit.response_code ?? null,
      commit.vci ?? null,
      commit.card_detail?.card_type ?? null,
      commit.card_detail?.card_number ?? null,
      commit.payment_type_code ?? null,
      commit.installments_number ?? null,
      commit.transaction_date ?? null,
      new Date().toISOString(),
      tokenWs
    ).catch((e) => console.error("[transbank log update]", e));

    if (commit.status === "AUTHORIZED") {
      // Pago exitoso — activar el plan
      const planSolicitado = usuario.transbankPlanSolicitado || "pro";
      const ciclo = usuario.transbankCiclo || "mensual";
      const ahora = new Date();
      // Mes de prueba gratis: la transacción fue solo el cargo de validación de tarjeta
      const eraTrial = usuario.transbankStatus === "INITIALIZED_TRIAL";

      let hasta: Date;
      if (eraTrial) {
        hasta = fechaFinTrial(ahora); // 30 días gratis
      } else if (ciclo === "anual") {
        hasta = new Date(ahora);
        hasta.setFullYear(hasta.getFullYear() + 1);
      } else {
        hasta = new Date(ahora);
        hasta.setMonth(hasta.getMonth() + 1);
      }

      await akuosplashDb.akuoUsuario.update({
        where: { id: usuario.id },
        data: {
          plan: planSolicitado,
          planActivoDesde: ahora,
          planActivoHasta: hasta,
          // "TRIAL" queda como marca permanente: el mes gratis es una sola vez por usuario
          transbankStatus: eraTrial ? "TRIAL" : "AUTHORIZED",
          transbankAutorizadoEn: ahora,
          transbankAuthorizationCode: commit.authorization_code,
          ...(eraTrial ? { suscripcionActiva: true } : {}),
        },
      });

      if (eraTrial) {
        // Reembolsar el cargo de validación — el mes de prueba es gratis de verdad.
        // Best-effort: si falla queda registrado en el log para revisión manual.
        try {
          await refundTransaction(tokenWs, commit.amount);
          console.log(`[trial] cargo de validación ${commit.amount} CLP reembolsado (orden ${commit.buy_order})`);
        } catch (e: any) {
          console.error(`[trial] NO se pudo reembolsar la validación (orden ${commit.buy_order}):`, e?.message);
        }

        // Notificación in-app
        await akuoNotificar(
          usuario.id,
          "trial_iniciado",
          "🎁 Tu mes de prueba gratis comenzó",
          `Disfrutás del plan ${planSolicitado.toUpperCase()} GRATIS hasta el ${hasta.toLocaleDateString("es-CL")}. Al terminar, renová para seguir con todos los beneficios.`,
          "/akuosplash/transportista?tab=subscripcion"
        ).catch(() => {});
      }

      // Email de confirmación. No bloquea el redirect si falla.
      if (eraTrial) {
        await enviarTrialIniciado({
          email: usuario.email,
          nombre: usuario.nombre,
          plan: planSolicitado,
          hasta,
          buyOrder: commit.buy_order,
        }).catch((e) => console.error("[email trial]", e));
      } else {
        await enviarConfirmacionPago({
          email: usuario.email,
          nombre: usuario.nombre,
          plan: planSolicitado,
          ciclo,
          monto: commit.amount,
          hasta,
          authorizationCode: commit.authorization_code,
          buyOrder: commit.buy_order,
          cardType: commit.card_detail?.card_type,
          cardLast4: commit.card_detail?.card_number,
          paymentTypeCode: commit.payment_type_code,
          installments: commit.installments_number,
          transactionDate: commit.transaction_date,
        }).catch((e) => console.error("[email confirmación pago]", e));
      }

      return NextResponse.redirect(
        new URL(`/akuosplash/transportista?tab=subscripcion&transbank=ok&plan=${planSolicitado}${eraTrial ? "&trial=1" : ""}`, origin)
      );
    } else {
      // Falló
      await akuosplashDb.akuoUsuario.update({
        where: { id: usuario.id },
        data: {
          transbankStatus: commit.status || "FAILED",
        },
      });
      return NextResponse.redirect(
        new URL(`/akuosplash/transportista?tab=subscripcion&transbank=fallido&status=${commit.status}&rc=${commit.response_code ?? ""}`, origin)
      );
    }
  } catch (e: any) {
    console.error("[transbank return]", e);
    await akuosplashDb.akuoUsuario.update({
      where: { id: usuario.id },
      data: { transbankStatus: "ERROR" },
    }).catch(() => {});
    return NextResponse.redirect(
      new URL(`/akuosplash/transportista?tab=subscripcion&transbank=error&msg=${encodeURIComponent(e.message || "")}`, origin)
    );
  }
}
