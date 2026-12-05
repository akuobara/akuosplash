"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Truck, Check, X, Camera, FileText } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost } from "@/components/akuosplash/akuosplash-api-client";
import Link from "next/link";

export const dynamic = "force-dynamic";

interface Transportista {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
}
interface Vehiculo {
  id: string;
  patente: string;
  marca: string | null;
  modelo: string | null;
  año: number | null;
  capacidad: number;
  creadoEn: string;
  transportistaId: string;
  transportista: Transportista;
  fotoFrenteUrl: string | null;
  fotoAtrasUrl: string | null;
  fotoDerechaUrl: string | null;
  fotoIzquierdaUrl: string | null;
  permisoCircUrl: string | null;
  revisionTecUrl: string | null;
  seguroUrl: string | null;
  documentosVerificados: boolean;
  verificadoEn: string | null;
  verificadoPor: string | null;
  estadoMarketplace: "pendiente" | "aprobado" | "bloqueado";
}

const ESTADO: Record<string, { label: string; cls: string }> = {
  pendiente: { label: "Pendiente", cls: "text-amber-700 border-amber-300 bg-amber-50" },
  aprobado: { label: "Aprobado", cls: "text-emerald-700 border-emerald-300 bg-emerald-50" },
  bloqueado: { label: "Bloqueado", cls: "text-red-700 border-red-300 bg-red-50" },
};

function Thumb({ url, label }: { url: string | null; label: string }) {
  if (!url) {
    return (
      <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-gray-300 bg-gray-50 h-16 w-16 text-[9px] text-gray-400 text-center p-1">
        <Camera className="h-3 w-3 mb-0.5" />
        {label}
      </div>
    );
  }
  return (
    <a href={url} target="_blank" title={label} className="block">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={label}
        className="h-16 w-16 rounded-md object-cover border border-gray-200 hover:border-blue-400"
      />
    </a>
  );
}

export default function SuperadminVehiculosPage() {
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState<"pendiente" | "aprobado" | "bloqueado" | "todos">("pendiente");
  const [procesando, setProcesando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiGet<{ vehiculos: Vehiculo[] }>("/api/akuosplash/superadmin/vehiculos");
      setVehiculos(d.vehiculos);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No autorizado o no se pudieron cargar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function aceptar(v: Vehiculo) {
    setProcesando(v.id);
    try {
      await apiPost(`/api/akuosplash/vehiculos/${v.id}/verificar`, {});
      toast.success(`Vehículo ${v.patente} aprobado para el marketplace`);
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo aprobar", { duration: 8000 });
    } finally {
      setProcesando(null);
    }
  }

  async function bloquear(v: Vehiculo) {
    if (
      !confirm(
        `¿Bloquear el vehículo ${v.patente} del marketplace? El transportista deberá corregir y volver a solicitar aprobación.`,
      )
    )
      return;
    setProcesando(v.id);
    try {
      await apiPost(`/api/akuosplash/vehiculos/${v.id}/bloquear`, {});
      toast.success(`Vehículo ${v.patente} bloqueado`);
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo bloquear");
    } finally {
      setProcesando(null);
    }
  }

  const counts = {
    pendiente: vehiculos.filter((v) => v.estadoMarketplace === "pendiente").length,
    aprobado: vehiculos.filter((v) => v.estadoMarketplace === "aprobado").length,
    bloqueado: vehiculos.filter((v) => v.estadoMarketplace === "bloqueado").length,
  };
  const filtrados = filtro === "todos" ? vehiculos : vehiculos.filter((v) => v.estadoMarketplace === filtro);

  return (
    <div className="min-h-screen bg-gray-50 p-4 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Truck className="h-5 w-5 text-blue-600" />
          <h1 className="text-lg font-semibold">Vehículos — aprobación marketplace</h1>
        </div>
        <Button variant="outline" size="sm" onClick={cargar}>
          Refrescar
        </Button>
      </div>

      <p className="text-xs text-gray-500 mb-3">
        Revisá las fotos del vehículo y los documentos. Aprobá los que cumplan (requiere las 4 fotos + 3
        documentos) o bloqueá los que no. Crear un camión en la app no exige fotos: este filtro es solo
        para publicarlo en el marketplace.
      </p>

      <div className="flex flex-wrap gap-2 mb-4">
        {(["pendiente", "aprobado", "bloqueado", "todos"] as const).map((f) => (
          <Button key={f} size="sm" variant={filtro === f ? "default" : "outline"} onClick={() => setFiltro(f)}>
            {f === "todos" ? "Todos" : ESTADO[f].label} ({f === "todos" ? vehiculos.length : counts[f]})
          </Button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-lg" />
          ))}
        </div>
      ) : filtrados.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-gray-500">
            No hay vehículos en este estado.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtrados.map((v) => {
            const est = ESTADO[v.estadoMarketplace];
            const fotosVeh = [v.fotoFrenteUrl, v.fotoAtrasUrl, v.fotoDerechaUrl, v.fotoIzquierdaUrl];
            const fotosDocs = [v.permisoCircUrl, v.revisionTecUrl, v.seguroUrl];
            const labelsVeh = ["Frente", "Atrás", "Der.", "Izq."];
            const labelsDocs = ["Permiso", "Rev. téc.", "Seguro"];
            const completo = fotosVeh.every(Boolean) && fotosDocs.every(Boolean);
            return (
              <Card key={v.id}>
                <CardContent className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{v.patente}</span>
                        {v.marca && (
                          <span className="text-sm text-gray-600">
                            {v.marca} {v.modelo ?? ""} {v.año ?? ""}
                          </span>
                        )}
                        <Badge variant="outline" className={`text-[10px] ${est.cls}`}>
                          {est.label}
                        </Badge>
                        {!completo && v.estadoMarketplace !== "aprobado" && (
                          <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300">
                            Faltan fotos/docs
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {v.capacidad.toLocaleString("es-CL")} L · {v.transportista?.nombre ?? "—"} ·{" "}
                        {new Date(v.creadoEn).toLocaleDateString("es-CL")}
                      </p>

                      <div className="mt-2">
                        <p className="text-[10px] uppercase text-gray-400 mb-1">Fotos del vehículo</p>
                        <div className="flex gap-1.5 flex-wrap">
                          {fotosVeh.map((u, i) => (
                            <Thumb key={i} url={u} label={labelsVeh[i]} />
                          ))}
                        </div>
                      </div>

                      <div className="mt-2">
                        <p className="text-[10px] uppercase text-gray-400 mb-1">Documentos</p>
                        <div className="flex gap-1.5 flex-wrap">
                          {fotosDocs.map((u, i) => (
                            <Thumb key={i} url={u} label={labelsDocs[i]} />
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 shrink-0">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/akuosplash/camiones/${v.id}`}>
                          <FileText className="h-3.5 w-3.5 mr-1" /> Ficha
                        </Link>
                      </Button>
                      {v.estadoMarketplace !== "aprobado" && (
                        <Button
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-700"
                          disabled={procesando === v.id}
                          onClick={() => aceptar(v)}
                        >
                          <Check className="h-3.5 w-3.5 mr-1" /> Aprobar
                        </Button>
                      )}
                      {v.estadoMarketplace !== "bloqueado" && (
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={procesando === v.id}
                          onClick={() => bloquear(v)}
                        >
                          <X className="h-3.5 w-3.5 mr-1" /> Bloquear
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
