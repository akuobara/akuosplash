import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

// Rutas de escritura que una sesión demo SÍ puede ejecutar (login/switch/logout/me).
const DEMO_WRITE_ALLOWLIST = new Set<string>([
  "/api/akuosplash/auth/demo-entrar",
  "/api/akuosplash/auth/logout",
  "/api/akuosplash/auth/login",
  "/api/akuosplash/auth/me",
]);

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export async function middleware(req: NextRequest) {
  // Antes: akuosplash.cl/ redirigía a /akuosplash (portal), dejando la app principal
  // (AljibeApp, con los pedidos recurrentes) inaccesible desde el dominio propio.
  // Ahora / sirve AljibeApp y el portal AkuoSplash vive en /akuosplash.
  const authHeader = req.headers.get("authorization");
  const existingCookie = req.cookies.get("aljibe-session")?.value;
  const existingAkuoCookie = req.cookies.get("akuosplash_session")?.value;

  if (authHeader?.startsWith("Bearer ") && !existingCookie && !existingAkuoCookie) {
    const token = authHeader.slice(7);
    const requestHeaders = new Headers(req.headers);
    // Copiar a ambas cookies — aljibe-session (AljibeApp) y akuosplash_session (AkuoSplash)
    requestHeaders.set("cookie", `aljibe-session=${token}; akuosplash_session=${token}`);
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  // === Guard read-only para sesiones demo ===
  // Toda sesión con esDemo:true solo puede leer. Los POST/PUT/PATCH/DELETE sobre
  // /api/akuosplash/* (salvo la allowlist de auth) se rechazan con 403.
  const path = req.nextUrl.pathname;
  const method = req.method;
  if (
    MUTATING.has(method) &&
    path.startsWith("/api/akuosplash/") &&
    !DEMO_WRITE_ALLOWLIST.has(path)
  ) {
    const token = req.cookies.get("akuosplash_session")?.value;
    if (token) {
      try {
        const secret = new TextEncoder().encode(
          process.env.AKUOSPLASH_JWT_SECRET || "akuosplash-secret-dev-cambiar-en-produccion-1234567890"
        );
        const { payload } = await jwtVerify(token, secret);
        if (payload.esDemo === true) {
          return NextResponse.json(
            { ok: false, error: "Modo demo (solo lectura): no se pueden guardar cambios. Los datos son ficticios y de exhibición." },
            { status: 403 }
          );
        }
      } catch {
        // token inválido/expirado → que la ruta lo rechace con su propio 401
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*", "/"],
};
