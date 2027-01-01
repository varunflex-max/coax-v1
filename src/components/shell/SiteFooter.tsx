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
          <ul className="mt-3 space-y-2 text-xs font-medium text-[#24302d] sm:text-[13px]">
            <li>
              <Link href="/features" className="hover:text-coax-primary">
                Features
              </Link>
            </li>
            <li>
              <Link href="/workflow" className="hover:text-coax-primary">
                Workflow
              </Link>
            </li>
            <li>
              <Link href="/pricing" className="hover:text-coax-primary">
                Pricing
              </Link>
            </li>
            <li>
              <Link href="/demo" className="hover:text-coax-primary">
                Example Clinic Site
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[#0b1311]">
            Access &amp; Legal
          </p>
          <ul className="mt-3 space-y-2 text-xs font-medium text-[#24302d] sm:text-[13px]">
            <li>
              <Link href="/onboarding/owner" className="hover:text-coax-primary">
                Clinic Owner / Manager
              </Link>
            </li>
            <li>
              <Link href="/onboarding/staff" className="hover:text-coax-primary">
                Staff Join
              </Link>
            </li>
            <li>
              <Link href="/legal/terms" className="hover:text-coax-primary">
                Terms of Service
              </Link>
            </li>
            <li>
              <Link href="/legal/privacy" className="hover:text-coax-primary">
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
            <span className="font-editorial text-sm font-normal italic tracking-normal text-coax-primary">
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
