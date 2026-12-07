import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoVerifyInvitacionChofer, akuoSignToken, akuoSetSessionCookie } from "@/lib/akuosplash-auth";
import { ensureAkuoConfigColumns } from "@/lib/akuosplash-plans";

// Setea transportistaId via raw SQL (columna agregada por auto-migración).
async function setTransportistaId(id: string, transportistaId: string | undefined) {
  if (!transportistaId) return;
  try {
    const { createClient } = await import("@libsql/client");
    const client = createClient({
      url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
      authToken: process.env.DATABASE_AUTH_TOKEN,
    });
    await client.execute({
      sql: "UPDATE AkuoUsuario SET transportistaId = ? WHERE id = ?",
      args: [transportistaId, id],
    });
  } catch (e) {
    console.error("[invitacion-chofer] transportistaId:", e);
  }
}

// POST /api/akuosplash/auth/invitacion-chofer
// Completa el registro de un chofer a partir de un token de invitación.
// Verifica el token, crea (o actualiza) el usuario con rol=chofer, transportistaId (del token),
// aprobado=false (pendiente de aprobación del marketplace — el superadmin verifica la licencia),
// setea password y loguea.
export async function POST(req: NextRequest) {
  const body = await req.json();
  const token = body.token;
  if (!token) return NextResponse.json({ error: "Falta el token de invitación" }, { status: 400 });

  const inv = await akuoVerifyInvitacionChofer(token);
  if (!inv) {
    return NextResponse.json({ error: "Invitación inválida o expirada. Pedile al transportista un nuevo link." }, { status: 400 });
  }

  const nombre = body.nombre?.trim();
  const password = body.password;
  if (!nombre || !password || password.length < 4) {
    return NextResponse.json({ error: "Nombre y contraseña (mín. 4 caracteres) son obligatorios" }, { status: 400 });
  }

  const email = inv.email.toLowerCase();
  await ensureAkuoConfigColumns();

  try {
    const existente = await akuosplashDb.akuoUsuario.findUnique({ where: { email } });
    const passwordHash = await bcrypt.hash(password, 10);

    if (existente) {
      // Ya existía (ej. era cliente) — actualizar a chofer con la nueva contraseña.
      await akuosplashDb.akuoUsuario.update({
        where: { id: existente.id },
        data: { passwordHash, rol: "chofer", activo: true, aprobado: false, nombre },
      });
      await setTransportistaId(existente.id, inv.transportistaId);
      const sessionToken = await akuoSignToken({ userId: existente.id, rol: "chofer", nombre });
      await akuoSetSessionCookie(sessionToken);
      return NextResponse.json({ ok: true, user: { id: existente.id, email, nombre, rol: "chofer" } });
    }

    const nuevo = await akuosplashDb.akuoUsuario.create({
      data: {
        email,
        nombre,
        telefono: body.telefono?.trim() || null,
        passwordHash,
        rol: "chofer",
        aprobado: false,
        activo: true,
        // Llegó por un link enviado a su correo → email demostrado
        emailVerificado: true,
        plan: "free",
        vehiculosPermitidos: 1,
      },
    });
    await setTransportistaId(nuevo.id, inv.transportistaId);
    const sessionToken = await akuoSignToken({ userId: nuevo.id, rol: nuevo.rol, nombre: nuevo.nombre });
    await akuoSetSessionCookie(sessionToken);
    return NextResponse.json({ ok: true, user: { id: nuevo.id, email: nuevo.email, nombre: nuevo.nombre, rol: nuevo.rol } }, { status: 201 });
  } catch (e) {
    console.error("[invitacion-chofer] error:", e);
    return NextResponse.json({ error: "No se pudo completar el registro" }, { status: 500 });
  }
}
