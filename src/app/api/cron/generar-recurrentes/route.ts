import { NextRequest, NextResponse } from "next/server";
import { generarRecurrentesVencidos } from "@/lib/generar-recurrentes";

// GET /api/cron/generar-recurrentes
// Cron job que genera pedidos a partir de pedidos recurrentes vencidos.
// Se puede llamar con un cron externo (Render cron job, uptime pinger, etc.)
// o manualmente. Protegido con CRON_SECRET para que no cualquiera lo llame.
//
// La lógica vive en src/lib/generar-recurrentes.ts y la comparten:
//   - este cron (todos los duenos)
//   - GET /api/pedidos (AljibeApp: solo el dueno de la sesión)
//   - GET /api/akuosplash/pedidos (portal: solo el dueno vinculado)
// El helper tiene dedup por (pedidoRecurrenteId + fechaSolicitada), así que
// llamarlo varias veces el mismo día es seguro (no duplica pedidos).
export async function GET(req: NextRequest) {
  // Verificar secret (opcional, para que no cualquiera lo llame)
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const ahora = new Date();
    const { generados, totalRecurrentes } = await generarRecurrentesVencidos();
    return NextResponse.json({
      ok: true,
      generados,
      totalRecurrentes,
      fecha: ahora.toISOString(),
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Error al generar recurrentes" }, { status: 500 });
  }
}
