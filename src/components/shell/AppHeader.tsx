import Link from "next/link";

export function AppHeader() {
  return (
    <header className="coax-layer-chrome sticky top-0 z-40 px-3 pt-3 sm:px-6 sm:pt-4">
      <div className="coax-glass coax-pill-nav mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-full border border-coax-border/90 px-3 pl-4 sm:h-15 sm:px-4 sm:pl-5">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-full text-sm font-bold tracking-tight text-coax-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:text-base"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-coax-primary text-white shadow-xs transition-transform duration-200 hover:scale-105"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          <span className="font-display flex items-baseline gap-1 text-base font-bold tracking-tight">
            COAX
            <span className="font-editorial text-lg font-normal italic text-coax-primary">
              v1
            </span>
          </span>
        </Link>

        {/* Centered floating pill links inspired by calm healthcare reference */}
        <nav
          aria-label="Section navigation"
          className="hidden items-center gap-1 rounded-full bg-coax-bg/80 p-1 lg:flex"
        >
          <Link
            href="/#capabilities-heading"
            className="rounded-full px-3.5 py-1.5 text-xs font-medium text-coax-muted transition-colors hover:bg-coax-surface hover:text-coax-text"
          >
            Features
          </Link>
          <Link
            href="/#workflow-heading"
            className="rounded-full px-3.5 py-1.5 text-xs font-medium text-coax-muted transition-colors hover:bg-coax-surface hover:text-coax-text"
          >
            Workflow
          </Link>
          <Link
            href="/#pricing"
            className="rounded-full px-3.5 py-1.5 text-xs font-medium text-coax-muted transition-colors hover:bg-coax-surface hover:text-coax-text"
          >
            Pricing
          </Link>
          <Link
            href="/onboarding/staff"
            className="rounded-full px-3.5 py-1.5 text-xs font-medium text-coax-muted transition-colors hover:bg-coax-surface hover:text-coax-text"
          >
            Staff Join
          </Link>
          <Link
            href="/settings/security"
            className="rounded-full px-3.5 py-1.5 text-xs font-medium text-coax-muted transition-colors hover:bg-coax-surface hover:text-coax-text"
          >
            Security
          </Link>
        </nav>

        <nav
          aria-label="Account navigation"
          className="flex items-center gap-1.5 sm:gap-2"
        >
          <Link
            href="/onboarding/staff"
            className="hidden min-h-11 items-center rounded-full px-3 text-xs font-medium text-coax-muted transition-colors hover:bg-coax-bg hover:text-coax-text sm:inline-flex lg:hidden sm:min-h-9"
          >
            Staff Join
          </Link>
          <Link
            href="/onboarding/owner"
            className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold text-coax-text transition-colors hover:bg-coax-bg sm:min-h-9 sm:px-3.5 sm:text-sm"
          >
            Sign in
          </Link>
          <Link
            href="/onboarding/owner"
            className="coax-arrow-nudge inline-flex min-h-11 items-center gap-1.5 rounded-full bg-coax-primary py-1 pr-1.5 pl-4 text-xs font-semibold text-white shadow-xs transition-[background-color,box-shadow,transform] duration-150 hover:bg-coax-primary-hover hover:shadow-md active:scale-[0.97] sm:min-h-9 sm:text-sm"
          >
            <span>Start trial</span>
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/18 sm:h-6 sm:w-6"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M7 17L17 7M8 7h9v9" />
              </svg>
            </span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
