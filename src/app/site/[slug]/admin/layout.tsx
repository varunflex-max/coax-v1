import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/components/layouts/AdminShell";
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
      <main className="coax-hero-backdrop flex min-h-screen items-center justify-center px-4 py-16">
        <div className="animate-coax-scale-in w-full max-w-xl">
          <Card title="Access Denied (403)">
            <Alert tone="danger">
              Your account ({access.user.email}) does not have an active clinic
              membership for <strong>{access.clinicName}</strong>.
            </Alert>
            <div className="mt-5 flex flex-wrap gap-4 text-sm">
              <Link
                href="/onboarding/staff"
                className="font-semibold text-coax-primary hover:underline"
              >
                Join Clinic with Staff Code →
              </Link>
              <Link href="/" className="text-coax-muted hover:underline">
                Back to COAX Home
              </Link>
            </div>
          </Card>
        </div>
      </main>
    );
  }

  if (access.status === "locked") {
    return (
      <main className="coax-hero-backdrop flex min-h-screen items-center justify-center px-4 py-16">
        <div className="animate-coax-scale-in w-full max-w-xl">
          <Card title={`${access.clinic.name} — Portal Locked`}>
            <Alert tone="warning">
              This clinic is currently <strong>{access.clinic.status}</strong>. All
              clinic data is retained. Please renew your subscription or contact
              COAX support to restore access.
            </Alert>
            <div className="mt-5 flex gap-3 text-sm">
              <Link
                href="/onboarding/owner"
                className="font-semibold text-coax-primary hover:underline"
              >
                Manage Subscription →
              </Link>
            </div>
          </Card>
        </div>
      </main>
    );
  }

  return (
    <AdminShell
      clinic={access.clinic}
      userClinics={access.userClinics}
      activeRoles={access.activeRoles}
      userEmail={access.user.email}
      subscriptionIssue={access.subscriptionIssue}
    >
      {children}
    </AdminShell>
  );
}