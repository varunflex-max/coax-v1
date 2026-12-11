import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/components/layouts/AdminShell";
import { OfflineProvider } from "@/components/offline/OfflineProvider";
import { OfflineStatusBanner } from "@/components/offline/OfflineStatusBanner";
import { Alert, Card } from "@/components/ui/Primitives";
import { resolveClinicAdminPageContext } from "@/server/authorization/page-context";

export default async function ClinicAdminLayout({
  params,
  children,
}: {
  params: Promise<{ slug: string }>;
  children: React.ReactNode;
}) {
  const { slug } = await params;
  const access = await resolveClinicAdminPageContext(slug);

  if (access.status === "unauthenticated") {
    redirect(`/onboarding/owner?next=${encodeURIComponent(`/site/${slug}/admin`)}`);
  }

  if (access.status === "not_found") {
    notFound();
  }

  if (access.status === "forbidden") {
    return (
      <main className="mx-auto max-w-xl px-6 py-20">
        <Card title="Access Denied (403)">
          <Alert tone="danger">
            Your account ({access.user.email}) does not have an active clinic
            membership for <strong>{access.clinicName}</strong>.
          </Alert>
          <div className="mt-4 flex gap-3 text-sm">
            <Link
              href="/onboarding/staff"
              className="font-medium text-teal-700 hover:underline"
            >
              Join Clinic with Staff Code →
            </Link>
            <Link href="/" className="text-slate-600 hover:underline">
              Back to COAX Home
            </Link>
          </div>
        </Card>
      </main>
    );
  }

  if (access.status === "locked") {
    return (
      <main className="mx-auto max-w-xl px-6 py-20">
        <Card title={`${access.clinic.name} — Portal Locked`}>
          <Alert tone="warning">
            This clinic is currently <strong>{access.clinic.status}</strong>. All
            clinic data is retained. Please renew your subscription or contact
            COAX support to restore access.
          </Alert>
          <div className="mt-4 flex gap-3 text-sm">
            <Link
              href="/onboarding/owner"
              className="font-medium text-teal-700 hover:underline"
            >
              Manage Subscription →
            </Link>
          </div>
        </Card>
      </main>
    );
  }

  return (
    <OfflineProvider
      userId={access.user.id}
      clinicId={access.clinic.id}
      clinicSlug={access.clinic.slug}
    >
      <AdminShell
        clinic={access.clinic}
        userClinics={access.userClinics}
        activeRoles={access.activeRoles}
        userEmail={access.user.email}
      >
        <OfflineStatusBanner />
        {children}
      </AdminShell>
    </OfflineProvider>
  );
}
