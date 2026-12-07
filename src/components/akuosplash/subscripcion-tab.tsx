"use client";

import { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Loader2, CreditCard, CheckCircle2, XCircle, Crown, Sparkles, Gem, Gift, Ticket,
} from "lucide-react";
import { toast } from "sonner";
import { akuoGet, akuoPost, formatCLP } from "@/components/akuosplash/akuosplash-utils";
import type { PlanConfig, PlanId } from "@/lib/akuosplash-plans";

interface SubscripcionInfo {
  plan: string;
  planActivoDesde?: string | null;
  planActivoHasta?: string | null;
  // Mes de prueba gratis (1 vez por usuario, al contratar) / regalo de lanzamiento
  trialDisponible?: boolean;
  esTrial?: boolean;
  esRegalo?: boolean;
  transbankStatus?: string | null;
  transbankAmount?: number | null;
  transbankPlanSolicitado?: string | null;
  transbankCiclo?: string | null;
  transbankIniciadoEn?: string | null;
  transbankAutorizadoEn?: string | null;
  // Oneclick
  tbkUser?: string | null;
  tbkCardType?: string | null;
  tbkCardLast4?: string | null;
  tbkInscriptionStatus?: string | null;
  tbkSubscriptionActive?: boolean | null;
  tbkLastCobroBuyOrder?: string | null;
  tbkLastCobroEn?: string | null;
  tbkLastCobroAuthCode?: string | null;
}

interface SubscripcionTabProps {
  user: any;
  onUpdated: () => void;
}

export function SubscripcionTab({ user, onUpdated }: SubscripcionTabProps) {
  const searchParams = useSearchParams();
  const [info, setInfo] = useState<SubscripcionInfo | null>(null);
  const [planes, setPlanes] = useState<Record<PlanId, PlanConfig> | null>(null);
  const [orden, setOrden] = useState<PlanId[]>(["gratis", "premium", "pro"]);
  const [loading, setLoading] = useState(true);
  const [planSeleccionado, setPlanSeleccionado] = useState<PlanId>("premium");
  const [ciclo, setCiclo] = useState<string>("mensual");

  // Cuando se cargan los planes, setear el ciclo default al primero disponible del plan seleccionado
  useEffect(() => {
    if (planes && planSeleccionado && planes[planSeleccionado]) {
      const ciclos = (planes[planSeleccionado] as any).ciclosDisponibles || ["mensual"];
      const ciclosSinAnual = ciclos.filter((c: string) => c !== "anual");
      if (ciclosSinAnual.length > 0 && !ciclosSinAnual.includes(ciclo)) {
        setCiclo(ciclosSinAnual[0]);
      }
    }
  }, [planes, planSeleccionado]);
  // Cupón
  const [couponCode, setCouponCode] = useState("");
  const [couponAplicado, setCouponAplicado] = useState<any>(null);
  const [couponValidating, setCouponValidating] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [creandoTbk, setCreandoTbk] = useState(false);
  // Oneclick
  const [inscribiendo, setInscribiendo] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const [cancelandoTbk, setCancelandoTbk] = useState(false);
  const [eliminando, setEliminando] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const d = await akuoGet<{ subscripcion: SubscripcionInfo; planes: Record<PlanId, PlanConfig>; orden: PlanId[] }>(
        `/api/akuosplash/subscription/info?_t=${Date.now()}`
      );
      setInfo(d.subscripcion || { plan: "gratis" });
      if (d.planes) {
        setPlanes(d.planes);
        // Default al plan más alto disponible para upgrade
        const rawPlan = d.subscripcion?.plan || "gratis";
        const planActual = rawPlan === "free" ? "gratis" : rawPlan;
        if (planActual === "gratis" && d.orden.includes("pro")) setPlanSeleccionado("pro");
        else if (planActual === "gratis" && d.orden.includes("premium")) setPlanSeleccionado("premium");
        else if (planActual === "premium" && d.orden.includes("pro")) setPlanSeleccionado("pro");
      }
      if (d.orden) setOrden(d.orden);
    } catch (e: any) {
      setInfo({ plan: "gratis" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  // Resetear cupón cuando cambia el plan o el ciclo (necesita re-validar)
  useEffect(() => {
    setCouponAplicado(null);
    setCouponError(null);
  }, [planSeleccionado, ciclo]);

  // Detectar resultado del redirect de pago (Webpay/Oneclick vuelven con ?tab=subscripcion&transbank=...|oneclick=...)
  useEffect(() => {
    const tbk = searchParams.get("transbank");
    const one = searchParams.get("oneclick");
    if (tbk === "ok") {
      if (searchParams.get("trial") === "1") {
        toast.success(`¡Tu mes de prueba gratis está activo! 30 días de plan ${searchParams.get("plan")?.toUpperCase() || ""} 🎁`);
      } else {
        toast.success("¡Pago Webpay confirmado! Plan activado.");
      }
      cargar();
      onUpdated();
    } else if (tbk === "fallido") {
      toast.error("El pago Webpay fue rechazado o falló.");
    } else if (tbk === "abortado") {
      toast.info("Pago Webpay cancelado.");
    } else if (tbk === "error") {
      toast.error("Error al confirmar el pago Webpay.");
    }
    if (one === "ok") {
      toast.success("¡Tarjeta inscripta en Webpay Oneclick! Ya podés pagar.");
      cargar();
      onUpdated();
    } else if (one === "fallido") {
      toast.error("La inscripción de tarjeta falló.");
    } else if (one === "abortado") {
      toast.info("Inscripción de tarjeta cancelada.");
    } else if (one === "error") {
      toast.error("Error al confirmar la inscripción de tarjeta.");
    }
  }, [searchParams, cargar, onUpdated]);

  // Iniciar pago con Webpay (Transbank) — un solo click, redirect al formulario de TBK
  async function iniciarPagoTransbank() {
    if (planSeleccionado === "gratis") {
      toast.info("Elegí un plan de pago para subscribirte.");
      return;
    }
    if (ciclo !== "mensual") {
      toast.info("Webpay por ahora solo soporta el ciclo mensual.");
      return;
    }
    setCreandoTbk(true);
    try {
      const res = await akuoPost<{ token: string; url: string; buyOrder: string; amount: number }>(
        "/api/akuosplash/subscription/transbank/create",
        { plan: planSeleccionado, ciclo }
      );
      // Transbank requiere POST/redirect con el token — usamos un form auto-submit
      const form = document.createElement("form");
      form.method = "POST";
      form.action = res.url;
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = "token_ws";
      input.value = res.token;
      form.appendChild(input);
      document.body.appendChild(form);
      form.submit();
    } catch (e: any) {
      toast.error("No se pudo iniciar el pago Webpay: " + (e?.message || ""));
      setCreandoTbk(false);
    }
  }

  // === Oneclick (Transbank recurrente) ===
  // Inscribir tarjeta: POST /oneclick/start → redirect al formulario de Webpay
  async function inscribirTarjeta() {
    setInscribiendo(true);
    try {
      const res = await akuoPost<{ url: string; token: string }>("/api/akuosplash/subscription/transbank/oneclick/start", {});
      // Redirect a la URL de Transbank con el token (form POST, como Webpay Plus)
      // Oneclick usa TBK_TOKEN (mayúsculas) — distinto de Webpay Plus (token_ws). Doc Transbank.
      const form = document.createElement("form");
      form.method = "POST";
      form.action = res.url;
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = "TBK_TOKEN";
      input.value = res.token;
      form.appendChild(input);
      document.body.appendChild(form);
      form.submit();
    } catch (e: any) {
      toast.error("No se pudo iniciar la inscripción: " + (e?.message || ""));
      setInscribiendo(false);
    }
  }

  // Pagar con la tarjeta inscripta (cargo server-to-server, recurrente)
  async function pagarConTarjeta() {
    if (planSeleccionado === "gratis") {
      toast.info("Elegí un plan de pago primero.");
      return;
    }
    setCobrando(true);
    try {
      const res = await akuoPost<{ ok: boolean; authorizationCode?: string; amount?: number; plan?: string; planActivoHasta?: string; error?: string }>("/api/akuosplash/subscription/transbank/oneclick/authorize", { plan: planSeleccionado, ciclo });
      if (res.ok) {
        toast.success(`¡Pago confirmado! Plan ${res.plan} activado hasta el ${new Date(res.planActivoHasta || "").toLocaleDateString("es-CL")}. Cod. auth: ${res.authorizationCode}`);
        await cargar();
        onUpdated();
      } else {
        toast.error(res.error || "El cargo fue rechazado.");
      }
    } catch (e: any) {
      toast.error("No se pudo hacer el cargo: " + (e?.message || ""));
    } finally {
      setCobrando(false);
    }
  }

  // Cancelar suscripción: reembolsa el último cargo + desactiva el plan
  async function cancelarSuscripcion() {
    if (!confirm("¿Cancelar la suscripción? Se reembolsará el último cargo y el plan volverá a Gratis.")) return;
    setCancelandoTbk(true);
    try {
      const res = await akuoPost<{ ok: boolean; refunded: boolean; message?: string }>("/api/akuosplash/subscription/transbank/oneclick/cancel", {});
      if (res.ok) {
        toast.success(res.refunded ? "Suscripción cancelada y último cargo reembolsado." : "Suscripción cancelada (el reembolso falló — revisá los logs).");
        await cargar();
        onUpdated();
      } else {
        toast.error("No se pudo cancelar.");
      }
    } catch (e: any) {
      toast.error("No se pudo cancelar: " + (e?.message || ""));
    } finally {
      setCancelandoTbk(false);
    }
  }

  // Eliminar la tarjeta inscripta (desinscripción)
  async function eliminarTarjeta() {
    if (!confirm("¿Eliminar la tarjeta inscripta? No podrás hacer cobros hasta re-inscribir una.")) return;
    setEliminando(true);
    try {
      const res = await akuoPost<{ ok: boolean; message?: string }>("/api/akuosplash/subscription/transbank/oneclick/delete", {});
      if (res.ok) {
        toast.success("Tarjeta eliminada.");
        await cargar();
        onUpdated();
      }
    } catch (e: any) {
      toast.error("No se pudo eliminar: " + (e?.message || ""));
    } finally {
      setEliminando(false);
    }
  }

  // === Cupones ===
  async function validarCupon() {
    if (!couponCode.trim()) return;
    if (planSeleccionado === "gratis") {
      toast.info("Elegí un plan de pago antes de validar el cupón");
      return;
    }
    setCouponValidating(true);
    setCouponError(null);
    setCouponAplicado(null);
    try {
      const planCfg = planes?.[planSeleccionado];
      const monto = ciclo === "semanal" ? (planCfg?.precioSemanal || 0) : ciclo === "diario" ? (planCfg?.precioDiario || 0) : (planCfg?.precioMensual || 0);
      const res = await akuoPost<{ valido: boolean; cupon?: any; descuento: number; montoFinal: number; mesesGratis: number; razon?: string }>(
        "/api/akuosplash/cupones/validar",
        { codigo: couponCode, tipo: "subscripcion", monto, planId: planSeleccionado }
      );
      if (res.valido && res.cupon) {
        setCouponAplicado({ ...res.cupon, descuento: res.descuento, montoFinal: res.montoFinal, mesesGratis: res.mesesGratis });
        toast.success(`Cupón aplicado: ${res.descuento > 0 ? formatCLP(res.descuento) + " off" : res.mesesGratis + " mes(es) gratis"}`);
      } else {
        setCouponError(res.razon || "Cupón no válido");
        toast.error(res.razon || "Cupón no válido");
      }
    } catch (e: any) {
      setCouponError(e?.message || "No se pudo validar");
      toast.error(e?.message || "No se pudo validar el cupón");
    } finally {
      setCouponValidating(false);
    }
  }

  function quitarCupon() {
    setCouponCode("");
    setCouponAplicado(null);
    setCouponError(null);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Normalizar plan: "free" en DB → "gratis" en código (compatibilidad)
  const rawPlan = (info?.plan as string) || "gratis";
  const planActual = (rawPlan === "free" ? "gratis" : rawPlan) as PlanId;
  const planActivoHasta = info?.planActivoHasta ? new Date(info.planActivoHasta) : null;
  const diasRestantes = planActivoHasta ? Math.ceil((planActivoHasta.getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : null;
  const estaActivo = planActual !== "gratis" && planActivoHasta && diasRestantes! > 0;
  // Mes de prueba: activo ahora, u ofrecible al contratar (solo ciclo mensual, como Webpay)
  const esTrial = !!info?.esTrial && !!estaActivo;
  const trialDisponible = !!info?.trialDisponible && !estaActivo && ciclo === "mensual";
  // Regalo de lanzamiento: PRO gratis hasta fin de mes, sin datos de pago
  const esRegalo = !!info?.esRegalo && !!estaActivo;

  // Helper para renderizar cada plan card
  function PlanCard({ planId, plan }: { planId: PlanId; plan: PlanConfig }) {
    const isSelected = planSeleccionado === planId;
    const isCurrent = planActual === planId;
    const isUpgrade = orden.indexOf(planId) > orden.indexOf(planActual);
    const isDowngrade = orden.indexOf(planId) < orden.indexOf(planActual);

    // Cada plan muestra su PROPIO precio según su ciclo default
    // (no el ciclo global que solo aplica al plan seleccionado)
    const planCiclos = (plan as any).ciclosDisponibles || ["mensual"];
    const planCiclosSinAnual = planCiclos.filter((c: string) => c !== "anual");
    const planCicloDefault = planCiclosSinAnual[0] || "mensual";
    const precioMostrar = planCicloDefault === "semanal" ? plan.precioSemanal : planCicloDefault === "diario" ? plan.precioDiario : plan.precioMensual;
    const cicloLabel = planCicloDefault === "semanal" ? "semana" : planCicloDefault === "diario" ? "día" : "mes";

    // Features que mostramos (lista legible) — solo las que existen en la app
    const featureLabels: Array<[keyof PlanConfig["features"], string]> = [
      ["dashboard", "Panel y métricas"],
      ["historial", "Historial de vueltas"],
      ["vehiculo", "Gestión de vehículos"],
      ["entregas", "Entregas y vueltas activas"],
      ["gastos", "Gastos operativos"],
      ["liquidacion", "Liquidación"],
      ["clientes", "Clientes propios"],
      ["recurrentes", "Pedidos recurrentes"],
      ["equipo", "Equipo y choferes"],
      ["perfil", "Perfil"],
    ];
    const activeFeatures = featureLabels.filter(([k]) => plan.features[k]);

    return (
      <Card className={`relative ${isSelected ? "border-blue-500 ring-2 ring-blue-200" : ""}`}>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-1.5">
              {planId === "gratis" ? <Gift className="h-4 w-4 text-amber-600" />
                : planId === "premium" || planId === "pago" ? <Sparkles className="h-4 w-4 text-blue-600" />
                : <Crown className="h-4 w-4 text-violet-600" />}
              {plan.nombre}
              {isCurrent && estaActivo && (
                <Badge variant="default" className="text-[10px] ml-1 bg-emerald-100 text-emerald-800">Tu plan</Badge>
              )}
            </CardTitle>
            {plan.comisionPct !== undefined && (
              <Badge variant="outline" className="text-[10px]">
                {plan.comisionPct}% comisión
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{plan.descripcion}</p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            {plan.precioMensual === 0 ? (
              <p className="text-2xl font-bold tabular-nums">Gratis<span className="text-xs font-normal text-muted-foreground">/mes</span></p>
            ) : (
              <>
                <p className="text-2xl font-bold tabular-nums">{formatCLP(precioMostrar)}<span className="text-xs font-normal text-muted-foreground">/{cicloLabel}</span></p>
                {ciclo === "diario" && (
                  <p className="text-[10px] text-muted-foreground">Facturación diaria</p>
                )}
                {ciclo === "semanal" && (
                  <p className="text-[10px] text-muted-foreground">Facturación semanal</p>
                )}
              </>
            )}
          </div>

          <ul className="text-xs space-y-1 text-emerald-700 dark:text-emerald-300">
            {activeFeatures.map(([k, label]) => (
              <li key={k} className="flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 shrink-0" /> {label}
              </li>
            ))}
          </ul>

          <div className="text-[10px] text-muted-foreground space-y-0.5">
            <p>🚛 Vehículos: {plan.maxVehiculos === 0 ? "ilimitados" : plan.maxVehiculos} · 👥 Choferes: {plan.maxChoferes === 0 ? "ilimitados" : plan.maxChoferes}</p>
          </div>

          {planId !== "gratis" && !isCurrent && (
            <Button
              variant={isSelected ? "default" : "outline"}
              size="sm"
              className="w-full"
              onClick={() => setPlanSeleccionado(planId)}
            >
              {isSelected ? "✓ Seleccionado" : isUpgrade ? "Subir a " + plan.nombre : "Bajar a " + plan.nombre}
            </Button>
          )}
          {isCurrent && (
            <Badge variant="outline" className="w-full justify-center py-1 text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
              {planId === "gratis" ? "Activo" : estaActivo ? "Activo" : "Vencido"}
            </Badge>
          )}
          {planId === "gratis" && planActual !== "gratis" && (
            <Badge variant="outline" className="w-full justify-center py-1 text-[10px] bg-red-50 text-red-700 border-red-200">
              Subscripción cancelada
            </Badge>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Banner de estado */}
      <Card className={estaActivo ? "border-emerald-200 bg-emerald-50/50" : "border-amber-200 bg-amber-50/50"}>
        <CardContent className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-medium flex items-center gap-1.5">
                {estaActivo ? (
                  <Crown className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Gift className="h-4 w-4 text-amber-600" />
                )}
                Plan actual: <strong className="uppercase">{planActual}</strong>
                {esTrial && <Badge className="bg-violet-100 text-violet-800 border-violet-200">prueba gratis</Badge>}
                {esRegalo && <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">de regalo</Badge>}
              </p>
              {estaActivo ? (
                esTrial ? (
                  <>
                    <p className="text-xs text-emerald-700 mt-1 font-medium">
                      🎁 Quedan {diasRestantes} días de prueba gratis (hasta el {planActivoHasta!.toLocaleDateString("es-CL")})
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Al terminar tu prueba volvés al plan Gratis. Renová desde acá para no perder los beneficios.
                    </p>
                  </>
                ) : esRegalo ? (
                  <>
                    <p className="text-xs text-emerald-700 mt-1 font-medium">
                      🎁 Plan de regalo activo hasta el {planActivoHasta!.toLocaleDateString("es-CL")} ({diasRestantes} días restantes)
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Sin cargos y sin datos de pago: al terminar pasás al plan Gratis automáticamente.
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground mt-1">
                    Activo hasta {planActivoHasta!.toLocaleDateString("es-CL")} ({diasRestantes} días restantes)
                  </p>
                )
              ) : planActual !== "gratis" ? (
                <p className="text-xs text-amber-700 mt-1">
                  Tu plan {planActual} venció. Renová para seguir con los beneficios.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground mt-1">
                  Estás en el plan Gratis. Subí de plan para más capacidad, menor comisión y pago más rápido.
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Oferta: 1 mes de prueba gratis al contratar (solo si nunca lo usó) */}
      {trialDisponible && (
        <Card className="border-violet-200 bg-violet-50/50">
          <CardContent className="p-4">
            <p className="font-medium flex items-center gap-1.5 text-violet-800">
              <Gift className="h-4 w-4" /> 1 mes de prueba gratis al contratar
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Elegí Premium o Pro y no pagás nada los primeros 30 días. Validamos tu tarjeta con un cargo de {formatCLP(1000)} que se devuelve automáticamente al confirmar. Al terminar la prueba, renovás solo si querés.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Planes */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {orden.map(pid => {
          const plan = planes?.[pid];
          if (!plan) return null;
          // No mostrar planes inactivos (excepto el plan actual del usuario)
          if (!plan.activa && pid !== planActual) return null;
          return <PlanCard key={pid} planId={pid} plan={plan} />;
        })}
      </div>

      {/* Ciclo de facturación — dinámico según ciclosDisponibles del plan (sin anual) */}
      {planSeleccionado !== "gratis" && planes?.[planSeleccionado] && (() => {
        const planCfg = planes[planSeleccionado];
        const ciclosRaw = (planCfg as any).ciclosDisponibles || ["mensual"];
        const ciclos = ciclosRaw.filter((c: string) => c !== "anual"); // eliminar anual
        if (ciclos.length <= 1) return null; // si solo hay un ciclo, no mostrar selector
        return (
          <Card>
            <CardContent className="p-3 space-y-2">
              <p className="text-sm font-medium">Ciclo de facturación</p>
              <div className={`grid grid-cols-${ciclos.length} gap-2`}>
                {ciclos.map((c: string) => {
                  const precio = c === "semanal" ? (planCfg as any).precioSemanal : c === "diario" ? (planCfg as any).precioDiario : planCfg.precioMensual;
                  const label = c === "semanal" ? "Semanal" : c === "diario" ? "Diario" : "Mensual";
                  const suffix = c === "semanal" ? "/semana" : c === "diario" ? "/día" : "/mes";
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCiclo(c)}
                      className={`rounded-lg border p-2.5 text-left transition ${
                        ciclo === c ? "border-blue-500 bg-blue-50" : "border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <p className="text-sm font-medium">{label}</p>
                      <p className="text-xs text-muted-foreground">{formatCLP(precio)}{suffix}</p>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Resumen + Pagar */}
      {planSeleccionado !== "gratis" && planes?.[planSeleccionado] && planes[planSeleccionado].precioMensual > 0 && (
        <Card className="border-2 border-blue-200 bg-blue-50/30">
          <CardContent className="p-4 space-y-3">
            {/* === Cupón === */}
            <div className="space-y-2 border-b pb-3 mb-1">
              <p className="text-sm font-medium flex items-center gap-1">
                <Ticket className="h-4 w-4 text-primary" /> ¿Tenés un cupón?
              </p>
              {couponAplicado ? (
                <div className="flex items-center gap-2">
                  <Badge className="bg-emerald-100 text-emerald-800 uppercase font-mono">
                    {couponAplicado.codigo} ✓
                  </Badge>
                  <p className="text-xs text-emerald-700 flex-1">
                    {couponAplicado.descuento > 0
                      ? `${formatCLP(couponAplicado.descuento)} off`
                      : `${couponAplicado.mesesGratis} mes(es) gratis`}
                  </p>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={quitarCupon}>Quitar</Button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Input
                    value={couponCode}
                    onChange={(e) => {
                      setCouponCode(e.target.value.toUpperCase());
                      setCouponError(null);
                    }}
                    placeholder="Ej: BIENVENIDA50"
                    className="h-9 font-mono uppercase"
                    onKeyDown={(e) => { if (e.key === "Enter" && !couponValidating) validarCupon(); }}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={validarCupon}
                    disabled={couponValidating || !couponCode.trim()}
                  >
                    {couponValidating ? <Loader2 className="h-3 w-3 animate-spin" /> : "Validar"}
                  </Button>
                </div>
              )}
              {couponError && (
                <p className="text-xs text-red-700 flex items-center gap-1">
                  <XCircle className="h-3 w-3" /> {couponError}
                </p>
              )}
            </div>

            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Plan</span>
                <span className="font-medium">{planes[planSeleccionado].nombre}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Ciclo</span>
                <span className="font-medium capitalize">{ciclo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="tabular-nums">
                  {formatCLP(ciclo === "semanal" ? (planes[planSeleccionado] as any).precioSemanal : ciclo === "diario" ? (planes[planSeleccionado] as any).precioDiario : planes[planSeleccionado].precioMensual)}
                </span>
              </div>
              {couponAplicado && couponAplicado.descuento > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Descuento ({couponAplicado.codigo})</span>
                  <span className="tabular-nums">-{formatCLP(couponAplicado.descuento)}</span>
                </div>
              )}
              {couponAplicado && couponAplicado.mesesGratis > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Meses gratis</span>
                  <span>{couponAplicado.mesesGratis} mes(es)</span>
                </div>
              )}
              <div className="flex justify-between border-t pt-1 mt-1 font-bold">
                <span>Total</span>
                <span className="tabular-nums">
                  {trialDisponible
                    ? "1.er mes gratis 🎁"
                    : couponAplicado
                    ? (couponAplicado.mesesGratis > 0
                      ? "Gratis los primeros " + couponAplicado.mesesGratis + " mes(es)"
                      : formatCLP(couponAplicado.montoFinal))
                    : formatCLP(ciclo === "semanal" ? (planes[planSeleccionado] as any).precioSemanal : ciclo === "diario" ? (planes[planSeleccionado] as any).precioDiario : planes[planSeleccionado].precioMensual)}
                </span>
              </div>
              {trialDisponible && (
                <p className="text-xs text-violet-700">
                  Hoy solo validamos tu tarjeta ({formatCLP(1000)}, reembolsables al confirmar). Desde el 2.º mes: {formatCLP(planes[planSeleccionado].precioMensual)}/mes.
                </p>
              )}
            </div>
            {/* Webpay Plus (Transbank) — pago por redirect, sin inscripción de tarjeta */}
            <div className="space-y-2">
              <Button
                onClick={iniciarPagoTransbank}
                disabled={creandoTbk || planSeleccionado === "gratis"}
                size="lg"
                className={`w-full h-12 text-base font-semibold ${trialDisponible ? "bg-violet-600 hover:bg-violet-700" : ""}`}
              >
                {creandoTbk ? (
                  <><Loader2 className="mr-2 h-5 w-5 animate-spin" /> {trialDisponible ? "Iniciando prueba…" : "Iniciando pago…"}</>
                ) : trialDisponible ? (
                  <><Gift className="mr-2 h-5 w-5" /> Probar 1 mes gratis</>
                ) : (
                  <><CreditCard className="mr-2 h-5 w-5" /> Pagar con Webpay</>
                )}
              </Button>
              <p className="text-[10px] text-muted-foreground text-center">
                {trialDisponible
                  ? "Te redirigimos a Transbank para validar tu tarjeta (cargo de $1.000 que reembolsamos automáticamente al confirmar). Tu primer mes es gratis."
                  : "Te redirigimos a Transbank para pagar con tu tarjeta. Al confirmar el pago, activamos tu plan automáticamente."}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

    </div>
  );
}
