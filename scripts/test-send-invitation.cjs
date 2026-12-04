// Test end-to-end del envío de invitación chofer vía SMTP Gmail.
// Valida: auth (contacto@akuosplash.cl) + From alias (noreply@akuosplash.cl) + entrega real.
// Uso: AKUO_SMTP_PASS="xxxx xxxx xxxx xxxx" node scripts/test-send-invitation.cjs
const nodemailer = require("nodemailer");

const PASS = process.env.AKUO_SMTP_PASS;
if (!PASS) { console.error("Falta AKUO_SMTP_PASS"); process.exit(1); }

const SMTP_USER = "contacto@akuosplash.cl";
const SMTP_FROM = "AkuoSplash <noreply@akuosplash.cl>";
const TO = process.env.AKUO_TEST_TO || "akuobara@gmail.com";
const LINK = "https://akuosplash.cl/akuosplash/invitacion-chofer?token=TEST-SMTP-123";

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const html = `<!DOCTYPE html>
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
            <div style="font-size:24px;font-weight:700;color:#0f172a;margin:0 0 8px;">¡Transportista Test te invita! 🚚</div>
            <p style="font-size:15px;color:#475569;line-height:1.6;margin:0 0 24px;">
              <strong style="color:#0f172a;">Transportista Test</strong> te invitó a ser chofer en AkuoSplash.
              Para aceptar y crear tu cuenta, hacé clic en el botón:
            </p>
            <div style="text-align:center;margin:28px 0;">
              <a href="${escapeHtml(LINK)}" style="display:inline-block;background:#0ea5e9;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:12px 28px;border-radius:8px;">Aceptar invitación y registrarme</a>
            </div>
            <p style="font-size:13px;color:#64748b;line-height:1.6;margin:24px 0 0;">
              El link expira en 7 días. Si no esperabas esta invitación, ignorá este correo.
            </p>
            <p style="font-size:12px;color:#94a3b8;line-height:1.5;margin:16px 0 0;border-top:1px dashed #e2e8f0;padding-top:12px;">
              ⚙️ Email de prueba — valida SMTP Gmail (From: noreply@akuosplash.cl, auth: contacto@akuosplash.cl).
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

(async () => {
  const t = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    requireTLS: true,
    auth: { user: SMTP_USER, pass: PASS },
  });
  try {
    const info = await t.sendMail({
      from: SMTP_FROM,
      to: TO,
      subject: "[TEST AkuoSplash] Invitación chofer — SMTP Gmail funcionando",
      html,
    });
    console.log(`✅ Enviado a ${TO}`);
    console.log(`   messageId: ${info.messageId}`);
    console.log(`   response: ${String(info.response).slice(0, 80)}`);
    console.log(`   from: ${SMTP_FROM}`);
    console.log(`\nRevisá la bandeja de ${TO} (y spam/promo). Debe llegar de "AkuoSplash <noreply@akuosplash.cl>".`);
  } catch (e) {
    console.log("❌ Falló el envío:", String(e.message).split("\n").slice(0, 3).join(" | "));
    process.exit(2);
  } finally {
    t.close();
  }
})();
