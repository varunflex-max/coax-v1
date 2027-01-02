import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import type { Metadata } from "next";
import { EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { unwrapRelation } from "@/lib/supabase/relations";
import { getPublicClinicWebsite } from "@/modules/website/service";
import { AppError } from "@/server/errors/app-error";

/** Dedupes the clinic lookup across generateMetadata and the page render. */
const loadClinicWebsite = cache(getPublicClinicWebsite);

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Ensures tenant-configured `--clinic-primary` meets WCAG 2.2 AA (>= 4.5:1)
 * contrast against white text and light surfaces; falls back to COAX deep teal.
 */
function resolveAccessibleClinicPrimary(hex?: string | null): string {
  const FALLBACK = "#173d38";
  if (!hex || !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex.trim())) {
    return FALLBACK;
  }
  const clean = hex.trim().slice(1);
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const luminance =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  const contrastAgainstWhite = 1.05 / (luminance + 0.05);
  return contrastAgainstWhite >= 4.5 ? `#${full}` : FALLBACK;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;

  try {
    const live = await loadClinicWebsite(slug);
    if (live.unavailable) {
      return { title: `${live.clinic.name} — temporarily unavailable` };
    }
    // Type assertion for test environment where mock client returns never
    const liveData = live as {
      clinic: { name: string };
      config?: { hero_subtitle?: string; about_text?: string } | null;
    };
    return {
      title: liveData.clinic.name,
      description:
        liveData.config?.hero_subtitle ??
        liveData.config?.about_text ??
        `Book an appointment at ${liveData.clinic.name}.`,
    };
  } catch (err) {
    // Call notFound() for NOT_FOUND errors so Next.js returns 404 with not-found.tsx
    const isNotFoundAppError =
      err instanceof AppError ||
      (err &&
        typeof err === "object" &&
        "name" in err &&
        err.name === "AppError" &&
        "code" in err &&
        "status" in err &&
        (err as Record<string, unknown>).code === "NOT_FOUND");
    if (isNotFoundAppError) {
      notFound();
    }
    return { title: "Clinic not found" };
  }
}

export default async function PublicClinicSitePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  let clinic: {
    id: string;
    slug: string;
    name: string;
    timezone: string;
    status: "active" | "locked" | "suspended";
    phone: string;
    email: string;
    address: string;
  } | null = null;

  let websiteConfig: {
    heroTitle: string;
    heroSubtitle: string;
    aboutText: string;
    primaryColor: string;
    fontFamily: string;
    openingHours: Record<string, string>;
  } | null = null;

  let treatments: Array<{
    id: string;
    name: string;
    description: string;
    durationMinutes: number;
    isInstantBookable: boolean;
    displayPriceUsd?: number;
    isActive: boolean;
  }> = [];

  let dentists: Array<{
    id: string;
    fullName: string;
    displayTitle: string;
    bio: string;
  }> = [];

  let clinicUnavailable = false;

  let live;
  try {
    live = await loadClinicWebsite(slug);
  } catch (err) {
    // Call notFound() for NOT_FOUND errors so Next.js returns 404 with not-found.tsx
    // instanceof can fail across module boundaries in Next.js; use fallback check
    const isNotFoundAppError =
      err instanceof AppError ||
      (err &&
        typeof err === "object" &&
        "name" in err &&
        err.name === "AppError" &&
        "code" in err &&
        "status" in err &&
        (err as Record<string, unknown>).code === "NOT_FOUND");
    if (isNotFoundAppError) {
      notFound();
    }
    throw err;
  }
  // Type assertion for test environment where mock client returns never
  const liveData = live as {
    unavailable: boolean;
    clinic: { id: string; slug: string; name: string; timezone: string; status: string; phone?: string | null; email?: string | null; address?: string | null };
    config?: { hero_title: string; hero_subtitle?: string | null; about_text?: string | null; logo_url?: string | null; hero_image_url?: string | null; primary_color?: string | null; font_family?: string | null; opening_hours?: Record<string, string> | string | null; is_published?: boolean } | null;
    treatments?: Array<{ id: string; name: string; description?: string | null; duration_minutes: number; is_instant_bookable: boolean; display_price_usd?: number | null; is_active: boolean }>;
    dentists?: Array<{ id: string; profiles?: { full_name?: string } | { full_name?: string }[]; display_title?: string | null; bio?: string | null }>;
  };
  if (liveData.unavailable) {
    clinicUnavailable = true;
    clinic = {
      id: liveData.clinic.id,
      slug: liveData.clinic.slug,
      name: liveData.clinic.name,
      timezone: liveData.clinic.timezone,
      status: liveData.clinic.status as "active" | "locked" | "suspended",
      phone: liveData.clinic.phone ?? "",
      email: liveData.clinic.email ?? "",
      address: liveData.clinic.address ?? "",
    };
  } else {
    clinic = {
      id: live.clinic.id,
      slug: live.clinic.slug,
      name: live.clinic.name,
      timezone: live.clinic.timezone,
      status: live.clinic.status,
      phone: live.clinic.phone ?? "",
      email: live.clinic.email ?? "",
      address: live.clinic.address ?? "",
    };

    if (live.config) {
      const openingHoursData = live.config.opening_hours;
      let formattedOpeningHours: Record<string, string>;
      if (typeof openingHoursData === "string") {
        formattedOpeningHours = { Hours: openingHoursData };
      } else if (
        openingHoursData &&
        typeof openingHoursData === "object" &&
        Object.keys(openingHoursData).length > 0
      ) {
        formattedOpeningHours = Object.fromEntries(
          Object.entries(openingHoursData as Record<string, unknown>).map(
            ([day, hours]) => [day, String(hours)],
          ),
        );
      } else {
        formattedOpeningHours = {};
      }

      websiteConfig = {
        heroTitle: live.config.hero_title,
        heroSubtitle: live.config.hero_subtitle ?? "",
        aboutText: live.config.about_text ?? "",
        primaryColor: live.config.primary_color,
        fontFamily: live.config.font_family,
        openingHours: formattedOpeningHours,
      };
    }
    treatments = (liveData.treatments ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description ?? "",
      durationMinutes: t.duration_minutes,
      isInstantBookable: t.is_instant_bookable,
      displayPriceUsd: t.display_price_usd ?? undefined,
      isActive: true,
    }));
    dentists = (liveData.dentists ?? []).map((d) => {
      const profile = unwrapRelation(d.profiles);
      return {
        id: d.id,
        fullName: profile?.full_name || "Clinic Dentist",
        displayTitle: d.display_title ?? "Dentist",
        bio: d.bio ?? "",
      };
    });
  }

  if (!clinic) {
    notFound();
  }

  if (clinicUnavailable || clinic.status !== "active" || !websiteConfig) {
    if (!clinicUnavailable && clinic.status === "active" && !websiteConfig) {
      notFound();
    }
    return (
      <main className="mx-auto max-w-xl px-6 py-24 text-center">
        <div className="rounded-2xl border border-coax-border bg-coax-surface p-8 coax-card-shadow">
          <h1 className="text-2xl font-bold text-coax-text">
            Clinic Currently Unavailable
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-coax-muted">
            This clinic website is temporarily unavailable. Please contact the
            clinic directly.
          </p>
        </div>
      </main>
    );
  }

  const themeStyle = {
    fontFamily: websiteConfig.fontFamily,
    "--clinic-primary": resolveAccessibleClinicPrimary(websiteConfig.primaryColor),
  } as React.CSSProperties;

  const hoursEntries = Object.entries(websiteConfig.openingHours);

  return (
    <div className="min-h-screen bg-coax-bg text-coax-text" style={themeStyle}>
      {/* Floating Pill Sticky Header (Solma Health inspired, clinic-branded) */}
      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6 sm:pt-4">
        <div className="coax-glass coax-pill-nav mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-full border border-coax-border/90 px-3 pl-4 sm:h-15 sm:px-4 sm:pl-5">
          <Link
            href={`/site/${slug}`}
            className="inline-flex min-w-0 items-center gap-2.5 rounded-full font-bold tracking-tight text-coax-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-xs"
              style={{ backgroundColor: "var(--clinic-primary)" }}
            >
              {getInitials(clinic.name) || "DC"}
            </span>
            <span className="truncate text-sm sm:text-base">{clinic.name}</span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-1 sm:gap-1.5 text-xs font-medium text-coax-muted sm:text-sm"
          >
            <a
              href="#about"
              className="hidden rounded-full px-3 py-1.5 transition-colors hover:bg-coax-bg hover:text-coax-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary md:inline-flex"
            >
              About
            </a>
            <a
              href="#treatments"
              className="hidden rounded-full px-3 py-1.5 transition-colors hover:bg-coax-bg hover:text-coax-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:inline-flex"
            >
              Treatments
            </a>
            <a
              href="#dentists"
              className="hidden rounded-full px-3 py-1.5 transition-colors hover:bg-coax-bg hover:text-coax-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary md:inline-flex"
            >
              Dentists
            </a>
            <a
              href="#contact"
              className="hidden rounded-full px-3 py-1.5 transition-colors hover:bg-coax-bg hover:text-coax-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:inline-flex"
            >
              Contact
            </a>
            <Link
              href={`/site/${slug}/patient`}
              className="inline-flex min-h-11 items-center rounded-full px-3 text-coax-text transition-colors hover:bg-coax-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:min-h-9"
            >
              Patient Portal
            </Link>
            <Link
              href={`/site/${slug}/book`}
              className="coax-arrow-nudge hidden h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-white shadow-xs transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 md:inline-flex"
              style={{ backgroundColor: "var(--clinic-primary)" }}
            >
              <span>Book now</span>
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 17L17 7M8 7h9v9" />
              </svg>
            </Link>
          </nav>
        </div>
      </header>

      <main className="pb-24 md:pb-16">
        {/* Hero */}
        <section
          className="border-b border-coax-border bg-coax-surface"
          style={{
            backgroundImage:
              "radial-gradient(56rem 24rem at 90% -15%, color-mix(in srgb, var(--clinic-primary) 12%, transparent), transparent 65%)",
          }}
        >
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
            <div className="animate-coax-fade-up max-w-3xl">
              <p
                className="inline-flex items-center gap-2 rounded-full border border-coax-border bg-coax-surface px-3 py-1 text-caption font-semibold uppercase tracking-wider shadow-2xs"
                style={{ color: "var(--clinic-primary)" }}
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: "var(--clinic-primary)" }}
                />
                {slug}.coax.com
              </p>
              <h1 className="text-hero mt-3 text-coax-text">
                {websiteConfig.heroTitle}
              </h1>
              <p className="mt-4 max-w-2xl text-body leading-relaxed text-coax-muted">
                {websiteConfig.heroSubtitle}
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href={`/site/${slug}/book`}
                  className="coax-arrow-nudge inline-flex h-12 items-center gap-2 rounded-full px-6 text-sm font-semibold text-white shadow-sm transition-[opacity,transform] duration-150 hover:opacity-92 active:scale-[0.97]"
                  style={{ backgroundColor: "var(--clinic-primary)" }}
                >
                  <span>Book an Appointment</span>
                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14M13 5l7 7-7 7" />
                  </svg>
                </Link>
                <Link
                  href={`/site/${slug}/admin`}
                  className="inline-flex h-12 items-center rounded-full border border-coax-border-input bg-coax-surface px-6 text-sm font-semibold text-coax-text shadow-2xs transition-colors hover:bg-coax-bg"
                >
                  Staff Admin Portal
                </Link>
              </div>
            </div>

            {(clinic.address || clinic.phone || clinic.timezone) && (
              <div className="mt-10 grid gap-3 border-t border-coax-border pt-6 sm:grid-cols-3">
                {clinic.address && (
                  <div className="flex items-start gap-2.5 text-sm">
                    <svg aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-coax-subtle" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <span className="text-coax-muted">{clinic.address}</span>
                  </div>
                )}
                {clinic.phone && (
                  <div className="flex items-start gap-2.5 text-sm">
                    <svg aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-coax-subtle" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z" />
                    </svg>
                    <span className="text-coax-muted">{clinic.phone}</span>
                  </div>
                )}
                <div className="flex items-start gap-2.5 text-sm">
                  <svg aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-coax-subtle" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  <span className="text-coax-muted">Timezone: {clinic.timezone}</span>
                </div>
              </div>
            )}
          </div>
        </section>

        <div className="mx-auto max-w-6xl space-y-14 px-4 pt-12 sm:px-6 sm:pt-16">
          {/* About */}
          <section id="about" className="scroll-mt-24">
            <div className="coax-glass-panel rounded-[28px] border p-7 sm:p-9">
              <p
                className="text-caption font-semibold uppercase tracking-wider"
                style={{ color: "var(--clinic-primary)" }}
              >
                About our practice
              </p>
              <h2 className="text-h2 mt-1.5 text-coax-text">
                {clinic.name}
              </h2>
              <p className="mt-3 max-w-3xl text-body leading-relaxed text-coax-muted">
                {websiteConfig.aboutText}
              </p>
            </div>
          </section>

          {/* Treatments */}
          <section id="treatments" className="scroll-mt-24 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p
                  className="text-caption font-semibold uppercase tracking-wider"
                  style={{ color: "var(--clinic-primary)" }}
                >
                  Services
                </p>
                <h2 className="text-h2 mt-1.5 text-coax-text">
                  Treatments &amp; Services
                </h2>
              </div>
              <Link
                href={`/site/${slug}/book`}
                className="inline-flex min-h-11 items-center text-label font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary rounded-md sm:min-h-0"
                style={{ color: "var(--clinic-primary)" }}
              >
                View booking calendar →
              </Link>
            </div>

            {treatments.length === 0 ? (
              <EmptyState
                title="No treatments published yet"
                description="Check back soon or contact the clinic directly."
              />
            ) : (
              <div className="grid gap-5 md:grid-cols-3">
                {treatments.map((treatment) => (
                  <article
                    key={treatment.id}
                    className="coax-glass-card coax-card-interactive flex flex-col rounded-[28px] border p-6 sm:p-7"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-h3 text-coax-text">
                        {treatment.name}
                      </h3>
                      {treatment.displayPriceUsd != null && (
                        <span className="shrink-0 text-h3 font-bold tabular-nums text-coax-text">
                          ${treatment.displayPriceUsd}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-caption font-medium tabular-nums text-coax-subtle">
                      {treatment.durationMinutes} min appointment
                    </p>
                    <p className="mt-3 flex-1 text-pretty text-body leading-relaxed text-coax-muted">
                      {treatment.description}
                    </p>
                    <div className="mt-5 flex items-center justify-between gap-3 border-t border-coax-border pt-4">
                      <StatusBadge
                        label={
                          treatment.isInstantBookable
                            ? "Instant Booking"
                            : "Approval Required"
                        }
                        tone={treatment.isInstantBookable ? "info" : "warning"}
                      />
                      <Link
                        href={`/site/${slug}/book?treatment=${treatment.id}`}
                        className="inline-flex min-h-11 items-center whitespace-nowrap text-caption font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary rounded-md sm:min-h-0"
                        style={{ color: "var(--clinic-primary)" }}
                      >
                        {treatment.isInstantBookable ? "Book Now →" : "Request →"}
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Dentists */}
          <section id="dentists" className="scroll-mt-24 space-y-6">
            <div>
              <p
                className="text-caption font-semibold uppercase tracking-wider"
                style={{ color: "var(--clinic-primary)" }}
              >
                Clinical team
              </p>
              <h2 className="text-h2 mt-1.5 text-coax-text">
                Meet Our Dentists
              </h2>
            </div>

            {dentists.length === 0 ? (
              <EmptyState
                title="Dentist profiles coming soon"
                description="Our clinical team profiles are being updated."
              />
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {dentists.map((dentist) => (
                  <article
                    key={dentist.id}
                    className="coax-glass-card coax-card-interactive flex items-start gap-4 rounded-[28px] border p-6 sm:p-7"
                  >
                    <div
                      aria-hidden="true"
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                      style={{ backgroundColor: "var(--clinic-primary)" }}
                    >
                      {getInitials(dentist.fullName) || "DR"}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-h3 text-coax-text">
                        {dentist.fullName}
                      </h3>
                      <p
                        className="text-caption font-semibold"
                        style={{ color: "var(--clinic-primary)" }}
                      >
                        {dentist.displayTitle}
                      </p>
                      <p className="mt-2 text-pretty text-body leading-relaxed text-coax-muted">
                        {dentist.bio}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Contact */}
          <section id="contact" className="scroll-mt-24">
            <div className="coax-glass-panel rounded-[28px] border p-7 sm:p-9">
              <p
                className="text-caption font-semibold uppercase tracking-wider"
                style={{ color: "var(--clinic-primary)" }}
              >
                Visit us
              </p>
              <h2 className="text-h2 mt-1.5 text-coax-text">
                Contact &amp; Opening Hours
              </h2>
              <div className="mt-6 grid gap-8 sm:grid-cols-2">
                <div className="space-y-4">
                  <div>
                    <p className="text-body font-semibold text-coax-text">Clinic Address</p>
                    <p className="mt-1 text-body text-coax-muted">{clinic.address}</p>
                  </div>
                  <div>
                    <p className="text-body font-semibold text-coax-text">Phone &amp; Email</p>
                    <p className="mt-1 text-body text-coax-muted">
                      {clinic.phone}
                      {clinic.phone && clinic.email ? " · " : ""}
                      {clinic.email}
                    </p>
                  </div>
                </div>
                <div>
                  <p className="text-body font-semibold text-coax-text">
                    Opening Hours
                  </p>
                  {hoursEntries.length > 0 ? (
                    <dl className="mt-2 divide-y divide-coax-border">
                      {hoursEntries.map(([day, hours]) => (
                        <div
                          key={day}
                          className="flex items-center justify-between gap-4 py-2"
                        >
                          <dt className="text-body font-medium text-coax-text">{day}</dt>
                          <dd className="text-body tabular-nums text-coax-muted">{hours}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="mt-2 text-body text-coax-muted">
                      Please call the clinic for current hours.
                    </p>
                  )}
                  <p className="mt-3 text-xs text-coax-subtle">
                    Timezone: {clinic.timezone}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Mobile sticky booking CTA */}
      <div className="coax-glass fixed inset-x-0 bottom-0 z-30 border-t border-coax-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
        <Link
          href={`/site/${slug}/book`}
          className="flex h-12 w-full items-center justify-center rounded-full text-sm font-semibold text-white shadow-sm transition-transform duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 motion-reduce:active:scale-100"
          style={{ backgroundColor: "var(--clinic-primary)" }}
        >
          Book Appointment
        </Link>
      </div>
    </div>
  );
}