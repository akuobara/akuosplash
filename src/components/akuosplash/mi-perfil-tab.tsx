"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Truck, User, Droplets, Wallet, Calendar, Mail, Phone, LogOut,
  KeyRound, CreditCard, FileText, AlertTriangle, CheckCircle2, ArrowRight,
  Loader2, Save,
} from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPatch } from "@/components/akuosplash/akuosplash-api-client";
import { formatCurrency, formatNumber, formatDate } from "@/components/akuosplash/akuosplash-helpers";
import { CuentaDialog } from "./cuenta-dialog";
import { PhotoUploadField } from "./perfil-gratis";

interface MiPerfilData {
  usuario: {
    id: string;
    nombre: string;
    email: string;
    telefono: string | null;
    role: string;
    licencia?: {
      clase: string | null;
      numero: string | null;
      vencimiento: string | null;
      fotoUrl: string | null;
      fotoAtrasUrl: string | null;
    };
  };
  camiones: {
    id: string;
    nombre: string;
    patente: string | null;
    capacidad: number;
    activo: boolean;
  }[];
  stats: {
    totalEntregas: number;
    totalLitros: number;
    totalVueltas: number;
    ventasMes: number;
  };
  dueno: {
    nombre: string;
    email: string;
    telefono: string | null;
  } | null;
}

export function MiPerfilTab({ onLogout }: { onLogout?: () => void }) {
  const [data, setData] = useState<MiPerfilData | null>(null);
  const [loading, setLoading] = useState(true);
  const [cuentaOpen, setCuentaOpen] = useState(false);

  const cargar = useCallback(() => {
    setLoading(true);
    apiGet<MiPerfilData>("/api/akuosplash/auth/me?perfil=true")
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  // --- Licencia editable: el chofer sube su propia licencia (frente + dorso) ---
  const [licForm, setLicForm] = useState({ clase: "", numero: "", vencimiento: "", fotoUrl: "", fotoAtrasUrl: "" });
  const [licSaving, setLicSaving] = useState(false);
  useEffect(() => {
    if (data?.usuario.licencia) {
      const l = data.usuario.licencia;
      setLicForm({
        clase: l.clase || "",
        numero: l.numero || "",
        vencimiento: l.vencimiento ? new Date(l.vencimiento).toISOString().split("T")[0] : "",
        fotoUrl: l.fotoUrl || "",
        fotoAtrasUrl: l.fotoAtrasUrl || "",
      });
    }
  }, [data]);

  async function guardarLicencia() {
    if (!data) return;
    setLicSaving(true);
    try {
      await apiPatch(`/api/akuosplash/usuarios/${data.usuario.id}`, {
        licenciaClase: licForm.clase || null,
        licenciaNumero: licForm.numero || null,
        licenciaVencimiento: licForm.vencimiento ? new Date(licForm.vencimiento).toISOString() : null,
        licenciaFotoUrl: licForm.fotoUrl || null,
        licenciaAtrasUrl: licForm.fotoAtrasUrl || null,
      });
      toast.success("Licencia guardada");
      cargar();
    } catch (e: any) {
      toast.error(e?.message || "No se pudo guardar la licencia");
    } finally {
      setLicSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-32 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
      </div>
    );
  }

  if (!data) {
    return <p className="text-center text-sm text-muted-foreground py-8">No se pudo cargar el perfil.</p>;
  }

  return (
    <div className="space-y-4">
      {/* Datos personales */}
      <Card>
        <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <User className="h-4 w-4 text-primary" /> Mis datos
          </CardTitle>
          <Button size="sm" variant="outline" onClick={() => setCuentaOpen(true)}>
            <KeyRound className="h-3.5 w-3.5 mr-1" /> Editar cuenta
          </Button>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium">{data.usuario.nombre}</span>
            <Badge variant="outline" className="text-[10px]">Chofer</Badge>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Mail className="h-4 w-4" />
            <span>{data.usuario.email}</span>
          </div>
          {data.usuario.telefono && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Phone className="h-4 w-4" />
              <span>{data.usuario.telefono}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Licencia de conducir — editable por el chofer */}
      <Card>
        <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <CreditCard className="h-4 w-4 text-primary" /> Mi licencia de conducir
          </CardTitle>
          {(() => {
            const venc = licForm.vencimiento ? new Date(licForm.vencimiento + "T00:00:00") : null;
            if (!venc) return <Badge variant="outline" className="text-[10px] text-muted-foreground">Sin vencimiento</Badge>;
            const dias = Math.ceil((venc.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
            if (dias < 0) return <Badge variant="outline" className="text-[10px] text-red-700 border-red-300 bg-red-50"><AlertTriangle className="h-3 w-3 mr-1" /> Vencida</Badge>;
            if (dias <= 30) return <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300 bg-amber-50"><AlertTriangle className="h-3 w-3 mr-1" /> Vence en {dias}d</Badge>;
            return <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-300 bg-emerald-50"><CheckCircle2 className="h-3 w-3 mr-1" /> Vigente</Badge>;
          })()}
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Cargá tu propia licencia de conducir. Si la tenés en mano, subila acá nomás.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Clase</Label>
              <select
                value={licForm.clase}
                onChange={(e) => setLicForm({ ...licForm, clase: e.target.value })}
                className="w-full rounded-md border px-3 py-2 text-sm bg-background"
              >
                <option value="">Seleccionar...</option>
                {["A1", "A2", "A3", "A4", "A5", "B", "C", "D", "E", "F"].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Número</Label>
              <Input value={licForm.numero} onChange={(e) => setLicForm({ ...licForm, numero: e.target.value })} placeholder="N° de licencia" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Vencimiento</Label>
              <Input type="date" value={licForm.vencimiento} onChange={(e) => setLicForm({ ...licForm, vencimiento: e.target.value })} />
            </div>
          </div>
          <PhotoUploadField
            label="Foto de la licencia (frente)"
            value={licForm.fotoUrl}
            onChange={(v) => setLicForm({ ...licForm, fotoUrl: v })}
            uploadTipo="licencia_de_conducir"
            helpText="Foto frontal del carné. JPG/PNG/WebP, máx 5MB."
          />
          <PhotoUploadField
            label="Foto de la licencia (atrás)"
            value={licForm.fotoAtrasUrl}
            onChange={(v) => setLicForm({ ...licForm, fotoAtrasUrl: v })}
            uploadTipo="licencia_de_conducir_atras"
            helpText="Reverso del carné (dorso). JPG/PNG/WebP, máx 5MB."
          />
          <Button onClick={guardarLicencia} disabled={licSaving} size="sm" className="w-full">
            {licSaving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
            Guardar licencia
          </Button>
        </CardContent>
      </Card>

      {/* Camión asignado */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Truck className="h-4 w-4 text-primary" /> Mi camión
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.camiones.length === 0 ? (
            <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-800 p-3 text-sm text-amber-900 dark:text-amber-200">
              <p className="font-medium">No tienes camión asignado</p>
              <p className="text-xs mt-1">Pedile al administrador que te asigne uno desde Ajustes → Camiones.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {data.camiones.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div className="min-w-0">
                    <p className="font-medium">{c.nombre}</p>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                      {c.patente && <span>Patente: {c.patente}</span>}
                      <span>Capacidad: {formatNumber(c.capacidad, 0)} L</span>
                    </div>
                    <Link href={`/akuosplash/camiones/${c.id}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1">
                      <FileText className="h-3 w-3" /> Ver ficha y bitácora <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                  <Badge variant={c.activo ? "default" : "secondary"} className="text-[10px] shrink-0">
                    {c.activo ? "Activo" : "Inactivo"}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Estadísticas */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Droplets className="h-4 w-4 text-primary" /> Mis estadísticas
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-border p-3 text-center">
              <p className="text-xs text-muted-foreground">Total entregas</p>
              <p className="text-xl font-bold">{data.stats.totalEntregas}</p>
            </div>
            <div className="rounded-lg border border-border p-3 text-center">
              <p className="text-xs text-muted-foreground">Total litros</p>
              <p className="text-xl font-bold">{formatNumber(data.stats.totalLitros, 0)} L</p>
            </div>
            <div className="rounded-lg border border-border p-3 text-center">
              <p className="text-xs text-muted-foreground">Vueltas</p>
              <p className="text-xl font-bold">{data.stats.totalVueltas}</p>
            </div>
            <div className="rounded-lg border border-border p-3 text-center">
              <p className="text-xs text-muted-foreground">Ventas del mes</p>
              <p className="text-xl font-bold">{formatCurrency(data.stats.ventasMes)}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Contacto del admin */}
      {data.dueno && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4 text-primary" /> Contacto del administrador
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="font-medium">{data.dueno.nombre}</p>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Mail className="h-4 w-4" />
              <a href={`mailto:${data.dueno.email}`} className="hover:underline">{data.dueno.email}</a>
            </div>
            {data.dueno.telefono && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Phone className="h-4 w-4" />
                <a href={`tel:${data.dueno.telefono}`} className="hover:underline">{data.dueno.telefono}</a>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Cerrar sesión */}
      {onLogout && (
        <Button variant="outline" className="w-full" onClick={onLogout}>
          <LogOut className="mr-2 h-4 w-4" /> Cerrar sesión
        </Button>
      )}

      {/* Editor de cuenta (datos + contraseña) — integrado en el tab Perfil */}
      {data && (
        <CuentaDialog
          open={cuentaOpen}
          onOpenChange={setCuentaOpen}
          userId={data.usuario.id}
          nombreActual={data.usuario.nombre}
          emailActual={data.usuario.email}
          telefonoActual={data.usuario.telefono}
          onUpdated={cargar}
        />
      )}
    </div>
  );
}
