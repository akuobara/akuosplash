import { NextRequest, NextResponse } from "next/server";
import { akuosplashDb } from "@/lib/akuosplash-db";
import { akuoGetScope, akuoPrimerCamionAsignado } from "@/lib/akuo-scope";

// GET /api/akuosplash/vueltas — lista de vueltas (con filtros: ?activa=true, ?cerradas=true, etc.)
// POST /api/akuosplash/vueltas — iniciar nueva vuelta
export async function GET(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  if (!tid) return NextResponse.json({ vueltas: [] });

  const { searchParams } = new URL(req.url);
  const soloActivas = searchParams.get("activa") === "true";
  const soloCerradas = searchParams.get("cerradas") === "true";
  const limit = Number(searchParams.get("limit") || 20);

  const where: any = { transportistaId: tid };
  if (scope.esChofer) {
    // Chofer: solo SUS vueltas (choferId) + legacy (choferId NULL de sus camiones asignados)
    where.OR = [
      { choferId: scope.user.id },
      { choferId: null, vehiculoId: { in: scope.camionesAsignadosIds } },
    ];
  }
  if (soloActivas) where.activa = true;
  if (soloCerradas) where.cerradaEn = { not: null };

  const vueltas = await akuosplashDb.akuoVuelta.findMany({
    where,
    orderBy: { iniciadaEn: "desc" },
    take: limit,
    include: {
      vehiculo: { select: { id: true, patente: true, marca: true, modelo: true, capacidadLitros: true } },
      chofer: { select: { id: true, nombre: true } },
      _count: { select: { entregas: true } },
    },
  });

  // Calcular litros y ventas por vuelta
  const vueltasConStats = await Promise.all(vueltas.map(async (v) => {
    const entregas = await akuosplashDb.akuoEntrega.findMany({
      where: { vueltaId: v.id },
      select: { litros: true, total: true, montoEfectivo: true, montoTransferencia: true },
    });
    return {
      id: v.id,
      numero: v.numero,
      iniciadaEn: v.iniciadaEn,
      cerradaEn: v.cerradaEn,
      nota: v.nota,
      activa: v.activa,
      choferId: v.choferId,
      chofer: v.chofer ? { id: v.chofer.id, nombre: v.chofer.nombre } : null,
      vehiculo: v.vehiculo ? {
        id: v.vehiculo.id,
        nombre: `${v.vehiculo.marca || ""} ${v.vehiculo.modelo || ""}`.trim() || v.vehiculo.patente,
        patente: v.vehiculo.patente,
        capacidadLitros: v.vehiculo.capacidadLitros,
      } : null,
      litros: entregas.reduce((s, e) => s + e.litros, 0),
      ventas: entregas.reduce((s, e) => s + e.total, 0),
      efectivo: entregas.reduce((s, e) => s + (e.montoEfectivo || 0), 0),
      transferencia: entregas.reduce((s, e) => s + (e.montoTransferencia || 0), 0),
      numEntregas: entregas.length,
    };
  }));

  return NextResponse.json({ vueltas: vueltasConStats });
}

export async function POST(req: NextRequest) {
  const scope = await akuoGetScope();
  if (!scope) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tid = scope.transportistaId;
  if (!tid) {
    return NextResponse.json({ error: "No tenés un transportista asignado. Pedile al administrador que te asigne un camión." }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));

  // Chofer: si no eligió camión, usar el primero que tiene asignado
  let vehiculoId = body.vehiculoId || body.camionId || null;
  if (scope.esChofer && !vehiculoId) {
    vehiculoId = akuoPrimerCamionAsignado(scope);
    if (!vehiculoId) {
      return NextResponse.json({ error: "No tenés un camión asignado. Pedile al administrador que te asigne uno." }, { status: 400 });
    }
  }

  // El chofer que inicia la vuelta queda como dueño de ella (choferId), para que cada chofer
  // tenga su propia vuelta activa y su historial. El transportista puede indicar choferId
  // en el body (o null para una vuelta genérica).
  const choferId = scope.esChofer ? scope.user.id : (body.choferId || null);

  // Solo una vuelta activa POR CHOFER (varios choferes pueden tener vueltas activas a la vez).
  // Sin choferId (transportista creando vuelta genérica), cae al scope del transportista.
  const activaWhere: any = { transportistaId: tid, activa: true, cerradaEn: null };
  if (choferId) activaWhere.choferId = choferId;
  const activa = await akuosplashDb.akuoVuelta.findFirst({ where: activaWhere });
  if (activa) {
    return NextResponse.json(
      { error: choferId ? "Ya tenés una vuelta activa. Cerrala antes de iniciar otra." : "Ya hay una vuelta activa. Cerrala antes de iniciar otra." },
      { status: 400 },
    );
  }

  // Número de vuelta GLOBAL del transportista (no por chofer): si el chofer A tiene la
  // vuelta 2 activa, el chofer B que inicia una vuelta obtiene la 3.
  const ultima = await akuosplashDb.akuoVuelta.findFirst({
    where: { transportistaId: tid },
    orderBy: { numero: "desc" },
  });
  const numero = (ultima?.numero || 0) + 1;

  const vuelta = await akuosplashDb.akuoVuelta.create({
    data: {
      numero,
      transportistaId: tid,
      vehiculoId,
      choferId,
      nota: body.nota || null,
    },
  });

  return NextResponse.json({ ok: true, vuelta }, { status: 201 });
}
