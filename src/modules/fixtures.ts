import type {
  ActivityFeedItem,
  AppointmentRecord,
  ClinicSummary,
  ClinicalVisitRecord,
  PatientRecord,
  PlatformClinicRow,
  ScheduleLeaveRequest,
  StaffInviteCode,
  StaffMember,
  TreatmentItem,
  WebsiteConfig,
} from "./contracts";

/**
 * Isolated Stage 6 UI preview fixtures (synthetic demo data only).
 * Replaced by Stage 7/8 Server Actions & Supabase queries.
 */
export const DEMO_CLINICS: ClinicSummary[] = [
  {
    id: "clinic-brightsmile",
    slug: "brightsmile",
    name: "Bright Smile Dental Clinic",
    timezone: "America/New_York",
    status: "active",
    phone: "+1 (555) 234-5678",
    email: "care@brightsmile.coax.com",
    address: "120 Market Street, Suite 4B, Austin, TX",
  },
  {
    id: "clinic-citydental",
    slug: "citydental",
    name: "City Dental Care",
    timezone: "America/New_York",
    status: "active",
    phone: "+1 (555) 876-5432",
    email: "hello@citydental.coax.com",
    address: "450 Oak Avenue, Dallas, TX",
  },
];

export const DEMO_WEBSITE_CONFIG: WebsiteConfig = {
  heroTitle: "Gentle, modern dental care for your whole family.",
  heroSubtitle:
    "Preventive checkups, restorative dentistry, and transparent scheduling online.",
  aboutText:
    "Bright Smile Dental Clinic combines evidence-based dentistry with calm, unhurried appointments so every patient feels informed and comfortable.",
  primaryColor: "#0f766e",
  fontFamily: "Inter",
  openingHours: "Mon–Fri 08:30–17:30 · Sat 09:00–13:00",
};

export const DEMO_TREATMENTS: TreatmentItem[] = [
  {
    id: "tr-cleaning",
    name: "Routine Dental Cleaning & Exam",
    description:
      "Comprehensive oral examination, gentle plaque removal, and preventive hygiene check.",
    durationMinutes: 30,
    isInstantBookable: true,
    displayPriceUsd: 95,
    isActive: true,
  },
  {
    id: "tr-filling",
    name: "Composite Tooth Filling",
    description:
      "Tooth-colored restorative filling for cavities with local comfort care.",
    durationMinutes: 45,
    isInstantBookable: true,
    displayPriceUsd: 180,
    isActive: true,
  },
  {
    id: "tr-root-canal",
    name: "Root Canal Consultation",
    description:
      "Diagnostic evaluation for tooth pain or endodontic treatment planning.",
    durationMinutes: 45,
    isInstantBookable: false,
    displayPriceUsd: 120,
    isActive: true,
  },
];

export const DEMO_STAFF: StaffMember[] = [
  {
    id: "st-1",
    fullName: "Dr. Sarah Patel",
    email: "sarah@brightsmile.coax.com",
    roles: ["owner", "dentist"],
    displayTitle: "Lead Dentist & Clinic Owner",
    bio: "12 years of experience in preventive and restorative family dentistry.",
    status: "active",
  },
  {
    id: "st-2",
    fullName: "Dr. James Kim",
    email: "james@brightsmile.coax.com",
    roles: ["dentist"],
    displayTitle: "Associate Dentist",
    bio: "Focuses on gentle endodontics and patient-centered restorative care.",
    status: "active",
  },
  {
    id: "st-3",
    fullName: "Elena Brooks",
    email: "elena@brightsmile.coax.com",
    roles: ["receptionist"],
    displayTitle: "Front Desk Coordinator",
    status: "active",
  },
  {
    id: "st-4",
    fullName: "Maria Silva",
    email: "maria@brightsmile.coax.com",
    roles: ["hygienist"],
    displayTitle: "Registered Dental Hygienist",
    status: "active",
  },
];

export const DEMO_INVITE_CODES: StaffInviteCode[] = [
  {
    id: "code-1",
    codePreview: "COAX-DENT-84F2",
    boundRole: "dentist",
    invitedEmail: "new.dentist@example.com",
    expiresAt: "2026-12-09",
    status: "unused",
  },
  {
    id: "code-2",
    codePreview: "COAX-ASST-19K7",
    boundRole: "assistant",
    expiresAt: "2026-12-08",
    status: "unused",
  },
];

export const DEMO_PATIENTS: PatientRecord[] = [
  {
    id: "pat-1",
    fullName: "John Doe",
    email: "john.doe@example.com",
    phone: "+1 (555) 014-8821",
    dateOfBirth: "1988-04-12",
    address: "742 Evergreen Terrace, Austin, TX",
    emergencyContact: "Jane Doe · +1 (555) 014-8822",
    medicalConditions: "Mild Hypertension",
    allergies: "Penicillin, Latex",
  },
  {
    id: "pat-2",
    fullName: "Priya Nair",
    email: "priya.nair@example.com",
    phone: "+1 (555) 019-3340",
    dateOfBirth: "1994-09-23",
    address: "88 Congress Ave, Austin, TX",
    emergencyContact: "Arun Nair · +1 (555) 019-3341",
    medicalConditions: "None reported",
    allergies: "",
  },
];

export const DEMO_APPOINTMENTS: AppointmentRecord[] = [
  {
    id: "appt-1",
    patientId: "pat-1",
    patientName: "John Doe",
    treatmentId: "tr-cleaning",
    treatmentName: "Routine Dental Cleaning & Exam",
    dentistName: "Dr. Sarah Patel",
    bookingType: "instant",
    dateLabel: "2026-12-03",
    timeLabel: "09:00 AM",
    status: "checked_in",
  },
  {
    id: "appt-2",
    patientId: "pat-2",
    patientName: "Priya Nair",
    treatmentId: "tr-root-canal",
    treatmentName: "Root Canal Consultation",
    bookingType: "approval",
    dateLabel: "2026-12-03",
    timeLabel: "Morning (Preferred)",
    status: "requested",
    patientNotes: "Sensitivity on upper right molar.",
  },
  {
    id: "appt-3",
    patientId: "pat-1",
    patientName: "John Doe",
    treatmentId: "tr-filling",
    treatmentName: "Composite Tooth Filling",
    dentistName: "Dr. James Kim",
    bookingType: "instant",
    dateLabel: "2026-12-05",
    timeLabel: "02:30 PM",
    status: "confirmed",
  },
];

export const DEMO_CLINICAL_VISITS: ClinicalVisitRecord[] = [
  {
    id: "vis-1",
    patientId: "pat-1",
    visitDate: "2026-10-14",
    dentistName: "Dr. Sarah Patel",
    treatmentsPerformed: ["Routine Dental Cleaning & Exam"],
    clinicalNotes:
      "Routine prophylaxis completed. Mild gingival inflammation on lower molars; reinforced flossing technique.",
  },
];

export const DEMO_LEAVE_REQUESTS: ScheduleLeaveRequest[] = [
  {
    id: "req-1",
    dentistName: "Dr. James Kim",
    requestType: "leave",
    dateRange: "2026-12-18 to 2026-12-19",
    reason: "Continuing dental education conference",
    status: "pending",
  },
];

export const DEMO_ACTIVITY_FEED: ActivityFeedItem[] = [
  {
    id: "act-1",
    actor: "Elena Brooks (Receptionist)",
    summary: "Checked in John Doe for 09:00 AM Routine Cleaning",
    timestampLabel: "10 mins ago",
  },
  {
    id: "act-2",
    actor: "Dr. Sarah Patel (Owner)",
    summary: "Generated single-use registration code for Dentist role",
    timestampLabel: "1 hour ago",
  },
  {
    id: "act-3",
    actor: "Patient Request",
    summary: "Priya Nair submitted Root Canal Consultation request",
    timestampLabel: "2 hours ago",
  },
];

export const DEMO_PLATFORM_CLINICS: PlatformClinicRow[] = [
  {
    id: "clinic-brightsmile",
    clinicName: "Bright Smile Dental Clinic",
    slug: "brightsmile",
    ownerEmail: "sarah@brightsmile.coax.com",
    planLabel: "1-Month ($79 · 2 clinics)",
    status: "active",
  },
  {
    id: "clinic-citydental",
    clinicName: "City Dental Care",
    slug: "citydental",
    ownerEmail: "sarah@brightsmile.coax.com",
    planLabel: "1-Month ($79 · 2 clinics)",
    status: "active",
  },
  {
    id: "clinic-oakwood",
    clinicName: "Oakwood Family Dental",
    slug: "oakwood",
    ownerEmail: "owner@oakwood.example.com",
    planLabel: "7-Day Trial ($0)",
    status: "locked",
  },
];

export const DEMO_AVAILABLE_SLOTS = [
  "09:00 AM",
  "09:30 AM",
  "10:30 AM",
  "01:30 PM",
  "03:00 PM",
  "04:15 PM",
];
