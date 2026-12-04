// Descubre el SMTP_USER: prueba auth SMTP de Gmail con la App Password dada
// contra varios candidatos. El que autentica es la cuenta principal.
// Uso: AKUO_SMTP_PASS="xxxx xxxx xxxx xxxx" node scripts/test-smtp-auth.cjs
const nodemailer = require("nodemailer");

const PASS = process.env.AKUO_SMTP_PASS;
if (!PASS) { console.error("Falta AKUO_SMTP_PASS en el entorno"); process.exit(1); }

const CANDIDATOS = [
  "admin@akuosplash.cl",
  "akuobara@akuosplash.cl",
  "akuobara@gmail.com",
  "noreply@akuosplash.cl",
];

(async () => {
  let ganador = null;
  for (const user of CANDIDATOS) {
    const t = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user, pass: PASS },
    });
    try {
      await t.verify();
      console.log(`✅ AUTH OK  → ${user}`);
      ganador = user;
    } catch (e) {
      const msg = String(e.message || e).split("\n")[0].slice(0, 90);
      console.log(`❌ fail     → ${user}  (${msg})`);
    }
    t.close();
  }
  if (!ganador) {
    console.log("\nNingún candidato autenticó. Revisar App Password / cuenta.");
    process.exit(2);
  }
  console.log(`\n→ SMTP_USER = ${ganador}`);
  process.exit(0);
})();
