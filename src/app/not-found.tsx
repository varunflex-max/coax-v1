import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-semibold text-coax-text">Page not found</h1>
      <p className="text-sm text-coax-muted">
        The requested COAX page or clinic route could not be found.
      </p>
      <Link
        href="/"
        className="mt-2 rounded-md bg-coax-primary px-4 py-2 text-sm font-medium text-white hover:bg-coax-primary-hover"
      >
        Back to COAX Home
      </Link>
    </div>
  );
}
