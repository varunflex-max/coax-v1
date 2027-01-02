import { CoaxLogo } from "@/components/shared/CoaxLogo";

export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[55vh] flex-col items-center justify-center gap-5 p-6"
    >
      <CoaxLogo variant="dark" size="md" priority className="animate-coax-fade-in" />
      <div className="h-[2px] w-28 overflow-hidden rounded-full bg-coax-border">
        <div className="h-full w-full origin-left animate-pulse rounded-full bg-coax-primary motion-reduce:animate-none" />
      </div>
      <span className="sr-only">Loading COAX…</span>
    </div>
  );
}
