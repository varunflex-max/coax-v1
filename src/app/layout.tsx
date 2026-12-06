import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { WebVitalsReporter } from "@/components/shell/WebVitalsReporter";
import "./globals.css";

export const metadata: Metadata = {
  title: "COAX V1 — Dental Clinic Management SaaS",
  description:
    "Cloud-based, multi-tenant dental clinic management platform for websites, patients, appointments, staff, and clinical records.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <WebVitalsReporter />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
