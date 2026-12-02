// scripts/preview-email.ts
// Genera un preview visual del email de confirmación de pago con datos mock,
// lo guarda como HTML + lo renderiza a PNG con Playwright para verificación.
import { writeFileSync, mkdirSync } from "fs";
import { chromium } from "playwright";
import { templateConfirmacionPago } from "../src/lib/akuosplash-email";

// Datos mock realistas: transportista paga Plan Pro mensual con Visa débito.
const datos = {
  email: "juan.perez@example.com",
  nombre: "Juan Pérez",
  plan: "pro",
  ciclo: "mensual",
  monto: 7990,
  hasta: new Date(2027, 0, 2, 0, 0, 0), // 02/01/2027
  authorizationCode: "123456",
  buyOrder: "AKSABCD1234XYZ",
  cardType: "Visa",
  cardLast4: "4242",
  paymentTypeCode: "VD",
  installments: 0,
  transactionDate: "2026-12-02T15:30:00.000Z",
};

const plan = "Pro";
const cicloLabel = "Mensual";
const cuotasLabel = "Pago en una sola cuota";

const html = templateConfirmacionPago({ datos, plan, cicloLabel, cuotasLabel });

mkdirSync("/home/z/my-project/download", { recursive: true });
writeFileSync("/home/z/my-project/download/preview-email.html", html);
writeFileSync("/tmp/preview-email.html", html);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 600, height: 1400 } });
  await page.setContent(html, { waitUntil: "networkidle" });
  await page.screenshot({ path: "/tmp/preview-email.png", fullPage: true });
  await browser.close();
  console.log("Preview renderizado → /tmp/preview-email.png + download/preview-email.html");
})();
