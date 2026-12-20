export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[50vh] flex-col items-center justify-center gap-3 p-6"
    >
      <span
        aria-hidden="true"
        className="h-6 w-6 animate-spin rounded-full border-2 border-coax-primary border-t-transparent"
      />
      <p className="text-sm font-medium text-coax-muted">Loading COAX…</p>
    </div>
  );
}
