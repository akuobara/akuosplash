import { NextRequest, NextResponse } from "next/server";
import { akuoGetSession, akuoSignToken, akuoSetSessionCookie } from "@/lib/akuosplash-auth";
import { createClient } from "@libsql/client";

// Credenciales demo para inversores (read-only, datos ficticios).
// Una sola contraseña da acceso al selector de rol; luego se cambia de rol sin re-ingresarla.
// La contraseña vive SOLO en la env var AKUOSPLASH_DEMO_PASSWORD (no está en el código).
const DEMO_PASSWORD = process.env.AKUOSPLASH_DEMO_PASSWORD || "";

const DEMO_USERS: Record<string, { email: string; redirect: string }> = {
  transportista: { email: "demo@akuosplash.cl", redirect: "/akuosplash/transportista" },
  chofer: { email: "demo.chofer@akuosplash.cl", redirect: "/akuosplash/chofer" },
  cliente: { email: "demo.cliente@akuosplash.cl", redirect: "/akuosplash/cliente/pedir" },
};

function getDirectClient() {
  const url = process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "";
  const isTurso = url.startsWith("libsql://");
  const authToken = isTurso ? process.env.DATABASE_AUTH_TOKEN : undefined;
  return createClient({ url, authToken });
}

// POST { rol: "transportista"|"chofer"|"cliente", password?: string }
// - Si la sesión actual ya es demo (esDemo) → cambia de rol sin contraseña.
// - Si no → valida la contraseña demo y emite sesión para el usuario del rol elegido.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rol = String(body.rol || "").toLowerCase();
    const config = DEMO_USERS[rol];
    if (!config) {
      return NextResponse.json({ ok: false, error: "Rol inválido. Usá transportista, chofer o cliente." }, { status: 400 });
    }

    const session = await akuoGetSession();
    const yaDemo = !!session?.esDemo;

    if (!yaDemo) {
      if (!DEMO_PASSWORD) {
        return NextResponse.json({ ok: false, error: "Acceso demo no configurado en el servidor." }, { status: 503 });
      }
      const password = String(body.password || "");
      if (password !== DEMO_PASSWORD) {
        return NextResponse.json({ ok: false, error: "Contraseña demo incorrecta." }, { status: 401 });
      }
    }

    // Buscar el usuario demo por email (id + nombre reales desde la DB).
    const client = getDirectClient();
    const r = await client.execute({
      sql: "SELECT id, nombre, rol, activo, banned FROM AkuoUsuario WHERE email = ? LIMIT 1",
      args: [config.email],
    });
    const u = r.rows[0] as any;
    if (!u || !u.activo || u.banned) {
      return NextResponse.json({ ok: false, error: "Cuenta demo no disponible. Contactá al equipo de AkuoSplash." }, { status: 404 });
    }

    const token = await akuoSignToken({ userId: u.id, rol, nombre: u.nombre, esDemo: true });
    await akuoSetSessionCookie(token);

    return NextResponse.json({ ok: true, rol, redirect: config.redirect, esDemo: true });
  } catch (e) {
    console.error("[demo-entrar] error:", e);
    return NextResponse.json({ ok: false, error: "Error al iniciar sesión demo." }, { status: 500 });
  }
}
