// Resetea la password de chofertest1@akuosplash.test (cuenta de test) para verificación visual.
// Usa scrypt salt:hash (formato que el login route verifica).
const crypto = require("crypto");
const RENDER_KEY = "rnd_hU2AJiqQUliPGCvIl5duCr1YwfP7";
const SERVICE_ID = "srv-dbh705uc6qcc73fqd620";
const NEW_PASS = "AkuoTest123!";
const EMAIL = "chofertest1@akuosplash.test";

async function getEnvs() {
  const envs = {}; let cursor = null;
  for (let i = 0; i < 5; i++) {
    const url = `https://api.render.com/v1/services/${SERVICE_ID}/env-vars?limit=100` + (cursor ? `&cursor=${cursor}` : "");
    const r = await fetch(url, { headers: { Authorization: `Bearer ${RENDER_KEY}`, Accept: "application/json" } });
    const data = await r.json();
    for (const item of data) { const ev = item.envVar || {}; if (ev.key) envs[ev.key] = ev.value; }
    const last = data.length ? data[data.length - 1].cursor : null;
    if (last && last !== cursor) cursor = last; else break;
  }
  return envs;
}
(async () => {
  const envs = await getEnvs();
  const { createClient } = require('@libsql/client');
  const db = createClient({ url: envs.AKUOSPLASH_DATABASE_URL || envs.DATABASE_URL, authToken: envs.DATABASE_AUTH_TOKEN });
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(NEW_PASS, salt, 64).toString("hex");
  const passwordHash = `${salt}:${hash}`;
  await db.execute({ sql: "UPDATE AkuoUsuario SET passwordHash = ?, activo = 1 WHERE email = ?", args: [passwordHash, EMAIL] });
  // Confirmar
  const r = await db.execute({ sql: "SELECT email, rol, activo, transportistaId, passwordHash IS NOT NULL AS tienePass FROM AkuoUsuario WHERE email = ?", args: [EMAIL] });
  const u = r.rows[0];
  console.log(`Reset OK: ${u.email} rol=${u.rol} activo=${u.activo} transportistaId=${u.transportistaId} pass=${u.tienePass ? "sí" : "no"}`);
  console.log(`Login: ${EMAIL} / ${NEW_PASS}`);
  process.exit(0);
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
