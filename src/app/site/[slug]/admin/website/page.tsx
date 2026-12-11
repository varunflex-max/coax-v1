"use client";

import * as React from "react";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";

interface TreatmentRow {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  is_instant_bookable: boolean;
  display_price_usd: number | null;
  is_active: boolean;
}

export default function AdminWebsitePage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const canManage = hasClinicPermission(activeRoles, "website:manage");

  const [heroTitle, setHeroTitle] = React.useState("");
  const [heroSubtitle, setHeroSubtitle] = React.useState("");
  const [aboutText, setAboutText] = React.useState("");
  const [primaryColor, setPrimaryColor] = React.useState("#0F766E");
  const [fontFamily, setFontFamily] = React.useState("Inter");
  const [openingHours, setOpeningHours] = React.useState("");
  const [treatments, setTreatments] = React.useState<TreatmentRow[]>([]);
  const [newTrName, setNewTrName] = React.useState("");
  const [newTrDuration, setNewTrDuration] = React.useState("30");
  const [newTrInstant, setNewTrInstant] = React.useState(true);
  const [loading, setLoading] = React.useState(true);
  const [savedMsg, setSavedMsg] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const loadWebsite = React.useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/website`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to load website settings.");
        return;
      }
      const cfg = json.data.config;
      if (cfg) {
        setHeroTitle(cfg.hero_title ?? "");
        setHeroSubtitle(cfg.hero_subtitle ?? "");
        setAboutText(cfg.about_text ?? "");
        setPrimaryColor(cfg.primary_color ?? "#0F766E");
        setFontFamily(cfg.font_family ?? "Inter");
        setOpeningHours(cfg.opening_hours ?? "");
      }
      setTreatments(json.data.treatments ?? []);
    } catch {
      setError("Unable to load website settings.");
    } finally {
      setLoading(false);
    }
  }, [clinic.id, canManage]);

  React.useEffect(() => {
    void loadWebsite();
  }, [loadWebsite]);

  if (!canManage) {
    return (
      <Alert tone="danger" title="Access Denied">
        Only Clinic Owners and Clinic Managers can manage the clinic website and
        treatment catalogue.
      </Alert>
    );
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/website`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          heroTitle,
          heroSubtitle,
          aboutText,
          primaryColor,
          fontFamily,
          openingHours,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to save website settings.");
        return;
      }
      setSavedMsg(`Website settings published to ${clinic.slug}.coax.com.`);
    } catch {
      setError("Network error while saving website settings. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddTreatment(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/website`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newTrName,
          durationMinutes: Number(newTrDuration) || 30,
          isInstantBookable: newTrInstant,
          isActive: true,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to add treatment.");
        return;
      }
      setNewTrName("");
      setSavedMsg("Treatment added to clinic catalogue.");
      await loadWebsite();
    } catch {
      setError("Network error while adding treatment. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleInstant(t: TreatmentRow) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/website`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: t.id,
          name: t.name,
          description: t.description ?? undefined,
          durationMinutes: t.duration_minutes,
          isInstantBookable: !t.is_instant_bookable,
          displayPriceUsd: t.display_price_usd,
          isActive: t.is_active,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to update treatment.");
        return;
      }
      await loadWebsite();
    } catch {
      setError("Network error while updating treatment. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Website &amp; Treatment Catalogue
        </h1>
        <p className="text-sm text-slate-600">
          Customize your public clinic website and manage booking eligibility per
          treatment.
        </p>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {savedMsg && <Alert tone="success">{savedMsg}</Alert>}

      {loading ? (
        <p className="text-sm text-slate-500">Loading website settings…</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Public Website Content & Branding">
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <Input
                id="hero-title"
                label="Hero Headline"
                required
                value={heroTitle}
                onChange={(e) => setHeroTitle(e.target.value)}
              />
              <Input
                id="hero-subtitle"
                label="Hero Subtitle"
                value={heroSubtitle}
                onChange={(e) => setHeroSubtitle(e.target.value)}
              />
              <Textarea
                id="about-text"
                label="About Clinic"
                value={aboutText}
                onChange={(e) => setAboutText(e.target.value)}
              />
              <Input
                id="primary-color"
                label="Brand Theme Color"
                type="color"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
              />
              <Input
                id="font-family"
                label="Font Family"
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value)}
                placeholder="Inter, Plus Jakarta Sans, Georgia"
              />
              <Input
                id="opening-hours"
                label="Opening Hours"
                value={openingHours}
                onChange={(e) => setOpeningHours(e.target.value)}
                placeholder="Mon–Fri 8:30 AM – 5:30 PM"
              />
              <Button type="submit" disabled={busy}>
                {busy ? "Publishing…" : "Publish Website Changes"}
              </Button>
            </form>
          </Card>

          <div className="space-y-4">
            <Card title="Add Treatment / Service">
              <form onSubmit={handleAddTreatment} className="space-y-3">
                <Input
                  id="new-tr-name"
                  label="Treatment Name"
                  required
                  value={newTrName}
                  onChange={(e) => setNewTrName(e.target.value)}
                  placeholder="Routine Cleaning"
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    id="new-tr-duration"
                    label="Duration (minutes)"
                    type="number"
                    min={5}
                    max={480}
                    required
                    value={newTrDuration}
                    onChange={(e) => setNewTrDuration(e.target.value)}
                  />
                  <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={newTrInstant}
                      onChange={(e) => setNewTrInstant(e.target.checked)}
                    />
                    Instant bookable
                  </label>
                </div>
                <Button type="submit" size="sm" disabled={busy}>
                  Add Treatment
                </Button>
              </form>
            </Card>

            <Card title="Treatment Catalogue">
              {treatments.length === 0 ? (
                <EmptyState
                  title="No treatments yet"
                  description="Add treatments above so patients can book appointments."
                />
              ) : (
                <div className="divide-y divide-slate-200">
                  {treatments.map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {t.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {t.duration_minutes} min
                          {t.display_price_usd != null
                            ? ` · $${t.display_price_usd}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          label={t.is_instant_bookable ? "Instant" : "Approval"}
                          tone={t.is_instant_bookable ? "info" : "warning"}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => toggleInstant(t)}
                        >
                          Toggle Mode
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
