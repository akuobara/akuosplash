"use client";

import React, { useEffect, useState, useCallback } from "react";
import dynamicImport from "next/dynamic";
import { useRouter } from "next/navigation";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Droplets, LayoutDashboard, ClipboardList, Truck, Receipt, Calculator,
  Users, CalendarClock, History, UserCog, LogOut, Settings, Smartphone,
} from "lucide-react";
import { EntregasTab } from "@/components/akuosplash/entregas-tab";
import { PedidosTab } from "@/components/akuosplash/pedidos-tab";
import { GastosTab } from "@/components/akuosplash/gastos-tab";
import { ClientesTab } from "@/components/akuosplash/clientes-tab";
import { PedidosRecurrentesTab } from "@/components/akuosplash/pedidos-recurrentes-tab";
import { LiquidacionTab } from "@/components/akuosplash/liquidacion-tab";
import { HistorialVueltasTab } from "@/components/akuosplash/historial-vueltas-tab";
import { CamionesManager } from "@/components/akuosplash/camiones-manager";
import { MiPerfilTab } from "@/components/akuosplash/mi-perfil-tab";
import { LegalFooter } from "@/components/akuosplash/legal-footer";
import { apiGet, apiPost } from "@/components/akuosplash/akuosplash-api-client";

// Error boundary para que un tab roto no tire toda la página
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  constructor(props: any) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error("Tab error:", error); }
  render() {
    if (this.state.error) return <div className="rounded-lg border border-red-200 bg-red-50 p-4 m-4"><p className="text-red-700 font-medium">Error: {this.state.error.message}</p></div>;
    return this.props.children;
  }
}

// Panel del chofer con ssr:false (usa localStorage/portal en forms)
const ChoferDashboard = dynamicImport(() => import("@/components/akuosplash/akuosplash-chofer-dashboard").then(m => ({ default: m.AkuosplashChoferDashboard })), {
  ssr: false,
  loading: () => <div className="flex justify-center py-12"><Droplets className="h-8 w-8 animate-spin text-blue-600" /></div>,
});

interface Cliente { id: string; nombre: string; rut: string | null; direccion: string | null; telefono: string | null; email: string | null; zona: string | null; precioEfectivoPorLitro: number; precioTransferenciaPorLitro: number; precioCamionCompleto: number; lat: number | null; lng: number | null; requiereIngresoPropiedad: boolean; entregaDesdeAfuera: boolean; conexionExterna: boolean; requiereClientePresente: boolean; indicacionesAcceso: string | null; usoAgua: string; deudaInicial?: number; usoAguaNota: string | null; estanquesJson: string | null; choferPreferidoId: string | null; }
interface Camion { id: string; nombre: string; patente: string | null; capacidad: number; activo: boolean; }
interface VueltaActual { id: string; numero: number; iniciadaEn: string; cantidadEntregas: number; litros: number; litrosRestantes?: number; capacidadCamion?: number; camion?: { id: string; nombre: string; patente: string | null; capacidad: number; } | null; }
interface Pedido { id: string; clienteNombre: string; clienteId: string | null; litrosSolicitados: number; metodoPagoPreferido: string; fechaSolicitada: string | null; estado: string; orden?: number; }
type TabKey = "dashboard" | "pedidos" | "entregas" | "camiones" | "gastos" | "liquidacion" | "clientes" | "recurrentes" | "historial" | "perfil";

// Interfaz del chofer — replica los tabs de AljibeApp:
//  - Modo simple:   Panel, Entregas, Camiones, Liquidación, Mi Perfil
//  - Modo completo: + Pedidos, Gastos, Clientes, Recurrentes, Historial
// Toggle "Ver interfaz simple/completa" en el menú de usuario (como en Aljibe).
export default function ChoferPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(undefined);
  const [authLoading, setAuthLoading] = useState(true);
  const [tab, setTab] = useState<TabKey>("dashboard");
  const [interfazSimple, setInterfazSimple] = useState(false); // false = completa (default Aljibe)
  const [refreshKey, setRefreshKey] = useState(0);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [config, setConfig] = useState<any>(null);
  const [camiones, setCamiones] = useState<Camion[]>([]);
  const [vueltaActual, setVueltaActual] = useState<VueltaActual | null>(null);
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [todosPedidos, setTodosPedidos] = useState<Pedido[]>([]);
  const [pedidoClientePreselect, setPedidoClientePreselect] = useState<string | null>(null);
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    setAuthLoading(true);
    (async () => {
      try {
        const data = await apiGet<{ user: any }>(`/api/akuosplash/auth/me?_t=${Date.now()}`);
        if (!data.user) {
          router.replace("/akuosplash");
          return;
        }
        if (data.user.rol === "transportista" || data.user.rol === "superadmin") {
          router.replace("/akuosplash/transportista");
          return;
        }
        if (data.user.rol !== "chofer") {
          router.replace("/akuosplash");
          return;
        }
        setUser(data.user);
      } catch {
        router.replace("/akuosplash");
      } finally { setAuthLoading(false); }
    })();
  }, [router]);

  // Cargar datos (las APIs resuelven el transportista del chofer automáticamente)
  useEffect(() => {
    if (!user) return;
    Promise.allSettled([
      apiGet<{ clientes: Cliente[] }>("/api/akuosplash/clientes"),
      apiGet<{ configuracion: any }>("/api/akuosplash/configuracion"),
      apiGet<{ vuelta: VueltaActual | null }>("/api/akuosplash/vueltas/activa"),
      apiGet<{ camiones: Camion[] }>("/api/akuosplash/vehiculos"),
      apiGet<{ usuarios: any[] }>("/api/akuosplash/usuarios"),
      apiGet<{ pedidos: Pedido[] }>("/api/akuosplash/pedidos"),
    ]).then(results => {
      if (results[0].status === "fulfilled") setClientes((results[0] as any).value.clientes || []);
      if (results[1].status === "fulfilled") setConfig((results[1] as any).value.configuracion || null);
      if (results[2].status === "fulfilled") setVueltaActual((results[2] as any).value.vuelta || null);
      if (results[3].status === "fulfilled") setCamiones((results[3] as any).value.camiones || []);
      if (results[4].status === "fulfilled") setUsuarios((results[4] as any).value.usuarios || []);
      if (results[5].status === "fulfilled") setTodosPedidos((results[5] as any).value.pedidos || []);
    });
  }, [user, refreshKey]);

  async function handleLogout() {
    await apiPost("/api/akuosplash/auth/logout").catch(() => {});
    window.location.href = "/akuosplash";
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground animate-pulse"><Droplets className="h-9 w-9" /></div>
      </div>
    );
  }
  if (!user) return null;

  // Choferes activos del equipo (dueño + choferes) — para Pedidos/Clientes/Recurrentes
  const choferes = usuarios
    .filter((u) => (u.role === "chofer" || u.role === "dueno") && u.activo)
    .map((u) => ({ id: u.id, nombre: u.nombre }));

  // Pedidos pendientes para hoy (para el Panel) — igual que Aljibe
  const hoy = new Date();
  const hoyStr = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
  const vistos = new Set<string>();
  const pedidosPendientes = todosPedidos
    .filter(p => p.estado === "pendiente" || p.estado === "programado")
    .filter(p => !p.fechaSolicitada || p.fechaSolicitada.split("T")[0] <= hoyStr)
    .filter(p => {
      const key = `${p.clienteId || p.clienteNombre}|${p.litrosSolicitados}|${p.fechaSolicitada || ""}`;
      if (vistos.has(key)) return false;
      vistos.add(key);
      return true;
    })
    .map(p => ({
      id: p.id,
      clienteNombre: p.clienteNombre,
      clienteId: p.clienteId,
      litrosSolicitados: p.litrosSolicitados,
      metodoPagoPreferido: p.metodoPagoPreferido,
    }));

  // Tabs en el orden de AljibeApp. isDueno=false siempre (es página de chofer).
  // Modo simple oculta: pedidos, gastos, clientes, historial.
  // Recurrentes queda SIEMPRE visible: es la programación de entregas, el chofer la necesita.
  const verCompleto = !interfazSimple;
  const tabs: { key: TabKey; label: string; icon: any }[] = [
    { key: "dashboard", label: "Panel", icon: LayoutDashboard },
    ...(verCompleto ? [{ key: "pedidos" as TabKey, label: "Pedidos", icon: ClipboardList }] : []),
    { key: "entregas", label: "Entregas", icon: Truck },
    { key: "camiones", label: "Camiones", icon: Truck },
    ...(verCompleto ? [{ key: "gastos" as TabKey, label: "Gastos", icon: Receipt }] : []),
    { key: "liquidacion", label: "Liquidación", icon: Calculator },
    ...(verCompleto ? [{ key: "clientes" as TabKey, label: "Clientes", icon: Users }] : []),
    { key: "recurrentes" as TabKey, label: "Recurrentes", icon: CalendarClock },
    ...(verCompleto ? [{ key: "historial" as TabKey, label: "Historial", icon: History }] : []),
    { key: "perfil", label: "Mi Perfil", icon: UserCog },
  ];

  // Si el tab activo se oculta al pasar a simple, volver al Panel
  const tabVisible = tabs.some(t => t.key === tab);
  const tabEfectivo = tabVisible ? tab : "dashboard";

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <img src="/akuosplash/logo.png" alt="AkuoSplash" className="h-8 w-auto" />
            <div className="hidden sm:block">
              <p className="font-bold text-blue-600">AkuoSplash</p>
              <p className="-mt-1 text-xs text-muted-foreground">Chofer · {user.nombre}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8"><Settings className="h-5 w-5" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <div className="px-2 py-1.5 text-xs">
                  <p className="font-medium">{user.nombre}</p>
                  <p className="text-muted-foreground">{user.email}</p>
                  <p className="mt-1"><span className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">Chofer</span></p>
                </div>
                <DropdownMenuItem onClick={() => setInterfazSimple(!interfazSimple)}>
                  {interfazSimple
                    ? <><LayoutDashboard className="mr-2 h-4 w-4" /> Ver interfaz completa</>
                    : <><Smartphone className="mr-2 h-4 w-4" /> Ver interfaz simple</>}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTab("perfil")}><UserCog className="mr-2 h-4 w-4" /> Mi perfil</DropdownMenuItem>
                <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive"><LogOut className="mr-2 h-4 w-4" /> Cerrar sesión</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-6">
        <Tabs value={tabEfectivo} onValueChange={(v) => setTab(v as TabKey)}>
          {/* Selector mobile */}
          <select
            value={tabEfectivo}
            onChange={(e) => setTab(e.target.value as TabKey)}
            className="sm:hidden w-full mb-4 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium"
          >
            {tabs.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>

          {/* Tabs desktop */}
          <TabsList className="hidden sm:flex sm:w-full sm:gap-1 sm:h-auto bg-muted/40 p-1">
            {tabs.map(t => (
              <TabsTrigger key={t.key} value={t.key} className="flex-initial shrink-0">
                <t.icon className="mr-1 h-4 w-4" />
                <span className="inline">{t.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="dashboard" className="mt-4">
            <ErrorBoundary>
              <ChoferDashboard
                embedded
                user={{ id: user.id, nombre: user.nombre, email: user.email, rol: user.rol, plan: user.plan || "gratis" }}
                onGoToPerfil={() => setTab("perfil")}
                onAgendarPedido={() => { setInterfazSimple(false); setPedidoClientePreselect(null); setTab("pedidos"); }}
                pedidosPendientes={pedidosPendientes}
                camiones={camiones}
                config={config}
              />
            </ErrorBoundary>
          </TabsContent>
          {verCompleto && (
            <TabsContent value="pedidos" className="mt-4">
              <ErrorBoundary>
                <PedidosTab
                  refreshKey={refreshKey}
                  onRefresh={refresh}
                  canCreate={true}
                  isDueno={false}
                  currentUserId={user.id}
                  clientes={clientes}
                  choferes={choferes}
                  clientePreselect={pedidoClientePreselect}
                  onPreselectConsumed={() => setPedidoClientePreselect(null)}
                  vueltaActual={vueltaActual}
                  camiones={camiones}
                />
              </ErrorBoundary>
            </TabsContent>
          )}
          <TabsContent value="entregas" className="mt-4">
            <ErrorBoundary>
              <EntregasTab clientes={clientes} refreshKey={refreshKey} onRefresh={refresh} config={config} camiones={camiones} vueltaActual={vueltaActual} />
            </ErrorBoundary>
          </TabsContent>
          <TabsContent value="camiones" className="mt-4">
            <ErrorBoundary>
              <CamionesManager refreshKey={refreshKey} onRefresh={refresh} onCamionesChange={() => {}} isDueno={false} />
            </ErrorBoundary>
          </TabsContent>
          {verCompleto && (
            <TabsContent value="gastos" className="mt-4">
              <ErrorBoundary>
                <GastosTab refreshKey={refreshKey} onRefresh={refresh} />
              </ErrorBoundary>
            </TabsContent>
          )}
          <TabsContent value="liquidacion" className="mt-4">
            <ErrorBoundary>
              <LiquidacionTab config={config} refreshKey={refreshKey} onRefresh={refresh} />
            </ErrorBoundary>
          </TabsContent>
          {verCompleto && (
            <TabsContent value="clientes" className="mt-4">
              <ErrorBoundary>
                <ClientesTab
                  refreshKey={refreshKey}
                  onRefresh={refresh}
                  readOnly={!config?.choferesPuedenEditarClientes}
                  choferes={usuarios.filter((u) => (u.role === "chofer" || u.role === "dueno") && u.activo).map((u) => ({ id: u.id, nombre: u.nombre, email: u.email }))}
                  currentUserId={user.id}
                  isDueno={false}
                  config={config ? {
                    precioEfectivoPorLitro: config.precioEfectivoPorLitro ?? 0,
                    precioTransferenciaPorLitro: config.precioTransferenciaPorLitro ?? 0,
                    precioCamionCompleto: config.precioCamionCompleto ?? 0,
                    capacidadCamion: config.capacidadCamion ?? 17000,
                  } : null}
                  vueltaActual={vueltaActual}
                  camiones={camiones}
                  onAgendarPedido={(clienteId) => { setPedidoClientePreselect(clienteId); setTab("pedidos"); }}
                />
              </ErrorBoundary>
            </TabsContent>
          )}
          {verCompleto && (
            <TabsContent value="recurrentes" className="mt-4">
              <ErrorBoundary>
                <PedidosRecurrentesTab
                  refreshKey={refreshKey}
                  onRefresh={refresh}
                  clientes={clientes}
                  choferes={choferes}
                  pedidos={todosPedidos}
                />
              </ErrorBoundary>
            </TabsContent>
          )}
          {verCompleto && (
            <TabsContent value="historial" className="mt-4">
              <ErrorBoundary>
                <HistorialVueltasTab refreshKey={refreshKey} onRefresh={refresh} />
              </ErrorBoundary>
            </TabsContent>
          )}
          <TabsContent value="perfil" className="mt-4">
            <ErrorBoundary>
              <MiPerfilTab onLogout={handleLogout} />
            </ErrorBoundary>
          </TabsContent>
        </Tabs>
      </div>

      <LegalFooter />
      <SonnerToaster richColors position="top-center" />
    </div>
  );
}
