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
    <div className="min-h-screen bg-coax-bg">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-10">
        <p className="text-xs font-medium uppercase tracking-wide text-coax-subtle">
          Legal · Version {document.version} · Effective {document.effectiveDate}
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-coax-text">
          {document.title}
        </h1>
        <p className="mt-2 text-sm text-coax-muted">{document.summary}</p>

        <article className="mt-8 space-y-6 rounded-lg border border-coax-border bg-coax-surface p-6">
          {document.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="text-base font-semibold text-coax-text">
                {section.heading}
              </h2>
              <p className="mt-1.5 text-sm leading-6 text-coax-muted">
                {section.body}
              </p>
            </section>
          ))}
        </article>

        <p className="mt-4 text-xs text-coax-subtle">
          Current published version: {CURRENT_LEGAL_VERSION}. If these documents
          change materially, a new version will be published and, where
          required, existing account holders will be asked to accept it.
        </p>

        <nav
          aria-label="Legal documents"
          className="mt-8 flex flex-wrap gap-4 border-t border-coax-border pt-5 text-sm"
        >
          <Link href="/legal/terms" className="text-coax-primary hover:underline">
            Terms of Service
          </Link>
          <Link href="/legal/privacy" className="text-coax-primary hover:underline">
            Privacy Notice
          </Link>
          <Link href="/legal/cookies" className="text-coax-primary hover:underline">
            Cookie Notice
          </Link>
        </nav>
      </main>
    </div>
  );
}
