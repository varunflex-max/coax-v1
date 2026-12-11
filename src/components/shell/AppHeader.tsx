import Link from "next/link";

export function AppHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        <Link href="/" className="text-lg font-bold tracking-tight text-teal-700">
          COAX
        </Link>
        <nav aria-label="Primary navigation" className="flex items-center gap-4 text-sm font-medium text-slate-700">
          <Link href="/onboarding/owner" className="hover:text-teal-700">
            Clinic Owner / Manager
          </Link>
          <Link href="/onboarding/staff" className="hover:text-teal-700">
            Staff Join
          </Link>
        </nav>
      </div>
    </header>
  );
}
