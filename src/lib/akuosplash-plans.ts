// Planes de transportista en AkuoSplash
// 3 planes:
//   - gratis:   solo marketplace, panel básico, historial, vehículo, perfil.
//               Comisión 20% ajustable. Sin MP split → el transportista debe
//               emitir y subir sus documentos tributarios para recibir pago.
//   - premium:  casi toda la app. MP split con pago diferido 10 días.
//               Comisión 15% ajustable. Transportista emite sus propios docs SII.
//   - pro:      toda la app + MP split con pago inmediato + Wasabil (plan Growth
//               de wasabil.cl, facturación automática SII) incluido en el precio. Comisión 10%.
//
// Toda la config es ajustable por el superadmin (persistida en AkuoConfig.planConfigsJson).
// MP usa 2 cuentas: MP_INSTANT (pago inmediato) y MP_10DAY (pago 10 días).
// El plan del transportista determina cuál MP usar para el split del marketplace.
//
// Esta lib expone defaults y helpers para leer/escribir.

import { akuosplashDb } from "./akuosplash-db";

// Alias "pago" → "premium" para backward compatibility (DB existente puede tener plan="pago")
export type PlanId = "gratis" | "pago" | "premium" | "pro";

export type MpSplitMode = "none" | "10day" | "instant" | "split";

export interface PlanFeatureFlags {
  dashboard: boolean;       // panel básico (resumen, métricas)
  historial: boolean;      // historial de vueltas
  vehiculo: boolean;       // gestión de camiones
  perfil: boolean;         // perfil del transportista
  entregas: boolean;       // entregas / vueltas activas
  gastos: boolean;         // gastos operativos
  liquidacion: boolean;    // liquidación
  clientes: boolean;       // gestión de clientes propios
  recurrentes: boolean;    // pedidos recurrentes
  equipo: boolean;          // choferes / equipo
  mpPropio: boolean;       // MP para sus propios clientes (Plan Pro)
  wasabil: boolean;        // integración Wasabil (plan Growth de wasabil.cl, facturación SII automática)
  subscripcion: boolean;   // tab de subscripción (ver/mejorar plan)
  docUpload: boolean;      // subir documentos tributarios manualmente (Plan Gratis)
  // Funciones DENTRO del tab Perfil (control granular por plan, no solo a nivel tab).
  // Permiten activar/desactivar Cards concretas de ConfiguracionTab según el plan.
  ajustesLiquidacion: boolean;  // Card "Liquidación e impuestos del chofer" (modo/período/impuestos)
  permisosChoferes: boolean;    // Card "Permisos para choferes"
  facturacionSii: boolean;      // Card "Facturación electrónica (SII / wasabil)"
}

export interface PlanConfig {
  id: PlanId;
  nombre: string;
  descripcion: string;
  precioMensual: number;     // CLP
  precioAnual: number;       // CLP (= mensual * 10, 2 meses gratis)
  precioSemanal?: number;    // CLP
  precioDiario?: number;     // CLP
  ciclosDisponibles?: string[]; // ["diario", "semanal", "mensual", "anual"]
  comisionPct: number;       // % comisión marketplace
  mpSplitMode: MpSplitMode;  // none | 10day | instant
  pagoDiferadoDias: number;  // solo informativo (10 = MP 10day, 0 = instant, N/A si none)
  maxVehiculos: number;     // 0 = ilimitado
  maxChoferes: number;      // 0 = ilimitado
  activa: boolean;          // si el plan está disponible para nuevos subscripciones
  features: PlanFeatureFlags;
  highlightColor: string;   // tailwind color name for badges/cards
}

// RESTAURADO a los valores reales del producto (15/12.5/8.5% SIN MP split)
export const DEFAULT_PLAN_CONFIGS: Record<PlanId, PlanConfig> = {
  gratis: {
    id: "gratis",
    nombre: "Gratis",
    descripcion: "Sin MP split — el transportista emite y sube sus documentos tributarios para recibir pago. Comisión marketplace 15%.",
    precioMensual: 0,
    precioAnual: 0,
    comisionPct: 15,
    mpSplitMode: "none",
    pagoDiferadoDias: 0,
    maxVehiculos: 1,
    maxChoferes: 1,
    features: {
      dashboard: true,
      historial: false,
      vehiculo: false,
      perfil: true,
      entregas: true,
      gastos: false,
      liquidacion: false,
      clientes: false,
      recurrentes: false,
      equipo: false,
      mpPropio: false,
      wasabil: false,
      subscripcion: true,
      docUpload: true,
      ajustesLiquidacion: false,
      permisosChoferes: false,
      facturacionSii: false,
    },
    activa: true,
    highlightColor: "amber",
  },
  pago: {
    id: "pago",
    nombre: "Premium",
    descripcion: "Sin MP split. Comisión marketplace 12.5%. Herramientas de productividad intermedias.",
    precioMensual: 7990,
    precioAnual: 79900,
    comisionPct: 12.5,
    mpSplitMode: "none",
    pagoDiferadoDias: 0,
    maxVehiculos: 1,
    maxChoferes: 1,
    features: {
      dashboard: true,
      historial: true,
      vehiculo: false,
      perfil: true,
      entregas: true,
      gastos: true,
      liquidacion: false,
      clientes: true,
      recurrentes: true,
      equipo: false,
      mpPropio: false,
      wasabil: false,
      subscripcion: true,
      docUpload: false,
      ajustesLiquidacion: false,
      permisosChoferes: false,
      facturacionSii: true,
    },
    activa: true,
    highlightColor: "blue",
  },
  premium: {
    id: "premium",
    nombre: "Premium",
    descripcion: "Sin MP split. Comisión marketplace 12.5%. Herramientas de productividad intermedias.",
    precioMensual: 7990,
    precioAnual: 79900,
    comisionPct: 12.5,
    mpSplitMode: "none",
    pagoDiferadoDias: 0,
    maxVehiculos: 1,
    maxChoferes: 1,
    features: {
      dashboard: true,
      historial: true,
      vehiculo: false,
      perfil: true,
      entregas: true,
      gastos: true,
      liquidacion: false,
      clientes: true,
      recurrentes: true,
      equipo: false,
      mpPropio: false,
      wasabil: false,
      subscripcion: true,
      docUpload: false,
      ajustesLiquidacion: false,
      permisosChoferes: false,
      facturacionSii: true,
    },
    activa: true,
    highlightColor: "blue",
  },
  pro: {
    id: "pro",
    nombre: "Pro",
    descripcion: "Sin MP split. Comisión marketplace 8.5%. Todas las herramientas de productividad + gestión de camiones, liquidación y equipo.",
    precioMensual: 23990,
    precioAnual: 239900,
    comisionPct: 8.5,
    mpSplitMode: "none",
    pagoDiferadoDias: 0,
    maxVehiculos: 5,
    maxChoferes: 5,
    features: {
      dashboard: true,
      historial: true,
      vehiculo: true,
      perfil: true,
      entregas: true,
      gastos: true,
      liquidacion: true,
      clientes: true,
      recurrentes: true,
      equipo: true,
      mpPropio: false,
      wasabil: false,
      subscripcion: true,
      docUpload: false,
      ajustesLiquidacion: true,
      permisosChoferes: true,
      facturacionSii: true,
    },
    activa: true,
    highlightColor: "violet",
  },
};

export const PLAN_ORDER: PlanId[] = ["gratis", "premium", "pro"];

// Normaliza cualquier planId (incluyendo alias "pago" legacy) → PlanId canónico
export function normalizePlanId(raw: string | null | undefined): PlanId {
  if (!raw) return "gratis";
  if (raw === "pago") return "premium"; // alias legacy
  if (raw === "premium" || raw === "gratis" || raw === "pro") return raw;
  return "gratis";
}

// Devuelve la config del plan canónico para un id dado (resolviendo alias)
export function getConfigForPlanId(planId: PlanId): PlanConfig {
  const canonical = planId === "pago" ? "premium" : planId;
  return DEFAULT_PLAN_CONFIGS[canonical] || DEFAULT_PLAN_CONFIGS.gratis;
}

// Auto-migración defensiva: si las columnas nuevas no existen, las crea.
// Esto permite que la app funcione aunque el superadmin no haya corrido la migración manualmente.
let _autoMigrated = false;
export async function ensureAkuoConfigColumns() {
  if (_autoMigrated) return;
  _autoMigrated = true;
  const statements = [
    "ALTER TABLE AkuoConfig ADD COLUMN planConfigsJson TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mpInstantAccessToken TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mpInstantPublicKey TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mpInstantUserId TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mp10dayAccessToken TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mp10dayPublicKey TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mp10dayUserId TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mpSplitAccessToken TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mpSplitPublicKey TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mpSplitUserId TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mpSubAccessToken TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN mpSubPublicKey TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubPreapprovalId TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubPlanSolicitado TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubCiclo TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubStatus TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubIniciadoEn DATETIME",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubAutorizadoEn DATETIME",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubAmount REAL",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpTestUserEmail TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubSuspended INTEGER DEFAULT 0",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubSuspendedEn DATETIME",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubSuspendedPor TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN mpSubSuspendedRazon TEXT",
    "ALTER TABLE AkuoZona ADD COLUMN comunaCode TEXT",
    "ALTER TABLE AkuoZona ADD COLUMN codRegion INTEGER",
    "ALTER TABLE AkuoZona ADD COLUMN parentZonaId TEXT",
    "ALTER TABLE AkuoZona ADD COLUMN sector TEXT",
    "ALTER TABLE AkuoZona ADD COLUMN tipoSector TEXT",
    "ALTER TABLE AkuoConfig ADD COLUMN legalPagesJson TEXT",
    "ALTER TABLE AkuoPedidoCliente ADD COLUMN docTributarioUrl TEXT",
    "ALTER TABLE AkuoPedidoCliente ADD COLUMN docTributarioFolio TEXT",
    "ALTER TABLE AkuoPedidoCliente ADD COLUMN docTributarioSubidoEn DATETIME",
    "ALTER TABLE AkuoPedidoCliente ADD COLUMN docTributarioSubidoPor TEXT",
    "ALTER TABLE AkuoPedidoCliente ADD COLUMN docTributarioMonto REAL",
    // Estado de aprobación del transportista (para superadmin)
    // valores: pendiente (default) | pre_aprobado | aprobado | rechazado
    "ALTER TABLE AkuoUsuario ADD COLUMN estadoAprobacion TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN estadoAprobacionNota TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN estadoAprobacionActualizadoEn DATETIME",
    "ALTER TABLE AkuoUsuario ADD COLUMN estadoAprobacionActualizadoPor TEXT",
    // Scope de choferes: un chofer pertenece a un transportista + licencia (aprobación marketplace)
    "ALTER TABLE AkuoUsuario ADD COLUMN transportistaId TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN licenciaClase TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN licenciaNumero TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN licenciaVencimiento TEXT",
    // Verificación de correo al registrarse
    "ALTER TABLE AkuoUsuario ADD COLUMN emailVerificado INTEGER DEFAULT 0",
    "ALTER TABLE AkuoUsuario ADD COLUMN emailVerificacionToken TEXT",
    "ALTER TABLE AkuoUsuario ADD COLUMN emailVerificacionExpira DATETIME",
  ];
  // Las tablas nuevas (AkuoCupon, AkuoUsuarioCupon) se crean con CREATE TABLE IF NOT EXISTS
  const createStatements = [
    `CREATE TABLE IF NOT EXISTS AkuoCupon (
      id TEXT PRIMARY KEY,
      creadoEn TEXT NOT NULL,
      actualizadoEn TEXT NOT NULL,
      codigo TEXT NOT NULL UNIQUE,
      tipo TEXT NOT NULL,
      descuentoTipo TEXT NOT NULL,
      descuentoValor REAL NOT NULL,
      minMonto REAL,
      planIdAplicable TEXT,
      maxUsos INTEGER NOT NULL DEFAULT 0,
      usos INTEGER NOT NULL DEFAULT 0,
      fechaInicio TEXT NOT NULL,
      fechaFin TEXT,
      activo INTEGER NOT NULL DEFAULT 1,
      creadoPor TEXT,
      nota TEXT,
      descripcionPublica TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS AkuoUsuarioCupon (
      id TEXT PRIMARY KEY,
      usadoEn TEXT NOT NULL,
      cuponId TEXT NOT NULL,
      usuarioId TEXT NOT NULL,
      pedidoClienteId TEXT,
      planActivado TEXT,
      montoAhorrado REAL NOT NULL,
      FOREIGN KEY (cuponId) REFERENCES AkuoCupon(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_AkuoCupon_tipo_activo ON AkuoCupon(tipo, activo)`,
    `CREATE INDEX IF NOT EXISTS idx_AkuoCupon_fechas ON AkuoCupon(fechaInicio, fechaFin)`,
    `CREATE INDEX IF NOT EXISTS idx_AkuoUsuarioCupon_cupon_usuario ON AkuoUsuarioCupon(cuponId, usuarioId)`,
    `CREATE INDEX IF NOT EXISTS idx_AkuoUsuarioCupon_usuario ON AkuoUsuarioCupon(usuarioId)`,
    // Bitácora de vehículos (ficha de camión) — espejo de BitacoraCamion de aljibe-app.
    // Se accede vía libsql directo (no está en el schema Prisma), igual que AkuoVehiculoChofer.
    `CREATE TABLE IF NOT EXISTS AkuoBitacoraVehiculo (
      id TEXT PRIMARY KEY,
      creadoEn TEXT NOT NULL,
      vehiculoId TEXT NOT NULL,
      autorId TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'observacion',
      descripcion TEXT NOT NULL,
      monto REAL,
      fecha TEXT NOT NULL,
      kilometraje INTEGER,
      severidad TEXT,
      resuelta INTEGER NOT NULL DEFAULT 0,
      resueltaEn TEXT,
      resueltaPorId TEXT,
      FOREIGN KEY (vehiculoId) REFERENCES AkuoVehiculo(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_AkuoBitacoraVehiculo_vehiculo ON AkuoBitacoraVehiculo(vehiculoId, creadoEn)`,
  ];
  for (const sql of statements) {
    try {
      await akuosplashDb.$executeRawUnsafe(sql);
    } catch (e: any) {
      // "duplicate column" = ya existe, ok
      if (!String(e?.message || "").includes("duplicate column") && !String(e?.message || "").includes("already exists")) {
        // Otro error → log pero no fallar
        console.warn("[auto-migrate]", sql.substring(0, 60), e?.message);
      }
    }
  }
  // Backfill: usuarios que entraron por Google/Facebook ya demostraron su correo
  await akuosplashDb
    .$executeRawUnsafe("UPDATE AkuoUsuario SET emailVerificado = 1 WHERE (googleId IS NOT NULL OR facebookId IS NOT NULL) AND emailVerificado = 0")
    .catch(() => {});
  // Crear tablas nuevas (idempotente via IF NOT EXISTS)
  for (const sql of createStatements) {
    try {
      await akuosplashDb.$executeRawUnsafe(sql);
    } catch (e: any) {
      console.warn("[auto-migrate create]", sql.substring(0, 60), e?.message);
    }
  }
  // Backfill: choferes existentes sin transportistaId → derivar del camión asignado.
  // (choferes creados antes de que existiera la columna transportistaId, para que no
  // desaparezcan del equipo del transportista que los invito)
  try {
    await akuosplashDb.$executeRawUnsafe(
      `UPDATE AkuoUsuario SET transportistaId = (
        SELECT v.transportistaId FROM AkuoVehiculoChofer vc
        JOIN AkuoVehiculo v ON vc.vehiculoId = v.id
        WHERE vc.choferId = AkuoUsuario.id LIMIT 1
      ) WHERE rol = 'chofer' AND transportistaId IS NULL`,
    );
  } catch (e: any) {
    console.warn("[auto-migrate backfill choferes]", e?.message);
  }
}

// Migración automática: SEMBRAR los 3 planes base con defaults SOLO si faltan en la DB.
// NUNCA sobrescribe los features que el superadmin guardó manualmente para un plan base
// existente (antes lo hacía y pisaba los toggles del superadmin con los defaults hardcodeados).
// Los flags nuevos que se agreguen a DEFAULT_PLAN_CONFIGS aparecen automáticamente al leer
// (getPlanConfigs hace el backfill respetando los valores guardados).
let _planDefaultsChecked = false;
const PLAN_DEFAULTS_VERSION = "2026-12-06-v1"; // marca de control (ya no dispara sobrescritura)

async function ensurePlanDefaults(): Promise<void> {
  if (_planDefaultsChecked) return;
  _planDefaultsChecked = true;

  try {
    const { createClient } = await import("@libsql/client");
    const client = createClient({
      url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
      authToken: process.env.DATABASE_AUTH_TOKEN,
    });

    // Asegurar que la columna planDefaultsVersion exista
    await client.execute("ALTER TABLE AkuoConfig ADD COLUMN planDefaultsVersion TEXT").catch(() => {});

    // Leer qué planes ya existen en la DB (para no pisarlos)
    const existingIds = new Set<string>();
    try {
      const r = await client.execute("SELECT id FROM AkuoPlanConfig");
      for (const row of r.rows) existingIds.add((row as any).id);
    } catch {}

    // Sembrar los planes base que falten (los existentes se respetan tal cual)
    const toSeed: Record<string, PlanConfig> = {};
    for (const id of ["gratis", "premium", "pro"] as const) {
      if (!existingIds.has(id)) {
        toSeed[id] = (DEFAULT_PLAN_CONFIGS as any)[id];
      }
    }
    if (Object.keys(toSeed).length > 0) {
      console.log(`[ensurePlanDefaults] sembrando planes base faltantes: ${Object.keys(toSeed).join(", ")}`);
      await savePlanConfigs(toSeed);
    }

    // Guardar la versión (solo marca de control; NO sobrescribe features)
    try {
      const r = await client.execute("SELECT planDefaultsVersion FROM AkuoConfig WHERE activo = 1 LIMIT 1");
      const stored = r.rows.length > 0 ? (r.rows[0] as any).planDefaultsVersion : null;
      if (stored !== PLAN_DEFAULTS_VERSION) {
        await client.execute({
          sql: "UPDATE AkuoConfig SET planDefaultsVersion = ? WHERE activo = 1",
          args: [PLAN_DEFAULTS_VERSION],
        });
      }
    } catch (e: any) {
      console.warn("[ensurePlanDefaults] no se pudo guardar version flag:", e?.message);
    }
  } catch (e: any) {
    console.warn("[ensurePlanDefaults] error:", e?.message);
  }
}

// Lee la config persistida en DB — respeta EXACTAMENTE lo guardado en AkuoPlanConfig
// NO mergea defaults sobre los features guardados (eso era lo que hacia que se pierdan
// las funcionalidades que el usuario desactivó o activó manualmente).
export async function getPlanConfigs(): Promise<Record<string, PlanConfig>> {
  // Migración automática (solo corre una vez por proceso, cuando cambia la versión)
  await ensurePlanDefaults();

  try {
    const { createClient } = await import("@libsql/client");
    const client = createClient({
      url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
      authToken: process.env.DATABASE_AUTH_TOKEN,
    });
    const r = await client.execute("SELECT * FROM AkuoPlanConfig ORDER BY orden ASC");
    if (r.rows.length > 0) {
      const configs: Record<string, PlanConfig> = {};
      for (const row of r.rows) {
        const p = row as any;
        // Features: usar lo guardado en la DB, rellenando flags faltantes con los defaults del
        // plan (para planes guardados antes de agregar funciones granulares como ajustesLiquidacion,
        // permisosChoferes, facturacionSii). No pisa los valores que el admin ya guardó explícitamente.
        let features = (() => { try { return JSON.parse(p.features || '{}'); } catch { return {}; } })();
        const defaultFeatsForId = (DEFAULT_PLAN_CONFIGS as any)[p.id]?.features;
        if (defaultFeatsForId) features = { ...defaultFeatsForId, ...(features || {}) };
        const ciclosDefault = (p.precioDiario && p.precioDiario > 0) ? ["diario"] :
                              (p.precioSemanal && p.precioSemanal > 0) ? ["semanal"] :
                              (p.precioAnual && p.precioAnual > 0) ? ["mensual","anual"] : ["mensual"];

        // PARA LOS 3 PLANES BASE: forzar comisionPct y mpSplitMode a los defaults del producto.
        // La DB puede tener valores viejos incorrectos (split en vez de none, comisiones mal).
        // Los planes custom (test, etc.) usan los valores de la DB tal cual.
        const isBasePlan = p.id === "gratis" || p.id === "premium" || p.id === "pro" || p.id === "pago";
        const defaultCfgForBase = (DEFAULT_PLAN_CONFIGS as any)[p.id];
        const forcedComisionPct = isBasePlan && defaultCfgForBase ? defaultCfgForBase.comisionPct : (Number(p.comisionPct) || 0);
        const forcedMpSplitMode = isBasePlan && defaultCfgForBase ? defaultCfgForBase.mpSplitMode : (p.mpSplitMode || "none");

        configs[p.id] = {
          id: p.id,
          nombre: isBasePlan && defaultCfgForBase ? defaultCfgForBase.nombre : p.nombre,
          descripcion: p.descripcion || (defaultCfgForBase?.descripcion || ""),
          orden: p.orden,
          activa: !!p.activo,
          precioMensual: Number(p.precioMensual) || 0,
          precioAnual: Number(p.precioAnual) || 0,
          precioSemanal: Number(p.precioSemanal) || 0,
          precioDiario: Number(p.precioDiario) || 0,
          ciclosDisponibles: (() => {
            try {
              const parsed = JSON.parse(p.ciclosDisponibles || 'null');
              if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            } catch {}
            return ciclosDefault;
          })(),
          comisionPct: forcedComisionPct,
          vehiculosPermitidos: Number(p.vehiculosPermitidos) || 1,
          choferesPermitidos: Number(p.choferesPermitidos) || 1,
          maxVehiculos: Number(p.vehiculosPermitidos) || 1,
          maxChoferes: Number(p.choferesPermitidos) || 1,
          mpSplitMode: forcedMpSplitMode as MpSplitMode,
          feeManualFijo: Number(p.feeManualFijo) || 3290,
          feeManualPct: Number(p.feeManualPct) || 1.7,
          pagoDiferadoDias: forcedMpSplitMode === "10day" ? 10 : 0,
          highlightColor: (DEFAULT_PLAN_CONFIGS as any)[p.id]?.highlightColor || "blue",
          features,
        } as any;
      }
      // Asegurar que los 3 planes base existan (si por algún motivo no están en la DB)
      if (!configs.gratis) configs.gratis = DEFAULT_PLAN_CONFIGS.gratis;
      if (!configs.premium) configs.premium = DEFAULT_PLAN_CONFIGS.premium;
      if (!configs.pro) configs.pro = DEFAULT_PLAN_CONFIGS.pro;
      return configs;
    }
  } catch (e: any) {
    console.warn("[getPlanConfigs] AkuoPlanConfig failed:", e?.message);
  }

  // Fallback a defaults
  return {
    gratis: DEFAULT_PLAN_CONFIGS.gratis,
    premium: DEFAULT_PLAN_CONFIGS.premium,
    pro: DEFAULT_PLAN_CONFIGS.pro,
    pago: DEFAULT_PLAN_CONFIGS.pago,
  };
}

// Guarda la config en AkuoPlanConfig (libsql directo — Prisma falla en Render).
// UPSERT por id: si el plan ya existe, UPDATE; si no, INSERT.
// Esto reemplaza el viejo savePlanConfigs que escribía a AkuoConfig.planConfigsJson
// (lo cual nunca se reflejaba en la tabla nueva AkuoPlanConfig que lee getPlanConfigs).
export async function savePlanConfigs(configs: Record<string, PlanConfig>): Promise<void> {
  const { createClient } = await import("@libsql/client");
  const client = createClient({
    url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });

  // Asegurar que la tabla existe (idempotente)
  await client.execute(
    `CREATE TABLE IF NOT EXISTS AkuoPlanConfig (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      descripcion TEXT,
      orden INTEGER DEFAULT 99,
      activo INTEGER DEFAULT 1,
      precioMensual REAL DEFAULT 0,
      precioAnual REAL DEFAULT 0,
      precioSemanal REAL DEFAULT 0,
      precioDiario REAL DEFAULT 0,
      comisionPct REAL DEFAULT 15,
      vehiculosPermitidos INTEGER DEFAULT 1,
      choferesPermitidos INTEGER DEFAULT 1,
      mpSplitMode TEXT DEFAULT 'split',
      ciclosDisponibles TEXT,
      feeManualFijo REAL DEFAULT 3290,
      feeManualPct REAL DEFAULT 1.7,
      features TEXT,
      creadoEn TEXT NOT NULL,
      actualizadoEn TEXT NOT NULL
    )`
  ).catch(() => {});

  const ahora = new Date().toISOString();
  let ordenIdx = 0;
  for (const [id, plan] of Object.entries(configs)) {
    // Sincronizar alias "pago" con "premium" — no duplicar
    if (id === "pago") continue;
    const featuresJson = JSON.stringify(plan.features || {});
    const ciclosJson = JSON.stringify(plan.ciclosDisponibles ||
      (plan.precioDiario && plan.precioDiario > 0 ? ["diario"] :
       plan.precioSemanal && plan.precioSemanal > 0 ? ["semanal"] :
       plan.precioAnual && plan.precioAnual > 0 ? ["mensual","anual"] : ["mensual"]));
    const activo = plan.activa === false ? 0 : 1;

    try {
      const existing = await client.execute({ sql: "SELECT id FROM AkuoPlanConfig WHERE id = ?", args: [id] });
      if (existing.rows.length > 0) {
        await client.execute({
          sql: `UPDATE AkuoPlanConfig SET
                  nombre = ?, descripcion = ?, orden = ?, activo = ?,
                  precioMensual = ?, precioAnual = ?, precioSemanal = ?, precioDiario = ?,
                  comisionPct = ?, vehiculosPermitidos = ?, choferesPermitidos = ?,
                  mpSplitMode = ?, ciclosDisponibles = ?, features = ?, actualizadoEn = ?
                WHERE id = ?`,
          args: [
            plan.nombre, plan.descripcion || null, ordenIdx, activo,
            Number(plan.precioMensual) || 0, Number(plan.precioAnual) || 0,
            Number(plan.precioSemanal) || 0, Number(plan.precioDiario) || 0,
            Number(plan.comisionPct) || 0,
            Number(plan.maxVehiculos) || 1, Number(plan.maxChoferes) || 1,
            plan.mpSplitMode || "split", ciclosJson, featuresJson, ahora,
            id,
          ],
        });
      } else {
        await client.execute({
          sql: `INSERT INTO AkuoPlanConfig
                  (id, nombre, descripcion, orden, activo, precioMensual, precioAnual, precioSemanal, precioDiario,
                   comisionPct, vehiculosPermitidos, choferesPermitidos, mpSplitMode, ciclosDisponibles,
                   feeManualFijo, feeManualPct, features, creadoEn, actualizadoEn)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            id, plan.nombre, plan.descripcion || null, ordenIdx, activo,
            Number(plan.precioMensual) || 0, Number(plan.precioAnual) || 0,
            Number(plan.precioSemanal) || 0, Number(plan.precioDiario) || 0,
            Number(plan.comisionPct) || 0,
            Number(plan.maxVehiculos) || 1, Number(plan.maxChoferes) || 1,
            plan.mpSplitMode || "split", ciclosJson,
            3290, 1.7, featuresJson, ahora, ahora,
          ],
        });
      }
      ordenIdx++;
    } catch (e: any) {
      console.error(`[savePlanConfigs] error guardando plan ${id}:`, e?.message);
      // no detener el loop — seguir con los demás
    }
  }
}

// Devuelve la config del plan activo del usuario + flags + plan activo
// DEFENSIVE: usa raw SQL para leer solo los campos necesarios
export async function getPlanActivo(userId: string): Promise<{
  planId: PlanId;            // canónico: gratis | premium | pro (nunca "pago")
  plan: PlanConfig;
  planActivoDesde: Date | null;
  planActivoHasta: Date | null;
  estaActivo: boolean;
}> {
  await ensureAkuoConfigColumns();
  let userPlan: string | null = null;
  let userRol: string | null = null;
  let userPlanActivoDesde: Date | null = null;
  let userPlanActivoHasta: Date | null = null;
  try {
    // Usar libsql directo (Prisma $queryRawUnsafe falla en Render)
    const { createClient } = await import("@libsql/client");
    const client = createClient({
      url: process.env.AKUOSPLASH_DATABASE_URL || process.env.DATABASE_URL || "",
      authToken: process.env.DATABASE_AUTH_TOKEN,
    });
    const result = await client.execute({
      sql: "SELECT plan, rol, planActivoDesde, planActivoHasta FROM AkuoUsuario WHERE id = ? LIMIT 1",
      args: [userId],
    });
    if (result.rows.length > 0) {
      const row = result.rows[0] as any;
      userPlan = row.plan || null;
      userRol = row.rol || null;
      userPlanActivoDesde = row.planActivoDesde ? new Date(row.planActivoDesde) : null;
      userPlanActivoHasta = row.planActivoHasta ? new Date(row.planActivoHasta) : null;
    }
  } catch {
    // Si falla, usar defaults
  }

  const configs = await getPlanConfigs();
  let planId: PlanId = normalizePlanId(userPlan);
  const planActivoHasta = userPlanActivoHasta;
  const ahora = new Date();
  const estaActivo = planId !== "gratis" && planActivoHasta ? planActivoHasta > ahora : planId === "gratis";

  // === Liberación: PRO gratis para todo transportista sin suscripción paga ===
  // Mientras ahora < PLAN_REGALO_FIN (vigente sin fecha definida), todo
  // transportista cuyo plan efectivo sea gratis (original o por vencimiento)
  // accede a PRO completo. Alcanza a cuentas existentes que nunca recibieron
  // el regalo en el alta y a cualquier flujo. Los que se registraron antes de
  // PLAN_REGALO_REGISTRO_HASTA ya tienen planActivoHasta = PARA_SIEMPRE en la
  // DB y no llegan a este branch (su plan está activo).
  if (userRol === "transportista" && ahora < PLAN_REGALO_FIN && (planId === "gratis" || !estaActivo)) {
    return {
      planId: "pro" as PlanId,
      plan: configs.pro || configs.gratis,
      planActivoDesde: userPlanActivoDesde || ahora,
      planActivoHasta: PLAN_REGALO_FIN,
      estaActivo: true,
    };
  }

  // Si plan vencido, efectivamente es "gratis"
  if (!estaActivo && planId !== "gratis") {
    return {
      planId: "gratis",
      plan: configs.gratis,
      planActivoDesde: userPlanActivoDesde,
      planActivoHasta: planActivoHasta,
      estaActivo: false,
    };
  }
  return {
    planId,
    plan: configs[planId] || configs.gratis,
    planActivoDesde: userPlanActivoDesde,
    planActivoHasta: planActivoHasta,
    estaActivo,
  };
}

// ==================== Mes de prueba gratis (trial) ====================
// Al contratar un plan de pago por primera vez, el transportista recibe 30 días gratis.
// Webpay Plus no permite montos $0 ni guardar la tarjeta, así que el flujo es:
//   1. Cargo de validación de TRIAL_MONTO_VALIDACION_CLP (el usuario SÍ ingresa su tarjeta)
//   2. Al autorizar el pago se activa el plan por TRIAL_DIAS y el cargo se reembolsa
//   3. Al vencer, el plan vuelve a Gratis automáticamente (getPlanActivo + cron expirar-planes)
// El trial se marca en AkuoUsuario.transbankStatus = "TRIAL" → una sola vez por usuario.
export const TRIAL_DIAS = 30;
export const TRIAL_MONTO_VALIDACION_CLP = 1000;

export function fechaFinTrial(desde: Date = new Date()): Date {
  return new Date(desde.getTime() + TRIAL_DIAS * 24 * 60 * 60 * 1000);
}

// ¿Puede este usuario tomar el mes de prueba gratis?
// Solo si está en plan gratuito, nunca usó el trial y nunca pagó una subscripción.
// (Si inició la validación y abortó, INITIALIZED_TRIAL NO lo bloquea — puede reintentar.)
export async function puedeUsarTrial(userId: string): Promise<boolean> {
  try {
    const u = await akuosplashDb.akuoUsuario.findFirst({
      where: { id: userId },
      select: {
        plan: true,
        transbankStatus: true,
        transbankAuthorizationCode: true,
        mpSubPreapprovalId: true,
        mpSubStatus: true,
        suscripcionActiva: true,
      },
    });
    if (!u) return false;
    const planGratuito = !u.plan || u.plan === "gratis" || u.plan === "free";
    const yaUsóTrial = u.transbankStatus === "TRIAL";
    const nuncaPagó =
      !u.transbankAuthorizationCode &&
      !u.mpSubPreapprovalId &&
      !u.mpSubStatus &&
      !u.suscripcionActiva;
    return planGratuito && !yaUsóTrial && nuncaPagó;
  } catch {
    return false;
  }
}

// ==================== Regalo de lanzamiento: PRO gratis PARA SIEMPRE ====================
// Cada transportista que se registra arranca en plan PRO SIN ingresar datos de
// pago (descuento 100%, sin tarjeta). Promoción vigente:
//   - Quien se registra ANTES de PLAN_REGALO_REGISTRO_HASTA (31/01/2027) obtiene
//     PRO PARA SIEMPRE (de por vida, sin vencimiento).
//   - La liberación general (getPlanActivo) da PRO a todo transportista sin
//     suscripción paga efectiva mientras ahora < PLAN_REGALO_FIN.
export const PLAN_REGALO: PlanId = "pro";

// Sentinel "para siempre": planActivoHasta de los transportistas que recibieron
// el regalo de por vida. Año lejano para que nunca venza (9999). No cambiar
// salvo que se decida revocar el regalo de por vida (no aplica ahora).
export const PLAN_REGALO_PARA_SIEMPRE_HASTA: Date = new Date("9999-12-31T23:59:59Z");

// Fin del período de registro con regalo de por vida.
// 2027-02-01T00:00:00-03:00 == 31/01/2027 23:59:59 hora de Chile.
// Quien se registra antes de esta fecha obtiene PRO para siempre.
export const PLAN_REGALO_REGISTRO_HASTA: Date = new Date("2027-02-01T00:00:00-03:00");

// Fin de la LIBERACIÓN general (acceso PRO gratis para todo transportista sin
// suscripción paga, vía getPlanActivo). Vigente sin fecha definida todavía:
// se deja en el sentinel "para siempre" hasta que se defina la fecha real de
// cierre de la promoción. Cambiar este valor cuando se defina.
export const PLAN_REGALO_FIN: Date = PLAN_REGALO_PARA_SIEMPRE_HASTA;

export function finDeMesActual(desde: Date = new Date()): Date {
  // día 0 del mes siguiente = último día del mes actual
  return new Date(desde.getFullYear(), desde.getMonth() + 1, 0, 23, 59, 59, 999);
}

// ¿Es una fecha "para siempre" (sentinel 9999)?
export function esPlanParaSiempre(hasta: Date | null | undefined): boolean {
  return !!hasta && hasta.getFullYear() >= 9000;
}

// Datos de plan a asignar al registrar un transportista nuevo.
// Lee el límite de vehículos real del plan PRO desde AkuoConfig (default 5).
// Si se registra antes de PLAN_REGALO_REGISTRO_HASTA → PRO para siempre.
// Si no → PRO hasta fin de mes (comportamiento de respaldo).
export async function datosPlanRegaloAlta(): Promise<{
  plan: string;
  planActivoDesde: Date;
  planActivoHasta: Date;
  vehiculosPermitidos: number;
}> {
  const desde = new Date();
  let vehiculosPermitidos = 5;
  try {
    const config = await akuosplashDb.akuoConfig.findFirst();
    const configs = JSON.parse(config?.planConfigsJson || "{}");
    const pro = configs[PLAN_REGALO];
    if (pro && Number(pro.maxVehiculos) > 0) vehiculosPermitidos = Number(pro.maxVehiculos);
  } catch {}
  const paraSiempre = desde < PLAN_REGALO_REGISTRO_HASTA;
  return {
    plan: PLAN_REGALO,
    planActivoDesde: desde,
    planActivoHasta: paraSiempre ? PLAN_REGALO_PARA_SIEMPRE_HASTA : finDeMesActual(desde),
    vehiculosPermitidos,
  };
}

// Devuelve la config de MP para el SPLIT (cuando el cliente paga por agua en el marketplace).
// Una sola cuenta para todos los planes — la comisión la calcula el backend de AkuoSplash.
// Si mpSplitMode === "none" (Plan Gratis), no se usa MP split → devolver null.
export async function getMpSplitCreds(): Promise<{
  accessToken: string | null;
  publicKey: string | null;
  userId: string | null;
}> {
  await ensureAkuoConfigColumns();
  // 1. Intentar leer de AkuoConfig los campos mpSplit* (los nuevos)
  try {
    const result: any = await akuosplashDb.$queryRawUnsafe(
      `SELECT mpSplitAccessToken, mpSplitPublicKey, mpSplitUserId FROM AkuoConfig WHERE activo = 1 LIMIT 1`
    );
    if (Array.isArray(result) && result.length > 0) {
      const row = result[0];
      return {
        accessToken: row.mpSplitAccessToken || process.env.AKUO_MP_SPLIT_ACCESS_TOKEN || process.env.AKUO_MP_ACCESS_TOKEN || null,
        publicKey: row.mpSplitPublicKey || process.env.AKUO_MP_SPLIT_PUBLIC_KEY || process.env.AKUO_MP_PUBLIC_KEY || null,
        userId: row.mpSplitUserId || process.env.AKUO_MP_SPLIT_USER_ID || process.env.AKUO_MP_USER_ID || null,
      };
    }
  } catch (e: any) {
    console.warn("[getMpSplitCreds] SQL failed, using env vars:", e?.message);
  }
  // 2. Fallback a env vars
  return {
    accessToken: process.env.AKUO_MP_SPLIT_ACCESS_TOKEN || process.env.AKUO_MP_ACCESS_TOKEN || null,
    publicKey: process.env.AKUO_MP_SPLIT_PUBLIC_KEY || process.env.AKUO_MP_PUBLIC_KEY || null,
    userId: process.env.AKUO_MP_SPLIT_USER_ID || process.env.AKUO_MP_USER_ID || null,
  };
}

// Devuelve la config de MP para SUBSCRIPTIONS (cuando el transportista paga por su plan).
// Cuenta separada de la de split. Para testing, pueden ser la misma cuenta.
export async function getMpSubCreds(): Promise<{
  accessToken: string | null;
  publicKey: string | null;
  sandbox: boolean;
}> {
  await ensureAkuoConfigColumns();
  // 1. Intentar leer de AkuoConfig los campos mpSub* (los nuevos)
  try {
    const result: any = await akuosplashDb.$queryRawUnsafe(
      `SELECT mpSubAccessToken, mpSubPublicKey, mpSandbox FROM AkuoConfig WHERE activo = 1 LIMIT 1`
    );
    if (Array.isArray(result) && result.length > 0) {
      const row = result[0];
      const at = row.mpSubAccessToken || process.env.AKUO_MP_SUB_ACCESS_TOKEN || process.env.AKUO_MP_ACCESS_TOKEN || null;
      return {
        accessToken: at,
        publicKey: row.mpSubPublicKey || process.env.AKUO_MP_SUB_PUBLIC_KEY || process.env.AKUO_MP_PUBLIC_KEY || null,
        // mpSandbox=1 → sandbox. En Chile los tokens de prueba empiezan con APP_USR- (no TEST-),
        // así que NO podemos detectar sandbox por el prefijo del token. Usar la flag de la DB.
        sandbox: row.mpSandbox != null ? Number(row.mpSandbox) === 1 : (process.env.AKUO_MP_SANDBOX !== "false"),
      };
    }
  } catch (e: any) {
    console.warn("[getMpSubCreds] SQL failed, using env vars:", e?.message);
  }
  // 2. Fallback a env vars
  const at = process.env.AKUO_MP_SUB_ACCESS_TOKEN || process.env.AKUO_MP_ACCESS_TOKEN || null;
  return {
    accessToken: at,
    publicKey: process.env.AKUO_MP_SUB_PUBLIC_KEY || process.env.AKUO_MP_PUBLIC_KEY || null,
    // Si el token empieza con TEST- es sandbox (otros países). Si no, respetar AKUO_MP_SANDBOX.
    sandbox: at ? at.startsWith("TEST-") : (process.env.AKUO_MP_SANDBOX !== "false"),
  };
}

// Legacy: getMpCredsForSplitMode — mantener por compat, pero redirige a getMpSplitCreds.
// El parámetro `mode` ya no afecta qué cuenta se usa (todos los modos no-"none" usan la misma cuenta split).
export type MpAccountKind = "instant" | "10day";

export async function getMpCredsForSplitMode(mode: MpSplitMode): Promise<{
  accessToken: string | null;
  publicKey: string | null;
  userId: string | null;
  accountKind: MpAccountKind | null;
}> {
  if (mode === "none") return { accessToken: null, publicKey: null, userId: null, accountKind: null };
  const creds = await getMpSplitCreds();
  return { ...creds, accountKind: "instant" }; // el accountKind ya no es relevante
}
