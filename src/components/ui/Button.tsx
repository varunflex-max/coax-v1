import * as React from "react";

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** React 19 passes `ref` through to the underlying button element. */
  ref?: React.Ref<HTMLButtonElement>;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-coax-primary text-white hover:bg-coax-primary-hover border border-transparent",
  secondary:
    "bg-coax-secondary text-white hover:bg-coax-secondary-hover border border-transparent",
  outline:
    "bg-coax-surface text-coax-text border border-coax-border-input hover:bg-coax-bg",
  ghost:
    "bg-transparent text-coax-muted hover:bg-coax-bg border border-transparent",
  danger:
    "bg-coax-danger text-white hover:bg-coax-danger-hover border border-transparent",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  // Mobile keeps a 44px minimum touch target; pointer devices can be tighter.
  sm: "h-11 sm:h-8 px-3 text-xs",
  md: "h-11 sm:h-10 px-4 text-sm",
  lg: "h-12 sm:h-11 px-5 text-sm",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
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
      className={`inline-flex items-center justify-center gap-2 rounded-md font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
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
