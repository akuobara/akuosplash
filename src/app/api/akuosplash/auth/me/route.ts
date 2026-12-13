import { NextResponse } from "next/server";
import { akuoGetCurrentUser, akuoGetSession } from "@/lib/akuosplash-auth";
import { akuoGetScope } from "@/lib/akuo-scope";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { getPlanActivo, getPlanConfigs, PLAN_ORDER, normalizePlanId } from "@/lib/akuosplash-plans";

export async function GET(req: Request) {
  const user = await akuoGetCurrentUser();
  if (!user) return NextResponse.json({ user: null, hasUsers: true });

  const url = new URL(req.url);
  const withPerfil = url.searchParams.get("perfil") === "true";
  const previewPlan = url.searchParams.get("previewPlan"); // "gratis" | "pago" | "pro" (superadmin preview)

  if (withPerfil) {
    // Versión con datos completos del perfil (como Aljibe /api/auth/me?perfil=true)
    // Chofer: camiones ASIGNADOS + stats del transportista + contacto del dueño.
    const scope = await akuoGetScope();
    const tid = scope?.transportistaId || null;
    const vehiculos = tid
      ? await akuosplashDb.akuoVehiculo.findMany({
          where: scope!.esChofer
            ? { id: { in: scope!.camionesAsignadosIds }, activo: true }
            : { transportistaId: tid, activo: true },
          orderBy: { creadoEn: "desc" },
        })
      : [];
    const totalEntregas = tid ? await akuosplashDb.akuoEntrega.count({ where: { transportistaId: tid } }) : 0;
    const entregas = tid ? await akuosplashDb.akuoEntrega.findMany({
      where: { transportistaId: tid },
      select: { litros: true, total: true, creadoEn: true },
    }) : [];
    const totalLitros = entregas.reduce((s, e) => s + e.litros, 0);
    const inicioMes = new Date(); inicioMes.setDate(1); inicioMes.setHours(0, 0, 0, 0);
    const ventasMes = entregas.filter(e => new Date(e.creadoEn) >= inicioMes).reduce((s, e) => s + e.total, 0);
    const totalVueltas = tid ? await akuosplashDb.akuoVuelta.count({ where: { transportistaId: tid } }) : 0;

    // Para el chofer: datos de contacto del transportista (dueño)
    let dueno: { nombre: string; email: string; telefono: string | null } | null = null;
    if (scope?.esChofer && tid) {
      const d = await akuosplashDb.akuoUsuario.findUnique({
        where: { id: tid },
        select: { nombre: true, email: true, telefono: true },
      });
      dueno = d || null;
    }

    // Licencia de conducir del usuario logueado (campos licenciaClase/Numero/Vencimiento
    // vía columnas de auto-migración; las fotos frente/dorso viven en licenciaConducirUrl /
    // licenciaConducirAtrasUrl, donde el PATCH las guarda). akuoGetCurrentUser no carga
    // estos campos, así que vía libsql directo.
    let licencia: { clase: string | null; numero: string | null; vencimiento: string | null; fotoUrl: string | null; fotoAtrasUrl: string | null } = { clase: null, numero: null, vencimiento: null, fotoUrl: null, fotoAtrasUrl: null };
    try {
      const { createClient } = await import("@libsql/client");
      const client = createClient({
        url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
        authToken: process.env.DATABASE_AUTH_TOKEN,
      });
      const r = await client.execute({
        sql: "SELECT licenciaClase, licenciaNumero, licenciaVencimiento, licenciaConducirUrl, licenciaConducirAtrasUrl FROM AkuoUsuario WHERE id = ?",
        args: [user.id],
      });
      const row = r.rows[0] as any;
      if (row) {
        licencia = {
          clase: row.licenciaClase ?? null,
          numero: row.licenciaNumero ?? null,
          vencimiento: row.licenciaVencimiento ?? null,
          fotoUrl: row.licenciaConducirUrl ?? null,
          fotoAtrasUrl: row.licenciaConducirAtrasUrl ?? null,
        };
      }
    } catch (e: any) {
      console.error("[auth/me perfil] licencia:", e?.message);
    }

    return NextResponse.json({
      usuario: {
        id: user.id, userId: user.id, nombre: user.nombre, email: user.email,
        telefono: user.telefono, role: user.rol, activo: user.activo,
        licencia,
      },
      camiones: vehiculos.map(v => ({
        id: v.id, nombre: `${v.marca || ""} ${v.modelo || ""}`.trim() || v.patente,
        patente: v.patente, capacidad: v.capacidadLitros, activo: v.activo,
      })),
      stats: { totalEntregas, totalLitros, totalVueltas, ventasMes },
      dueno,
    });
  }

  // Determinar plan activo + features
  let planInfo;
  if (previewPlan && user.rol === "superadmin") {
    const configs = await getPlanConfigs();
    const planId = normalizePlanId(previewPlan);
    planInfo = {
      planId,
      plan: configs[planId] || configs.gratis,
      planActivoDesde: null,
      planActivoHasta: null,
      estaActivo: true,
      esPreview: true,
    };
  } else {
    planInfo = await getPlanActivo(user.id);
  }

  // Flag demo (sesión de solo lectura para inversores) — viene del JWT, no de la DB.
  const demoSession = await akuoGetSession();

  return NextResponse.json({
    user: {
      id: user.id, userId: user.id, email: user.email, telefono: user.telefono,
      nombre: user.nombre, rol: user.rol, role: user.rol,
      aprobado: user.aprobado, plan: planInfo.planId, planActivoHasta: planInfo.planActivoHasta, avatarUrl: user.avatarUrl, activo: user.activo,
      esDemo: !!demoSession?.esDemo,
      // Verificación de correo (banner "Verificá tu correo" en la app)
      emailVerificado: !!(user as any).emailVerificado,
      // Flag para saber si el perfil está incompleto
      perfilIncompleto: user.rol === "cliente" && (!user.rut || !user.zonaId),
      // Campos de perfil de transportista (los usa BasicPanel para mostrar "Estado del registro")
      // Si el usuario es transportista, incluir los datos del perfil para que el frontend pueda validar completitud
      ...(user.rol === "transportista" || user.rol === "superadmin" ? {
        rut: user.rut,
        licenciaConducirUrl: user.licenciaConducirUrl,
        rutEmpresa: user.rutEmpresa,
        razonSocial: user.razonSocial,
        patenteVehiculo: user.patenteVehiculo,
        capacidadVehiculoKg: user.capacidadVehiculoKg,
        tipoVehiculo: user.tipoVehiculo,
        // Estado de aprobación (para mostrar en BasicPanel)
        estadoAprobacion: user.estadoAprobacion || "pendiente",
        estadoAprobacionNota: user.estadoAprobacionNota,
        estadoAprobacionActualizadoEn: user.estadoAprobacionActualizadoEn,
      } : {}),
      // Plan info (features + commission + deferral)
      planInfo: {
        planId: planInfo.planId,
        plan: planInfo.plan,
        planActivoDesde: planInfo.planActivoDesde,
        planActivoHasta: planInfo.planActivoHasta,
        estaActivo: planInfo.estaActivo,
        esPreview: planInfo.esPreview || false,
      },
    },
    hasUsers: true,
  });
}
