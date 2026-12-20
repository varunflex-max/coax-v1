"use client";

import { useReportWebVitals } from "next/web-vitals";

export interface WebVitalSample {
  name: string;
  value: number;
  rating: string;
}

const TRACKED_METRICS = new Set(["LCP", "INP", "CLS", "FCP", "TTFB"]);

declare global {
  interface Window {
    __COAX_WEB_VITALS__?: WebVitalSample[];
  }
}

/**
 * Zero-dependency, zero-PII Core Web Vitals reporter (LCP, INP, CLS, FCP, TTFB).
 * Records anonymized metric samples on window and beacons them to
 * /api/telemetry/vitals for Cloudflare Workers Logs ingestion.
 */
export function WebVitalsReporter() {
  useReportWebVitals((metric) => {
    if (typeof window === "undefined" || !TRACKED_METRICS.has(metric.name)) {
      return;
    }

    const sample: WebVitalSample = {
      name: metric.name,
      value: Math.round(metric.value * 1000) / 1000,
      rating: metric.rating,
    };

    window.__COAX_WEB_VITALS__ = window.__COAX_WEB_VITALS__ ?? [];
    window.__COAX_WEB_VITALS__.push(sample);

    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      try {
        const payload = new Blob([JSON.stringify(sample)], {
          type: "application/json",
        });
        navigator.sendBeacon("/api/telemetry/vitals", payload);
      } catch {
        // Telemetry must never disrupt the user experience.
      }
    }
  });

  return null;
}
