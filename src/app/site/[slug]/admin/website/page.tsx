"use client";

import * as React from "react";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, Skeleton, StatusBadge } from "@/components/ui/Primitives";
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

function openingHoursToString(hours: Record<string, string>): string {
  return Object.entries(hours)
    .map(([day, time]) => `${day}: ${time}`)
    .join(" · ");
}

function parseOpeningHoursString(str: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!str.trim()) return result;
  for (const rawPart of str.split("·")) {
    const part = rawPart.trim();
    if (!part) continue;
    // Only split on a colon followed by whitespace (e.g. "Mon–Fri: 8:30 AM – 5:30 PM"),
    // not colons inside clock times ("Mon–Fri 8:30 AM – 5:30 PM").
    const sepIdx = part.search(/:\s+/);
    if (sepIdx > 0) {
      const day = part.slice(0, sepIdx).trim();
      const time = part.slice(sepIdx + 1).trim();
      if (day && time) result[day] = time;
    } else {
      result.Hours = part;
    }
  }
  return result;
}

export default function AdminWebsitePage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const canManage = hasClinicPermission(activeRoles, "website:manage");

  const [heroTitle, setHeroTitle] = React.useState("");
  const [heroSubtitle, setHeroSubtitle] = React.useState("");
  const [aboutText, setAboutText] = React.useState("");
  const [primaryColor, setPrimaryColor] = React.useState("#0F766E");
  const [fontFamily, setFontFamily] = React.useState("Manrope");
  const [openingHoursDisplay, setOpeningHoursDisplay] = React.useState("");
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
        setFontFamily(cfg.font_family ?? "Manrope");
        const oh = cfg.opening_hours;
        if (typeof oh === "object" && oh !== null && !Array.isArray(oh)) {
          setOpeningHoursDisplay(openingHoursToString(oh as Record<string, string>));
        } else {
          setOpeningHoursDisplay("");
        }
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
          openingHours: parseOpeningHoursString(openingHoursDisplay),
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-balance text-xl font-semibold tracking-[-0.02em] text-coax-text sm:text-2xl">
            Website &amp; treatments
          </h1>
          <p className="mt-0.5 text-sm text-coax-muted">
            What patients see at {clinic.slug}, and which treatments book
            instantly versus waiting for your approval.
          </p>
        </div>
        <a
          href={`/site/${clinic.slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center rounded-md border border-coax-border-input px-3 text-xs font-medium text-coax-text hover:bg-coax-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:min-h-9"
        >
          View public site
        </a>
      </div>

      {error && (
        <Alert tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void loadWebsite()}>
              Retry
            </Button>
          </div>
        </Alert>
      )}
      {savedMsg && <Alert tone="success">{savedMsg}</Alert>}

      {loading ? (
        <div role="status" aria-live="polite" className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-96 w-full rounded-2xl" />
          <div className="space-y-4">
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-48 w-full rounded-2xl" />
          </div>
          <span className="sr-only">Loading website settings…</span>
        </div>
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
                value={openingHoursDisplay}
                onChange={(e) => setOpeningHoursDisplay(e.target.value)}
                placeholder="Mon–Fri 8:30 AM – 5:30 PM"
              />
              <Button type="submit" loading={busy}>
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
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  <label
                    htmlFor="new-tr-instant"
                    className="flex min-h-11 items-center gap-2 self-end rounded-md border border-coax-border-input px-3 text-sm text-coax-muted sm:min-h-10"
                  >
                    <input
                      id="new-tr-instant"
                      type="checkbox"
                      className="h-4 w-4 rounded border-coax-border-input text-coax-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary"
                      checked={newTrInstant}
                      onChange={(e) => setNewTrInstant(e.target.checked)}
                    />
                    Instant bookable
                  </label>
                </div>
                <Button type="submit" size="sm" loading={busy}>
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
                <div className="divide-y divide-coax-border">
                  {treatments.map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold text-coax-text">
                          {t.name}
                        </p>
                        <p className="text-xs text-coax-subtle">
                          {t.duration_minutes} min
                          {t.display_price_usd != null
                            ? ` · $${t.display_price_usd}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          label={t.is_instant_bookable ? "Instant" : "Approval"}
                          tone={t.is_instant_bookable ? "info" : "warning"}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void toggleInstant(t)}
                        >
                          {t.is_instant_bookable
                            ? "Require approval"
                            : "Make instant"}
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