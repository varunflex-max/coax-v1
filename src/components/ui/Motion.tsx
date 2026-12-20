"use client";

import * as React from "react";

/**
 * ScrollReveal — GPU-composited (transform + opacity) viewport reveal.
 * Renders content immediately for users with `prefers-reduced-motion: reduce`.
 */
export function ScrollReveal({
  children,
  delayMs = 0,
  className = "",
}: {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -32px 0px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-visible={visible ? "true" : "false"}
      className={`coax-reveal ${className}`}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
    >
      {children}
    </div>
  );
}

/**
 * AnimatedNumber — crisp tabular-nums count-up for dashboard KPI counters.
 * Honors `prefers-reduced-motion` by jumping straight to the target value.
 */
export function AnimatedNumber({
  value,
  durationMs = 520,
  prefix = "",
  suffix = "",
  className = "",
}: {
  value: number;
  durationMs?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const [display, setDisplay] = React.useState(value);
  const prevRef = React.useRef(value);

  React.useEffect(() => {
    const startValue = prevRef.current;
    const target = Number.isFinite(value) ? value : 0;
    prevRef.current = target;

    if (
      startValue === target ||
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    function tick(now: number) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Expo ease-out curve matching --motion-ease-expo
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      const next = Math.round(startValue + (target - startValue) * eased);
      setDisplay(next);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {display.toLocaleString()}
      {suffix}
    </span>
  );
}

/**
 * MotionProgressBar — GPU-scaled horizontal progress bar (`scaleX`).
 */
export function MotionProgressBar({
  percent,
  tone = "primary",
  className = "",
  label,
}: {
  percent: number;
  tone?: "primary" | "success" | "warning" | "danger" | "info";
  className?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const colorClass = {
    primary: "bg-coax-primary",
    success: "bg-coax-success",
    warning: "bg-coax-warning",
    danger: "bg-coax-danger",
    info: "bg-coax-info",
  }[tone];

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={`h-2 w-full overflow-hidden rounded-full bg-coax-surface-muted ${className}`}
    >
      <div
        className={`h-full w-full origin-left rounded-full transition-transform duration-500 ease-out motion-reduce:transition-none ${colorClass}`}
        style={{ transform: `scaleX(${clamped / 100})` }}
      />
    </div>
  );
}
