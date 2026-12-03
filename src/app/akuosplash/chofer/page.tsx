"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Truck, LogOut, MapPin, ClipboardList } from "lucide-react";
import { toast } from "sonner";

interface Camion {
  id: string;
  nombre: string;
  patente: string;
  marca: string | null;
  modelo: string | null;
  capacidadLitros: number | null;
}
interface Vuelta {
  id: string;
  numero: number;
  iniciadaEn: string;
  cerradaEn: string | null;
  activa: boolean;
  nota: string | null;
  vehiculoNombre: string | null;
  vehiculoPatente: string | null;
  entregasCount: number;
}

function fmt(s: string | null): string {
  if (!s) return "—";
  try {
    const d = new Date(s);
    if (isNaN(d.getTime())) return String(s);
    return d.toLocaleString("es-CL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(s);
  }
}

export default function ChoferPage() {
  const router = useRouter();
  const [user, setUser] = useState<{ nombre: string; email: string } | null>(null);
  const [camiones, setCamiones] = useState<Camion[]>([]);
  const [vueltas, setVueltas] = useState<Vuelta[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const meRes = await fetch("/api/akuosplash/auth/me", { credentials: "include" });
        const me = await meRes.json();
        if (!me.user) {
          router.replace("/akuosplash");
          return;
        }
        if (me.user.rol !== "chofer") {
          router.replace("/akuosplash/transportista");
          return;
        }
        setUser({ nombre: me.user.nombre, email: me.user.email });

        const dRes = await fetch("/api/akuosplash/chofer/data", { credentials: "include" });
        if (dRes.ok) {
          const d = await dRes.json();
          setCamiones(d.camiones || []);
          setVueltas(d.vueltas || []);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  async function handleLogout() {
    try {
      await fetch("/api/akuosplash/auth/logout", {
        method: "POST",
        credentials: "include",
      });
      router.replace("/akuosplash");
    } catch {
      toast.error("No se pudo salir");
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-muted-foreground">Cargando…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-blue-600" />
            <div>
              <h1 className="font-semibold text-sm">Panel de Chofer</h1>
              <p className="text-xs text-muted-foreground">{user?.nombre}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut className="mr-1 h-4 w-4" /> Salir
          </Button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <MapPin className="h-4 w-4 text-blue-600" /> Camiones asignados
            </CardTitle>
          </CardHeader>
          <CardContent>
            {camiones.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No tenés camiones asignados todavía. Pedile al administrador que te asigne uno desde la pestaña Camiones.
              </p>
            ) : (
              <ul className="space-y-2">
                {camiones.map((c) => (
                  <li key={c.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                    <div>
                      <div className="font-medium text-sm">
                        {c.nombre || `${c.marca ?? ""} ${c.modelo ?? ""}`.trim() || "Camión"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Patente: {c.patente || "—"}
                        {c.capacidadLitros ? ` · Capacidad: ${c.capacidadLitros} L` : ""}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-blue-600" /> Vueltas recientes
            </CardTitle>
          </CardHeader>
          <CardContent>
            {vueltas.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Todavía no hay vueltas registradas para tus camiones.
              </p>
            ) : (
              <ul className="space-y-2">
                {vueltas.map((v) => (
                  <li
                    key={v.id}
                    className="flex items-center justify-between rounded-lg border border-border p-3"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-sm">Vuelta #{v.numero}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {v.vehiculoNombre || "—"} · {fmt(v.iniciadaEn)}
                        {v.cerradaEn ? ` · cerrada ${fmt(v.cerradaEn)}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className="text-[10px]">
                        {v.entregasCount} entregas
                      </Badge>
                      {v.activa ? (
                        <Badge className="text-[10px] bg-green-600">Activa</Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">
                          Cerrada
                        </Badge>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
