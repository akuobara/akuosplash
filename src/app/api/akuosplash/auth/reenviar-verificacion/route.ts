// POST /api/akuosplash/auth/reenviar-verificacion
// Reenvía el email de verificación al usuario logueado (banner "Verificá tu correo").
import { NextResponse } from "next/server";
import { akuoGetCurrentUser } from "@/lib/akuosplash-auth";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { iniciarVerificacionEmail } from "@/lib/akuosplash-email";
import { getPlanActivo } from "@/lib/akuosplash-plans";

export async function POST() {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const u = user as any;

  if (u.emailVerificado) {
    return NextResponse.json({ ok: true, yaVerificado: true });
  }

  // Throttle simple: si el token actual se generó hace menos de 1 hora, pedir que espere
  const expira = u.emailVerificacionExpira ? new Date(u.emailVerificacionExpira).getTime() : null;
  if (expira && expira > Date.now() + 47 * 60 * 60 * 1000) {
    return NextResponse.json(
      { error: "Ya te enviamos el email hace poco. Esperá unos minutos y revisá tu correo (incluida la carpeta de spam)." },
      { status: 429 }
    );
  }

  // Incluir la info del plan activo (regalo PRO) para que el email reenviado sea igual al de bienvenida
  let planRegalo: { plan: string; hasta: Date } | null = null;
  try {
    const planInfo = await getPlanActivo(user.id);
    if (planInfo.estaActivo && planInfo.planId !== "gratis" && planInfo.planActivoHasta) {
      planRegalo = { plan: planInfo.planId, hasta: new Date(planInfo.planActivoHasta) };
    }
  } catch {}

  const enviado = await iniciarVerificacionEmail({
    userId: user.id,
    email: user.email,
    nombre: user.nombre,
    rol: user.rol,
    planRegalo,
  });

  if (!enviado) {
    return NextResponse.json(
      { error: "No pudimos enviar el email ahora mismo. Intentá de nuevo más tarde." },
      { status: 503 }
    );
  }
  return NextResponse.json({ ok: true, enviado: true });
}
