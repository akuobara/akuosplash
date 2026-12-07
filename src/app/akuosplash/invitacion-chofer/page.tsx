"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/akuosplash/password-input";
import { Label } from "@/components/ui/label";
import { Truck } from "lucide-react";
import { toast } from "sonner";
import { apiPost } from "@/components/akuosplash/akuosplash-api-client";

function InvitacionForm() {
  const sp = useSearchParams();
  const token = sp.get("token");
  const router = useRouter();
  const [nombre, setNombre] = useState("");
  const [password, setPassword] = useState("");
  const [telefono, setTelefono] = useState("");
  const [saving, setSaving] = useState(false);

  async function handle(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      toast.error("Falta el token de invitación");
      return;
    }
    if (!nombre.trim() || !password || password.length < 4) {
      toast.error("Nombre y contraseña (mín. 4 caracteres) son obligatorios");
      return;
    }
    setSaving(true);
    try {
      await apiPost("/api/akuosplash/auth/invitacion-chofer", {
        token,
        nombre: nombre.trim(),
        password,
        telefono: telefono.trim() || null,
      });
      toast.success("¡Cuenta creada! Redirigiendo…");
      router.push("/akuosplash/chofer");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo completar el registro");
    } finally {
      setSaving(false);
    }
  }

  if (!token) {
    return (
      <Card className="max-w-md mx-auto">
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          Invitación inválida. Pedile al transportista que te envíe un nuevo link.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="max-w-md mx-auto">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Truck className="h-5 w-5 text-blue-600" />
          <CardTitle>Completá tu registro como chofer</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handle} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="invNombre">Nombre completo *</Label>
            <Input id="invNombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="invPassword">Contraseña * (mín. 4 caracteres)</Label>
            <PasswordInput
              id="invPassword"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="invTelefono">Teléfono (opcional)</Label>
            <Input
              id="invTelefono"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              placeholder="+56 9 1234 5678"
            />
          </div>
          <Button type="submit" disabled={saving} className="w-full">
            {saving ? "Creando…" : "Crear cuenta y entrar"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function Page() {
  return (
    <div className="min-h-screen bg-gray-50 p-4 flex items-center justify-center">
      <Suspense>
        <InvitacionForm />
      </Suspense>
    </div>
  );
}
