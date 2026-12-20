export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[55vh] flex-col items-center justify-center gap-3.5 p-6"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-coax-primary-tint shadow-xs">
        <span
          aria-hidden="true"
          className="h-5 w-5 animate-spin rounded-full border-2 border-coax-primary border-t-transparent"
        />
      </div>
      <p className="text-sm font-medium text-coax-muted">Loading COAX…</p>
    </div>
  );
}
