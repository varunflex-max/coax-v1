import Link from "next/link";

export function AppHeader() {
  return (
    <header className="border-b border-coax-border bg-coax-surface">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        <Link href="/" className="text-lg font-bold tracking-tight text-coax-primary">
          COAX
        </Link>
        <nav aria-label="Primary navigation" className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-sm font-medium text-coax-muted">
          <Link href="/onboarding/owner" className="hover:text-coax-primary-hover">
            Clinic Owner / Manager
          </Link>
          <Link href="/onboarding/staff" className="hover:text-coax-primary-hover">
            Staff Join
          </Link>
          <Link href="/settings/security" className="hover:text-coax-primary-hover">
            Security
          </Link>
        </nav>
      </div>
    </header>
  );
}
