import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoSignToken, akuoSetSessionCookie, akuoNotificar } from "@/lib/akuosplash-auth";
import { ensureAkuoConfigColumns, datosPlanRegaloAlta } from "@/lib/akuosplash-plans";
import { enviarEmailBienvenida, iniciarVerificacionEmail } from "@/lib/akuosplash-email";
import { db } from "@/lib/db";
import { signToken, setSessionCookie } from "@/lib/auth";
export async function GET(req: NextRequest) {
  // Asegurar que las columnas nuevas existan antes de cualquier query
  await ensureAkuoConfigColumns();
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get("code");
  const error = searchParams.get("error");
  const redirectTo = (path: string) => NextResponse.redirect(`https://akuosplash.cl${path}`);
  if (error) return redirectTo(`/akuosplash?oauth_error=${error}`);
  if (!code) return redirectTo("/akuosplash?oauth_error=no_code");
  const clientId = process.env.AKUO_GOOGLE_CLIENT_ID!;
  const clientSecret = process.env.AKUO_GOOGLE_CLIENT_SECRET!;
  // Usar APP_URL si está configurada (siempre usa la URL pública, no la interna de Render)
  const appUrl = process.env.APP_URL || process.env.NEXTAUTH_URL;
  const redirectUri = appUrl
    ? `${appUrl.replace(/\/$/, "")}/api/akuosplash/auth/google/callback`
    : `https://akuosplash.cl/api/akuosplash/auth/google/callback`;
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }) });
    if (!tokenRes.ok) { console.error("Google token failed:", await tokenRes.text()); return redirectTo("/akuosplash?oauth_error=token_exchange"); }
    const tokenData = await tokenRes.json();
    const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
    if (!userRes.ok) return redirectTo("/akuosplash?oauth_error=userinfo");
    const g = await userRes.json();

    // Leer el rol deseado del state (ej: "akuosplash-google-transportista")
    const stateParam = searchParams.get("state") || "akuosplash-google";
    const rolDeseado = stateParam.replace("akuosplash-google-", "");
    const quiereSerTransportista = rolDeseado === "transportista";

    // ===== Login de la app Aljibe (app de camiones, akuosplash.cl) =====
    // state "akuosplash-google-aljibe": entra a Aljibe con la misma cuenta de Google
    // del dominio. Busca el usuario por email; NO crea cuentas nuevas.
    if (rolDeseado === "aljibe") {
      const emailAljibe = String(g.email || "").toLowerCase().trim();
      if (!emailAljibe) return redirectTo("/?auth_error=google_email");
      const user = await db.usuario.findUnique({ where: { email: emailAljibe } }).catch(() => null);
      if (!user) {
        // No hay cuenta Aljibe con ese correo: volver al login con mensaje claro.
        return redirectTo("/?auth_error=no_existe");
      }
      if (!user.activo) {
        return redirectTo("/?auth_error=inactiva");
      }
      const sessionUser = {
        userId: user.id,
        email: user.email,
        nombre: user.nombre,
        role: user.role as "dueno" | "chofer",
        duenoId: user.duenoId,
      };
      const token = await signToken(sessionUser);
      const isHttps = req.headers.get("x-forwarded-proto") === "https";
      await setSessionCookie(token, isHttps);
      return redirectTo("/");
    }

    // Usar select con solo campos existentes para evitar errores de columnas nuevas
    const selectFields = {
      id: true, email: true, nombre: true, telefono: true, rol: true,
      activo: true, aprobado: true, banned: true, banRazon: true,
      googleId: true, avatarUrl: true, plan: true,
      rut: true, direccion: true, comuna: true, lat: true, lng: true,
      zonaId: true,
    };

    let usuario = await akuosplashDb.akuoUsuario.findFirst({
      where: { OR: [{ googleId: g.id }, { email: g.email.toLowerCase() }] },
      select: selectFields,
    }).catch(() => null);

    let isNewClient = false;

    if (!usuario) {
      // Crear usuario nuevo
      const sa = await akuosplashDb.akuoUsuario.findFirst({ where: { rol: "superadmin" } });
      // Si no hay superadmin, el primero es superadmin
      // Si hay superadmin, usar el rol deseado (cliente o transportista)
      const rol: string = sa ? (quiereSerTransportista ? "transportista" : "cliente") : "superadmin";
      // Regalo de lanzamiento: transportistas nuevos arrancan en PRO gratis hasta fin de mes
      const regalo = rol === "transportista" ? await datosPlanRegaloAlta() : null;
      usuario = await akuosplashDb.akuoUsuario.create({
        data: {
          email: g.email.toLowerCase(), nombre: g.name || "Usuario Google",
          avatarUrl: g.picture || null, googleId: g.id, rol,
          aprobado: true,
          // Google ya demostró el correo: no requiere verificación por email
          emailVerificado: true,
          plan: regalo ? regalo.plan : "free",
          planActivoDesde: regalo?.planActivoDesde || null,
          planActivoHasta: regalo?.planActivoHasta || null,
          suscripcionActiva: !!regalo,
          vehiculosPermitidos: rol === "superadmin" ? 999 : (regalo?.vehiculosPermitidos ?? 1),
        },
        select: selectFields,
      });
      isNewClient = true;
      await akuoNotificar(
        usuario.id,
        "bienvenida",
        "¡Bienvenido a AkuoSplash!",
        regalo
          ? `Hola ${usuario.nombre}, te registraste con Google. 🎁 Tenés el plan PRO de regalo hasta el ${regalo.planActivoHasta.toLocaleDateString("es-CL")} — sin cargos y sin datos de pago.`
          : `Hola ${usuario.nombre}, te registraste con Google.`,
        "/akuosplash"
      );
      // Email de bienvenida con la info del regalo (correo ya verificado por Google)
      await enviarEmailBienvenida({
        email: usuario.email,
        nombre: usuario.nombre,
        rol,
        planRegalo: regalo ? { plan: regalo.plan, hasta: regalo.planActivoHasta } : null,
        linkVerificacion: null,
      }).catch(() => {});
    } else if (quiereSerTransportista && usuario.rol === "cliente") {
      // El usuario ya existe como cliente pero quiere ser transportista — upgrade.
      // Se le aplica el regalo de lanzamiento solo si no tenía ya un plan pagado.
      const planActual = (usuario as any).plan;
      const regalo = !planActual || planActual === "free" || planActual === "gratis" ? await datosPlanRegaloAlta() : null;
      usuario = await akuosplashDb.akuoUsuario.update({
        where: { id: usuario.id },
        data: {
          rol: "transportista",
          googleId: g.id,
          avatarUrl: g.picture || usuario.avatarUrl,
          // Logueó con Google → correo demostrado
          emailVerificado: true,
          ...(regalo ? {
            plan: regalo.plan,
            planActivoDesde: regalo.planActivoDesde,
            planActivoHasta: regalo.planActivoHasta,
            suscripcionActiva: true,
            vehiculosPermitidos: regalo.vehiculosPermitidos,
          } : {}),
        },
        select: selectFields,
      }).catch(() => usuario);
      isNewClient = true; // Tratar como nuevo para que complete perfil de transportista
      // Email con la info del regalo (correo ya verificado por Google)
      if (regalo && usuario) {
        await enviarEmailBienvenida({
          email: usuario.email,
          nombre: usuario.nombre,
          rol: "transportista",
          planRegalo: { plan: regalo.plan, hasta: regalo.planActivoHasta },
          linkVerificacion: null,
        }).catch(() => {});
      }
    } else if (!usuario.googleId) {
      // Vincular Google a cuenta existente
      usuario = await akuosplashDb.akuoUsuario.update({
        where: { id: usuario.id },
        data: { googleId: g.id, avatarUrl: g.picture || usuario.avatarUrl, emailVerificado: true },
        select: selectFields,
      }).catch(() => usuario);
    }

    // Distinguir desactivada de bloqueada (antes se mostraba "bloqueada" para ambas)
    if (!usuario) return redirectTo("/akuosplash?oauth_error=not_found");
    if (usuario.banned) return redirectTo("/akuosplash?oauth_error=banned");
    if (!usuario.activo) return redirectTo("/akuosplash?oauth_error=inactive");

    await akuosplashDb.akuoUsuario.update({ where: { id: usuario.id }, data: { ultimoLoginEn: new Date() } }).catch(() => {});
    const token = await akuoSignToken({ userId: usuario.id, rol: usuario.rol, nombre: usuario.nombre });
    await akuoSetSessionCookie(token);

    // Si es cliente nuevo (sin RUT ni zona), mandar al perfil para completar
    if (isNewClient && usuario.rol === "cliente" && (!usuario.rut || !usuario.zonaId)) {
      return redirectTo("/akuosplash/cliente?incompleto=1");
    }

    const path = usuario.rol === "transportista" ? "/akuosplash/transportista" : usuario.rol === "superadmin" ? "/akuosplash/superadmin" : "/akuosplash/cliente";
    return redirectTo(path);
  } catch (e: any) {
    console.error("Google OAuth error:", e?.message || String(e));
    console.error("Stack:", e?.stack);
    // Redirigir con mensaje más específico
    const errMsg = encodeURIComponent(e?.message || "exception");
    return redirectTo(`/akuosplash?oauth_error=${errMsg}`);
  }
}
