"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string; name?: string };
  reset: () => void;
}) {
  // notFound() errors are handled by not-found.tsx automatically in Next.js 13+
  // They should not be caught by error boundaries. This check is a safeguard.
  if (
    error.digest === "NEXT_NOT_FOUND" ||
    error.name === "NEXT_NOT_FOUND" ||
    error.name === "NotFoundError"
  ) {
    throw error;
  }

  return (
    <div className="coax-hero-backdrop flex min-h-screen flex-col items-center justify-center px-6 py-16 text-center">
      <div className="coax-glass-modal animate-coax-scale-in max-w-md rounded-[2rem] border p-8 sm:p-10">
        <span className="inline-flex rounded-full bg-coax-danger-bg px-3.5 py-1 text-xs font-semibold text-coax-danger">
          Error
        </span>
        <h2 className="font-display mt-5 text-2xl font-medium tracking-[-0.02em] text-coax-text">
          Something went wrong
        </h2>
        <p className="mt-2.5 text-sm leading-relaxed text-coax-muted">
          An unexpected error occurred. Please try again.
        </p>
        <form action={reset}>
          <button
            type="submit"
            className="coax-glass-btn mt-7 inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-coax-primary px-7 text-sm font-semibold text-white shadow-sm hover:bg-coax-primary-hover"
          >
            Try again
          </button>
        </form>
      </div>
    </div>
  );
}
