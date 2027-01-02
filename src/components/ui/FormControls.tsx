import * as React from "react";

interface FieldWrapperProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}

function FieldWrapper({
  id,
  label,
  error,
  hint,
  required,
  children,
}: FieldWrapperProps) {
  return (
    <div className="space-y-1">
      <label
        htmlFor={id}
        className="block text-xs font-medium text-coax-text"
      >
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-coax-danger">
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-coax-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-coax-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const CONTROL_BASE =
  "coax-glass-control w-full rounded-xl border text-label text-coax-text placeholder:text-coax-subtle hover:border-coax-border-strong focus:border-coax-primary focus:outline-none focus:ring-2 focus:ring-coax-primary/35 disabled:cursor-not-allowed disabled:bg-coax-disabled disabled:text-coax-subtle";

function describedById(id: string, error?: string, hint?: string): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

export function Input({
  id,
  label,
  error,
  hint,
  required,
  className = "",
  ...props
}: InputProps) {
  return (
    <FieldWrapper
      id={id}
      label={label}
      error={error}
      hint={hint}
      required={required}
    >
      <input
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={describedById(id, error, hint)}
        className={`min-h-11 sm:min-h-0 sm:h-8.5 px-3 ${CONTROL_BASE} ${
          error ? "border-coax-danger focus:border-coax-danger focus:ring-coax-danger/20" : "border-coax-border-input"
        } ${className}`}
        {...props}
      />
    </FieldWrapper>
  );
}

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

export function Textarea({
  id,
  label,
  error,
  hint,
  required,
  className = "",
  ...props
}: TextareaProps) {
  return (
    <FieldWrapper
      id={id}
      label={label}
      error={error}
      hint={hint}
      required={required}
    >
      <textarea
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={describedById(id, error, hint)}
        className={`min-h-[76px] p-2.5 ${CONTROL_BASE} ${
          error ? "border-coax-danger focus:border-coax-danger focus:ring-coax-danger/20" : "border-coax-border-input"
        } ${className}`}
        {...props}
      />
    </FieldWrapper>
  );
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  options: { value: string; label: string }[];
}

export function Select({
  id,
  label,
  error,
  hint,
  required,
  options,
  className = "",
  ...props
}: SelectProps) {
  return (
    <FieldWrapper
      id={id}
      label={label}
      error={error}
      hint={hint}
      required={required}
    >
      <select
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={describedById(id, error, hint)}
        className={`min-h-11 sm:min-h-0 sm:h-8.5 px-3 ${CONTROL_BASE} ${
          error ? "border-coax-danger focus:border-coax-danger focus:ring-coax-danger/20" : "border-coax-border-input"
        } ${className}`}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </FieldWrapper>
  );
}