import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser, akuoNotificar, akuoSignInvitacionChofer } from "@/lib/akuosplash-auth";
import { enviarInvitacionChofer } from "@/lib/akuosplash-email";
import bcrypt from "bcryptjs";

// GET /api/akuosplash/usuarios — equipo del transportista: el dueño + los choferes.
// Los choferes (rol=chofer) se listan para poder asignarlos a camiones desde la pestaña Camiones.
// El dueño aparece primero con role "dueno".
export async function GET() {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") {
    return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  }

  const { createClient } = await import("@libsql/client");
  const client = createClient({
    url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });

  try {
    // Dueño + todos los choferes (rol=chofer), dueño primero.
    const r = await client.execute({
      sql: `SELECT id, email, nombre, telefono, rol, activo, creadoEn, licenciaConducirUrl
            FROM AkuoUsuario
            WHERE id = ? OR (rol = 'chofer' AND activo = 1)
            ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, nombre`,
      args: [user.id, user.id],
    });
    const usuarios = r.rows.map((row: any) => ({
      id: row.id,
      email: row.email,
      nombre: row.nombre,
      telefono: row.telefono,
      role: row.id === user.id ? "dueno" : "chofer",
      activo: !!Number(row.activo),
      creadoEn: row.creadoEn,
      licenciaFotoUrl: row.licenciaConducirUrl ?? null,
      transportistaId: null,
    }));
    return NextResponse.json({ usuarios });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Error" }, { status: 500 });
  }
}

// POST /api/akuosplash/usuarios — agregar un chofer al equipo.
//  - Si el email ya existe: lo vincula como chofer (rol=chofer, activo). NO falla por email duplicado.
//  - Si no existe y llega password: crea el chofer con esa contraseña.
//  - Si no existe y sin password: envía un email con un link para que el chofer se registre solo.
export async function POST(req: NextRequest) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") {
    return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  }
  const body = await req.json();
  if (!body.email?.trim()) {
    return NextResponse.json({ error: "Email obligatorio" }, { status: 400 });
  }
  const email = body.email.trim().toLowerCase();
  const nombre = body.nombre?.trim() || null;

  // Caso 1: ¿ya existe el usuario? → vincular como chofer (no fallar por email duplicado).
  const existente = await akuosplashDb.akuoUsuario.findUnique({ where: { email } });
  if (existente) {
    await akuosplashDb.akuoUsuario.update({
      where: { id: existente.id },
      data: {
        rol: "chofer",
        activo: true,
        ...(nombre ? { nombre } : {}),
        ...(body.telefono ? { telefono: body.telefono } : {}),
      },
    });
    await akuoNotificar(
      existente.id,
      "chofer_vinculado",
      "Fuiste agregado como chofer",
      `${user.nombre} te agregó como chofer. Iniciá sesión para empezar a conducir.`,
      "/akuosplash/transportista",
    );
    return NextResponse.json({
      ok: true,
      modo: "vinculado",
      usuario: { id: existente.id, nombre: nombre || existente.nombre, email: existente.email },
    });
  }

  // Caso 2: no existe + password → crear chofer directamente.
  if (body.password && String(body.password).length >= 4) {
    const passwordHash = await bcrypt.hash(String(body.password), 10);
    const nuevo = await akuosplashDb.akuoUsuario.create({
      data: {
        email,
        nombre: nombre || email,
        telefono: body.telefono || null,
        passwordHash,
        rol: "chofer",
        aprobado: true,
        activo: true,
        plan: "free",
        vehiculosPermitidos: 1,
      },
    });
    await akuoNotificar(
      nuevo.id,
      "chofer_creado",
      "Cuenta de chofer creada",
      `${user.nombre} creó tu cuenta de chofer. Iniciá sesión con tu email y contraseña.`,
      "/akuosplash/transportista",
    );
    return NextResponse.json(
      { ok: true, modo: "creado", usuario: { id: nuevo.id, nombre: nuevo.nombre, email: nuevo.email } },
      { status: 201 },
    );
  }

  // Caso 3: no existe + sin password → invitar por email con link.
  const token = await akuoSignInvitacionChofer({
    transportistaId: user.id,
    transportistaNombre: user.nombre,
    email,
  });
  const base = process.env.NEXT_PUBLIC_APP_URL || "https://akuosplash.cl";
  const link = `${base}/akuosplash/invitacion-chofer?token=${token}`;
  const emailEnviado = await enviarInvitacionChofer({ email, nombreTransportista: user.nombre, link });

  return NextResponse.json({ ok: true, modo: "invitacion", email, link, emailEnviado });
}
