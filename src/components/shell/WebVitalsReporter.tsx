"use client";

import { useReportWebVitals } from "next/web-vitals";

export interface WebVitalSample {
  name: string;
  value: number;
  rating: string;
}

declare global {
  interface Window {
    __COAX_WEB_VITALS__?: WebVitalSample[];
  }
}

/**
 * Zero-dependency, zero-PII Core Web Vitals reporter (LCP, INP, CLS, FCP, TTFB).
 * Records anonymized metric samples without creating extra API or DB load.
 */
export function WebVitalsReporter() {
  useReportWebVitals((metric) => {
    if (typeof window === "undefined") return;
    window.__COAX_WEB_VITALS__ = window.__COAX_WEB_VITALS__ ?? [];
    window.__COAX_WEB_VITALS__.push({
      name: metric.name,
      value: Math.round(metric.value * 1000) / 1000,
      rating: metric.rating,
    });
  });

  return null;
}
