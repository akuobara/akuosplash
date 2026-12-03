import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetCurrentUser } from "@/lib/akuosplash-auth";

// PATCH /api/akuosplash/usuarios/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (user.rol !== "transportista" && user.rol !== "superadmin") return NextResponse.json({ error: "Solo transportistas" }, { status: 403 });
  const { id } = await params;
  const body = await req.json();
  const data: any = {};
  if (body.nombre !== undefined) data.nombre = body.nombre.trim();
  if (body.telefono !== undefined) data.telefono = body.telefono || null;
  if (body.activo !== undefined) data.activo = !!body.activo;
  const actualizado = await akuosplashDb.akuoUsuario.update({ where: { id }, data });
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
