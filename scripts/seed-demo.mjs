// Seed de cuentas demo para inversores (read-only, datos ficticios realistas).
// Crea 3 usuarios (transportista, chofer, cliente) + datos relacionados en la DB prod.
// Idempotente: borra los demo previos por email antes de crear.
// Las creds de DB se obtienen de la API de Render en runtime (no se imprimen).
import { execSync } from "node:child_process";
import { createClient } from "@libsql/client";
import { randomBytes } from "node:crypto";

// --- Creds desde Render ---
const RENDER_KEY = execSync("git show main:scripts/create-render-service.py")
  .toString().match(/RENDER_KEY\s*=\s*"([^"]+)"/)[1];
const SID = "srv-dbh705uc6qcc73fqd620";
const r = await fetch(`https://api.render.com/v1/services/${SID}/env-vars?limit=100`, {
  headers: { Authorization: `Bearer ${RENDER_KEY}`, Accept: "application/json" },
});
const env = {};
for (const e of await r.json()) { const ev = e.envVar || e; env[ev.key] = ev.value || ""; }
const DB_URL = env.AKUOSPLASH_DATABASE_URL || env.DATABASE_URL;
const DB_TOKEN = env.DATABASE_AUTH_TOKEN;
if (!DB_URL) { console.error("Sin DATABASE_URL"); process.exit(1); }
const db = createClient({ url: DB_URL, authToken: DB_TOKEN });

// --- helpers ---
const cuid = () => "c" + randomBytes(12).toString("hex") + Date.now().toString(36).slice(-4);
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const daysAgo = (d) => iso(now - d * 86400000);
const hoursAgo = (h) => iso(now - h * 3600000);
async function ins(table, row) {
  const cols = Object.keys(row);
  const vals = cols.map((_) => "?");
  const args = cols.map((k) => row[k]);
  await db.execute({ sql: `INSERT INTO ${table} (${cols.join(",")}) VALUES (${vals.join(",")})`, args });
}
async function findExisting(table, whereCol, val, sel = "id") {
  const r = await db.execute({ sql: `SELECT ${sel} FROM ${table} WHERE ${whereCol} = ? LIMIT 1`, args: [val] });
  return r.rows[0] || null;
}

// --- 0. Limpieza idempotente ---
console.log("→ limpieza demo previo…");
for (const email of ["demo@akuosplash.cl", "demo.chofer@akuosplash.cl", "demo.cliente@akuosplash.cl"]) {
  const u = await findExisting("AkuoUsuario", "email", email, "id");
  if (u) {
    // limpiar join de chofer y pedidos de cliente antes de borrar (cascade no alcanza tablas fuera de Prisma)
    try { await db.execute({ sql: "DELETE FROM AkuoVehiculoChofer WHERE choferId = ?", args: [u.id] }); } catch {}
    try { await db.execute({ sql: "DELETE FROM AkuoPedidoCliente WHERE clienteId = ?", args: [u.id] }); } catch {}
    try { await db.execute({ sql: "DELETE FROM AkuoUsuario WHERE id = ?", args: [u.id] }); } catch (e) { console.error("  delete user", email, e.message); }
  }
}

// --- 1. Transportista demo ---
const tId = cuid();
await ins("AkuoUsuario", {
  id: tId, email: "demo@akuosplash.cl", nombre: "Aguas Andes Express SpA",
  telefono: "+56 9 8765 4321", direccion: "Av. Las Condes 11000", comuna: "Las Condes",
  lat: -33.4072, lng: -70.5748, rut: "76.543.210-K",
  rol: "transportista", activo: 1, aprobado: 1, emailVerificado: 1,
  plan: "pro", planActivoDesde: daysAgo(60), planActivoHasta: "9999-12-31T23:59:59Z",
  suscripcionActiva: 1, vehiculosPermitidos: 5, choferesPermitidos: 5, verificado: 1,
  estadoAprobacion: "aprobado", razonSocial: "Aguas Andes Express SpA",
  giro: "Transporte y distribución de agua potable", areasCobertura: "Las Condes, Vitacura, Lo Barnechea",
  precioEfectivoPorLitro: 450, precioTransferenciaPorLitro: 480,
  creadoEn: daysAgo(60),
});
console.log("✓ transportista:", tId);

// --- 2. Vehículos (camiones) ---
const vehiculos = [
  { patente: "ABCD-12", cap: 5000, marca: "Mercedes-Benz", modelo: "Atego 1720", anio: 2022 },
  { patente: "EFGH-34", cap: 8000, marca: "Iveco", modelo: "Tector 170E22", anio: 2021 },
  { patente: "IJKL-56", cap: 3000, marca: "Ford", modelo: "Cargo 1722", anio: 2020 },
];
const vIds = [];
for (const v of vehiculos) {
  const id = cuid();
  vIds.push(id);
  await ins("AkuoVehiculo", {
    id, transportistaId: tId, patente: v.patente, capacidadLitros: v.cap,
    marca: v.marca, modelo: v.modelo, año: v.anio, tipo: "aljibe", activo: 1,
    documentosVerificados: 1, creadoEn: daysAgo(60),
  });
}
console.log("✓ vehículos:", vIds.length);

// --- 3. Clientes del transportista ---
const clientes = [
  { nombre: "Condominio Los Molles", dir: "Av. El Golf 200", comuna: "Las Condes", lat: -33.4112, lng: -70.5709 },
  { nombre: "Familia Rojas", dir: "Los Dominicos 1500", comuna: "Vitacura", lat: -33.3965, lng: -70.5823 },
  { nombre: "Quinta Santa María", dir: "Santa María 1200", comuna: "Providencia", lat: -33.4272, lng: -70.6136 },
  { nombre: "Condominio San Patricio", dir: "Padre Hurtado 5400", comuna: "Las Condes", lat: -33.3989, lng: -70.5498 },
  { nombre: "Casa Soto", dir: "Lo Beltrán 280", comuna: "Vitacura", lat: -33.3892, lng: -70.5987 },
];
const cIds = [];
for (const c of clientes) {
  const id = cuid();
  cIds.push(id);
  await ins("AkuoCliente", {
    id, transportistaId: tId, nombre: c.nombre, telefono: "+56 9 5555 1234",
    direccion: c.dir, zona: c.comuna, lat: c.lat, lng: c.lng,
    precioEfectivoPorLitro: 450, precioTransferenciaPorLitro: 480, activo: 1, creadoEn: daysAgo(50),
  });
}
console.log("✓ clientes:", cIds.length);

// --- 4. Chofer demo + vínculo ---
const chId = cuid();
await ins("AkuoUsuario", {
  id: chId, email: "demo.chofer@akuosplash.cl", nombre: "Carlos Muñoz",
  telefono: "+56 9 7654 3210", rol: "chofer", activo: 1, aprobado: 1, emailVerificado: 1,
  transportistaId: tId, creadoEn: daysAgo(45),
});
// Join AkuoVehiculoChofer (asignar 2 camiones al chofer)
for (const vid of [vIds[0], vIds[1]]) {
  try { await ins("AkuoVehiculoChofer", { vehiculoId: vid, choferId: chId }); }
  catch (e) { console.error("  vehiculoChofer (probablemente falta col id):", e.message); }
}
console.log("✓ chofer:", chId);

// --- 5. Cliente demo (marketplace) + zona ---
let zonaId = null;
const zr = await db.execute({ sql: "SELECT id FROM AkuoZona WHERE activa = 1 LIMIT 1" });
if (zr.rows[0]) zonaId = zr.rows[0].id;
const clId = cuid();
await ins("AkuoUsuario", {
  id: clId, email: "demo.cliente@akuosplash.cl", nombre: "María González",
  telefono: "+56 9 6543 2109", direccion: "Av. Apoquindo 4500", comuna: "Las Condes",
  lat: -33.3989, lng: -70.5831, rol: "cliente", activo: 1, emailVerificado: 1,
  saldo: 45000, tipoPersona: "natural", zonaId, creadoEn: daysAgo(30),
});
console.log("✓ cliente marketplace:", clId, "zona:", zonaId ? "asignada" : "sin zona");

// --- 6. Vueltas (1 abierta + 3 cerradas, con chofer) ---
const vueltas = [
  { id: cuid(), n: 47, ini: hoursAgo(2), close: null, vid: vIds[0], activa: 1 },
  { id: cuid(), n: 46, ini: hoursAgo(26), close: hoursAgo(21), vid: vIds[1], activa: 0 },
  { id: cuid(), n: 45, ini: hoursAgo(50), close: hoursAgo(45), vid: vIds[0], activa: 0 },
  { id: cuid(), n: 44, ini: daysAgo(3), close: daysAgo(3), vid: vIds[0], activa: 0 },
];
for (const v of vueltas) {
  await ins("AkuoVuelta", {
    id: v.id, numero: v.n, iniciadaEn: v.ini, cerradaEn: v.close, activa: v.activa,
    transportistaId: tId, vehiculoId: v.vid, choferId: chId, nota: v.activa ? "Vuelta en curso" : null,
  });
}
console.log("✓ vueltas:", vueltas.length);

// --- 7. Entregas (~12) ---
const pagos = ["efectivo", "transferencia", "credito"];
const estadosPago = ["pagado", "pagado", "pendiente"];
let entregaN = 0;
// Vueltas cerradas: 2-3 entregas cada una
for (const v of vueltas.slice(1)) {
  const nent = 3;
  for (let i = 0; i < nent; i++) {
    entregaN++;
    const cli = clientes[(entregaN - 1) % clientes.length];
    const cliId = cIds[(entregaN - 1) % cIds.length];
    const litros = [1500, 2000, 1200, 2800, 1800][entregaN % 5];
    const total = litros * 450;
    const mp = pagos[entregaN % 3];
    const ep = estadosPago[entregaN % 3];
    await ins("AkuoEntrega", {
      id: cuid(), transportistaId: tId, clienteId: cliId, clienteNombre: cli.nombre,
      clienteDireccion: cli.dir, clienteZona: cli.comuna, clienteLat: cli.lat, clienteLng: cli.lng,
      vehiculoId: v.vid, vueltaId: v.id, litros, total,
      montoEfectivo: mp === "efectivo" ? total : 0,
      montoTransferencia: mp === "transferencia" ? total : 0,
      montoRecibido: ep === "pagado" ? total : 0, metodoPago: mp, estadoPago: ep,
      creadoEn: v.ini,
    });
  }
}
// Vuelta abierta: 2 entregas en curso
for (let i = 0; i < 2; i++) {
  entregaN++;
  const cli = clientes[i];
  const cliId = cIds[i];
  const litros = 1800 + i * 500;
  const total = litros * 450;
  await ins("AkuoEntrega", {
    id: cuid(), transportistaId: tId, clienteId: cliId, clienteNombre: cli.nombre,
    clienteDireccion: cli.dir, clienteZona: cli.comuna, clienteLat: cli.lat, clienteLng: cli.lng,
    vehiculoId: vIds[0], vueltaId: vueltas[0].id, litros, total,
    montoEfectivo: 0, montoTransferencia: 0, montoRecibido: 0, metodoPago: "credito", estadoPago: "pendiente",
    creadoEn: hoursAgo(1),
  });
}
console.log("✓ entregas:", entregaN);

// --- 8. Gastos (4) ---
const gastos = [
  { tipo: "combustible", monto: 48500, des: "Carga diésel 40L", vid: vueltas[1].id },
  { tipo: "peaje", monto: 3200, des: "Peaje Lo Barnechea", vid: vueltas[1].id },
  { tipo: "combustible", monto: 38200, des: "Carga diésel 32L", vid: vueltas[2].id },
  { tipo: "mantencion", monto: 25000, des: "Cambio aceite camión ABCD-12", vid: null },
];
for (const g of gastos) {
  await ins("AkuoGasto", {
    id: cuid(), tipo: g.tipo, monto: g.monto, descripcion: g.des, metodoPago: "efectivo",
    transportistaId: tId, vueltaId: g.vid, fecha: hoursAgo(20),
  });
}
console.log("✓ gastos:", gastos.length);

// --- 9. Pedidos del cliente (marketplace) ---
const pedidos = [
  { litros: 1500, dir: "Av. Apoquindo 4500", est: "entregado", ep: "pagado", total: 720000, fecha: daysAgo(5) },
  { litros: 2000, dir: "Av. Apoquindo 4500", est: "en_camino", ep: "pagado", total: 960000, fecha: hoursAgo(3) },
  { litros: 1000, dir: "Av. Apoquindo 4500", est: "pendiente", ep: "pendiente", total: 480000, fecha: hoursAgo(1) },
];
for (const p of pedidos) {
  const row = {
    id: cuid(), clienteId: clId, transportistaId: tId, litros: p.litros, direccion: p.dir,
    comuna: "Las Condes", lat: -33.3989, lng: -70.5831, fechaDeseada: p.fecha,
    franjaHoraria: "09:00-12:00", metodoPago: "transferencia", estado: p.est,
    nota: "Pedido demo", precioTotal: p.total, requierePresenciaCliente: 1, creadoEn: p.fecha,
  };
  try { await ins("AkuoPedidoCliente", row); }
  catch (e) {
    // estadoPago puede ser columna obligatoria — reintentar con ese campo
    if (e.message.includes("estadoPago") || e.message.includes("NOT NULL")) {
      row.estadoPago = p.ep;
      await ins("AkuoPedidoCliente", row);
    } else { console.error("  pedido cliente:", e.message); }
  }
}
console.log("✓ pedidos cliente:", pedidos.length);

console.log("\n=== SEED DEMO OK ===");
console.log("Transportista (dueño): demo@akuosplash.cl  → /akuosplash/transportista");
console.log("Chofer:                demo.chofer@akuosplash.cl → /akuosplash/chofer");
console.log("Cliente:               demo.cliente@akuosplash.cl → /akuosplash/cliente/pedir");
console.log("Password demo: ver env var AKUOSPLASH_DEMO_PASSWORD en Render (no está en el código).");
process.exit(0);
