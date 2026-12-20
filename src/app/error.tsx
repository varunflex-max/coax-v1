"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="coax-hero-backdrop flex min-h-screen flex-col items-center justify-center px-6 py-16 text-center">
      <div className="animate-coax-scale-in max-w-md rounded-3xl border border-coax-border bg-coax-surface p-8 shadow-[var(--coax-shadow-float)]">
        <span className="inline-flex rounded-full bg-coax-danger-bg px-3 py-1 text-xs font-semibold text-coax-danger">
          Error
        </span>
        <h2 className="mt-4 text-xl font-bold tracking-tight text-coax-text">
          Something went wrong
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-coax-muted">
          An unexpected error occurred. Please try again.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-6 inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-coax-primary px-6 text-sm font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 hover:bg-coax-primary-hover active:scale-[0.98]"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
