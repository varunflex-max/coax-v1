"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CoaxLogo } from "@/components/shared/CoaxLogo";

const SECTION_LINKS = [
  ["/features", "Features"],
  ["/workflow", "Workflow"],
  ["/pricing", "Pricing"],
  ["/onboarding/staff", "Staff Join"],
  ["/settings/security", "Security"],
] as const;

export function AppHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [menuRendered, setMenuRendered] = React.useState(false);
  const menuBtnRef = React.useRef<HTMLButtonElement>(null);
  const navRef = React.useRef<HTMLElement>(null);
  const linkRefs = React.useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pillStyle, setPillStyle] = React.useState<{
    left: number;
    width: number;
    visible: boolean;
  }>({ left: 0, width: 0, visible: false });

  React.useEffect(() => {
    let rafId = 0;

    function update() {
      rafId = 0;
      const y = window.scrollY || window.pageYOffset || 0;
      const nextScrolled = y > 24;
      setScrolled((prev) => (prev === nextScrolled ? prev : nextScrolled));
    }

    function onScroll() {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    }

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Sync single shared .coax-vision-pill active indicator on desktop nav.
  React.useEffect(() => {
    const activeEntry = SECTION_LINKS.find(
      ([href]) => pathname === href || pathname.startsWith(`${href}/`),
    );

    function measure() {
      if (!activeEntry || !navRef.current) {
        setPillStyle((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      const el = linkRefs.current[activeEntry[0]];
      if (!el) {
        setPillStyle((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      setPillStyle({
        left: el.offsetLeft,
        width: el.offsetWidth,
        visible: true,
      });
    }

    measure();
    window.addEventListener("resize", measure, { passive: true });
    return () => window.removeEventListener("resize", measure);
  }, [pathname]);

  // Symmetric mobile drawer mount/unmount so close transition finishes cleanly.
  React.useEffect(() => {
    if (menuOpen) {
      setMenuRendered(true);
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
    if (!menuRendered) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setMenuRendered(false);
      menuBtnRef.current?.focus();
      return;
    }

    const timer = window.setTimeout(() => {
      setMenuRendered(false);
      menuBtnRef.current?.focus();
    }, 240);
    return () => window.clearTimeout(timer);
  }, [menuOpen, menuRendered]);

  React.useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <header
      data-scrolled={scrolled ? "true" : "false"}
      className="coax-layer-chrome coax-glass-header fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-6 sm:pt-3.5"
    >
      <div className="coax-glass coax-pill-nav coax-header-glass mx-auto flex h-12 max-w-[1280px] items-center justify-between gap-2 rounded-full border border-white/55 px-2.5 pl-3.5 sm:h-13 sm:gap-3 sm:px-3.5 sm:pl-5">
        <Link
          href="/"
          aria-label="COAX Home"
          className="inline-flex shrink-0 items-center rounded-full py-1 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
        >
          <CoaxLogo
            variant="dark"
            size="md"
            priority
            className="h-[16px] min-[400px]:h-[18px] sm:h-[21px]"
          />
        </Link>

        {/* Centered clean section nav — desktop with glassmorphic divider pill */}
        <nav
          ref={navRef}
          aria-label="Section navigation"
          className="relative hidden items-center gap-0.5 rounded-full border border-white/60 bg-white/32 p-1 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.72),0_4px_14px_-8px_rgba(12,34,30,0.16)] lg:flex"
        >
          <span
            aria-hidden="true"
            className="coax-vision-pill pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-full"
            style={{
              width: pillStyle.width,
              transform: `translate3d(${pillStyle.left}px, 0, 0)`,
              opacity: pillStyle.visible ? 1 : 0,
            }}
          />
          {SECTION_LINKS.map(([href, label]) => {
            const isActive =
              pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                ref={(node) => {
                  linkRefs.current[href] = node;
                }}
                aria-current={isActive ? "page" : undefined}
                className={`relative z-10 rounded-full px-3 py-1 font-display text-xs font-semibold tracking-[-0.01em] transition-colors duration-200 ${
                  isActive
                    ? pillStyle.visible
                      ? "text-white"
                      : "bg-[#123530] text-white"
                    : "text-[#0c1614] hover:bg-white/35 hover:text-coax-primary"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Right account nav — Sign in primary pill + mobile Pricing & menu toggle */}
        <nav
          aria-label="Account navigation"
          className="flex shrink-0 items-center gap-1.5"
        >
          <Link
            href="/pricing"
            aria-current={pathname === "/pricing" ? "page" : undefined}
            className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-3 font-sans text-[11px] font-medium tracking-[0.01em] transition-colors duration-200 sm:min-h-8 lg:hidden ${
              pathname === "/pricing"
                ? "bg-coax-primary/12 text-coax-primary"
                : "text-[#1d2b27] hover:bg-white/35 hover:text-coax-primary"
            }`}
          >
            Pricing
          </Link>
          <Link
            href="/login"
            aria-current={pathname === "/login" ? "page" : undefined}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-coax-primary px-4 font-display text-xs font-semibold tracking-[-0.01em] text-white transition-colors duration-200 hover:bg-coax-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:min-h-8.5"
          >
            <span>Sign in</span>
          </Link>
          <button
            ref={menuBtnRef}
            type="button"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-panel"
            onClick={() => setMenuOpen((v) => !v)}
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/60 bg-white/35 text-[#0c1614] transition-colors hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:h-8.5 sm:w-8.5 lg:hidden"
          >
            {menuOpen ? (
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </nav>
      </div>

      {/* Mobile-only navigation panel with symmetric open/close transition */}
      {menuRendered && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMenuOpen(false)}
            className={`fixed inset-0 -z-10 bg-black/15 transition-opacity duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] lg:hidden ${
              menuOpen ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          />
          <nav
            id="mobile-nav-panel"
            aria-label="Mobile navigation"
            className={`mx-auto mt-2 max-w-[1280px] rounded-2xl border border-coax-border/80 bg-[#faf9f5] p-2 shadow-[0_18px_44px_-16px_rgba(12,34,30,0.34)] transition-[opacity,transform] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] lg:hidden ${
              menuOpen
                ? "translate-y-0 opacity-100"
                : "pointer-events-none -translate-y-2 opacity-0"
            }`}
          >
            <ul className="grid gap-0.5">
              {SECTION_LINKS.map(([href, label]) => {
                const isActive =
                  pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => setMenuOpen(false)}
                      className={`flex min-h-11 items-center justify-between rounded-xl px-3 py-2 font-sans text-xs font-medium transition-colors ${
                        isActive
                          ? "bg-coax-primary text-white"
                          : "text-[#0c1614] hover:bg-white/45 hover:text-coax-primary"
                      }`}
                    >
                      <span>{label}</span>
                      <span aria-hidden="true" className="text-[11px] opacity-65">
                        →
                      </span>
                    </Link>
                  </li>
                );
              })}
              <li className="mt-1 border-t border-coax-border/40 pt-1">
                <Link
                  href="/onboarding/owner?mode=register&plan=trial"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center justify-between rounded-xl px-3 py-2 font-sans text-xs font-semibold text-coax-primary hover:bg-white/45"
                >
                  <span>Start 7-day free trial</span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </li>
            </ul>
          </nav>
        </>
      )}
    </header>
  );
}
