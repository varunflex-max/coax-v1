import Link from "next/link";
import { AppHeader } from "@/components/shell/AppHeader";
import { SUBSCRIPTION_PLANS } from "@/modules/contracts";

const CAPABILITIES: { title: string; body: string }[] = [
  {
    title: "A booking queue, not a spreadsheet",
    body: "Requests arrive from your clinic website and are grouped by day so the front desk can approve, assign a dentist, check patients in and close the visit.",
  },
  {
    title: "Patient records with safety built in",
    body: "Demographics, appointment history and SOAP clinical visits live in one record, with allergy and medical-condition alerts pinned above every tab.",
  },
  {
    title: "A public website that books itself",
    body: "Every clinic gets its own site and treatment catalogue. Patients book online; instant treatments confirm immediately and the rest wait for approval.",
  },
];

const ROLE_NOTES = [
  {
    role: "Owner & manager",
    detail: "Staff, schedules, website, treatments and billing.",
  },
  {
    role: "Front desk",
    detail: "Approvals, check-in, patient registration and contact details.",
  },
  {
    role: "Dentist & clinical team",
    detail: "Own schedule, clinical visits and treatment records.",
  },
];

const PRICE_ROWS: Record<string, string> = {
  trial: "$0 · no card required",
  monthly: "$59 for 1 clinic · $79 for 2 · $99 for 3 · $110 for 4–5",
  six_month: "$329 for 1 clinic · $399 for 2–5 clinics",
};

export default function HomePage() {
  return (
    <div className="min-h-screen bg-coax-surface">
      <AppHeader />

      <main>
        <section className="mx-auto max-w-5xl px-4 pt-12 pb-10 sm:px-6 sm:pt-16">
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12 lg:items-start">
            <div>
              <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-coax-text sm:text-4xl">
                Run your dental clinic from one place.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-coax-muted">
                Bookings, patient records, clinical notes, staff access and your
                public website — for one clinic or five, with each clinic&apos;s
                data kept separate.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/onboarding/owner"
                  className="inline-flex h-11 items-center rounded-md bg-coax-primary px-5 text-sm font-medium text-white hover:bg-coax-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
                >
                  Start the 7-day trial
                </Link>
                <Link
                  href="/site/brightsmile"
                  className="inline-flex h-11 items-center rounded-md border border-coax-border-input px-5 text-sm font-medium text-coax-text hover:bg-coax-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
                >
                  See an example clinic site
                </Link>
              </div>
              <p className="mt-3 text-xs text-coax-subtle">
                No card required for the trial. Already onboarded?{" "}
                <Link
                  href="/onboarding/owner"
                  className="font-medium text-coax-primary underline underline-offset-2"
                >
                  Sign in
                </Link>
                {" · "}
                <Link
                  href="/onboarding/staff"
                  className="font-medium text-coax-primary underline underline-offset-2"
                >
                  Join with a staff code
                </Link>
              </p>
            </div>

            <aside className="mt-8 rounded-lg border border-coax-border bg-coax-bg p-4 lg:mt-1">
              <h2 className="text-sm font-semibold text-coax-text">
                Who sees what
              </h2>
              <p className="mt-1 text-xs text-coax-muted">
                Roles decide which screens exist for each member of staff.
              </p>
              <dl className="mt-3 space-y-2.5">
                {ROLE_NOTES.map((note) => (
                  <div key={note.role}>
                    <dt className="text-xs font-semibold text-coax-text">
                      {note.role}
                    </dt>
                    <dd className="text-xs leading-relaxed text-coax-muted">
                      {note.detail}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 border-t border-coax-border pt-2.5 text-xs text-coax-subtle">
                Receptionists never see clinical visit notes.
              </p>
            </aside>
          </div>
        </section>

        <section
          aria-labelledby="capabilities-heading"
          className="border-y border-coax-border bg-coax-bg"
        >
          <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12">
            <h2
              id="capabilities-heading"
              className="text-lg font-semibold text-coax-text"
            >
              What the clinic actually runs on
            </h2>
            <ol className="mt-5 grid gap-6 sm:grid-cols-3 sm:gap-8">
              {CAPABILITIES.map((item, index) => (
                <li key={item.title}>
                  <span className="text-xs font-semibold tabular-nums text-coax-primary">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-1.5 text-sm font-semibold text-coax-text">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-coax-muted">
                    {item.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          aria-labelledby="pricing-heading"
          className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="pricing-heading"
              className="text-lg font-semibold text-coax-text"
            >
              Simple pricing in USD
            </h2>
            <p className="text-xs text-coax-subtle">Up to 5 clinics per account.</p>
          </div>

          <div className="mt-5 overflow-hidden rounded-lg border border-coax-border">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">
                COAX V1 subscription plans and prices
              </caption>
              <thead>
                <tr className="border-b border-coax-border bg-coax-bg text-xs font-medium uppercase tracking-wide text-coax-subtle">
                  <th scope="col" className="px-4 py-2.5">
                    Plan
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Covers
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Price
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-coax-border">
                {SUBSCRIPTION_PLANS.map((plan) => {
                  const isTrial = plan.id === "trial";
                  return (
                    <tr key={plan.id} className={isTrial ? "bg-coax-surface" : ""}>
                      <th
                        scope="row"
                        className="px-4 py-4 align-top font-medium text-coax-text"
                      >
                        {plan.label}
                        <span className="mt-0.5 block text-xs font-normal text-coax-subtle">
                          {plan.durationLabel}
                        </span>
                      </th>
                      <td className="px-4 py-4 align-top text-coax-muted">
                        Up to {plan.maxClinics} clinic
                        {plan.maxClinics > 1 ? "s" : ""}
                      </td>
                      <td className="px-4 py-4 align-top text-coax-muted">
                        {PRICE_ROWS[plan.id] ?? plan.priceSummary}
                      </td>
                      <td className="px-4 py-4 align-top text-right">
                        <Link
                          href="/onboarding/owner"
                          className="inline-flex h-9 items-center whitespace-nowrap rounded-md border border-coax-border-input px-3 text-xs font-medium text-coax-text hover:bg-coax-bg"
                        >
                          {isTrial ? "Start free" : "Choose plan"}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2.5 text-xs text-coax-subtle">
            Paid plans renew automatically. Card payments are handled by
            Razorpay; COAX never stores card details.
          </p>
        </section>
      </main>

      <footer className="border-t border-coax-border">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-coax-subtle sm:px-6">
          <p>COAX V1 · Dental clinic management</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/legal/terms" className="hover:text-coax-text">
              Terms
            </Link>
            <Link href="/legal/privacy" className="hover:text-coax-text">
              Privacy
            </Link>
            <Link href="/legal/cookies" className="hover:text-coax-text">
              Cookies
            </Link>
            <Link href="/onboarding/staff" className="hover:text-coax-text">
              Staff join
            </Link>
            <Link href="/platform-admin" className="hover:text-coax-text">
              Platform administration
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
