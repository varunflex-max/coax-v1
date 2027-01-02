import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/shell/AppHeader";
import {
  CURRENT_LEGAL_VERSION,
  LEGAL_DOC_TYPES,
  getLegalDocument,
  isLegalDocType,
} from "@/modules/legal/documents";

export function generateStaticParams() {
  return LEGAL_DOC_TYPES.map((doc) => ({ doc }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ doc: string }>;
}): Promise<Metadata> {
  const { doc } = await params;
  if (!isLegalDocType(doc)) return { title: "Legal — COAX" };
  const document = getLegalDocument(doc);
  return {
    title: `${document.title} — COAX`,
    description: document.summary,
  };
}

const LEGAL_NAV = [
  { key: "terms", href: "/legal/terms", label: "Terms of Service" },
  { key: "privacy", href: "/legal/privacy", label: "Privacy Notice" },
  { key: "cookie", href: "/legal/cookie", label: "Cookie Notice" },
] as const;

export default async function LegalDocumentPage({
  params,
}: {
  params: Promise<{ doc: string }>;
}) {
  const { doc } = await params;
  if (!isLegalDocType(doc)) {
    notFound();
  }
  const document = getLegalDocument(doc);

  return (
    <div className="coax-page-backdrop min-h-screen text-coax-text">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 pt-24 pb-12 sm:px-6 sm:pt-28 sm:pb-14">
        <nav aria-label="Legal documents" className="mb-8 flex flex-wrap gap-2">
          {LEGAL_NAV.map((item) => {
            const active = item.key === doc;
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-3.5 text-caption font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:min-h-9 ${
                  active
                    ? "border-coax-primary bg-coax-primary-tint text-coax-primary"
                    : "border-coax-border bg-coax-surface text-coax-muted hover:text-coax-text"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="animate-coax-fade-up">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] tabular-nums text-coax-primary">
            Legal · Version {document.version} · Effective {document.effectiveDate}
          </p>
          <h1 className="text-hero text-coax-text">
            {document.title}
          </h1>
          <p className="mt-2.5 max-w-prose text-pretty text-body leading-relaxed text-coax-muted">
            {document.summary}
          </p>
        </div>

        <article className="coax-glass-panel mt-8 space-y-6 rounded-[28px] border p-6 sm:p-9">
          {document.sections.map((section) => (
            <section
              key={section.heading}
              className="border-b border-coax-border pb-6 last:border-b-0 last:pb-0"
            >
              <h2 className="text-body font-semibold tracking-tight text-coax-text">
                {section.heading}
              </h2>
              <p className="mt-2 max-w-prose text-pretty text-body leading-relaxed text-coax-muted">
                {section.body}
              </p>
            </section>
          ))}
        </article>

        <p className="mt-6 text-caption leading-relaxed text-coax-subtle">
          Current published version: {CURRENT_LEGAL_VERSION}. If these documents
          change materially, a new version will be published and, where
          required, existing account holders will be asked to accept it.
        </p>
      </main>
    </div>
  );
}