import * as React from "react";

export function Card({
  title,
  titleId,
  description,
  actions,
  interactive = false,
  children,
  className = "",
}: {
  title?: string;
  titleId?: string;
  description?: string;
  actions?: React.ReactNode;
  interactive?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`coax-glass-panel rounded-2xl border p-4 sm:p-5 ${
        interactive ? "coax-card-interactive" : ""
      } ${className}`}
    >
      {(title || description || actions) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0">
            {title && (
              <h2
                id={titleId}
                className="text-h3 text-coax-text"
              >
                {title}
              </h2>
            )}
            {description && (
              <p className="mt-0.5 text-caption leading-relaxed text-coax-muted">
                {description}
              </p>
            )}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className = "",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-end justify-between gap-3 ${className}`}
    >
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-caption font-semibold uppercase tracking-wide text-coax-primary">
            {eyebrow}
          </p>
        )}
        <h1 className="text-h1 text-coax-text">
          {title}
        </h1>
        {description && (
          <p className="mt-0.5 max-w-2xl text-caption text-coax-muted">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`coax-skeleton rounded-xl ${className}`}
    />
  );
}

export type BadgeTone =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-coax-surface-muted text-coax-muted border-coax-border",
  success: "bg-coax-success-bg text-coax-success border-coax-success-border",
  warning: "bg-coax-warning-bg text-coax-warning border-coax-warning-border",
  danger: "bg-coax-danger-bg text-coax-danger border-coax-danger-border",
  info: "bg-coax-info-bg text-coax-info border-coax-info-border",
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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-caption font-medium whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] transition-[color,background-color,border-color,box-shadow] duration-200 ease-out ${TONE_CLASSES[tone]}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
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

  const iconPath = {
    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 16v-4M12 8h.01" />
      </>
    ),
    success: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 12.5l2.5 2.5 4.5-5" />
      </>
    ),
    warning: (
      <>
        <path d="M12 3L2 20h20L12 3z" />
        <path d="M12 9v4M12 16.5h.01" />
      </>
    ),
    danger: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4M12 16h.01" />
      </>
    ),
  }[tone];

  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`animate-coax-fade-in flex items-start gap-2.5 rounded-xl border p-3 text-label shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] ${styles}`}
    >
      <svg
        aria-hidden="true"
        className="mt-0.5 h-4 w-4 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {iconPath}
      </svg>
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold leading-snug">{title}</p>}
        <div className={title ? "mt-1 leading-relaxed" : "leading-relaxed"}>
          {children}
        </div>
      </div>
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
    <div className="coax-glass-panel animate-coax-fade-in flex flex-col items-center justify-center rounded-2xl border border-dashed border-coax-border-strong px-5 py-8 text-center">
      <div
        aria-hidden="true"
        className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-coax-primary-tint text-coax-primary ring-4 ring-coax-primary/5"
      >
        <svg
          width="17"
          height="17"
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
      <p className="text-label font-semibold text-coax-text">{title}</p>
      <p className="mt-1 max-w-md text-caption leading-relaxed text-coax-muted">
        {description}
      </p>
      {action && <div className="mt-3.5">{action}</div>}
    </div>
  );
}
