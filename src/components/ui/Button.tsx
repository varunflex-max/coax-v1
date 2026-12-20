import * as React from "react";

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  pill?: boolean;
  /** React 19 passes `ref` through to the underlying button element. */
  ref?: React.Ref<HTMLButtonElement>;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-coax-primary text-white shadow-xs hover:bg-coax-primary-hover hover:shadow-md border border-transparent",
  secondary:
    "bg-coax-secondary text-white shadow-xs hover:bg-coax-secondary-hover hover:shadow-md border border-transparent",
  outline:
    "bg-coax-surface text-coax-text border border-coax-border-input shadow-2xs hover:bg-coax-bg hover:border-coax-border-strong",
  ghost:
    "bg-transparent text-coax-muted hover:bg-coax-surface-muted hover:text-coax-text border border-transparent",
  danger:
    "bg-coax-danger text-white shadow-xs hover:bg-coax-danger-hover hover:shadow-md border border-transparent",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  // Mobile keeps a 44px minimum touch target; pointer devices can be tighter.
  sm: "h-11 sm:h-8.5 px-3.5 text-xs",
  md: "h-11 sm:h-10 px-4 text-sm",
  lg: "h-12 sm:h-11 px-6 text-sm",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  pill = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`coax-arrow-nudge inline-flex cursor-pointer items-center justify-center gap-2 font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.975] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary/70 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 ${
        pill ? "rounded-full" : "rounded-xl"
      } ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
}
