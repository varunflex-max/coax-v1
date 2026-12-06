import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, StatusBadge } from "@/components/ui/Primitives";
import {
  DEMO_CLINICS,
  DEMO_STAFF,
  DEMO_TREATMENTS,
  DEMO_WEBSITE_CONFIG,
} from "@/modules/fixtures";
import { getPublicClinicWebsite } from "@/modules/website/service";

export default async function PublicClinicSitePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  let clinic = DEMO_CLINICS.find((c) => c.slug === slug) ?? DEMO_CLINICS[0]!;
  let websiteConfig = DEMO_WEBSITE_CONFIG;
  let treatments = DEMO_TREATMENTS.filter((t) => t.isActive);
  let dentists = DEMO_STAFF.filter((s) => s.roles.includes("dentist")).map(
    (d) => ({
      id: d.id,
      fullName: d.fullName,
      displayTitle: d.displayTitle ?? "Dentist",
      bio: d.bio ?? "",
    }),
  );

  try {
    const live = await getPublicClinicWebsite(slug);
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

    if (!live.unavailable) {
      if (live.config) {
        websiteConfig = {
          heroTitle: live.config.hero_title,
          heroSubtitle: live.config.hero_subtitle ?? "",
          aboutText: live.config.about_text ?? "",
          primaryColor: live.config.primary_color,
          fontFamily: live.config.font_family,
          openingHours:
            typeof live.config.opening_hours === "string"
              ? live.config.opening_hours
              : JSON.stringify(live.config.opening_hours ?? {}),
        };
      }
      treatments = live.treatments.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description ?? "",
        durationMinutes: t.duration_minutes,
        isInstantBookable: t.is_instant_bookable,
        displayPriceUsd: t.display_price_usd ?? undefined,
        isActive: true,
      }));
      dentists = live.dentists.map((d) => {
        const profile = Array.isArray(d.profiles) ? d.profiles[0] : d.profiles;
        return {
          id: d.id,
          fullName: profile?.full_name || "Clinic Dentist",
          displayTitle: d.display_title ?? "Dentist",
          bio: d.bio ?? "",
        };
      });
    }
  } catch {
    // Only allow static demo preview for the explicit "brightsmile" demo slug
    if (slug !== "brightsmile") {
      notFound();
    }
  }

  if (clinic.status !== "active") {
    return (
      <main className="mx-auto max-w-xl px-6 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-900">
          Clinic Currently Unavailable
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          This clinic website is temporarily unavailable. Please contact the
          clinic directly.
        </p>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <Link
            href={`/site/${slug}`}
            className="text-lg font-bold text-teal-700"
          >
            {clinic.name}
          </Link>
          <nav className="flex flex-wrap items-center gap-4 text-sm font-medium text-slate-700">
            <a href="#about" className="hover:text-teal-700">
              About
            </a>
            <a href="#treatments" className="hover:text-teal-700">
              Treatments
            </a>
            <a href="#dentists" className="hover:text-teal-700">
              Dentists
            </a>
            <a href="#contact" className="hover:text-teal-700">
              Contact
            </a>
            <Link
              href={`/site/${slug}/patient`}
              className="hover:text-teal-700"
            >
              Patient Portal
            </Link>
            <Link
              href={`/site/${slug}/book`}
              className="rounded-md bg-teal-700 px-4 py-2 text-white hover:bg-teal-800"
            >
              Book Appointment
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-12 px-6 py-12">
        <section className="rounded-xl border border-teal-200 bg-white p-8 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
            {slug}.coax.com
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            {websiteConfig.heroTitle}
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-600">
            {websiteConfig.heroSubtitle}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href={`/site/${slug}/book`}
              className="inline-flex h-11 items-center rounded-md bg-teal-700 px-5 text-sm font-medium text-white hover:bg-teal-800"
            >
              Book an Appointment
            </Link>
            <Link
              href={`/site/${slug}/admin`}
              className="inline-flex h-11 items-center rounded-md border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Staff Admin Portal
            </Link>
          </div>
        </section>

        <section id="about">
          <Card title={`About ${clinic.name}`}>
            <p className="text-sm leading-relaxed text-slate-700">
              {websiteConfig.aboutText}
            </p>
          </Card>
        </section>

        <section id="treatments" className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900">
            Treatments &amp; Services
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {treatments.map((treatment) => (
              <Card
                key={treatment.id}
                title={treatment.name}
                description={`${treatment.durationMinutes} min${
                  treatment.displayPriceUsd
                    ? ` · $${treatment.displayPriceUsd}`
                    : ""
                }`}
              >
                <p className="text-sm text-slate-600">{treatment.description}</p>
                <div className="mt-4 flex items-center justify-between">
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
                    className="text-xs font-semibold text-teal-700 hover:underline"
                  >
                    {treatment.isInstantBookable ? "Book Now →" : "Request →"}
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section id="dentists" className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900">
            Meet Our Dentists
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {dentists.map((dentist) => (
              <Card
                key={dentist.id}
                title={dentist.fullName}
                description={dentist.displayTitle}
              >
                <p className="text-sm text-slate-600">{dentist.bio}</p>
              </Card>
            ))}
          </div>
        </section>

        <section id="contact">
          <Card title="Contact & Opening Hours">
            <div className="grid gap-4 text-sm text-slate-700 sm:grid-cols-2">
              <div>
                <p className="font-semibold text-slate-900">Clinic Address</p>
                <p>{clinic.address}</p>
                <p className="mt-2 font-semibold text-slate-900">Phone &amp; Email</p>
                <p>
                  {clinic.phone} · {clinic.email}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Opening Hours</p>
                <p>{websiteConfig.openingHours}</p>
                <p className="mt-2 text-xs text-slate-500">
                  Timezone: {clinic.timezone}
                </p>
              </div>
            </div>
          </Card>
        </section>
      </main>
    </div>
  );
}
