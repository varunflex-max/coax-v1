import type { Metadata } from "next";
import {
  Bricolage_Grotesque,
  Instrument_Serif,
  Manrope,
} from "next/font/google";
import { WebVitalsReporter } from "@/components/shell/WebVitalsReporter";
import { CookieConsentBanner } from "@/components/legal/CookieConsentBanner";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
});

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-display",
  weight: ["500", "600", "700"],
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-serif",
  weight: ["400"],
  style: ["normal", "italic"],
});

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
    <html
      lang="en"
      className={`${manrope.variable} ${bricolage.variable} ${instrumentSerif.variable}`}
    >
      <body
        className={`${manrope.className} min-h-screen bg-coax-bg text-coax-text antialiased`}
      >
        <WebVitalsReporter />
        {children}
        <CookieConsentBanner />
      </body>
    </html>
  );
}
