"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CreditCard } from "lucide-react";

/**
 * Tab de Integraciones de pago (superadmin).
 *
 * Transbank Webpay es la pasarela de pago activa en producción.
 * Las credenciales de Transbank se gestionan en la base de datos
 * (tabla AkuoConfig: transbankCommerceCode, transbankApiKey, transbankEnvironment).
 */
export function IntegracionesTab() {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-1.5">
            <CreditCard className="h-4 w-4 text-primary" /> Transbank Webpay
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="font-medium">Pasarela de pago activa</p>
          <p className="text-xs text-muted-foreground">
            Transbank Webpay es la pasarela de pago en uso. Las credenciales
            (código de comercio, API key y ambiente) se gestionan directamente
            en la base de datos del proyecto (tabla <code>AkuoConfig</code>),
            no desde esta pantalla.
          </p>
          <p className="text-xs text-muted-foreground">
            Para subscripciones de transportistas y pagos del marketplace se
            usa Webpay Plus. Si necesitás consultar o rotar las credenciales,
            contactá al administrador del sistema.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
