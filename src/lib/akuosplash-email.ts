/**
 * Email transaccional vía SMTP (Gmail / Google Workspace) con nodemailer.
 *
 * Variables de entorno (panel del host / Render):
 * - SMTP_HOST   → "smtp.gmail.com"
 * - SMTP_PORT   → "587" (STARTTLS)
 * - SMTP_USER   → cuenta principal de Google Workspace (la que generó la App Password).
 *                 Un alias NO tiene su propia App Password: se autentica con la cuenta principal.
 * - SMTP_PASS   → App Password de 16 chars generada en la cuenta principal (con 2FA activado).
 * - SMTP_FROM   → remitente visible (el alias), ej. "AkuoSplash <noreply@akuosplash.cl>".
 *                 Si no se setea, se usa SMTP_USER como remitente.
 *
 * Si falta SMTP_USER o SMTP_PASS, NO se envían emails (no rompe el flujo de pago ni de invitación:
 * el llamador recibe false y, en el caso de invitación chofer, devuelve el link para compartir manual).
 */
import nodemailer from "nodemailer";
import { randomBytes } from "crypto";
import { akuosplashDb } from "@/lib/akuosplash-db";

let transporter: nodemailer.Transporter | null = null;

/** Transporte SMTP reutilizable (singleton). Null si no hay credenciales. */
function getTransport(): nodemailer.Transporter | null {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.SMTP_PORT) || 587,
      secure: (Number(process.env.SMTP_PORT) || 587) === 465, // true solo para 465 (TLS implícito)
      auth: { user, pass },
      requireTLS: true, // Gmail 587 exige STARTTLS
    });
  }
  return transporter;
}

/** Remitente visible: el alias si está seteado, sino la cuenta principal. */
function getFrom(): string {
  return process.env.SMTP_FROM || process.env.SMTP_USER || "noreply@akuosplash.cl";
}

/** True si hay credenciales SMTP configuradas (para mostrar estado en el panel admin si hace falta). */
export function emailConfigurado(): boolean {
  return !!(process.env.SMTP_USER && process.env.SMTP_PASS);
}

const NOMBRES_PLAN: Record<string, string> = {
  free: "Gratis",
  pro: "Pro",
  premium: "Premium",
  enterprise: "Enterprise",
};

function nombrePlan(slug: string): string {
  return NOMBRES_PLAN[slug] || slug.charAt(0).toUpperCase() + slug.slice(1);
}

const TIPO_PAGO: Record<string, string> = {
  VD: "Débito",
  VC: "Crédito",
  VP: "Prepaga",
  SI: "Sin operación",
};

function tipoPago(code?: string): string {
  if (!code) return "";
  return TIPO_PAGO[code] || code;
}

/** Formatea pesos chilenos: 7990 → "$7.990" */
function formatCLP(monto: number): string {
  return "$" + Math.round(monto).toLocaleString("es-CL");
}

/** ISO/string → "02/12/2026 15:30" (o "02/12/2026" si no hay hora) */
function formatFecha(input?: string | Date): string {
  if (!input) return "—";
  try {
    const d = typeof input === "string" ? new Date(input) : input;
    if (isNaN(d.getTime())) return String(input);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
  } catch {
    return String(input);
  }
}

/** Solo la fecha (sin hora) — para vencimientos de plan: "02/01/2027" */
function formatFechaSolo(input?: string | Date): string {
  if (!input) return "—";
  try {
    const d = typeof input === "string" ? new Date(input) : input;
    if (isNaN(d.getTime())) return String(input);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  } catch {
    return String(input);
  }
}

export interface DatosConfirmacionPago {
  email: string;
  nombre: string;
  plan: string;            // slug (pro, premium, enterprise, free)
  ciclo: string;           // "mensual" | "anual"
  monto: number;           // CLP cobrado
  hasta: Date;             // fecha hasta la que queda activo el plan
  authorizationCode?: string | null;
  buyOrder?: string;
  cardType?: string;       // Visa, MasterCard, AmericanExpress, ...
  cardLast4?: string;      // últimos 4 dígitos
  paymentTypeCode?: string; // VD, VC, VP
  installments?: number;   // 0 = sin cuotas
  transactionDate?: string;
}

/**
 * Envía el email de confirmación de pago a la dirección del usuario.
 * Devuelve true si se envió, false si falló o no había credenciales SMTP.
 * NUNCA lanza — el llamador puede ignorar el retorno sin riesgo de romper el flujo.
 */
export async function enviarConfirmacionPago(datos: DatosConfirmacionPago): Promise<boolean> {
  const transport = getTransport();
  if (!transport) {
    console.warn("[email] SMTP_USER/SMTP_PASS no configurados — se omite email de confirmación de pago.");
    return false;
  }

  const plan = nombrePlan(datos.plan);
  const cicloLabel = datos.ciclo === "anual" ? "Anual" : "Mensual";
  const cuotasLabel =
    datos.installments && datos.installments > 0
      ? `En ${datos.installments} cuota${datos.installments > 1 ? "s" : ""} sin interés`
      : "Pago en una sola cuota";

  try {
    const info = await transport.sendMail({
      from: getFrom(),
      to: datos.email,
      subject: `Pago confirmado — Plan ${plan} ${cicloLabel} activado`,
      html: templateConfirmacionPago({ datos, plan, cicloLabel, cuotasLabel }),
    });
    console.log(`[email] confirmación de pago enviada a ${datos.email} (orden ${datos.buyOrder}) messageId=${info.messageId}`);
    return true;
  } catch (e) {
    console.error("[email confirmación] excepción:", e);
    return false;
  }
}

export interface DatosTrialIniciado {
  email: string;
  nombre: string;
  plan: string;            // slug (pro, premium)
  hasta: Date;             // fin del mes de prueba
  buyOrder?: string;
}

/**
 * Envía el email de inicio del mes de prueba gratis.
 * Devuelve true si se envió, false si falló o no había credenciales SMTP.
 * NUNCA lanza — el llamador puede ignorar el retorno sin riesgo de romper el flujo.
 */
export async function enviarTrialIniciado(datos: DatosTrialIniciado): Promise<boolean> {
  const transport = getTransport();
  if (!transport) {
    console.warn("[email] SMTP_USER/SMTP_PASS no configurados — se omite email de inicio de trial.");
    return false;
  }

  const plan = nombrePlan(datos.plan);
  const fechaFin = datos.hasta.toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" });

  try {
    const info = await transport.sendMail({
      from: getFrom(),
      to: datos.email,
      subject: `🎉 Tu mes de prueba gratis del Plan ${plan} comenzó`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #1f2937;">
          <h2 style="color: #059669; margin-bottom: 8px;">¡Tu mes de prueba gratis comenzó, ${datos.nombre}! 🎁</h2>
          <p style="margin: 0 0 16px;">Ya tenés acceso completo al <strong>Plan ${plan}</strong> de AkuoSplash, sin costo, hasta el <strong>${fechaFin}</strong>.</p>
          <div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; padding: 12px 16px; margin-bottom: 16px;">
            <p style="margin: 0 0 8px;"><strong>Qué pasa al terminar tu prueba:</strong></p>
            <ul style="margin: 0; padding-left: 20px;">
              <li>Tu plan vuelve a Gratis automáticamente.</li>
              <li>No se te cobrará nada sin tu confirmación: cada renovación se paga desde la app con Webpay.</li>
              <li>Para no perder los beneficios, renová desde la pestaña <strong>Subscripción</strong> de la app.</li>
            </ul>
          </div>
          <p style="margin: 0; color: #6b7280; font-size: 13px;">
            La validación de tu tarjeta ($1.000) ya fue reembolsada a tu cuenta${datos.buyOrder ? ` (orden ${datos.buyOrder})` : ""}.
          </p>
        </div>
      `,
    });
    console.log(`[email] inicio de trial enviado a ${datos.email} (orden ${datos.buyOrder}) messageId=${info.messageId}`);
    return true;
  } catch (e) {
    console.error("[email trial] excepción:", e);
    return false;
  }
}

/** Template HTML inline-styled para máxima compatibilidad con clientes de email. */
export function templateConfirmacionPago(args: {
  datos: DatosConfirmacionPago;
  plan: string;
  cicloLabel: string;
  cuotasLabel: string;
}): string {
  const { datos, plan, cicloLabel, cuotasLabel } = args;
  const tarjeta =
    datos.cardType || datos.cardLast4
      ? `${datos.cardType || "Tarjeta"}${datos.cardLast4 ? ` ····${datos.cardLast4}` : ""}${
          datos.paymentTypeCode ? ` (${tipoPago(datos.paymentTypeCode)})` : ""
        }`
      : "—";

  const fila = (label: string, valor: string) => `
    <tr>
      <td style="padding:10px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#64748b;border-bottom:1px solid #f1f5f9;width:55%;">${label}</td>
      <td style="padding:10px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;font-weight:600;text-align:right;border-bottom:1px solid #f1f5f9;">${valor}</td>
    </tr>`;

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f8fafc;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:24px 0;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background:#0ea5e9;padding:28px 32px;text-align:center;">
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">AkuoSplash</div>
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#e0f2fe;margin-top:4px;">Agua a domicilio en Chile</div>
          </td>
        </tr>

        <!-- Cuerpo -->
        <tr>
          <td style="padding:32px;">
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:26px;font-weight:700;color:#0f172a;margin:0 0 8px;">¡Pago confirmado! ✅</div>
            <p style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#475569;line-height:1.6;margin:0 0 24px;">
              Hola <strong style="color:#0f172a;">${escapeHtml(datos.nombre)}</strong>, recibimos tu pago y tu plan ya está activo.
              Aquí tienes el comprobante de la transacción.
            </p>

            <!-- Resumen del plan -->
            <div style="background:#ecfeff;border:1px solid #cffafe;border-radius:8px;padding:18px 20px;margin:0 0 24px;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#0e7490;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px;">Plan activado</div>
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:700;color:#0f172a;">Plan ${escapeHtml(plan)} · ${escapeHtml(cicloLabel)}</div>
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#475569;margin-top:4px;">
                Válido hasta el <strong style="color:#0f172a;">${formatFechaSolo(datos.hasta)}</strong>
              </div>
            </div>

            <!-- Tabla recibo -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">
              ${fila("Plan", escapeHtml(plan) + " (" + escapeHtml(cicloLabel) + ")")}
              ${fila("Monto pagado", `<span style="font-size:16px;color:#0ea5e9;">${formatCLP(datos.monto)}</span>`)}
              ${fila("Fecha del pago", formatFecha(datos.transactionDate))}
              ${fila("Válido hasta", formatFechaSolo(datos.hasta))}
              ${fila("Tarjeta", escapeHtml(tarjeta))}
              ${fila("Cuotas", escapeHtml(cuotasLabel))}
              ${fila("Código de autorización", escapeHtml(datos.authorizationCode || "—"))}
              ${fila("Orden de compra", escapeHtml(datos.buyOrder || "—"))}
            </table>

            <p style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#64748b;line-height:1.6;margin:24px 0 0;">
              Guarda este correo como comprobante. Si vas a usarlo para tu contabilidad,
              el monto y la fecha de arriba corresponden al pago procesado por Transbank Webpay.
            </p>

            <!-- CTA -->
            <div style="text-align:center;margin:28px 0 8px;">
              <a href="https://akuosplash.cl/akuosplash/transportista?tab=subscripcion"
                 style="display:inline-block;background:#0ea5e9;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;text-decoration:none;padding:12px 28px;border-radius:8px;">
                Ver mi suscripción
              </a>
            </div>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#f8fafc;padding:20px 32px;border-top:1px solid #f1f5f9;">
            <p style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#94a3b8;line-height:1.5;margin:0;text-align:center;">
              Este email se envió automáticamente tras confirmarse tu pago en AkuoSplash.<br>
              AkuoSplash es una marca de Akuologistic SpA · akuosplash.cl
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Email de invitación para que un chofer complete su registro.
 * Devuelve true si se envió al chofer, false si no había credenciales SMTP o falló el envío.
 * En ese caso el llamador devuelve el link para compartir manualmente.
 */
export async function enviarInvitacionChofer(args: {
  email: string;
  nombreTransportista: string;
  link: string;
}): Promise<boolean> {
  const transport = getTransport();
  if (!transport) {
    console.warn("[email] SMTP_USER/SMTP_PASS no configurados — se omite email de invitación chofer.");
    return false;
  }
  try {
    const info = await transport.sendMail({
      from: getFrom(),
      to: args.email,
      subject: `${args.nombreTransportista} te invitó a ser chofer en AkuoSplash`,
      html: templateInvitacionChofer(args),
    });
    console.log(`[email] invitación chofer enviada a ${args.email} messageId=${info.messageId}`);
    return true;
  } catch (e) {
    console.error("[email invitación chofer] excepción:", e);
    return false;
  }
}

function templateInvitacionChofer(args: {
  email: string;
  nombreTransportista: string;
  link: string;
}): string {
  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:24px 0;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#0ea5e9;padding:28px 32px;text-align:center;">
            <div style="font-size:22px;font-weight:700;color:#ffffff;">AkuoSplash</div>
            <div style="font-size:12px;color:#e0f2fe;margin-top:4px;">Agua a domicilio en Chile</div>
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">
            <div style="font-size:24px;font-weight:700;color:#0f172a;margin:0 0 8px;">¡${escapeHtml(args.nombreTransportista)} te invita! 🚚</div>
            <p style="font-size:15px;color:#475569;line-height:1.6;margin:0 0 24px;">
              <strong style="color:#0f172a;">${escapeHtml(args.nombreTransportista)}</strong> te invitó a ser chofer en AkuoSplash.
              Para aceptar y crear tu cuenta, hacé clic en el botón:
            </p>
            <div style="text-align:center;margin:28px 0;">
              <a href="${escapeHtml(args.link)}" style="display:inline-block;background:#0ea5e9;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:12px 28px;border-radius:8px;">Aceptar invitación y registrarme</a>
            </div>
            <p style="font-size:13px;color:#64748b;line-height:1.6;margin:24px 0 0;">
              El link expira en 7 días. Si no esperabas esta invitación, ignorá este correo.
            </p>
          </td>
        </tr>
        <tr>
          <td style="background:#f8fafc;padding:20px 32px;border-top:1px solid #f1f5f9;">
            <p style="font-size:12px;color:#94a3b8;line-height:1.5;margin:0;text-align:center;">
              AkuoSplash es una marca de Akuologistic SpA · akuosplash.cl
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ==================== Bienvenida + verificación de correo ====================

/** URL pública de la app (para armar links de verificación). */
function appBaseUrl(): string {
  const appUrl = process.env.APP_URL || process.env.NEXTAUTH_URL;
  return (appUrl || "https://akuosplash.cl").replace(/\/$/, "");
}

export interface DatosBienvenida {
  email: string;
  nombre: string;
  rol?: string;                                    // "transportista" | "cliente" | ...
  planRegalo?: { plan: string; hasta: Date } | null; // PRO gratis (para siempre si hasta es sentinel 9999)
  linkVerificacion?: string | null;                 // null = correo ya verificado (OAuth)
}

/**
 * Email de bienvenida: verifica el correo (si aplica) e informa el plan PRO
 * de regalo hasta fin de mes. Devuelve true si se envió; NUNCA lanza.
 */
export async function enviarEmailBienvenida(datos: DatosBienvenida): Promise<boolean> {
  const transport = getTransport();
  if (!transport) {
    console.warn("[email] SMTP_USER/SMTP_PASS no configurados — se omite email de bienvenida.");
    return false;
  }
  try {
    const info = await transport.sendMail({
      from: getFrom(),
      to: datos.email,
      subject: datos.planRegalo
        ? (datos.planRegalo.hasta.getFullYear() >= 9000
            ? `🎉 Bienvenido a AkuoSplash — Plan PRO gratis PARA SIEMPRE`
            : `🎉 Bienvenido a AkuoSplash — Plan PRO de regalo hasta el ${datos.planRegalo.hasta.toLocaleDateString("es-CL")}`)
        : "🎉 Bienvenido a AkuoSplash",
      html: templateBienvenida(datos),
    });
    console.log(`[email] bienvenida enviada a ${datos.email} messageId=${info.messageId}`);
    return true;
  } catch (e) {
    console.error("[email bienvenida] excepción:", e);
    return false;
  }
}

function templateBienvenida(datos: DatosBienvenida): string {
  const esParaSiempre = !!datos.planRegalo && datos.planRegalo.hasta.getFullYear() >= 9000;
  const fechaFin = datos.planRegalo?.hasta.toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" });
  const verificacion = datos.linkVerificacion
    ? `
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:18px 20px;margin:0 0 24px;">
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#92400e;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px;">Paso 1 · Verificá tu correo</div>
        <p style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#475569;line-height:1.6;margin:0 0 16px;">
          Confirmá tu dirección de email con un clic para asegurar que lleguen los avisos de tus pedidos:
        </p>
        <div style="text-align:center;margin:0 0 8px;">
          <a href="${escapeHtml(datos.linkVerificacion)}" style="display:inline-block;background:#f59e0b;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;text-decoration:none;padding:12px 28px;border-radius:8px;">Verificar mi correo</a>
        </div>
        <p style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#92400e;margin:0;">
          El link expira en 48 horas. Si no funciona, pedí uno nuevo desde la app.
        </p>
      </div>`
    : `
      <p style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#475569;line-height:1.6;margin:0 0 24px;">
        Tu correo ya quedó <strong style="color:#0f172a;">verificado</strong> — no tenés que hacer nada más.
      </p>`;

  const regalo = datos.planRegalo
    ? `
      <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:18px 20px;margin:0 0 24px;">
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#0e7490;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px;">Regalo de lanzamiento 🎁</div>
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:700;color:#0f172a;">Plan ${escapeHtml(datos.planRegalo.plan.toUpperCase())} gratis ${esParaSiempre ? "para siempre" : `hasta el ${fechaFin}`}</div>
        <ul style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#475569;line-height:1.7;margin:12px 0 0;padding-left:20px;">
          <li><strong>Sin cargos y sin datos de pago</strong>: no te pedimos tarjeta (100% de descuento).</li>
          <li>Todos los beneficios PRO: hasta 5 vehículos, equipo de choferes, menor comisión y prioridad en el marketplace.</li>
          ${esParaSiempre
            ? "<li><strong>Acceso de por vida</strong>: te registraste dentro del período de promoción, así que conservás PRO para siempre.</li>"
            : "<li>Al terminar, pasás al plan <strong>Gratis</strong> automáticamente — sin cobros sorpresa.</li>"}
        </ul>
      </div>`
    : "";

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:24px 0;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#0ea5e9;padding:28px 32px;text-align:center;">
            <div style="font-size:22px;font-weight:700;color:#ffffff;">AkuoSplash</div>
            <div style="font-size:12px;color:#e0f2fe;margin-top:4px;">Agua a domicilio en Chile</div>
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">
            <div style="font-size:24px;font-weight:700;color:#0f172a;margin:0 0 8px;">¡Bienvenido, ${escapeHtml(datos.nombre)}! 🎉</div>
            <p style="font-size:15px;color:#475569;line-height:1.6;margin:0 0 24px;">
              Tu cuenta de AkuoSplash ya está creada${datos.rol ? ` como <strong style="color:#0f172a;">${escapeHtml(datos.rol)}</strong>` : ""}.
              ${datos.planRegalo ? "Ya podés usar la app con todos los beneficios activos." : "Ya podés pedir agua a domicilio con entrega programada."}
            </p>
            ${verificacion}
            ${regalo}
            <div style="text-align:center;margin:28px 0 8px;">
              <a href="https://akuosplash.cl" style="display:inline-block;background:#0ea5e9;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:12px 28px;border-radius:8px;">Entrar a la app</a>
            </div>
          </td>
        </tr>
        <tr>
          <td style="background:#f8fafc;padding:20px 32px;border-top:1px solid #f1f5f9;">
            <p style="font-size:12px;color:#94a3b8;line-height:1.5;margin:0;text-align:center;">
              AkuoSplash es una marca de Akuologistic SpA · akuosplash.cl
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * Genera el token de verificación, lo guarda en el usuario y envía el email
 * de bienvenida con el link. Devuelve true si el email se envió; NUNCA lanza.
 */
export async function iniciarVerificacionEmail(args: {
  userId: string;
  email: string;
  nombre: string;
  rol?: string;
  planRegalo?: { plan: string; hasta: Date } | null;
}): Promise<boolean> {
  try {
    const token = randomBytes(32).toString("hex");
    const expira = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 horas
    await akuosplashDb.akuoUsuario.update({
      where: { id: args.userId },
      data: { emailVerificacionToken: token, emailVerificacionExpira: expira },
    });
    const link = `${appBaseUrl()}/api/akuosplash/auth/verificar-email?token=${token}`;
    return await enviarEmailBienvenida({
      email: args.email,
      nombre: args.nombre,
      rol: args.rol,
      planRegalo: args.planRegalo || null,
      linkVerificacion: link,
    });
  } catch (e) {
    console.error("[email verificación] excepción:", e);
    return false;
  }
}
