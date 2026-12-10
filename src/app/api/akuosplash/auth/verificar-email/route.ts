// GET /api/akuosplash/auth/verificar-email?token=...
// Link del email de bienvenida: marca el correo como verificado y redirige al landing.
import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { ensureAkuoConfigColumns } from "@/lib/akuosplash-plans";

export async function GET(req: NextRequest) {
  await ensureAkuoConfigColumns();
  const token = new URL(req.url).searchParams.get("token");
  const redirectTo = (path: string) => {
    const appUrl = (process.env.APP_URL || process.env.NEXTAUTH_URL || "https://akuosplash.cl").replace(/\/$/, "");
    return NextResponse.redirect(`${appUrl}${path}`);
  };
  if (!token) return redirectTo("/akuosplash?verificado=invalido");

  const usuario = await akuosplashDb.akuoUsuario.findFirst({
    where: { emailVerificacionToken: token },
    select: { id: true, emailVerificacionExpira: true, emailVerificado: true },
  }).catch(() => null);

  if (!usuario) return redirectTo("/akuosplash?verificado=invalido");
  if (usuario.emailVerificado) return redirectTo("/akuosplash?verificado=1");

  const expira = usuario.emailVerificacionExpira;
  if (expira && new Date(expira).getTime() < Date.now()) {
    // Expiró: el usuario puede pedir uno nuevo desde el banner de la app
    return redirectTo("/akuosplash?verificado=expirado");
  }

  await akuosplashDb.akuoUsuario.update({
    where: { id: usuario.id },
    data: { emailVerificado: true, emailVerificacionToken: null, emailVerificacionExpira: null },
  }).catch(() => {});

  return redirectTo("/akuosplash?verificado=1");
}
