import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert, Card } from "@/components/ui/Primitives";
import type { PlatformClinicRow } from "@/modules/contracts";
import { unwrapRelation } from "@/lib/supabase/relations";
import { listPlatformClinics } from "@/modules/platform-admin/service";
import { getOptionalUser } from "@/server/auth/session";
import { requirePlatformAdmin } from "@/server/authorization/rbac";
import { PlatformAdminClient } from "./PlatformAdminClient";

export default async function PlatformAdminPage() {
  const user = await getOptionalUser();
  if (!user) {
    redirect("/onboarding/owner?next=/platform-admin");
  }

  try {
    await requirePlatformAdmin();
  } catch {
    return (
      <main className="mx-auto max-w-xl px-6 py-20">
        <Card title="Access Denied (403)">
          <Alert tone="danger">
            Platform Administrator privileges are required to access this
            console. Signed in as <strong>{user.email}</strong>.
          </Alert>
          <div className="mt-4 text-sm">
            <Link href="/" className="inline-flex min-h-11 items-center font-medium text-coax-primary hover:underline sm:min-h-0">
              ← Back to COAX Home
            </Link>
          </div>
        </Card>
      </main>
    );
  }

  const rawClinics = await listPlatformClinics();
  const initialClinics: PlatformClinicRow[] = rawClinics.map(
    (c: {
      id: string;
      name: string;
      slug: string;
      status: "active" | "locked" | "suspended";
      verification_status?: "unverified" | "pending" | "verified" | "rejected";
      legal_business_name?: string | null;
      registration_number?: string | null;
      profiles?: { email?: string } | { email?: string }[];
      subscriptions?:
        | { plan_type?: string; clinic_limit?: number }
        | { plan_type?: string; clinic_limit?: number }[];
    }) => {
      const profile = unwrapRelation(c.profiles);
      const sub = unwrapRelation(c.subscriptions);
      return {
        id: c.id,
        clinicName: c.name,
        slug: c.slug,
        ownerEmail: profile?.email ?? "",
        planLabel: sub?.plan_type
          ? `${sub.plan_type} (${sub.clinic_limit ?? 1} clinic)`
          : "trial",
        status: c.status,
        verificationStatus: c.verification_status ?? "unverified",
        legalBusinessName: c.legal_business_name ?? null,
        registrationNumber: c.registration_number ?? null,
      };
    },
  );

  return <PlatformAdminClient initialClinics={initialClinics} />;
}
