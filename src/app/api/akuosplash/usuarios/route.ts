import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser, akuoNotificar, akuoSignInvitacionChofer } from "@/lib/akuosplash-auth";
import { akuoGetScope } from "@/lib/akuo-scope";
import { enviarInvitacionChofer } from "@/lib/akuosplash-email";
import { ensureAkuoConfigColumns } from "@/lib/akuosplash-plans";
import bcrypt from "bcryptjs";

// Setea transportistaId + licencia via raw SQL (columnas agregadas por auto-migración,
// Prisma no las conoce hasta que corra prisma generate — así es robusto sin depender de eso).
async function setChoferExtras(
  id: string,
  transportistaId: string,
  lic: { clase?: string | null; numero?: string | null; vencimiento?: string | null },
) {
  try {
    const { createClient } = await import("@libsql/client");
    const client = createClient({
      url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
      authToken: process.env.DATABASE_AUTH_TOKEN,
    });
    await client.execute({
      sql: "UPDATE AkuoUsuario SET transportistaId = ?, licenciaClase = ?, licenciaNumero = ?, licenciaVencimiento = ? WHERE id = ?",
      args: [transportistaId, lic.clase || null, lic.numero || null, lic.vencimiento || null, id],
    });
  } catch (e) {
    console.error("[chofer extras] transportistaId/licencia:", e);
  }
}

// GET /api/akuosplash/usuarios — equipo del transportista: el dueño + SUS choferes.
// SCOPE: un chofer invitado por el transportista X solo aparece para X (transportistaId).
// Los choferes (rol=chofer) se listan para poder asignarlos a camiones desde Camiones.
export async function GET() {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;
  await ensureAkuoConfigColumns();

  const { createClient } = await import("@libsql/client");
  const client = createClient({
    url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });

  try {
    // Dueño + choferes del transportista (rol=chofer, activos, transportistaId = dueño).
    const r = await client.execute({
      sql: `SELECT id, email, nombre, telefono, rol, activo, creadoEn, licenciaConducirUrl,
                   licenciaClase, licenciaNumero, licenciaVencimiento, transportistaId, aprobado
            FROM AkuoUsuario
            WHERE id = ? OR (rol = 'chofer' AND activo = 1 AND transportistaId = ?)
            ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, nombre`,
      args: [tid, tid, tid],
    });
    const usuarios = r.rows.map((row: any) => ({
      id: row.id,
      email: row.email,
      nombre: row.nombre,
      telefono: row.telefono,
      role: row.id === tid ? "dueno" : "chofer",
      activo: !!Number(row.activo),
      aprobado: !!Number(row.aprobado),
      creadoEn: row.creadoEn,
      licenciaFotoUrl: row.licenciaConducirUrl ?? null,
      licenciaClase: row.licenciaClase ?? null,
      licenciaNumero: row.licenciaNumero ?? null,
      licenciaVencimiento: row.licenciaVencimiento ?? null,
      transportistaId: row.transportistaId ?? null,
    }));
    return NextResponse.json({ usuarios });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Error" }, { status: 500 });
  }
}

// POST /api/akuosplash/usuarios — agregar un chofer al equipo del transportista.
//  - Si el email ya existe: lo vincula como chofer (rol=chofer, transportistaId=dueño, aprobado=false pendiente).
//  - Si no existe y llega password: crea el chofer con esa contraseña (aprobado=false pendiente).
//  - Si no existe y sin password: envía un email con un link para que el chofer se registre solo.
// aprobado=false = pendiente de aprobación del marketplace (el superadmin verifica la licencia).
export async function POST(req: NextRequest) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") {
    return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  }
  await ensureAkuoConfigColumns();
  const body = await req.json();
  if (!body.email?.trim()) {
    return NextResponse.json({ error: "Email obligatorio" }, { status: 400 });
  }
  const email = body.email.trim().toLowerCase();
  const nombre = body.nombre?.trim() || null;
  const lic = {
    clase: body.licenciaClase || null,
    numero: body.licenciaNumero || null,
    vencimiento: body.licenciaVencimiento || null,
  };

  // Caso 1: ¿ya existe el usuario? → vincular como chofer del transportista.
  const existente = await akuosplashDb.akuoUsuario.findUnique({ where: { email } });
  if (existente) {
    await akuosplashDb.akuoUsuario.update({
      where: { id: existente.id },
      data: {
        rol: "chofer",
        activo: true,
        aprobado: false,
        ...(nombre ? { nombre } : {}),
        ...(body.telefono ? { telefono: body.telefono } : {}),
      },
    });
    await setChoferExtras(existente.id, user.id, lic);
    await akuoNotificar(
      existente.id,
      "chofer_vinculado",
      "Fuiste agregado como chofer",
      `${user.nombre} te agregó como chofer. Iniciá sesión para empezar a conducir.`,
      "/akuosplash/chofer",
    );
    return NextResponse.json({
      ok: true,
      modo: "vinculado",
      usuario: { id: existente.id, nombre: nombre || existente.nombre, email: existente.email },
    });
  }

  // Caso 2: no existe + password → crear chofer directamente (pendiente de aprobación).
  if (body.password && String(body.password).length >= 4) {
    const passwordHash = await bcrypt.hash(String(body.password), 10);
    const nuevo = await akuosplashDb.akuoUsuario.create({
      data: {
        email,
        nombre: nombre || email,
        telefono: body.telefono || null,
        passwordHash,
        rol: "chofer",
        aprobado: false,
        activo: true,
        plan: "free",
        vehiculosPermitidos: 1,
      },
    });
    await setChoferExtras(nuevo.id, user.id, lic);
    await akuoNotificar(
      nuevo.id,
      "chofer_creado",
      "Cuenta de chofer creada",
      `${user.nombre} creó tu cuenta de chofer. Iniciá sesión con tu email y contraseña.`,
      "/akuosplash/chofer",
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
