"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  ArrowLeft, Truck, Droplets, Users, User, Calendar, Gauge, Banknote,
  Wrench, AlertTriangle, Plus, Loader2, CheckCircle2, Circle, FileText,
  Camera, ShieldCheck,
} from "lucide-react";
import { akuoGet, akuoPost, akuoPatch, formatCLP } from "@/components/akuosplash/akuosplash-utils";
import { toast } from "sonner";

// === Tipos ===
interface ChoferAsignado { id: string; nombre: string; email: string | null; role: string; activo: boolean; asignadoEn?: string | null; }
interface Camion {
  id: string; nombre: string; patente: string; capacidad: number; activo: boolean;
  marca?: string | null; modelo?: string | null; año?: number | null; tipo?: string | null;
  creadoEn?: string;
  permisoCircUrl?: string | null; revisionTecUrl?: string | null; seguroUrl?: string | null;
  fotoFrenteUrl?: string | null; fotoAtrasUrl?: string | null; fotoDerechaUrl?: string | null; fotoIzquierdaUrl?: string | null;
  documentosVerificados?: boolean; verificadoEn?: string | null;
  choferes?: ChoferAsignado[]; _count?: { vueltas: number };
}
interface BitacoraEntrada {
  id: string; camionId: string; autorId: string;
  autor?: { id: string; nombre: string; role?: string } | null;
  tipo: string; descripcion: string; monto: number | null; fecha: string;
  kilometraje: number | null; severidad: string | null;
  resuelta: boolean; resueltaEn: string | null; resueltaPorId: string | null;
  resueltaPor?: { id: string; nombre: string } | null; creadoEn: string;
}

// === Tipos de bitácora (espejo de aljibe-app) ===
const TIPOS_BITACORA: { categoria: string; tipos: { value: string; label: string }[] }[] = [
  { categoria: "Mantenimiento", tipos: [
    { value: "cambio_aceite", label: "Cambio de aceite" },
    { value: "cambio_filtros", label: "Cambio de filtros" },
    { value: "cambio_plumillas", label: "Cambio de plumillas" },
    { value: "frenos", label: "Frenos" },
    { value: "neumaticos", label: "Neumáticos" },
    { value: "revision_tecnica", label: "Revisión técnica" },
  ]},
  { categoria: "Falla", tipos: [
    { value: "falla_motor", label: "Falla de motor" },
    { value: "falla_frenos", label: "Falla de frenos" },
    { value: "falla_electrica", label: "Falla eléctrica" },
    { value: "falla_hidraulica", label: "Falla hidráulica" },
    { value: "fuga", label: "Fuga" },
  ]},
  { categoria: "Observación", tipos: [{ value: "observacion", label: "Observación" }] },
  { categoria: "Otro", tipos: [{ value: "otro", label: "Otro" }] },
];
function labelTipo(t: string): string {
  for (const cat of TIPOS_BITACORA) for (const tp of cat.tipos) if (tp.value === t) return tp.label;
  return t.replace(/_/g, " ");
}
function categoriaTipo(t: string): string {
  for (const cat of TIPOS_BITACORA) if (cat.tipos.some(tp => tp.value === t)) return cat.categoria;
  return "Otro";
}
const SEVERIDAD_COLOR: Record<string, string> = {
  critica: "bg-red-100 text-red-700 border-red-300",
  alta: "bg-orange-100 text-orange-700 border-orange-300",
  media: "bg-amber-100 text-amber-700 border-amber-300",
  baja: "bg-blue-100 text-blue-700 border-blue-300",
};
const CATEGORIA_COLOR: Record<string, string> = {
  Mantenimiento: "bg-blue-100 text-blue-700 border-blue-300",
  Falla: "bg-red-100 text-red-700 border-red-300",
  "Observación": "bg-gray-100 text-gray-700 border-gray-300",
  "Otro": "bg-gray-100 text-gray-700 border-gray-300",
};

function fmtFecha(d: string | Date): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("es-CL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
function fmtFechaCorta(d: string | Date): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("es-CL", { day: "2-digit", month: "short", year: "numeric" });
}
function fmtNum(n: number, dec = 0): string {
  return new Intl.NumberFormat("es-CL", { maximumFractionDigits: dec }).format(n);
}

export default function FichaVehiculoPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [user, setUser] = useState<any>(undefined);
  const [authLoading, setAuthLoading] = useState(true);
  const [camion, setCamion] = useState<Camion | null>(null);
  const [bitacora, setBitacora] = useState<BitacoraEntrada[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("info");
  const [error, setError] = useState<string | null>(null);

  // Auth
  useEffect(() => {
    (async () => {
      try {
        const data = await akuoGet<{ user: any }>(`/api/akuosplash/auth/me?_t=${Date.now()}`);
        if (!data.user) { router.replace("/akuosplash"); return; }
        setUser(data.user);
      } catch {
        router.replace("/akuosplash");
      } finally { setAuthLoading(false); }
    })();
  }, [router]);

  const cargar = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [c, b] = await Promise.allSettled([
        akuoGet<{ camion: Camion }>(`/api/akuosplash/vehiculos/${id}`),
        akuoGet<{ entradas: BitacoraEntrada[] }>(`/api/akuosplash/vehiculos/${id}/bitacora`),
      ]);
      if (c.status === "fulfilled") setCamion(c.value.camion);
      else setError("No se pudo cargar el vehículo (¿sin acceso?)");
      if (b.status === "fulfilled") setBitacora(b.value.entradas || []);
    } finally { setLoading(false); }
  }, [id]);

  useEffect(() => { if (user) cargar(); }, [user, cargar]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground animate-pulse"><Truck className="h-9 w-9" /></div>
      </div>
    );
  }

  const esChofer = user?.rol === "chofer";
  const backHref = esChofer ? "/akuosplash/chofer" : (user?.rol === "superadmin" ? "/akuosplash/superadmin" : "/akuosplash/transportista");

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <FichaHeader camion={null} backHref={backHref} />
        <div className="mx-auto max-w-4xl space-y-3 p-4"><Skeleton className="h-32 rounded-xl" /><Skeleton className="h-48 rounded-xl" /></div>
      </div>
    );
  }

  if (error || !camion) {
    return (
      <div className="min-h-screen bg-background">
        <FichaHeader camion={null} backHref={backHref} />
        <div className="mx-auto max-w-4xl p-4">
          <Card><CardContent className="p-8 text-center">
            <AlertTriangle className="h-10 w-10 text-amber-500 mx-auto mb-2" />
            <p className="font-medium">{error || "Vehículo no encontrado"}</p>
            <p className="text-sm text-muted-foreground mt-1">Es posible que no tengas acceso a este vehículo o que la sesión haya expirado.</p>
            <Button className="mt-4" onClick={() => router.push(backHref)}><ArrowLeft className="h-4 w-4 mr-1" /> Volver</Button>
          </CardContent></Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <FichaHeader camion={camion} backHref={backHref} />

      <div className="mx-auto max-w-4xl p-4 sm:p-6">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full justify-start overflow-x-auto">
            <TabsTrigger value="info"><FileText className="h-4 w-4 mr-1" /> Info</TabsTrigger>
            <TabsTrigger value="choferes"><Users className="h-4 w-4 mr-1" /> Choferes ({camion.choferes?.length || 0})</TabsTrigger>
            <TabsTrigger value="bitacora"><Wrench className="h-4 w-4 mr-1" /> Bitácora ({bitacora.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="info" className="mt-4 space-y-4">
            <InfoTab camion={camion} />
          </TabsContent>
          <TabsContent value="choferes" className="mt-4">
            <ChoferesTab choferes={camion.choferes || []} />
          </TabsContent>
          <TabsContent value="bitacora" className="mt-4 space-y-4">
            <BitacoraTab
              camionId={camion.id}
              entradas={bitacora}
              esChofer={esChofer}
              onReload={cargar}
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function FichaHeader({ camion, backHref }: { camion: Camion | null; backHref: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-4xl items-center gap-2 px-3 py-3 sm:px-6">
        <Button variant="ghost" size="sm" asChild>
          <Link href={backHref}><ArrowLeft className="h-4 w-4 mr-1" /> Volver</Link>
        </Button>
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Truck className="h-5 w-5" /></div>
          <div className="min-w-0">
            <p className="font-bold truncate">{camion?.nombre || "Vehículo"}</p>
            <p className="-mt-1 text-xs text-muted-foreground truncate">
              {camion?.patente}{camion?.activo === false ? " · Inactivo" : ""}
            </p>
          </div>
        </div>
      </div>
    </header>
  );
}

function InfoTab({ camion }: { camion: Camion }) {
  const fotos = [
    { url: camion.fotoFrenteUrl, label: "Frente" },
    { url: camion.fotoAtrasUrl, label: "Atrás" },
    { url: camion.fotoDerechaUrl, label: "Derecha" },
    { url: camion.fotoIzquierdaUrl, label: "Izquierda" },
  ].filter(f => f.url);

  return (
    <>
      {/* Datos del vehículo */}
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><Truck className="h-4 w-4" /> Datos del vehículo</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <InfoField label="Patente" value={camion.patente} />
          <InfoField label="Tipo" value={camion.tipo || "aljibe"} />
          <InfoField label="Capacidad" value={`${fmtNum(camion.capacidad)} L`} icon={<Droplets className="h-3 w-3" />} />
          {camion.marca && <InfoField label="Marca" value={camion.marca} />}
          {camion.modelo && <InfoField label="Modelo" value={camion.modelo} />}
          {camion.año && <InfoField label="Año" value={String(camion.año)} />}
          {camion._count && <InfoField label="Vueltas registradas" value={String(camion._count.vueltas)} />}
          {camion.creadoEn && <InfoField label="Registrado" value={fmtFechaCorta(camion.creadoEn)} />}
        </CardContent>
      </Card>

      {/* Estado de verificación */}
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> Estado de documentos</CardTitle></CardHeader>
        <CardContent>
          {camion.documentosVerificados ? (
            <Badge className="bg-emerald-100 text-emerald-700 border-emerald-300"><CheckCircle2 className="h-3 w-3 mr-1" /> Documentos verificados{camion.verificadoEn ? ` · ${fmtFechaCorta(camion.verificadoEn)}` : ""}</Badge>
          ) : (
            <Badge variant="outline" className="text-amber-700 border-amber-300 bg-amber-50"><AlertTriangle className="h-3 w-3 mr-1" /> Pendiente de verificación</Badge>
          )}
        </CardContent>
      </Card>

      {/* Documentos */}
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><FileText className="h-4 w-4" /> Documentos</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <DocLink label="Permiso de circulación" url={camion.permisoCircUrl} />
          <DocLink label="Revisión técnica" url={camion.revisionTecUrl} />
          <DocLink label="Seguro" url={camion.seguroUrl} />
          {fotos.length === 0 && !camion.permisoCircUrl && !camion.revisionTecUrl && !camion.seguroUrl && (
            <p className="text-sm text-muted-foreground text-center py-2">Sin documentos cargados.</p>
          )}
        </CardContent>
      </Card>

      {/* Fotos del vehículo */}
      {fotos.length > 0 && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><Camera className="h-4 w-4" /> Fotos del vehículo</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {fotos.map((f, i) => (
                <a key={i} href={f.url!} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url!} alt={f.label} className="aspect-video w-full object-cover" />
                </a>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}

function InfoField({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="text-sm font-medium flex items-center gap-1">{icon}{value}</p>
    </div>
  );
}

function DocLink({ label, url }: { label: string; url?: string | null }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-lg border border-border p-2 hover:bg-muted/50">
      <span className="text-sm flex items-center gap-2"><FileText className="h-4 w-4 text-muted-foreground" /> {label}</span>
      <span className="text-xs text-primary">Ver →</span>
    </a>
  );
}

function ChoferesTab({ choferes }: { choferes: ChoferAsignado[] }) {
  if (choferes.length === 0) {
    return <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">Sin choferes asignados a este vehículo.</CardContent></Card>;
  }
  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><Users className="h-4 w-4" /> Choferes asignados</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        {choferes.map(ch => (
          <div key={ch.id} className="flex items-center justify-between rounded-lg border border-border p-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><User className="h-4 w-4" /></div>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{ch.nombre}{ch.role === "dueno" && " (dueño)"}</p>
                {ch.email && <p className="text-xs text-muted-foreground truncate">{ch.email}</p>}
              </div>
            </div>
            <div className="flex items-center gap-1">
              {ch.activo
                ? <Badge variant="secondary" className="text-[10px] text-emerald-700">Activo</Badge>
                : <Badge variant="outline" className="text-[10px]">Inactivo</Badge>}
              {ch.asignadoEn && <span className="text-[10px] text-muted-foreground hidden sm:inline">desde {fmtFechaCorta(ch.asignadoEn)}</span>}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// === Bitácora ===
function BitacoraTab({ camionId, entradas, esChofer, onReload }: {
  camionId: string; entradas: BitacoraEntrada[]; esChofer: boolean; onReload: () => void;
}) {
  const [formOpen, setFormOpen] = useState(false);

  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Historial ({entradas.length})</h3>
          <p className="text-xs text-muted-foreground">Registro de mantenimiento, fallas y observaciones del vehículo.</p>
        </div>
        <Button size="sm" onClick={() => setFormOpen(true)} className="bg-blue-600 hover:bg-blue-700">
          <Plus className="h-4 w-4 mr-1" /> Nueva entrada
        </Button>
      </div>

      {entradas.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">
          <Wrench className="h-8 w-8 mx-auto mb-2 text-muted-foreground/50" />
          Sin entradas en la bitácora. Registrá mantenimiento, fallas u observaciones.
        </CardContent></Card>
      ) : (
        <div className="space-y-2">
          {entradas.map(e => <BitacoraItem key={e.id} entrada={e} esChofer={esChofer} onReload={onReload} />)}
        </div>
      )}

      {formOpen && (
        <BitacoraForm
          camionId={camionId}
          onClose={() => { setFormOpen(false); onReload(); }}
        />
      )}
    </>
  );
}

function BitacoraItem({ entrada, esChofer, onReload }: { entrada: BitacoraEntrada; esChofer: boolean; onReload: () => void }) {
  const cat = categoriaTipo(entrada.tipo);
  const [toggling, setToggling] = useState(false);

  async function toggleResuelta() {
    setToggling(true);
    try {
      await akuoPatch(`/api/akuosplash/vehiculos/${entrada.camionId}/bitacora?entradaId=${entrada.id}`, { resuelta: !entrada.resuelta });
      toast.success(entrada.resuelta ? "Marcada como no resuelta" : "Marcada como resuelta");
      onReload();
    } catch (e: any) { toast.error(e.message || "Error"); }
    finally { setToggling(false); }
  }

  return (
    <Card className={entrada.resuelta ? "opacity-70" : ""}>
      <CardContent className="p-3 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className={`text-[10px] ${CATEGORIA_COLOR[cat] || CATEGORIA_COLOR["Otro"]}`}>{labelTipo(entrada.tipo)}</Badge>
          {entrada.severidad && <Badge variant="outline" className={`text-[10px] ${SEVERIDAD_COLOR[entrada.severidad]}`}>{entrada.severidad}</Badge>}
          {entrada.resuelta
            ? <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-300 bg-emerald-50"><CheckCircle2 className="h-2.5 w-2.5 mr-0.5" /> Resuelta</Badge>
            : (entrada.severidad && <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300 bg-amber-50"><Circle className="h-2.5 w-2.5 mr-0.5" /> Pendiente</Badge>)}
        </div>
        <p className="text-sm">{entrada.descripcion}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {fmtFechaCorta(entrada.fecha)}</span>
          {entrada.kilometraje != null && <span className="flex items-center gap-1"><Gauge className="h-3 w-3" /> {fmtNum(entrada.kilometraje)} km</span>}
          {entrada.monto != null && <span className="flex items-center gap-1"><Banknote className="h-3 w-3" /> {formatCLP(entrada.monto)}</span>}
          {entrada.autor && <span className="flex items-center gap-1"><User className="h-3 w-3" /> {entrada.autor.nombre}</span>}
          {entrada.resuelta && entrada.resueltaPor && <span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3" /> {entrada.resueltaPor.nombre} · {entrada.resueltaEn && fmtFechaCorta(entrada.resueltaEn)}</span>}
        </div>
        {!esChofer && (
          <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={toggleResuelta} disabled={toggling}>
            {toggling ? <Loader2 className="h-3 w-3 animate-spin" /> : entrada.resuelta ? "Marcar como no resuelta" : "Marcar como resuelta"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function BitacoraForm({ camionId, onClose }: { camionId: string; onClose: () => void }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    tipo: "observacion", descripcion: "", fecha: "", monto: "", kilometraje: "", severidad: "",
  });
  function update(f: string, v: any) { setForm({ ...form, [f]: v }); }

  async function guardar() {
    if (!form.descripcion.trim()) { toast.error("La descripción es obligatoria"); return; }
    setSaving(true);
    try {
      await akuoPost(`/api/akuosplash/vehiculos/${camionId}/bitacora`, {
        tipo: form.tipo,
        descripcion: form.descripcion.trim(),
        fecha: form.fecha || undefined,
        monto: form.monto || undefined,
        kilometraje: form.kilometraje || undefined,
        severidad: form.severidad || undefined,
      });
      toast.success("Entrada registrada");
      onClose();
    } catch (e: any) { toast.error(e.message || "Error"); }
    finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <Card className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><Wrench className="h-4 w-4" /> Nueva entrada de bitácora</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label>Tipo *</Label>
            <select className="w-full rounded-md border px-3 py-2 text-sm" value={form.tipo} onChange={(e) => update("tipo", e.target.value)}>
              {TIPOS_BITACORA.map(cat => (
                <optgroup key={cat.categoria} label={cat.categoria}>
                  {cat.tipos.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <Label>Descripción *</Label>
            <Textarea rows={3} value={form.descripcion} onChange={(e) => update("descripcion", e.target.value)} placeholder="Detalle del mantenimiento, falla u observación..." />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Fecha</Label>
              <Input type="date" value={form.fecha} onChange={(e) => update("fecha", e.target.value)} />
            </div>
            <div>
              <Label>Severidad</Label>
              <select className="w-full rounded-md border px-3 py-2 text-sm" value={form.severidad} onChange={(e) => update("severidad", e.target.value)}>
                <option value="">—</option>
                <option value="baja">Baja</option>
                <option value="media">Media</option>
                <option value="alta">Alta</option>
                <option value="critica">Crítica</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Kilometraje</Label>
              <Input type="number" value={form.kilometraje} onChange={(e) => update("kilometraje", e.target.value)} placeholder="123456" />
            </div>
            <div>
              <Label>Monto ($)</Label>
              <Input type="number" value={form.monto} onChange={(e) => update("monto", e.target.value)} placeholder="0" />
            </div>
          </div>
        </CardContent>
        <div className="flex justify-end gap-2 p-4 pt-0">
          <Button variant="outline" size="sm" onClick={onClose}>Cancelar</Button>
          <Button size="sm" onClick={guardar} disabled={saving} className="bg-blue-600 hover:bg-blue-700">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Registrar"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
