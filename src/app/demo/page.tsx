import Link from "next/link";

export const metadata = {
  title: "COAX — Live clinic preview",
  description:
    "Preview the patient-facing clinic website and booking experience COAX provides.",
};

const DEMO_TREATMENTS = [
  {
    name: "Dental Consultation",
    duration: "30 min",
    price: "$40",
    description: "Comprehensive exam, digital X-rays, and a personal care plan.",
  },
  {
    name: "Teeth Cleaning",
    duration: "45 min",
    price: "$75",
    description: "Gentle scaling, polishing, and preventive gum care.",
  },
  {
    name: "Tooth-Coloured Filling",
    duration: "45 min",
    price: "$120",
    description: "Durable composite restoration matched to your natural tooth.",
  },
  {
    name: "Teeth Whitening",
    duration: "60 min",
    price: "$220",
    description: "In-clinic whitening with visible results in a single visit.",
  },
];

export default function DemoPage() {
  return (
    <div className="min-h-screen bg-coax-bg text-coax-text">
      <div className="bg-coax-primary px-4 py-2 text-center text-caption font-medium text-white">
        Demo preview · This is a sample clinic website.{" "}
        <Link href="/onboarding/owner" className="underline underline-offset-2">
          Create your own clinic site
        </Link>
      </div>

      <header className="sticky top-0 z-20 border-b border-coax-border bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <span className="text-h3 font-semibold text-coax-primary">
            BrightSmile Dental
          </span>
          <nav aria-label="Demo clinic" className="hidden gap-6 text-body sm:flex">
            <a href="#treatments" className="hover:text-coax-primary">
              Treatments
            </a>
            <a href="#about" className="hover:text-coax-primary">
              About
            </a>
            <a href="#contact" className="hover:text-coax-primary">
              Contact
            </a>
          </nav>
          <Link
            href="/onboarding/owner"
            className="inline-flex min-h-11 items-center rounded-full bg-coax-primary px-4 text-label font-semibold text-white"
          >
            Get this site
          </Link>
        </div>
      </header>

      <main>
        <section className="px-4 py-16 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-5xl">
            <p className="text-caption font-semibold uppercase tracking-wider text-coax-primary">
              Family &amp; cosmetic dentistry
            </p>
            <h1 className="text-hero mt-2.5 text-coax-text">
              Healthy smiles, gentle care, easy online booking.
            </h1>
            <p className="mt-4 max-w-xl text-body text-coax-muted">
              This is a static preview of the website every COAX clinic gets. In
              a live clinic, patients choose a real treatment and time slot from
              your configured working hours.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/onboarding/owner"
                className="inline-flex min-h-11 items-center rounded-full bg-coax-primary px-6 text-label font-semibold text-white"
              >
                Start your 7-day trial
              </Link>
              <Link
                href="/pricing"
                className="inline-flex min-h-11 items-center rounded-full border border-coax-border px-6 text-label font-semibold"
              >
                See pricing
              </Link>
            </div>
          </div>
        </section>

        <section id="treatments" className="scroll-mt-24 border-t border-coax-border bg-white px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-5xl">
            <h2 className="text-h2 text-coax-text">Treatments</h2>
            <p className="mt-1 text-body text-coax-muted">
              Sample services and prices — clinics edit these from their admin
              dashboard.
            </p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2">
              {DEMO_TREATMENTS.map((treatment) => (
                <li
                  key={treatment.name}
                  className="rounded-2xl border border-coax-border p-5"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-h3 text-coax-text">{treatment.name}</h3>
                    <span className="text-label font-semibold text-coax-primary">
                      {treatment.price}
                    </span>
                  </div>
                  <p className="mt-1 text-caption text-coax-muted">
                    {treatment.duration}
                  </p>
                  <p className="mt-2 text-body text-coax-muted">
                    {treatment.description}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="about" className="scroll-mt-24 px-4 py-16 sm:px-6">
          <div className="mx-auto grid max-w-5xl gap-8 sm:grid-cols-2">
            <div>
              <h2 className="text-h2 text-coax-text">About the clinic</h2>
              <p className="mt-3 text-body leading-relaxed text-coax-muted">
                BrightSmile Dental is a fictional preview clinic. A real COAX
                clinic page shows your own practice name, dentists, treatments,
                opening hours, and contact details under your own link.
              </p>
            </div>
            <div className="rounded-2xl border border-coax-border bg-white p-6">
              <h3 className="text-h3 text-coax-text">What a live clinic page includes</h3>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-body text-coax-muted">
                <li>Real-time bookable appointment slots</li>
                <li>Instant booking or clinic-approved requests</li>
                <li>Patient portal for cancelling and rescheduling</li>
                <li>Automated appointment emails and reminders</li>
              </ul>
            </div>
          </div>
        </section>

        <section id="contact" className="scroll-mt-24 border-t border-coax-border bg-white px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-5xl">
            <h2 className="text-h2 text-coax-text">Contact</h2>
            <p className="mt-2 text-body text-coax-muted">
              Demo contact details — a live clinic displays its own address,
              phone number, and email.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
