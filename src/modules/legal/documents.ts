/**
 * Versioned legal document registry (Terms, Privacy Notice, Cookie Notice).
 *
 * IMPORTANT: These texts are baseline product disclosures drafted for a
 * technical implementation. They are NOT a substitute for review by qualified
 * legal counsel in each jurisdiction where COAX operates.
 */

export const LEGAL_DOC_TYPES = ["terms", "privacy", "cookie"] as const;
export type LegalDocType = (typeof LEGAL_DOC_TYPES)[number];

export const CURRENT_LEGAL_VERSION = "1.0";
export const LEGAL_EFFECTIVE_DATE = "2026-12-20";

export interface LegalSection {
  heading: string;
  body: string;
}

export interface LegalDocument {
  type: LegalDocType;
  title: string;
  version: string;
  effectiveDate: string;
  summary: string;
  sections: LegalSection[];
}

const TERMS: LegalDocument = {
  type: "terms",
  title: "Terms of Service",
  version: CURRENT_LEGAL_VERSION,
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  summary:
    "The agreement between COAX and dental clinics that use the platform.",
  sections: [
    {
      heading: "1. Who these terms apply to",
      body: "These Terms govern access to COAX, a multi-tenant dental clinic management service. By creating an account, starting a trial, purchasing a subscription, or joining a clinic roster you agree to these Terms on behalf of yourself and, where applicable, the clinic you represent. You must be at least 18 years old and authorised to bind that clinic.",
    },
    {
      heading: "2. Accounts, roles, and verification",
      body: "Access is role-based (owner, manager, dentist, receptionist) and limited to confirmed email addresses. Clinic owners must provide accurate clinic and business details and may be asked to complete organisation verification before certain features are available. You are responsible for keeping credentials and multi-factor authentication devices secure and for activity performed under your account.",
    },
    {
      heading: "3. Clinic responsibilities and clinical data",
      body: "Each clinic is responsible for the lawfulness of the patient and clinical data it uploads, including obtaining any required patient consents and notices. COAX acts as a service provider processing that data on the clinic's instructions. Clinical records are restricted by role; receptionist accounts are not granted access to clinical visit records, and platform administrators have no access to clinical records.",
    },
    {
      heading: "4. Acceptable use",
      body: "You must not attempt to access another clinic's data, probe or bypass access controls, upload malicious code, use the service to send unlawful communications, or resell access without written permission. We may suspend accounts or clinics that pose a security, legal, or operational risk, and will record such actions in audit logs.",
    },
    {
      heading: "5. Subscriptions, trials, and payments",
      body: "Paid plans are billed in USD through our payment processor, Razorpay. Card details are handled by Razorpay and never stored by COAX. Trials and paid entitlements are subject to the clinic limits shown at checkout. Subscription changes take effect only after the server verifies payment; failed or tampered payment confirmations do not grant access.",
    },
    {
      heading: "6. Data export and termination",
      body: "Clinic owners may export clinic data during an active subscription or the 30-day period after expiry or cancellation. After that window we may delete or anonymise data in accordance with our retention schedule. We may terminate access for material breach of these Terms.",
    },
    {
      heading: "7. Disclaimers and liability",
      body: "COAX is a practice-management tool and does not provide medical or legal advice. The service is provided on an \"as available\" basis. To the extent permitted by law, COAX's aggregate liability is limited to the fees paid for the service in the twelve months before the claim. Nothing in these Terms excludes liability that cannot lawfully be excluded.",
    },
    {
      heading: "8. Changes and contact",
      body: "We may update these Terms by publishing a new version with a new effective date; material changes will be notified to clinic owners and, where required, require fresh acceptance. Questions about these Terms can be sent to support@coax.app.",
    },
  ],
};

const PRIVACY: LegalDocument = {
  type: "privacy",
  title: "Privacy Notice",
  version: CURRENT_LEGAL_VERSION,
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  summary:
    "What information COAX processes, why, and the choices available to users and clinics.",
  sections: [
    {
      heading: "1. Our role",
      body: "For clinic staff and owner accounts, COAX is responsible for the account information described below. For patient and clinical records entered by a clinic, the clinic is the controller and COAX processes that data as a service provider on the clinic's documented instructions.",
    },
    {
      heading: "2. Information we process",
      body: "Account and identity data (name, email address, phone number, role, authentication factors, email-confirmation status); clinic and billing data (clinic name, slug, timezone, verification details, subscription status and payment references); security and audit logs (sign-in and sensitive-action events, IP-derived hashes, rate-limit counters); and patient or clinical data that clinic staff upload. We do not sell personal data.",
    },
    {
      heading: "3. Why we use it",
      body: "To provide and secure the service, enforce tenant isolation and role permissions, process payments, send transactional emails (for example verification and appointment notifications), prevent abuse, meet legal obligations, and maintain audit trails. Billing and anti-abuse processing is necessary to perform our contract; security logging also serves our legitimate interest in protecting the platform.",
    },
    {
      heading: "4. Sharing and sub-processors",
      body: "We use infrastructure and service providers including Supabase (database and authentication), Cloudflare (hosting and edge security), Razorpay (payments), and Resend (transactional email). They process data only to provide those services under their agreements. We may disclose information where required by law or to protect the rights and safety of users.",
    },
    {
      heading: "5. Retention and security",
      body: "Account data is retained while the account is active and for a reasonable period afterwards as needed for legal and audit purposes. Clinic data is retained during the subscription and the 30-day post-expiry export window unless a longer period is required by law. We apply access controls, row-level security, encryption in transit, and audit logging, but no method of storage is completely secure.",
    },
    {
      heading: "6. Your rights",
      body: "Depending on your location you may request access, correction, deletion, restriction, or portability of your personal data, and object to certain processing. Staff and owners should contact their clinic first where the request concerns clinic-managed records. You may lodge a complaint with your local data protection authority.",
    },
    {
      heading: "7. Cookies and contact",
      body: "We use essential cookies for authentication and security, and store your cookie notice choice in a first-party preference cookie. See the Cookie Notice for details. Privacy questions can be sent to privacy@coax.app.",
    },
  ],
};

const COOKIE: LegalDocument = {
  type: "cookie",
  title: "Cookie Notice",
  version: CURRENT_LEGAL_VERSION,
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  summary: "How COAX uses cookies and similar storage on this website and app.",
  sections: [
    {
      heading: "1. Essential cookies",
      body: "We set strictly necessary cookies to keep you signed in, protect your session against cross-site request forgery, and remember your cookie preference. These include Supabase authentication cookies, the short-lived httpOnly sensitive-action verification cookie, and the first-party cookie preference cookie. The service cannot work without them.",
    },
    {
      heading: "2. Preference storage",
      body: "When you choose \"Accept all\" or \"Essential only\" in the cookie banner, we store that choice in a first-party cookie named coax_cookie_consent for up to 180 days so the banner is not shown on every visit. It contains no personal data beyond your choice and timestamp.",
    },
    {
      heading: "3. Analytics and third parties",
      body: "We may collect aggregate performance measurements (such as page load timings) to monitor reliability. Payment pages are served by Razorpay and are subject to Razorpay's own cookie and privacy notices. COAX does not currently run advertising or cross-site tracking cookies.",
    },
    {
      heading: "4. Managing your choices",
      body: "Use the cookie banner to choose essential-only or all cookies, clear your cookies in browser settings, or block cookies entirely. Blocking essential cookies may prevent sign-in and other features from working. To change your choice later, clear the coax_cookie_consent cookie for this site and reload the page.",
    },
  ],
};

export const LEGAL_DOCUMENTS: Record<LegalDocType, LegalDocument> = {
  terms: TERMS,
  privacy: PRIVACY,
  cookie: COOKIE,
};

export function isLegalDocType(value: string): value is LegalDocType {
  return (LEGAL_DOC_TYPES as readonly string[]).includes(value);
}

export function getLegalDocument(type: LegalDocType): LegalDocument {
  return LEGAL_DOCUMENTS[type];
}

/** Deterministic canonical text used to hash the exact accepted version. */
export function canonicalLegalDocumentText(doc: LegalDocument): string {
  const body = doc.sections
    .map((section) => `${section.heading}\n${section.body}`)
    .join("\n\n");
  return [
    `type:${doc.type}`,
    `version:${doc.version}`,
    `effectiveDate:${doc.effectiveDate}`,
    `title:${doc.title}`,
    body,
  ].join("\n\n");
}
