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
        className="block text-[13px] font-medium text-coax-text"
      >
        {label}
        {required && <span className="ml-0.5 text-coax-danger">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-coax-muted">{hint}</p>}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-coax-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const CONTROL_BASE =
  "w-full rounded-xl border bg-white/85 backdrop-blur-sm text-sm text-coax-text placeholder:text-coax-subtle shadow-2xs transition-[border-color,box-shadow,background-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-coax-border-strong hover:bg-white focus:bg-white focus:border-coax-primary focus:outline-none focus:ring-2 focus:ring-coax-primary/16 disabled:bg-coax-disabled disabled:text-coax-subtle";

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
        className={`h-11 sm:h-10 px-3.5 ${CONTROL_BASE} ${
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
        aria-describedby={error ? `${id}-error` : undefined}
        className={`min-h-[100px] p-3.5 ${CONTROL_BASE} ${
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
        aria-describedby={error ? `${id}-error` : undefined}
        className={`h-11 sm:h-10 px-3.5 ${CONTROL_BASE} ${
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