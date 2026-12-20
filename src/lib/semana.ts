// Cálculo del periodo semanal de trabajo para choferes — configurable.
// Archivo PURAMENTE sin dependencia de DB: seguro para importar desde cliente y servidor.
//
// Esquemas soportados:
//   - diaCierreSemana = 6 (sábado)  → semana Dom-Sáb  (viejo, default)
//   - diaCierreSemana = 0 (domingo) → semana Lun-Dom  (nuevo)
//   - día de CIERRE = el último día de la semana. El día de INICIO es el siguiente.
//
// Transición (una sola vez): ventana de 8 días [transicionSemanaInicio, transicionSemanaFin]
// para cambiar de esquema sin perder ningún día. Ej: pasar de Dom-Sáb a Lun-Dom
// seteando transicion 2026-12-13 (dom) → 2026-12-20 (dom): esa semana abarca 8 días
// y desde el lunes siguiente arranca el Lun-Dom normal.
//
// Todo el cálculo usa zona horaria de Chile (America/Santiago): 00:00 Chile = 04:00 UTC.
// Los Date que devuelve están en UTC pero alineados a medianoche Chile.

export interface SemanaConfig {
  // 0=domingo, 1=lunes, ..., 6=sábado. Día de CIERRE de la semana.
  diaCierreSemana: number;
  // Inicio de la semana de transición (medianoche Chile del primer día).
  transicionSemanaInicio?: Date | null;
  // Día de CIERRE de la semana de transición (inclusive). La ventana = [inicio, fin+1 00:00).
  transicionSemanaFin?: Date | null;
}

export const DEFAULT_SEMANA_CONFIG: SemanaConfig = {
  diaCierreSemana: 6, // sábado → Dom-Sáb (viejo comportamiento)
  transicionSemanaInicio: null,
  transicionSemanaFin: null,
};

const MS_DIA = 24 * 60 * 60 * 1000;

// "Hoy" en zona horaria Chile (America/Santiago).
export function chileNow(): Date {
  return new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
}

// 00:00 Chile de y/m/d → representado como 04:00 UTC.
export function chileDayStart(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m, d, 4, 0, 0));
}

// 00:00 del día SIGUIENTE Chile (fin exclusive).
export function chileDayEnd(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m, d + 1, 4, 0, 0));
}

// Normaliza cualquier Date a su medianoche Chile (04:00 UTC).
// Útil para los transicionSemana* que vienen de la DB (pueden tener hora arbitraria).
function toChileMidnight(date: Date): Date {
  const cl = new Date(date.toLocaleString("en-US", { timeZone: "America/Santiago" }));
  return chileDayStart(cl.getFullYear(), cl.getMonth(), cl.getDate());
}

// Día de INICIO de la semana = (diaCierreSemana + 1) % 7.
//   6 (sábado)  → 0 (domingo) → Dom-Sáb
//   0 (domingo) → 1 (lunes)   → Lun-Dom
export function diaInicioSemana(diaCierreSemana: number): number {
  return (diaCierreSemana + 1) % 7;
}

// Devuelve { inicio, finExclusive } de la ventana de transición, o null si no está definida.
export function ventanaTransicion(cfg: SemanaConfig): { inicio: Date; fin: Date } | null {
  if (!cfg.transicionSemanaInicio || !cfg.transicionSemanaFin) return null;
  const inicio = toChileMidnight(cfg.transicionSemanaInicio);
  // fin = día de CIERRE inclusive → fin exclusive = medianoche del día siguiente.
  const finCl = new Date(cfg.transicionSemanaFin.toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const fin = chileDayEnd(finCl.getFullYear(), finCl.getMonth(), finCl.getDate());
  return { inicio, fin };
}

// Núcleo: medianoche Chile de INICIO de la semana que contiene `anchorCL`.
function weekStartFor(anchorCL: Date, cfg: SemanaConfig): Date {
  const vt = ventanaTransicion(cfg);
  if (vt && anchorCL.getTime() >= vt.inicio.getTime() && anchorCL.getTime() < vt.fin.getTime()) {
    return vt.inicio; // semana de transición (8 días)
  }

  const inicioConfig = diaInicioSemana(cfg.diaCierreSemana);
  // Antes de la transición → esquema viejo Dom-Sáb (inicio=0) sin importar el config actual.
  // Durante/después de la transición → esquema configurado.
  const enEsquemaViejo = vt ? anchorCL.getTime() < vt.inicio.getTime() : false;
  const inicio = enEsquemaViejo ? 0 : inicioConfig;

  const dow = (anchorCL.getDay() - inicio + 7) % 7;
  return chileDayStart(anchorCL.getFullYear(), anchorCL.getMonth(), anchorCL.getDate() - dow);
}

// Rango completo de la semana para un offset relativo a `todayCL`.
// offset=0 → semana actual; offset=-1 → semana anterior; etc.
export function rangoSemana(
  offset: number,
  cfg: SemanaConfig,
  todayCL: Date = chileNow()
): { start: Date; end: Date; label: string } {
  const anchor = new Date(todayCL);
  anchor.setDate(anchor.getDate() + 7 * offset);

  const start = weekStartFor(anchor, cfg);

  // Fin: si es la semana de transición → fin de la ventana; sino → start + 7 días.
  const vt = ventanaTransicion(cfg);
  const esTransicion = !!(vt && start.getTime() === vt.inicio.getTime());
  const end = esTransicion ? vt!.fin : new Date(start.getTime() + 7 * MS_DIA);

  // Etiqueta con fechas Chile (inicio → cierre).
  const inicioCl = new Date(start.toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const finInclusiveCl = new Date(new Date(end.getTime() - MS_DIA).toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const fmt = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}`;
  const prefix = esTransicion ? "Semana transición " : "Semana ";
  const label = `${prefix}${fmt(inicioCl)} - ${fmt(finInclusiveCl)}/${finInclusiveCl.getFullYear()}`;

  return { start, end, label };
}
