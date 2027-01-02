"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { AllergyAlertBanner } from "@/components/shared/AllergyAlertBanner";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import {
  appointmentStatusLabel,
  appointmentStatusTone,
} from "@/lib/appointments/status-display";
import { hasClinicPermission } from "@/lib/auth/roles";
import { unwrapRelation } from "@/lib/supabase/relations";

interface PatientDetail {
  id: string;
  full_name: string;
  email: string | null;
  phone: string;
  date_of_birth: string | null;
  address: string | null;
  emergency_contact: string | null;
  medical_conditions: string | null;
  allergies: string | null;
  created_at?: string;
  updated_at?: string;
}

interface PatientAppointmentRow {
  id: string;
  starts_at: string;
  status: string;
  treatments?: { name?: string } | { name?: string }[];
}

interface SoapVisitRow {
  id: string;
  visit_at: string;
  updated_at?: string;
  treatments_performed: string[];
  soap_subjective: string;
  soap_objective: string;
  soap_assessment: string;
  soap_plan: string;
}

function formatDate(value: string | null): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function PatientDetailPage() {
  const params = useParams<{ slug: string; id: string }>();
  const { clinic, activeRoles } = useClinicAdminContext();
  const canReadClinical = hasClinicPermission(activeRoles, "clinical_notes:read");
  const canWriteClinical = hasClinicPermission(activeRoles, "clinical_notes:write");
  const canEditClinicalVisits = activeRoles.some(
    (r) => r === "owner" || r === "manager" || r === "dentist",
  );
  const canWritePatients = hasClinicPermission(activeRoles, "patients:write");

  const [tab, setTab] = React.useState<"overview" | "appointments" | "clinical">(
    "overview",
  );
  const [patient, setPatient] = React.useState<PatientDetail | null>(null);
  const [appointments, setAppointments] = React.useState<PatientAppointmentRow[]>(
    [],
  );
  const [visits, setVisits] = React.useState<SoapVisitRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const [treatmentsInput, setTreatmentsInput] = React.useState("");
  const [soapSubjective, setSoapSubjective] = React.useState("");
  const [soapObjective, setSoapObjective] = React.useState("");
  const [soapAssessment, setSoapAssessment] = React.useState("");
  const [soapPlan, setSoapPlan] = React.useState("");
  const [savedMsg, setSavedMsg] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [editingVisitId, setEditingVisitId] = React.useState<string | null>(null);
  const [savingEditVisit, setSavingEditVisit] = React.useState(false);
  const [editVisitForm, setEditVisitForm] = React.useState({
    treatmentsInput: "",
    soapSubjective: "",
    soapObjective: "",
    soapAssessment: "",
    soapPlan: "",
    baseUpdatedAt: null as string | null,
  });

  const [editingProfile, setEditingProfile] = React.useState(false);
  const [profileForm, setProfileForm] = React.useState({
    fullName: "",
    phone: "",
    email: "",
    medicalConditions: "",
    allergies: "",
  });
  const [savingProfile, setSavingProfile] = React.useState(false);
  const [profileMsg, setProfileMsg] = React.useState<string | null>(null);
  const [profileErr, setProfileErr] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [patRes, visRes] = await Promise.all([
        fetch(`/api/clinics/${clinic.id}/patients/${params.id}`, {
          cache: "no-store",
        }),
        canReadClinical
          ? fetch(
              `/api/clinics/${clinic.id}/clinical-visits?patientId=${params.id}`,
              { cache: "no-store" },
            )
          : Promise.resolve(null),
      ]);
      const patJson = await patRes.json().catch(() => null);
      if (!patRes.ok || !patJson?.ok) {
        setLoadError(patJson?.error?.message ?? "Patient not found.");
        return;
      }
      setPatient(patJson.data.patient);
      setAppointments(patJson.data.appointments ?? []);

      if (visRes) {
        const visJson = await visRes.json().catch(() => null);
        if (!visRes.ok || !visJson?.ok) {
          setLoadError(
            visJson?.error?.message ?? "Unable to load clinical visits.",
          );
          return;
        }
        // The API returns { data: visits, pagination }.
        setVisits(visJson.data?.data ?? []);
      }
    } catch {
      setLoadError("Unable to load patient record.");
    } finally {
      setLoading(false);
    }
  }, [clinic.id, params.id, canReadClinical]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  function startEditProfile() {
    if (!patient) return;
    setProfileForm({
      fullName: patient.full_name ?? "",
      phone: patient.phone ?? "",
      email: patient.email ?? "",
      medicalConditions: patient.medical_conditions ?? "",
      allergies: patient.allergies ?? "",
    });
    setProfileMsg(null);
    setProfileErr(null);
    setEditingProfile(true);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!canWritePatients || !patient) return;
    setSavingProfile(true);
    setProfileMsg(null);
    setProfileErr(null);

    const baseUpdatedAt = patient.updated_at ?? patient.created_at ?? null;
    const payload = {
      fullName: profileForm.fullName,
      phone: profileForm.phone,
      email: profileForm.email,
      medicalConditions: profileForm.medicalConditions,
      allergies: profileForm.allergies,
    };

    try {
      const res = await fetch(
        `/api/clinics/${clinic.id}/patients/${patient.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, baseUpdatedAt }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setProfileErr(json?.error?.message ?? "Unable to update patient.");
        return;
      }
      setEditingProfile(false);
      setProfileMsg("Patient profile updated.");
      await loadData();
    } catch {
      setProfileErr("Network error while updating patient. Please try again.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleAddVisit(e: React.FormEvent) {
    e.preventDefault();
    if (!canWriteClinical || !patient) return;
    setSaving(true);
    setSaveError(null);
    setSavedMsg(null);
    const visitPayload = {
      patientId: patient.id,
      treatmentsPerformed: treatmentsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      medicalConditionsSnapshot: patient.medical_conditions ?? undefined,
      allergiesSnapshot: patient.allergies ?? undefined,
      soapSubjective,
      soapObjective,
      soapAssessment,
      soapPlan,
    };

    try {
      const res = await fetch(`/api/clinics/${clinic.id}/clinical-visits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(visitPayload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setSaveError(json?.error?.message ?? "Unable to save clinical visit.");
        return;
      }
      setTreatmentsInput("");
      setSoapSubjective("");
      setSoapObjective("");
      setSoapAssessment("");
      setSoapPlan("");
      setSavedMsg("SOAP clinical visit recorded.");
      await loadData();
    } catch {
      setSaveError("Network error while saving clinical visit. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function startEditVisit(visit: SoapVisitRow) {
    setSaveError(null);
    setSavedMsg(null);
    setEditingVisitId(visit.id);
    setEditVisitForm({
      treatmentsInput: (visit.treatments_performed ?? []).join(", "),
      soapSubjective: visit.soap_subjective ?? "",
      soapObjective: visit.soap_objective ?? "",
      soapAssessment: visit.soap_assessment ?? "",
      soapPlan: visit.soap_plan ?? "",
      baseUpdatedAt: visit.updated_at ?? null,
    });
  }

  async function handleUpdateVisit(e: React.FormEvent, visitId: string) {
    e.preventDefault();
    if (!canEditClinicalVisits || !patient) return;
    setSavingEditVisit(true);
    setSaveError(null);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/clinical-visits`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitId,
          baseUpdatedAt: editVisitForm.baseUpdatedAt,
          treatmentsPerformed: editVisitForm.treatmentsInput
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          soapSubjective: editVisitForm.soapSubjective,
          soapObjective: editVisitForm.soapObjective,
          soapAssessment: editVisitForm.soapAssessment,
          soapPlan: editVisitForm.soapPlan,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setSaveError(json?.error?.message ?? "Unable to update clinical visit.");
        return;
      }
      setEditingVisitId(null);
      setSavedMsg("SOAP clinical visit updated.");
      await loadData();
    } catch {
      setSaveError("Network error while updating clinical visit. Please try again.");
    } finally {
      setSavingEditVisit(false);
    }
  }

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="space-y-4">
        <div className="coax-skeleton h-8 w-48 rounded-xl" />
        <div className="coax-skeleton h-16 w-full rounded-2xl" />
        <div className="coax-skeleton h-64 w-full rounded-2xl" />
        <span className="sr-only">Loading patient record…</span>
      </div>
    );
  }

  if (loadError || !patient) {
    return (
      <Alert tone="danger">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{loadError ?? "Patient not found."}</span>
          <Button size="sm" variant="outline" onClick={() => void loadData()}>
            Retry
          </Button>
        </div>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/site/${clinic.slug}/admin/patients`}
          className="inline-flex min-h-11 items-center rounded-md text-caption font-medium text-coax-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:min-h-0"
        >
          ← Back to Patients
        </Link>
        <h1 className="text-h1 text-coax-text">
          {patient.full_name}
        </h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-label tabular-nums text-coax-muted">
          <span>Born {formatDate(patient.date_of_birth)}</span>
          <span aria-hidden="true" className="text-coax-subtle">·</span>
          <span>{patient.phone}</span>
          <span aria-hidden="true" className="text-coax-subtle">·</span>
          <span className="min-w-0 break-all">{patient.email ?? "No email"}</span>
        </p>
      </div>

      <AllergyAlertBanner
        allergies={patient.allergies ?? undefined}
        conditions={patient.medical_conditions ?? undefined}
      />

      {/* Plain toggle buttons rather than an ARIA tablist: a tablist without
          roving focus and arrow-key support is worse for screen readers than
          honestly labelled buttons. */}
      <div
        role="group"
        aria-label="Patient record sections"
        className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-coax-border bg-coax-surface p-1 shadow-2xs sm:rounded-full"
      >
        <Button
          size="sm"
          pill
          aria-pressed={tab === "overview"}
          variant={tab === "overview" ? "primary" : "ghost"}
          onClick={() => setTab("overview")}
        >
          Overview
        </Button>
        <Button
          size="sm"
          pill
          aria-pressed={tab === "appointments"}
          variant={tab === "appointments" ? "primary" : "ghost"}
          onClick={() => setTab("appointments")}
        >
          Appointments ({appointments.length})
        </Button>
        {canReadClinical && (
          <Button
            size="sm"
            pill
            aria-pressed={tab === "clinical"}
            variant={tab === "clinical" ? "primary" : "ghost"}
            onClick={() => setTab("clinical")}
          >
            Clinical Visits ({visits.length})
          </Button>
        )}
      </div>

      {tab === "overview" && (
        <Card title="Patient Contact & Medical Summary">
          {profileMsg && (
            <div className="mb-3">
              <Alert tone="success">{profileMsg}</Alert>
            </div>
          )}
          {profileErr && (
            <div className="mb-3">
              <Alert tone="danger">{profileErr}</Alert>
            </div>
          )}
          {editingProfile ? (
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  id="edit-patient-full-name"
                  label="Full Name"
                  value={profileForm.fullName}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, fullName: e.target.value }))
                  }
                  required
                />
                <Input
                  id="edit-patient-phone"
                  label="Phone"
                  value={profileForm.phone}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, phone: e.target.value }))
                  }
                  required
                />
              </div>
              <Input
                id="edit-patient-email"
                label="Email"
                type="email"
                value={profileForm.email}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, email: e.target.value }))
                }
              />
              <Textarea
                id="edit-patient-conditions"
                label="Medical Conditions"
                value={profileForm.medicalConditions}
                onChange={(e) =>
                  setProfileForm((p) => ({
                    ...p,
                    medicalConditions: e.target.value,
                  }))
                }
              />
              <Textarea
                id="edit-patient-allergies"
                label="Allergies"
                value={profileForm.allergies}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, allergies: e.target.value }))
                }
              />
              <div className="flex gap-2">
                <Button type="submit" size="sm" loading={savingProfile}>
                  {savingProfile ? "Saving…" : "Save Changes"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditingProfile(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-caption font-medium text-coax-subtle">Address</dt>
                  <dd className="mt-0.5 break-words text-body text-coax-text">
                    {patient.address ?? "Not provided"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-caption font-medium text-coax-subtle">
                    Emergency Contact
                  </dt>
                  <dd className="mt-0.5 break-words text-body text-coax-text">
                    {patient.emergency_contact ?? "Not provided"}
                  </dd>
                </div>
                <div className="grid gap-4 border-t border-coax-border pt-4 sm:col-span-2 sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="text-caption font-medium text-coax-subtle">
                      Medical Conditions
                    </dt>
                    <dd className="mt-0.5 break-words text-body text-coax-text">
                      {patient.medical_conditions ?? "None recorded"}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-caption font-medium text-coax-subtle">
                      Allergies
                    </dt>
                    <dd className="mt-0.5 break-words text-body text-coax-text">
                      {patient.allergies ?? "None recorded"}
                    </dd>
                  </div>
                </div>
              </dl>
              {canWritePatients && (
                <div className="mt-4">
                  <Button size="sm" variant="outline" onClick={startEditProfile}>
                    Edit Profile
                  </Button>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {tab === "appointments" && (
        <Card title="Appointment History">
          {appointments.length === 0 ? (
            <EmptyState
              title="No appointments"
              description="This patient has no recorded appointments at this clinic."
            />
          ) : (
            <div className="divide-y divide-coax-border">
              {appointments.map((appt) => {
                const treatment = unwrapRelation(appt.treatments);
                return (
                  <div
                    key={appt.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-body font-medium text-coax-text">
                        {treatment?.name ?? "Treatment"}
                      </p>
                      <p className="text-caption text-coax-subtle tabular-nums">
                        {new Date(appt.starts_at).toLocaleString()}
                      </p>
                    </div>
                    <StatusBadge
                      label={appointmentStatusLabel(appt.status)}
                      tone={appointmentStatusTone(appt.status)}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {tab === "clinical" && canReadClinical && (
        <div className="space-y-4">
          {saveError && <Alert tone="danger">{saveError}</Alert>}
          {savedMsg && <Alert tone="success">{savedMsg}</Alert>}

          {canWriteClinical && (
            <Card title="Record SOAP Clinical Visit">
              <form onSubmit={handleAddVisit} className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Input
                    id="treatments-performed"
                    label="Treatments Performed (comma-separated)"
                    value={treatmentsInput}
                    onChange={(e) => setTreatmentsInput(e.target.value)}
                    placeholder="Routine Cleaning, Oral Exam"
                  />
                </div>
                <Textarea
                  id="soap-subjective"
                  label="Subjective (S)"
                  required
                  value={soapSubjective}
                  onChange={(e) => setSoapSubjective(e.target.value)}
                />
                <Textarea
                  id="soap-objective"
                  label="Objective (O)"
                  required
                  value={soapObjective}
                  onChange={(e) => setSoapObjective(e.target.value)}
                />
                <Textarea
                  id="soap-assessment"
                  label="Assessment (A)"
                  required
                  value={soapAssessment}
                  onChange={(e) => setSoapAssessment(e.target.value)}
                />
                <Textarea
                  id="soap-plan"
                  label="Plan (P)"
                  required
                  value={soapPlan}
                  onChange={(e) => setSoapPlan(e.target.value)}
                />
                <div className="pt-1 sm:col-span-2">
                  <Button type="submit" loading={saving}>
                    {saving ? "Saving…" : "Save SOAP Visit"}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <Card title="Clinical Visit History">
            {visits.length === 0 ? (
              <EmptyState
                title="No clinical visits recorded"
                description="Structured SOAP visits will appear here."
              />
            ) : (
              <div className="space-y-4">
                {visits.map((visit) => (
                  <div
                    key={visit.id}
                    className="rounded-xl border border-coax-border bg-coax-surface p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-coax-border pb-2.5">
                      <div className="min-w-0">
                        <p className="break-words text-label font-semibold text-coax-text">
                          {(visit.treatments_performed ?? []).join(", ") || "Visit"}
                        </p>
                        <p className="text-caption tabular-nums text-coax-muted">
                          {new Date(visit.visit_at).toLocaleString()}
                        </p>
                      </div>
                      {canEditClinicalVisits && editingVisitId !== visit.id && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => startEditVisit(visit)}
                        >
                          Edit
                        </Button>
                      )}
                    </div>
                    {editingVisitId === visit.id ? (
                      <form
                        onSubmit={(e) => void handleUpdateVisit(e, visit.id)}
                        className="mt-3 grid gap-4 sm:grid-cols-2"
                      >
                        <div className="sm:col-span-2">
                          <Input
                            id={`edit-treatments-${visit.id}`}
                            label="Treatments Performed (comma-separated)"
                            value={editVisitForm.treatmentsInput}
                            onChange={(e) =>
                              setEditVisitForm((p) => ({
                                ...p,
                                treatmentsInput: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <Textarea
                          id={`edit-soap-s-${visit.id}`}
                          label="Subjective (S)"
                          required
                          value={editVisitForm.soapSubjective}
                          onChange={(e) =>
                            setEditVisitForm((p) => ({
                              ...p,
                              soapSubjective: e.target.value,
                            }))
                          }
                        />
                        <Textarea
                          id={`edit-soap-o-${visit.id}`}
                          label="Objective (O)"
                          required
                          value={editVisitForm.soapObjective}
                          onChange={(e) =>
                            setEditVisitForm((p) => ({
                              ...p,
                              soapObjective: e.target.value,
                            }))
                          }
                        />
                        <Textarea
                          id={`edit-soap-a-${visit.id}`}
                          label="Assessment (A)"
                          required
                          value={editVisitForm.soapAssessment}
                          onChange={(e) =>
                            setEditVisitForm((p) => ({
                              ...p,
                              soapAssessment: e.target.value,
                            }))
                          }
                        />
                        <Textarea
                          id={`edit-soap-p-${visit.id}`}
                          label="Plan (P)"
                          required
                          value={editVisitForm.soapPlan}
                          onChange={(e) =>
                            setEditVisitForm((p) => ({
                              ...p,
                              soapPlan: e.target.value,
                            }))
                          }
                        />
                        <div className="flex flex-wrap gap-2 pt-1 sm:col-span-2">
                          <Button type="submit" size="sm" loading={savingEditVisit}>
                            {savingEditVisit ? "Saving…" : "Save Changes"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={savingEditVisit}
                            onClick={() => setEditingVisitId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                        <div className="rounded-lg bg-coax-bg/60 p-3">
                          <p className="text-caption font-semibold uppercase tracking-wide text-coax-subtle">
                            Subjective (S)
                          </p>
                          <p className="mt-1 break-words text-label leading-relaxed text-coax-text">
                            {visit.soap_subjective}
                          </p>
                        </div>
                        <div className="rounded-lg bg-coax-bg/60 p-3">
                          <p className="text-caption font-semibold uppercase tracking-wide text-coax-subtle">
                            Objective (O)
                          </p>
                          <p className="mt-1 break-words text-label leading-relaxed text-coax-text">
                            {visit.soap_objective}
                          </p>
                        </div>
                        <div className="rounded-lg bg-coax-bg/60 p-3">
                          <p className="text-caption font-semibold uppercase tracking-wide text-coax-subtle">
                            Assessment (A)
                          </p>
                          <p className="mt-1 break-words text-label leading-relaxed text-coax-text">
                            {visit.soap_assessment}
                          </p>
                        </div>
                        <div className="rounded-lg bg-coax-bg/60 p-3">
                          <p className="text-caption font-semibold uppercase tracking-wide text-coax-subtle">
                            Plan (P)
                          </p>
                          <p className="mt-1 break-words text-label leading-relaxed text-coax-text">
                            {visit.soap_plan}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}