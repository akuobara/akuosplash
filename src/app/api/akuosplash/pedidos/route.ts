import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope } from "@/lib/akuo-scope";
import { akuoResolveDuenoAljibeId } from "@/lib/akuo-aljibe-link";
import { db } from "@/lib/db";
import { generarRecurrentesVencidos } from "@/lib/generar-recurrentes";

// GET /api/akuosplash/pedidos — lista de pedidos internos del transportista
//
// Con vínculo a AljibeApp (link duenoAljibeId o match de nombre de negocio):
//   1. Genera los pedidos recurrentes vencidos del dueño vinculado (mismo
//      helper que el cron y que GET /api/pedidos — dedup, seguro).
//      En Render no corre el cron de vercel.json, así que este GET es uno de
//      los disparadores naturales de generación.
//   2. Devuelve SUS pedidos reales de la tabla principal Pedido (con cliente,
//      chofer, entrega, etc.), igual que la app principal.
// Sin vínculo: comportamiento Akuo* original (tablas del portal).
export async function GET() {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;

  const duenoAljibeId = await akuoResolveDuenoAljibeId(scope);

  if (duenoAljibeId) {
    // Generar recurrentes vencidos del dueño vinculado (no bloquea la lectura).
    try {
      await generarRecurrentesVencidos(duenoAljibeId);
    } catch (e) {
      console.error("generarRecurrentesVencidos (portal):", e);
    }

    const pedidos = await db.pedido.findMany({
      where: { duenoId: duenoAljibeId },
      orderBy: [{ fechaSolicitada: "asc" }, { creadoEn: "desc" }],
      include: {
        cliente: {
          select: {
            id: true, nombre: true, direccion: true, telefono: true, zona: true,
            lat: true, lng: true, requiereIngresoPropiedad: true,
            entregaDesdeAfuera: true, conexionExterna: true,
            requiereClientePresente: true, indicacionesAcceso: true,
            choferPreferidoId: true,
          },
        },
        chofer: { select: { id: true, nombre: true } },
        choferAsignado: { select: { id: true, nombre: true } },
        tomadoPorChofer: { select: { id: true, nombre: true } },
        prioridadChofer: { select: { id: true, nombre: true } },
        entrega: {
          select: { id: true, litros: true, total: true, fecha: true, vuelta: { select: { id: true, numero: true } } },
        },
        vuelta: { select: { id: true, numero: true } },
      },
    });

    // Campo `orden` (raw, columna lazy) — mismo patrón que la app principal.
    let ordenMap: Record<string, number> = {};
    try {
      const ordenRows: Array<{ id: string; orden: number }> = await db.$queryRawUnsafe(
        `SELECT "id", "orden" FROM "Pedido" WHERE "id" IN (${pedidos.map(() => "?").join(",")});`,
        ...pedidos.map((p) => p.id)
      );
      ordenMap = Object.fromEntries(ordenRows.map((r) => [r.id, r.orden]));
    } catch {
      // columna orden inexistente — todos 0
    }

    return NextResponse.json({
      pedidos: pedidos.map((p) => ({
        ...p,
        creadoEn: p.creadoEn instanceof Date ? p.creadoEn.toISOString() : p.creadoEn,
        fechaSolicitada: p.fechaSolicitada instanceof Date ? p.fechaSolicitada.toISOString() : p.fechaSolicitada,
        orden: ordenMap[p.id] ?? 0,
      })),
    });
  }

  // --- Sin vínculo: Akuo* original ---
  const pedidos = await akuosplashDb.akuoPedido.findMany({
    where: { transportistaId: tid },
    orderBy: { creadoEn: "desc" },
    include: { cliente: { select: { id: true, nombre: true, direccion: true } } },
  });
  return NextResponse.json({ pedidos: pedidos.map(p => ({
    id: p.id, clienteNombre: p.clienteNombre, clienteId: p.clienteId,
    litrosSolicitados: p.litrosSolicitados, metodoPagoPreferido: p.metodoPagoPreferido,
    fechaSolicitada: p.fechaSolicitada?.toISOString() || null, estado: p.estado,
  })) });
}

// POST /api/akuosplash/pedidos — crear pedido
//
// Con vínculo a AljibeApp: crea el pedido en la tabla principal Pedido
// (duenoId=duenoAljibeId, choferId=null → visible para todo el equipo en la
// app principal). Sin vínculo: AkuoPedido denormalizado.
export async function POST(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!scope.transportistaId) return NextResponse.json({ error: "Sin transportista vinculado" }, { status: 403 });
  const tid = scope.transportistaId;
  const body = await req.json();
  if (!body.clienteNombre?.trim()) return NextResponse.json({ error: "Cliente obligatorio" }, { status: 400 });

  const duenoAljibeId = await akuoResolveDuenoAljibeId(scope);

  if (duenoAljibeId) {
    // Si vino un clienteId, validarlo contra el dueño vinculado y autollenar.
    let clienteData: {
      clienteId: string | null;
      clienteNombre: string;
      clienteDireccion: string | null;
      clienteTelefono: string | null;
      clienteZona: string | null;
      clienteLat: number | null;
      clienteLng: number | null;
      indicacionesAcceso: string | null;
    } = {
      clienteId: null,
      clienteNombre: body.clienteNombre.trim(),
      clienteDireccion: body.clienteDireccion || null,
      clienteTelefono: body.clienteTelefono || null,
      clienteZona: body.clienteZona || null,
      clienteLat: null, clienteLng: null, indicacionesAcceso: null,
    };
    if (body.clienteId && body.clienteId !== "__nuevo") {
      const cliente = await db.cliente.findUnique({ where: { id: body.clienteId } });
      if (cliente && cliente.duenoId === duenoAljibeId) {
        clienteData = {
          clienteId: cliente.id,
          clienteNombre: cliente.nombre,
          clienteDireccion: cliente.direccion,
          clienteTelefono: cliente.telefono,
          clienteZona: cliente.zona,
          clienteLat: cliente.lat,
          clienteLng: cliente.lng,
          indicacionesAcceso: cliente.indicacionesAcceso,
        };
      }
    }

    const asignacionTipo = body.asignacionTipo || "manual";
    const nuevo = await db.pedido.create({
      data: {
        ...clienteData,
        litrosSolicitados: Number(body.litrosSolicitados) || 0,
        fechaSolicitada: body.fechaSolicitada ? new Date(body.fechaSolicitada) : null,
        franjaHoraria: body.franjaHoraria || null,
        metodoPagoPreferido: body.metodoPagoPreferido || "efectivo",
        nota: body.nota || null,
        estado: body.estado || "pendiente",
        choferId: null, // sin asignar → visible para todo el equipo en AljibeApp
        duenoId: duenoAljibeId,
        asignacionTipo,
        choferAsignadoId: (body.choferAsignadoId && body.choferAsignadoId !== "__ninguno") ? body.choferAsignadoId : null,
        prioridadTipo: "ninguna",
        publicadoEn: asignacionTipo === "publicado" ? new Date() : null,
      },
      include: {
        cliente: { select: { id: true, nombre: true, zona: true, lat: true, lng: true } },
        chofer: { select: { id: true, nombre: true } },
        choferAsignado: { select: { id: true, nombre: true } },
      },
    });
    return NextResponse.json({ ok: true, pedido: nuevo }, { status: 201 });
  }

  // --- Sin vínculo: Akuo* original ---
  const pedido = await akuosplashDb.akuoPedido.create({
    data: {
      transportistaId: tid,
      clienteId: body.clienteId || null,
      clienteNombre: body.clienteNombre.trim(),
      clienteDireccion: body.clienteDireccion || null,
      clienteTelefono: body.clienteTelefono || null,
      clienteZona: body.clienteZona || null,
      litrosSolicitados: Number(body.litrosSolicitados) || 1000,
      fechaSolicitada: body.fechaSolicitada ? new Date(body.fechaSolicitada) : null,
      estado: body.estado || "pendiente",
      metodoPagoPreferido: body.metodoPagoPreferido || "credito",
      nota: body.nota || null,
    },
  });
  return NextResponse.json({ ok: true, pedido }, { status: 201 });
}
