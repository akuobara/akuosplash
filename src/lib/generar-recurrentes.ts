import { db } from "./db";
import { calcularProximaFechaConDiaPreferido } from "./helpers";

/**
 * Genera pedidos a partir de pedidos recurrentes, con ANTICIPACIÓN.
 *
 * Lógica extraída de /api/cron/generar-recurrentes — misma que usa el cron
 * diario. Se Factoriza aquí para poder dispararla también desde:
 *   - GET /api/pedidos  (AljibeApp: al abrir la lista, genera lo vencido)
 *   - GET /api/akuosplash/pedidos  (portal: idem, vía link al dueño)
 *
 * ANTICIPACIÓN: además de los vencidos, genera los pedidos cuya
 * fechaProximaGeneracion cae dentro de los próximos ANTICIPACION_DIAS días
 * (comportamiento histórico de la app: los pedidos se ven con una semana
 * de anticipación en la pestaña Pedidos). Los pedidos con fecha futura se
 * crean con estado "programado"; los de hoy/vencidos con "pendiente".
 *
 * SEGURIDAD (no reintroduce el bug de doble avance que tenía el viejo GET):
 *  - DEDUP por (pedidoRecurrenteId + fechaSolicitada = fechaProximaGeneracion):
 *    si ya existe un pedido para esa fecha (cualquier estado), NO crea otro;
 *    solo avanza fechaProximaGeneracion a la próxima. Así aunque el cron, el
 *    botón manual y este helper corran el mismo día, se crea un único pedido.
 *  - Tras crear un pedido y avanzar fechaProximaGeneracion, la nueva fecha
 *    queda SIEMPRE fuera de la ventana (próxima >= fecha creada +
 *    frecuenciaDias >= hoy + 7), así que en una misma pasada no se generan
 *    dos pedidos del mismo recurrente.
 *
 * @param duenoId  Si se pasa, solo genera recurrentes de ese dueño (uso inline
 *                 desde una sesión). Si es undefined, genera de todos (cron).
 * @returns { generados, totalRecurrentes }
 */
export async function generarRecurrentesVencidos(
  duenoId?: string
): Promise<{ generados: number; totalRecurrentes: number }> {
  const ahora = new Date();
  const MS_DIA = 24 * 60 * 60 * 1000;
  const ANTICIPACION_DIAS = 7;
  // Ventana: todo lo vencido + lo que vence en los próximos 7 días.
  const ventana = new Date(ahora.getTime() + ANTICIPACION_DIAS * MS_DIA);

  const recurrentes = await db.pedidoRecurrente.findMany({
    where: {
      activo: true,
      fechaProximaGeneracion: { lte: ventana },
      ...(duenoId ? { duenoId } : {}),
    },
    include: { cliente: true },
  });

  let generados = 0;

  for (const rec of recurrentes) {
    // Dedup: ¿ya existe un pedido para este recurrente con la misma
    // fechaSolicitada (la fechaProximaGeneracion actual)? Cualquier estado.
    const existente = await db.pedido.findFirst({
      where: {
        pedidoRecurrenteId: rec.id,
        fechaSolicitada: rec.fechaProximaGeneracion,
      },
    });
    if (existente) {
      // Ya fue creado para esa fecha: solo avanzar, sin duplicar.
      const proxima = calcularProximaFechaConDiaPreferido(
        rec.fechaProximaGeneracion,
        rec.frecuenciaDias,
        rec.diaSemanaPreferido
      );
      await db.pedidoRecurrente.update({
        where: { id: rec.id },
        data: { fechaProximaGeneracion: proxima },
      });
      continue;
    }

    // Crear el pedido (choferId=null → visible para todo el equipo).
    // Estado: "programado" si la fecha es futura, "pendiente" si es hoy o vencida.
    const esFechaFutura = rec.fechaProximaGeneracion.getTime() > ahora.getTime();
    await db.pedido.create({
      data: {
        clienteNombre: rec.cliente.nombre,
        clienteDireccion: rec.cliente.direccion,
        clienteTelefono: rec.cliente.telefono,
        clienteZona: rec.cliente.zona,
        clienteLat: rec.cliente.lat,
        clienteLng: rec.cliente.lng,
        clienteId: rec.clienteId,
        litrosSolicitados: rec.litrosSolicitados,
        fechaSolicitada: rec.fechaProximaGeneracion,
        metodoPagoPreferido: rec.metodoPagoPreferido,
        nota: rec.nota,
        estado: esFechaFutura ? "programado" : "pendiente",
        choferId: null,
        duenoId: rec.duenoId,
        asignacionTipo: rec.asignacionTipo,
        choferAsignadoId: rec.choferAsignadoId,
        prioridadTipo: "ninguna",
        publicadoEn: rec.asignacionTipo === "publicado" ? ahora : null,
        pedidoRecurrenteId: rec.id,
      },
    });

    // Avanzar próxima generación.
    const proxima = calcularProximaFechaConDiaPreferido(
      rec.fechaProximaGeneracion,
      rec.frecuenciaDias,
      rec.diaSemanaPreferido
    );
    await db.pedidoRecurrente.update({
      where: { id: rec.id },
      data: { fechaProximaGeneracion: proxima },
    });

    generados++;
  }

  return { generados, totalRecurrentes: recurrentes.length };
}
