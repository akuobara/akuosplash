"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Truck, Users, ShoppingCart, ArrowRight, Eye, EyeOff, ShieldCheck, ArrowLeft } from "lucide-react";

type Rol = "transportista" | "chofer" | "cliente";

const ROLES: { id: Rol; titulo: string; desc: string; icon: any; color: string; bg: string }[] = [
  {
    id: "transportista",
    titulo: "Dueño de flota",
    desc: "Gestión completa: camiones, vueltas, entregas, clientes, gastos, liquidación y equipo.",
    icon: Truck,
    color: "text-violet-700",
    bg: "from-violet-50 to-purple-50 border-violet-200 hover:border-violet-400",
  },
  {
    id: "chofer",
    titulo: "Chofer",
    desc: "Vista del conductor: vueltas asignadas, entregas del día, registro de litros y cobros.",
    icon: Users,
    color: "text-blue-700",
    bg: "from-blue-50 to-sky-50 border-blue-200 hover:border-blue-400",
  },
  {
    id: "cliente",
    titulo: "Cliente",
    desc: "Pedir agua a domicilio, ver pedidos y saldo, programar entregas recurrentes.",
    icon: ShoppingCart,
    color: "text-emerald-700",
    bg: "from-emerald-50 to-teal-50 border-emerald-200 hover:border-emerald-400",
  },
];

export default function DemoPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [yaDemo, setYaDemo] = useState(false);
  const [loadingRole, setLoadingRole] = useState<Rol | null>(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    fetch("/api/akuosplash/auth/me")
      .then((r) => r.json())
      .then((j) => {
        if (j?.user?.esDemo || j?.esDemo) setYaDemo(true);
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  async function entrar(rol: Rol) {
    setError("");
    if (!yaDemo && !password) {
      setError("Ingresá la contraseña demo para continuar.");
      return;
    }
    setLoadingRole(rol);
    try {
      const res = await fetch("/api/akuosplash/auth/demo-entrar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rol, ...(yaDemo ? {} : { password }) }),
      });
      const j = await res.json();
      if (!res.ok || !j.ok) {
        setError(j.error || "No se pudo iniciar sesión demo.");
        setLoadingRole(null);
        return;
      }
      router.push(j.redirect);
    } catch (e) {
      setError("Error de red. Intentá de nuevo.");
      setLoadingRole(null);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-sky-50 to-cyan-50">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:py-16">
        <Link href="/akuosplash" className="mb-6 inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-900">
          <ArrowLeft className="h-4 w-4" /> Volver al inicio
        </Link>

        <div className="mb-6 flex items-center gap-3">
          <img src="/akuosplash/logo.png" alt="AkuoSplash" className="h-10 w-auto" />
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-blue-950 sm:text-3xl">Acceso Demo</h1>
            <p className="text-sm text-blue-700/80">Para inversores y evaluadores</p>
          </div>
        </div>

        <Card className="mb-6 border-emerald-200 bg-emerald-50/60">
          <CardContent className="flex items-start gap-3 p-4">
            <ShieldCheck className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-600" />
            <div className="text-sm text-emerald-900">
              <p className="font-semibold">Cuenta de solo lectura con datos ficticios pero realistas.</p>
              <p className="mt-0.5 text-emerald-800/80">
                Podés navegar todas las pantallas de cada rol sin modificar nada. Elegí un perfil para entrar.
              </p>
            </div>
          </CardContent>
        </Card>

        {!checking && !yaDemo && (
          <Card className="mb-6 border-blue-200 bg-white">
            <CardContent className="p-5">
              <Label htmlFor="demo-pwd" className="text-sm font-semibold text-blue-900">
                Contraseña demo
              </Label>
              <div className="relative mt-2">
                <Input
                  id="demo-pwd"
                  type={showPwd ? "text" : "password"}
                  placeholder="Contraseña demo"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      entrar("transportista");
                    }
                  }}
                  className="pr-10"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-blue-500 hover:text-blue-700"
                  aria-label={showPwd ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-2 text-xs text-blue-700/70">
                Una sola contraseña habilita los tres perfiles. Después podés cambiar de rol sin volver a ingresarla.
              </p>
            </CardContent>
          </Card>
        )}

        {yaDemo && (
          <div className="mb-6 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
            Ya estás en modo demo. Elegí otro perfil para cambiar de rol.
          </div>
        )}

        {error && (
          <div className="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          {ROLES.map((r) => {
            const Icon = r.icon;
            const busy = loadingRole === r.id;
            return (
              <button
                key={r.id}
                type="button"
                disabled={loadingRole !== null}
                onClick={() => entrar(r.id)}
                className={`group relative overflow-hidden rounded-xl border-2 bg-gradient-to-b ${r.bg} p-5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-white/80 shadow-sm">
                  <Icon className={`h-6 w-6 ${r.color}`} />
                </div>
                <h3 className={`text-base font-bold ${r.color}`}>{r.titulo}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{r.desc}</p>
                <span className={`mt-3 inline-flex items-center gap-1 text-xs font-semibold ${r.color}`}>
                  {busy ? "Entrando…" : "Entrar"} <ArrowRight className="h-3 w-3" />
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-8 text-center text-xs text-blue-700/60">
          ¿Problemas para entrar? Escribinos a <a className="font-medium underline" href="mailto:hola@akuosplash.cl">hola@akuosplash.cl</a>
        </p>
      </div>
    </div>
  );
}
