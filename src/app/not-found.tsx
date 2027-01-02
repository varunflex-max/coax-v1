import Link from "next/link";

export default function NotFound() {
  return (
    <div className="coax-hero-backdrop flex min-h-screen flex-col items-center justify-center px-6 py-16 text-center">
      <div className="coax-glass-modal animate-coax-scale-in max-w-md rounded-[2rem] border p-8 sm:p-10">
        <span className="inline-flex rounded-full bg-coax-primary-tint px-3.5 py-1 text-xs font-semibold text-coax-primary tabular-nums">
          404
        </span>
        <h1 className="font-display mt-5 text-2xl font-medium tracking-headline text-coax-text">
          Page not found
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-coax-muted">
          The requested COAX page or clinic route could not be found.
        </p>
        <Link
          href="/"
          className="coax-glass-btn mt-7 inline-flex h-11 items-center justify-center rounded-full bg-coax-primary px-7 text-sm font-semibold text-white shadow-sm hover:bg-coax-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary/70 focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          Back to COAX Home
        </Link>
      </div>
    </div>
  );
}
