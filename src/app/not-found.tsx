import Link from "next/link";

export default function NotFound() {
  return (
    <div className="coax-hero-backdrop flex min-h-screen flex-col items-center justify-center px-6 py-16 text-center">
      <div className="animate-coax-scale-in max-w-md rounded-3xl border border-coax-border bg-coax-surface p-8 shadow-[var(--coax-shadow-float)]">
        <span className="inline-flex rounded-full bg-coax-primary-tint px-3 py-1 text-xs font-semibold text-coax-primary tabular-nums">
          404
        </span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-coax-text">
          Page not found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-coax-muted">
          The requested COAX page or clinic route could not be found.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-coax-primary px-6 text-sm font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 hover:bg-coax-primary-hover active:scale-[0.98]"
        >
          Back to COAX Home
        </Link>
      </div>
    </div>
  );
}
