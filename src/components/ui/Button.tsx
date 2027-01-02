import * as React from "react";

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";
export type ButtonStatus = "idle" | "submitting" | "success" | "error";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  status?: ButtonStatus;
  pill?: boolean;
  /** React 19 passes `ref` through to the underlying button element. */
  ref?: React.Ref<HTMLButtonElement>;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "coax-glass-btn-primary bg-coax-primary text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.26),0_6px_16px_-8px_rgba(16,43,39,0.42)] hover:bg-coax-primary-hover hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_12px_24px_-10px_rgba(16,43,39,0.48)] border border-transparent",
  secondary:
    "bg-coax-secondary text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_6px_16px_-8px_rgba(20,28,26,0.35)] hover:bg-coax-secondary-hover hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_12px_24px_-10px_rgba(20,28,26,0.42)] border border-transparent",
  outline:
    "coax-glass-control text-coax-text border border-coax-border-input hover:border-coax-border-strong",
  ghost:
    "bg-transparent text-coax-muted hover:bg-white/65 hover:text-coax-text border border-transparent",
  danger:
    "bg-coax-danger text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_6px_16px_-8px_rgba(127,21,53,0.4)] hover:bg-coax-danger-hover hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_12px_24px_-10px_rgba(127,21,53,0.48)] border border-transparent",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  // Compact SaaS density on desktop while maintaining 44px touch targets on mobile.
  // Mobile: min-h-11 (44px). Desktop: use token-based heights.
  sm: "min-h-11 sm:min-h-0 sm:h-7.5 px-2.5 text-caption",
  md: "min-h-11 sm:min-h-0 sm:h-8.5 px-3 text-label",
  lg: "min-h-11 sm:min-h-0 sm:h-9.5 px-4 text-label",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  status = "idle",
  pill = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...props
}: ButtonProps) {
  const isSubmitting = loading || status === "submitting";
  const isSuccess = !isSubmitting && status === "success";

  return (
    <button
      type={type}
      disabled={disabled || isSubmitting}
      aria-busy={isSubmitting || undefined}
      className={`coax-arrow-nudge coax-glass-btn inline-flex cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary/70 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 ${
        pill ? "rounded-full" : "rounded-xl"
      } ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {isSubmitting && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {isSuccess && (
        <svg
          aria-hidden="true"
          data-no-nudge="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-coax-scale-in h-3.5 w-3.5 shrink-0"
        >
          <path d="M5 12l5 5L20 7" />
        </svg>
      )}
      {children}
    </button>
  );
}
