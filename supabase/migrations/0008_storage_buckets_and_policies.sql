-- ============================================================================
-- COAX V1 — Migration 0008: Supabase Storage Buckets & RLS Policies
-- ============================================================================
-- Creates storage buckets for clinic logos, hero images, and website assets
-- with clinic-scoped RLS policies for secure multi-tenant file uploads.

-- Enable required extension for storage operations
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Clinic Assets Bucket (logos, hero images, general website images)
-- Public read for published clinics, clinic-scoped write for owners/managers.
-- SVG is deliberately NOT allowed: script-bearing SVG served from a public
-- bucket is a stored-XSS vector when opened directly, and no app feature
-- requires it.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'clinic-assets',
  'clinic-assets',
  true,
  5242880, -- 5MB limit
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
) ON CONFLICT (id) DO NOTHING;

-- 2. Patient Documents Bucket (optional patient uploads for appointments)
-- Private, clinic-scoped access only
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'patient-documents',
  'patient-documents',
  false,
  10485760, -- 10MB limit
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
) ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- RLS Policies for clinic-assets bucket
-- ============================================================================

-- Policy: Allow public read access to clinic assets for active clinics
-- Files are organized as: clinic-assets/{clinic_id}/{filename}
CREATE POLICY "Public read clinic assets for active clinics"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'clinic-assets'
  AND EXISTS (
    SELECT 1 FROM public.clinics c
    WHERE c.id::text = (storage.foldername(name))[1]
      AND c.status = 'active'
      AND c.deleted_at IS NULL
  )
);

-- Policy: Allow owners/managers to upload clinic assets
CREATE POLICY "Owners/managers upload clinic assets"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'clinic-assets'
  AND EXISTS (
    SELECT 1 FROM public.clinic_memberships cm
    JOIN public.clinics c ON c.id = cm.clinic_id
    WHERE c.id::text = (storage.foldername(name))[1]
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.deleted_at IS NULL
      AND (cm.roles @> ARRAY['owner'::public.clinic_role] OR cm.roles @> ARRAY['manager'::public.clinic_role])
  )
);

-- Policy: Allow owners/managers to update clinic assets
CREATE POLICY "Owners/managers update clinic assets"
ON storage.objects FOR UPDATE
USING (
  bucket_id = 'clinic-assets'
  AND EXISTS (
    SELECT 1 FROM public.clinic_memberships cm
    JOIN public.clinics c ON c.id = cm.clinic_id
    WHERE c.id::text = (storage.foldername(name))[1]
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.deleted_at IS NULL
      AND (cm.roles @> ARRAY['owner'::public.clinic_role] OR cm.roles @> ARRAY['manager'::public.clinic_role])
  )
)
WITH CHECK (
  bucket_id = 'clinic-assets'
  AND EXISTS (
    SELECT 1 FROM public.clinic_memberships cm
    JOIN public.clinics c ON c.id = cm.clinic_id
    WHERE c.id::text = (storage.foldername(name))[1]
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.deleted_at IS NULL
      AND (cm.roles @> ARRAY['owner'::public.clinic_role] OR cm.roles @> ARRAY['manager'::public.clinic_role])
  )
);

-- Policy: Allow owners/managers to delete clinic assets
CREATE POLICY "Owners/managers delete clinic assets"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'clinic-assets'
  AND EXISTS (
    SELECT 1 FROM public.clinic_memberships cm
    JOIN public.clinics c ON c.id = cm.clinic_id
    WHERE c.id::text = (storage.foldername(name))[1]
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.deleted_at IS NULL
      AND (cm.roles @> ARRAY['owner'::public.clinic_role] OR cm.roles @> ARRAY['manager'::public.clinic_role])
  )
);

-- ============================================================================
-- RLS Policies for patient-documents bucket
-- ============================================================================

-- Idempotent repair: drop the prior, unsafe policy definitions before
-- recreating them, so re-running this migration on an already-migrated
-- database also replaces the broken precedence.
DROP POLICY IF EXISTS "Clinic staff read patient documents" ON storage.objects;
DROP POLICY IF EXISTS "Clinic staff upload patient documents" ON storage.objects;
DROP POLICY IF EXISTS "Clinic staff delete patient documents" ON storage.objects;

-- Policy: Allow clinic staff to read patient documents
-- NOTE: role checks MUST stay inside the EXISTS clause. SQL binds AND more
-- tightly than OR, so an `EXISTS(...) AND a OR b OR c` form degrades into
-- `(EXISTS AND a) OR b OR c` and grants cross-tenant access to any user who
-- holds one of the roles in ANY clinic.
CREATE POLICY "Clinic staff read patient documents"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'patient-documents'
  AND EXISTS (
    SELECT 1 FROM public.clinic_memberships cm
    JOIN public.clinics c ON c.id = cm.clinic_id
    WHERE c.id::text = (storage.foldername(name))[1]
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.deleted_at IS NULL
      AND cm.roles && ARRAY[
        'owner','manager','receptionist','dentist','assistant','nurse','hygienist'
      ]::public.clinic_role[]
  )
);

-- Policy: Allow patients to upload their own documents (for appointment attachments)
-- Files organized as: patient-documents/{clinic_id}/{patient_id}/{filename}
CREATE POLICY "Patients upload own documents"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'patient-documents'
  AND EXISTS (
    SELECT 1 FROM public.patients p
    JOIN public.clinics c ON c.id = p.clinic_id
    WHERE c.id::text = (storage.foldername(name))[1]
      AND p.id::text = (storage.foldername(name))[2]
      AND p.portal_user_id = auth.uid()
      AND c.deleted_at IS NULL
      AND p.deleted_at IS NULL
  )
);

-- Policy: Allow clinic staff (with patients:write in app RBAC) to upload
-- patient documents. Role checks stay inside EXISTS (see note above).
CREATE POLICY "Clinic staff upload patient documents"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'patient-documents'
  AND EXISTS (
    SELECT 1 FROM public.clinic_memberships cm
    JOIN public.clinics c ON c.id = cm.clinic_id
    WHERE c.id::text = (storage.foldername(name))[1]
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.deleted_at IS NULL
      AND cm.roles && ARRAY['owner','manager','receptionist','dentist']::public.clinic_role[]
  )
);

-- Policy: Allow clinic staff to delete patient documents.
-- Role checks stay inside EXISTS (see note above).
CREATE POLICY "Clinic staff delete patient documents"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'patient-documents'
  AND EXISTS (
    SELECT 1 FROM public.clinic_memberships cm
    JOIN public.clinics c ON c.id = cm.clinic_id
    WHERE c.id::text = (storage.foldername(name))[1]
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.deleted_at IS NULL
      AND cm.roles && ARRAY['owner','manager','receptionist']::public.clinic_role[]
  )
);

-- ============================================================================
-- Helper function for folder path extraction (used in policies)
-- ============================================================================
-- storage.foldername(name) returns the path segments as text[]
-- [1] = clinic_id, [2] = patient_id (for patient-documents)