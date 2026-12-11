"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { useOfflineContext } from "@/components/offline/OfflineProvider";
import { AllergyAlertBanner } from "@/components/shared/AllergyAlertBanner";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";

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
  treatments_performed: string[];
  soap_subjective: string;
  soap_objective: string;
  soap_assessment: string;
  soap_plan: string;
}

export default function PatientDetailPage() {
  const params = useParams<{ slug: string; id: string }>();
  const { clinic, activeRoles } = useClinicAdminContext();
  const { networkStatus, queueDraft } = useOfflineContext();
  const canReadClinical = hasClinicPermission(activeRoles, "clinical_notes:read");
  const canWriteClinical = hasClinicPermission(activeRoles, "clinical_notes:write");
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
      const patRes = await fetch(
        `/api/clinics/${clinic.id}/patients/${params.id}`,
        { cache: "no-store" },
      );
      const patJson = await patRes.json();
      if (!patJson.ok) {
        setLoadError(patJson.error?.message ?? "Patient not found.");
        return;
      }
      setPatient(patJson.data.patient);
      setAppointments(patJson.data.appointments ?? []);

      if (canReadClinical) {
        const visRes = await fetch(
          `/api/clinics/${clinic.id}/clinical-visits?patientId=${params.id}`,
          { cache: "no-store" },
        );
        const visJson = await visRes.json();
        if (visJson.ok) {
          setVisits(visJson.data ?? []);
        }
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

    if (networkStatus === "offline") {
      try {
        await queueDraft({
          entityType: "patient_profile",
          entityId: patient.id,
          payload,
          baseUpdatedAt,
        });
        setEditingProfile(false);
        setProfileMsg(
          "Saved offline as pending draft — will sync automatically when reconnected.",
        );
      } catch {
        setProfileErr("Unable to save local offline draft.");
      } finally {
        setSavingProfile(false);
      }
      return;
    }

    try {
      const res = await fetch(
        `/api/clinics/${clinic.id}/patients/${patient.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, baseUpdatedAt }),
        },
      );
      const json = await res.json();
      if (!json.ok) {
        setProfileErr(json.error?.message ?? "Unable to update patient.");
        return;
      }
      setEditingProfile(false);
      setProfileMsg("Patient profile updated.");
      await loadData();
    } catch {
      try {
        await queueDraft({
          entityType: "patient_profile",
          entityId: patient.id,
          payload,
          baseUpdatedAt,
        });
        setEditingProfile(false);
        setProfileMsg(
          "Network unavailable — saved offline as pending draft to sync on reconnect.",
        );
      } catch {
        setProfileErr("Unable to update patient.");
      }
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

    if (networkStatus === "offline") {
      try {
        await queueDraft({
          entityType: "clinical_visit",
          entityId: patient.id,
          payload: visitPayload,
          baseUpdatedAt: null,
        });
        setTreatmentsInput("");
        setSoapSubjective("");
        setSoapObjective("");
        setSoapAssessment("");
        setSoapPlan("");
        setSavedMsg(
          "Saved offline as pending draft — will sync automatically when reconnected.",
        );
      } catch {
        setSaveError("Unable to save local offline draft.");
      } finally {
        setSaving(false);
      }
      return;
    }

    try {
      const res = await fetch(`/api/clinics/${clinic.id}/clinical-visits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(visitPayload),
      });
      const json = await res.json();
      if (!json.ok) {
        setSaveError(json.error?.message ?? "Unable to save clinical visit.");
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
      try {
        await queueDraft({
          entityType: "clinical_visit",
          entityId: patient.id,
          payload: visitPayload,
          baseUpdatedAt: null,
        });
        setTreatmentsInput("");
        setSoapSubjective("");
        setSoapObjective("");
        setSoapAssessment("");
        setSoapPlan("");
        setSavedMsg(
          "Network unavailable — saved offline as pending draft to sync on reconnect.",
        );
      } catch {
        setSaveError("Unable to save clinical visit. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-slate-500">Loading patient record…</p>;
  }

  if (loadError || !patient) {
    return <Alert tone="danger">{loadError ?? "Patient not found."}</Alert>;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/site/${clinic.slug}/admin/patients`}
          className="text-xs font-medium text-teal-700 hover:underline"
        >
          ← Back to Patients
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          {patient.full_name}
        </h1>
        <p className="text-sm text-slate-600">
          DOB {patient.date_of_birth ?? "N/A"} · {patient.phone} ·{" "}
          {patient.email ?? "No email"}
        </p>
      </div>

      <AllergyAlertBanner
        allergies={patient.allergies ?? undefined}
        conditions={patient.medical_conditions ?? undefined}
      />

      <div role="tablist" aria-label="Patient record sections" className="flex gap-2 border-b border-slate-200 pb-2">
        <Button
          size="sm"
          role="tab"
          aria-selected={tab === "overview"}
          variant={tab === "overview" ? "primary" : "ghost"}
          onClick={() => setTab("overview")}
        >
          Overview
        </Button>
        <Button
          size="sm"
          role="tab"
          aria-selected={tab === "appointments"}
          variant={tab === "appointments" ? "primary" : "ghost"}
          onClick={() => setTab("appointments")}
        >
          Appointments ({appointments.length})
        </Button>
        {canReadClinical && (
          <Button
            size="sm"
            role="tab"
            aria-selected={tab === "clinical"}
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
                <Button type="submit" size="sm" disabled={savingProfile}>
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
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium text-slate-500">Address</dt>
                  <dd className="text-slate-900">
                    {patient.address ?? "Not provided"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Emergency Contact
                  </dt>
                  <dd className="text-slate-900">
                    {patient.emergency_contact ?? "Not provided"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Medical Conditions
                  </dt>
                  <dd className="text-slate-900">
                    {patient.medical_conditions ?? "None recorded"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Allergies
                  </dt>
                  <dd className="text-slate-900">
                    {patient.allergies ?? "None recorded"}
                  </dd>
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
            <div className="divide-y divide-slate-200">
              {appointments.map((appt) => {
                const treatment = Array.isArray(appt.treatments)
                  ? appt.treatments[0]
                  : appt.treatments;
                return (
                  <div
                    key={appt.id}
                    className="flex items-center justify-between py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-900">
                        {treatment?.name ?? "Treatment"}
                      </p>
                      <p className="text-xs text-slate-500">
                        {new Date(appt.starts_at).toLocaleString()}
                      </p>
                    </div>
                    <StatusBadge label={appt.status} tone="info" />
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
              <form onSubmit={handleAddVisit} className="space-y-3">
                <Input
                  id="treatments-performed"
                  label="Treatments Performed (comma-separated)"
                  value={treatmentsInput}
                  onChange={(e) => setTreatmentsInput(e.target.value)}
                  placeholder="Routine Cleaning, Oral Exam"
                />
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
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving…" : "Save SOAP Visit"}
                </Button>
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
                    className="rounded-lg border border-slate-200 p-4 text-sm"
                  >
                    <p className="text-xs font-semibold text-slate-500">
                      {new Date(visit.visit_at).toLocaleString()} ·{" "}
                      {(visit.treatments_performed ?? []).join(", ") || "Visit"}
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <p>
                        <strong>S:</strong> {visit.soap_subjective}
                      </p>
                      <p>
                        <strong>O:</strong> {visit.soap_objective}
                      </p>
                      <p>
                        <strong>A:</strong> {visit.soap_assessment}
                      </p>
                      <p>
                        <strong>P:</strong> {visit.soap_plan}
                      </p>
                    </div>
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
