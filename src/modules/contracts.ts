import { z } from "zod";
import type { ClinicRole } from "@/lib/auth/roles";

/**
 * Approved COAX V1 Subscription Plans & Fixed USD Pricing.
 */
export const SUBSCRIPTION_PLANS = [
  {
    id: "trial",
    label: "7-Day Free Trial",
    durationLabel: "7 days",
    maxClinics: 1,
    priceSummary: "$0 (No card required)",
  },
  {
    id: "monthly",
    label: "1-Month Subscription",
    durationLabel: "1 month",
    maxClinics: 5,
    priceSummary: "$59 (1) · $79 (2) · $99 (3) · $110 (4–5 clinics)",
  },
  {
    id: "six_month",
    label: "6-Month Subscription",
    durationLabel: "6 months (manual renewal)",
    maxClinics: 5,
    priceSummary: "$329 (1 clinic) · $399 (2–5 clinics)",
  },
] as const;

export const MAX_CLINICS_PER_ACCOUNT = 5;

export function getPlanPriceUsd(
  planType: "monthly" | "six_month",
  clinicLimit: number,
): number {
  if (planType === "monthly") {
    if (clinicLimit <= 1) return 59;
    if (clinicLimit === 2) return 79;
    if (clinicLimit === 3) return 99;
    return 110;
  }
  return clinicLimit <= 1 ? 329 : 399;
}

export interface ClinicSummary {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  status: "active" | "locked" | "suspended";
  phone: string;
  email: string;
  address: string;
}

export interface WebsiteConfig {
  heroTitle: string;
  heroSubtitle: string;
  aboutText: string;
  primaryColor: string;
  fontFamily: string;
  logoUrl: string;
  heroImageUrl: string;
  openingHours: Record<string, string>; // JSONB
  isPublished: boolean;
}

export interface TreatmentItem {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  isInstantBookable: boolean;
  displayPriceUsd?: number;
  isActive: boolean; // defaults to true in DB
}

export interface StaffMember {
  id: string;
  fullName: string;
  email: string;
  roles: ClinicRole[];
  displayTitle?: string;
  bio?: string;
  status: "active" | "inactive";
}

export interface StaffInviteCode {
  id: string;
  codePreview: string;
  boundRole: Exclude<ClinicRole, "owner">;
  invitedEmail?: string;
  expiresAt: string;
  status: "unused" | "used" | "revoked";
}

export interface PatientRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  address: string;
  emergencyContact: string;
  medicalConditions?: string;
  allergies?: string;
}

export type AppointmentStatus =
  | "requested"
  | "confirmed"
  | "checked_in"
  | "completed"
  | "cancelled"
  | "no_show"
  | "rescheduled";

export interface AppointmentRecord {
  id: string;
  patientId: string;
  patientName: string;
  treatmentId: string;
  treatmentName: string;
  dentistName?: string;
  bookingType: "instant" | "approval";
  dateLabel: string;
  timeLabel: string;
  status: AppointmentStatus;
  patientNotes?: string;
}

export interface ClinicalVisitRecord {
  id: string;
  patientId: string;
  visitDate: string;
  dentistName: string;
  treatmentsPerformed: string[];
  clinicalNotes: string;
}

export interface ScheduleLeaveRequest {
  id: string;
  dentistName: string;
  requestType: "leave" | "schedule_change";
  dateRange: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
}

export interface ActivityFeedItem {
  id: string;
  actor: string;
  summary: string;
  timestampLabel: string;
}

export interface PlatformClinicRow {
  id: string;
  clinicName: string;
  slug: string;
  ownerEmail: string;
  planLabel: string;
  status: "active" | "locked" | "suspended";
  verificationStatus?: "unverified" | "pending" | "verified" | "rejected";
  legalBusinessName?: string | null;
  registrationNumber?: string | null;
}

export const bookingRequestSchema = z.object({
  treatmentId: z.string().min(1, "Please select a treatment."),
  fullName: z.string().min(2, "Full name is required."),
  email: z.string().email("Valid email is required."),
  phone: z.string().min(6, "Phone number is required."),
  preferredDate: z.string().min(1, "Please select a date."),
  slotOrWindow: z.string().min(1, "Please select a time slot or window."),
  notes: z.string().max(500).optional(),
});
