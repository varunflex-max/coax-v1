import Link from "next/link";
import { CoaxLogo } from "@/components/shared/CoaxLogo";

export function SiteFooter() {
  return (
    <footer className="border-t border-coax-border bg-coax-surface">
      <div className="mx-auto grid max-w-6xl gap-7 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-3 lg:px-8">
        <div>
          <Link
            href="/"
            aria-label="COAX Home"
            className="inline-flex items-center"
          >
            <CoaxLogo
              variant="dark"
              size="lg"
              className="h-[24px] sm:h-[28px]"
            />
          </Link>
          <p className="mt-3 max-w-xs text-xs font-medium leading-relaxed text-[#24302d] sm:text-[13px]">
            Multi-tenant dental clinic platform for websites, bookings,
            patient charts, and clinical workflows.
          </p>
        </div>
        <div>
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[#0b1311]">
            Product
          </p>
          <ul className="mt-2 space-y-0 text-xs font-medium text-[#24302d] sm:mt-3 sm:space-y-2 sm:text-[13px]">
            <li>
              <Link href="/features" className="inline-flex min-h-11 items-center hover:text-coax-primary sm:min-h-0">
                Features
              </Link>
            </li>
            <li>
              <Link href="/workflow" className="inline-flex min-h-11 items-center hover:text-coax-primary sm:min-h-0">
                Workflow
              </Link>
            </li>
            <li>
              <Link href="/pricing" className="inline-flex min-h-11 items-center hover:text-coax-primary sm:min-h-0">
                Pricing
              </Link>
            </li>
            <li>
              <Link href="/demo" className="inline-flex min-h-11 items-center hover:text-coax-primary sm:min-h-0">
                Example Clinic Site
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[#0b1311]">
            Access &amp; Legal
          </p>
          <ul className="mt-2 space-y-0 text-xs font-medium text-[#24302d] sm:mt-3 sm:space-y-2 sm:text-[13px]">
            <li>
              <Link href="/onboarding/owner" className="inline-flex min-h-11 items-center hover:text-coax-primary sm:min-h-0">
                Clinic Owner / Manager
              </Link>
            </li>
            <li>
              <Link href="/onboarding/staff" className="inline-flex min-h-11 items-center hover:text-coax-primary sm:min-h-0">
                Staff Join
              </Link>
            </li>
            <li>
              <Link href="/legal/terms" className="inline-flex min-h-11 items-center hover:text-coax-primary sm:min-h-0">
                Terms of Service
              </Link>
            </li>
            <li>
              <Link href="/legal/privacy" className="inline-flex min-h-11 items-center hover:text-coax-primary sm:min-h-0">
                Privacy Policy
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-coax-border/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-6 lg:px-8">
          <p className="font-display text-xs font-bold tracking-[0.14em] text-[#0b1311]">
            BY{" "}
            <span className="font-display text-sm font-semibold tracking-normal text-coax-primary">
              –
            </span>{" "}
            VARUN VERMA
          </p>
          <p className="text-xs font-medium text-coax-subtle">
            All clinic data is isolated per tenant.
          </p>
        </div>
      </div>
    </footer>
  );
}
