// Test de la lógica de rangoSemana (transición 8 días + Lun-Dom + offsets).
// Run: bun scripts/test-semana.ts
import { rangoSemana, type SemanaConfig } from "../src/lib/semana";

function chileMidnight(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m - 1, d, 4, 0, 0)); // 00:00 Chile = 04:00 UTC
}

const cfgLunDom: SemanaConfig = { diaCierreSemana: 0 }; // domingo → Lun-Dom
const cfgLunDomTrans: SemanaConfig = {
  diaCierreSemana: 0,
  transicionSemanaInicio: chileMidnight(2026, 12, 13),
  transicionSemanaFin: chileMidnight(2026, 12, 20),
};
const cfgDomSab: SemanaConfig = { diaCierreSemana: 6 }; // sábado → Dom-Sab

function show(label: string, r: { start: Date; end: Date; label: string }) {
  const s = new Date(r.start.toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const e = new Date(new Date(r.end.getTime() - 86400000).toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const dias = Math.round((r.end.getTime() - r.start.getTime()) / 86400000);
  console.log(`${label}: ${s.getDate()}/${s.getMonth() + 1} → ${e.getDate()}/${e.getMonth() + 1} (${dias}d) | ${r.label}`);
}

let ok = true;
function expect(label: string, r: any, expectedDias: number, expectedLabelContains?: string) {
  const dias = Math.round((r.end.getTime() - r.start.getTime()) / 86400000);
  const pass = dias === expectedDias && (!expectedLabelContains || r.label.includes(expectedLabelContains));
  if (!pass) ok = false;
  show(`${pass ? "✅" : "❌"} ${label}` + (pass ? "" : ` (esperaba ${expectedDias}d)`), r);
}

console.log("=== Esquema Lun-Dom + transición 2026-12-13 → 2026-12-20 ===\n");
expect("1. Lun-Dom, hoy=Sáb 19-dic → Lun 14→Dom 20 (7d)", rangoSemana(0, cfgLunDom, chileMidnight(2026, 12, 19)), 7);
expect("2. Lun-Dom+trans, hoy=Sáb 19-dic → transición 13→20 (8d)", rangoSemana(0, cfgLunDomTrans, chileMidnight(2026, 12, 19)), 8, "transición");
expect("3. Lun-Dom+trans, hoy=Lun 21-dic → Lun 21→Dom 27 (7d)", rangoSemana(0, cfgLunDomTrans, chileMidnight(2026, 12, 21)), 7);
expect("4. Lun-Dom+trans, offset=-1 desde Sáb 19 → vieja Dom-Sab 6→12 (7d)", rangoSemana(-1, cfgLunDomTrans, chileMidnight(2026, 12, 19)), 7);
expect("5. Dom-Sab, hoy=Sáb 19-dic → Dom 13→Sáb 19 (7d)", rangoSemana(0, cfgDomSab, chileMidnight(2026, 12, 19)), 7);
expect("6. Lun-Dom+trans, offset=-2 desde Lun 21 → vieja Dom-Sab 6→12 (7d)", rangoSemana(-2, cfgLunDomTrans, chileMidnight(2026, 12, 21)), 7);
expect("7. Lun-Dom+trans, offset=-1 desde Lun 21 → transición 13→20 (8d)", rangoSemana(-1, cfgLunDomTrans, chileMidnight(2026, 12, 21)), 8, "transición");
expect("8. Lun-Dom+trans, hoy=Dom 20-dic (fin transición) → transición 13→20 (8d)", rangoSemana(0, cfgLunDomTrans, chileMidnight(2026, 12, 20)), 8, "transición");

console.log(`\n${ok ? "✅ TODOS LOS CASOS OK" : "❌ HAY CASOS QUE FALLAN"}`);
process.exit(ok ? 0 : 1);
