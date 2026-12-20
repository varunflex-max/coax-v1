import * as React from "react";

export function Card({
  title,
  description,
  actions,
  children,
  className = "",
}: {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border border-coax-border bg-coax-surface p-5 shadow-sm ${className}`}
    >
      {(title || description || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && (
              <h2 className="text-base font-semibold text-coax-text">
                {title}
              </h2>
            )}
            {description && (
              <p className="mt-0.5 text-sm text-coax-muted">{description}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export type BadgeTone =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    "bg-coax-surface text-coax-muted border border-coax-border",
  success:
    "bg-coax-success-bg text-coax-success border border-coax-success-border",
  warning:
    "bg-coax-warning-bg text-coax-warning border border-coax-warning-border",
  danger:
    "bg-coax-danger-bg text-coax-danger border border-coax-danger-border",
  info: "bg-coax-info-bg text-coax-info border border-coax-info-border",
};

export function StatusBadge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: BadgeTone;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function Alert({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "success" | "warning" | "danger";
  title?: string;
  children: React.ReactNode;
}) {
  const styles = {
    info: "border-coax-info-border bg-coax-info-bg text-coax-info",
    success: "border-coax-success-border bg-coax-success-bg text-coax-success",
    warning: "border-coax-warning-border bg-coax-warning-bg text-coax-warning",
    danger: "border-coax-danger-border bg-coax-danger-bg text-coax-danger",
  }[tone];

  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`rounded-lg border p-4 text-sm ${styles}`}
    >
      {title && <p className="font-semibold">{title}</p>}
      <div className={title ? "mt-1" : ""}>{children}</div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-coax-border bg-coax-bg px-6 py-10 text-center">
      <div
        aria-hidden="true"
        className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-coax-primary-tint text-coax-primary"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </div>
      <p className="text-sm font-semibold text-coax-text">{title}</p>
      <p className="mt-1 max-w-md text-sm text-coax-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
