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
  Droplets, LayoutDashboard, Truck, Calculator, History, UserCog, LogOut, Settings,
} from "lucide-react";
import { EntregasTab } from "@/components/akuosplash/entregas-tab";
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
type TabKey = "dashboard" | "entregas" | "camiones" | "liquidacion" | "historial" | "perfil";

// Interfaz del chofer — igual que Aljibe: chofer y dueño ven la misma estructura de tabs
// (Panel, Entregas, Camiones, Liquidación, Historial, Mi Perfil), con datos del transportista.
export default function ChoferPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(undefined);
  const [authLoading, setAuthLoading] = useState(true);
  const [tab, setTab] = useState<TabKey>("dashboard");
  const [refreshKey, setRefreshKey] = useState(0);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [config, setConfig] = useState<any>(null);
  const [camiones, setCamiones] = useState<Camion[]>([]);
  const [vueltaActual, setVueltaActual] = useState<VueltaActual | null>(null);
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
    ]).then(results => {
      if (results[0].status === "fulfilled") setClientes((results[0] as any).value.clientes || []);
      if (results[1].status === "fulfilled") setConfig((results[1] as any).value.configuracion || null);
      if (results[2].status === "fulfilled") setVueltaActual((results[2] as any).value.vuelta || null);
      if (results[3].status === "fulfilled") setCamiones((results[3] as any).value.camiones || []);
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

  const tabs: { key: TabKey; label: string; icon: any }[] = [
    { key: "dashboard", label: "Panel", icon: LayoutDashboard },
    { key: "entregas", label: "Entregas", icon: Truck },
    { key: "camiones", label: "Camiones", icon: Truck },
    { key: "liquidacion", label: "Liquidación", icon: Calculator },
    { key: "historial", label: "Historial", icon: History },
    { key: "perfil", label: "Mi Perfil", icon: UserCog },
  ];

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
                <DropdownMenuItem onClick={() => setTab("perfil")}><UserCog className="mr-2 h-4 w-4" /> Mi perfil</DropdownMenuItem>
                <DropdownMenuItem onClick={handleLogout}><LogOut className="mr-2 h-4 w-4" /> Cerrar sesión</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-6">
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
          {/* Selector mobile */}
          <select
            value={tab}
            onChange={(e) => setTab(e.target.value as TabKey)}
            className="w-full mb-4 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium"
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
              />
            </ErrorBoundary>
          </TabsContent>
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
          <TabsContent value="liquidacion" className="mt-4">
            <ErrorBoundary>
              <LiquidacionTab config={config} refreshKey={refreshKey} onRefresh={refresh} />
            </ErrorBoundary>
          </TabsContent>
          <TabsContent value="historial" className="mt-4">
            <ErrorBoundary>
              <HistorialVueltasTab refreshKey={refreshKey} onRefresh={refresh} />
            </ErrorBoundary>
          </TabsContent>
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
