"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <h2 className="text-lg font-semibold text-coax-text">
        Something went wrong
      </h2>
      <p className="max-w-md text-sm text-coax-muted">
        An unexpected error occurred. Please try again.
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="rounded-md bg-coax-primary px-4 py-2 text-sm font-medium text-white hover:bg-coax-primary-hover"
      >
        Try again
      </button>
    </div>
  );
}
