import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AutoCronPinger } from "@/components/app/auto-cron-pinger";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AkuoSplash — Registro de Entregas de Agua",
  description: "Lleva el control de entregas, pagos en efectivo, gastos y liquidación con la administración AkuoSplash.",
  keywords: ["camión aljibe", "agua", "entregas", "registro", "chofer", "akuosplash"],
  authors: [{ name: "AkuoSplash" }],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <AutoCronPinger />
        {children}
      </body>
    </html>
  );
}
