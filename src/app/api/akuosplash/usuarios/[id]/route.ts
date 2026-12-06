import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser } from "@/lib/akuosplash-auth";

// PATCH /api/akuosplash/usuarios/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const body = await req.json();
  // Edición propia (chofer/transportista editando su propio registro): nombre/email/teléfono/licencia.
  // Edición cruzada (transportista/superadmin editando a un chofer): todos los campos + activo.
  const isSelf = id === user.id;
  if (!isSelf && user.rol !== "transportista" && user.rol !== "superadmin") {
    return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  }
  const data: any = {};
  if (body.nombre !== undefined) data.nombre = body.nombre.trim();
  if (body.email !== undefined && body.email) data.email = body.email.trim();
  if (body.telefono !== undefined) data.telefono = body.telefono || null;
  if (!isSelf && body.activo !== undefined) data.activo = !!body.activo;
  if (body.licenciaFotoUrl !== undefined) data.licenciaConducirUrl = body.licenciaFotoUrl || null;
  if (body.licenciaAtrasUrl !== undefined) data.licenciaConducirAtrasUrl = body.licenciaAtrasUrl || null;
  let actualizado: any = { id };
  if (Object.keys(data).length > 0) {
    actualizado = await akuosplashDb.akuoUsuario.update({ where: { id }, data });
  }
  // Guardar datos de licencia (columnas agregadas por auto-migración) via raw SQL.
  if (body.licenciaClase !== undefined || body.licenciaNumero !== undefined || body.licenciaVencimiento !== undefined) {
    try {
      const { createClient } = await import("@libsql/client");
      const licClient = createClient({
        url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
        authToken: process.env.DATABASE_AUTH_TOKEN,
      });
      const sets: string[] = [];
      const args: any[] = [];
      if (body.licenciaClase !== undefined) { sets.push("licenciaClase = ?"); args.push(body.licenciaClase || null); }
      if (body.licenciaNumero !== undefined) { sets.push("licenciaNumero = ?"); args.push(body.licenciaNumero || null); }
      if (body.licenciaVencimiento !== undefined) { sets.push("licenciaVencimiento = ?"); args.push(body.licenciaVencimiento || null); }
      args.push(id);
      await licClient.execute({ sql: `UPDATE AkuoUsuario SET ${sets.join(", ")} WHERE id = ?`, args });
    } catch (e) {
      console.error("[PATCH chofer] licencia:", e);
    }
  }
  return NextResponse.json({ ok: true, usuario: { id: actualizado.id, nombre: actualizado.nombre, email: actualizado.email, role: actualizado.rol, activo: actualizado.activo } });
}

// DELETE /api/akuosplash/usuarios/[id]
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  const { id } = await params;
  if (id === user.id) return NextResponse.json({ error: "No podés eliminarte a vos mismo" }, { status: 400 });
  // Desasignar de todos los camiones + desactivar (soft delete). Así desaparece del equipo.
  const { createClient } = await import("@libsql/client");
  const client = createClient({
    url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });
  try {
    await client.execute({ sql: "DELETE FROM AkuoVehiculoChofer WHERE choferId = ?", args: [id] });
  } catch (e) {
    console.error("[delete chofer] unassign:", e);
  }
  await akuosplashDb.akuoUsuario.update({ where: { id }, data: { activo: false } }).catch(() => {});
  return NextResponse.json({ ok: true });
}
