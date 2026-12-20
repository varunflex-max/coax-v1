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
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-sm font-medium text-coax-text"
      >
        {label}
        {required && <span className="ml-0.5 text-coax-danger">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-coax-muted">{hint}</p>}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-coax-danger">
          {error}
        </p>
      )}
    </div>
  );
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
        aria-describedby={error ? `${id}-error` : undefined}
        className={`h-11 sm:h-10 w-full rounded-md border bg-coax-surface px-3 text-sm text-coax-text placeholder:text-coax-subtle transition-colors focus:outline-none focus:ring-2 focus:ring-coax-primary ${
          error ? "border-coax-danger" : "border-coax-border-input"
        } disabled:bg-coax-disabled disabled:text-coax-subtle ${className}`}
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
        aria-describedby={error ? `${id}-error` : undefined}
        className={`min-h-[96px] w-full rounded-md border bg-coax-surface p-3 text-sm text-coax-text placeholder:text-coax-subtle transition-colors focus:outline-none focus:ring-2 focus:ring-coax-primary ${
          error ? "border-coax-danger" : "border-coax-border-input"
        } disabled:bg-coax-disabled disabled:text-coax-subtle ${className}`}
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
        aria-describedby={error ? `${id}-error` : undefined}
        className={`h-11 sm:h-10 w-full rounded-md border bg-coax-surface px-3 text-sm text-coax-text transition-colors focus:outline-none focus:ring-2 focus:ring-coax-primary ${
          error ? "border-coax-danger" : "border-coax-border-input"
        } disabled:bg-coax-disabled disabled:text-coax-subtle ${className}`}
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
