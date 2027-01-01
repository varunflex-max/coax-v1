-- ============================================================================
-- COAX V1 — Migration 0019: Harden patient-documents Storage RLS Policies
-- ============================================================================
-- Replaces the three clinic-staff storage policies on storage.objects for the
-- private `patient-documents` bucket (originally created in 0008).
--
-- Verified defects in 0008:
--   1. SELECT allowed `receptionist`, who lacks `clinical_notes:read` in
--      src/lib/auth/roles.ts, to read clinical patient documents.
--   2. INSERT allowed `receptionist` to upload clinical documents.
--   3. DELETE allowed `receptionist` but omitted `dentist`, who owns/creates
--      clinical documents.
--   4. None of the policies checked `clinics.status`, so locked/suspended
--      clinics still granted ordinary staff direct PostgREST/Storage access
--      instead of restricting access to the clinic's own owner (0001/0017
--      subscription-lock semantics).
--
-- Fix: delegate authorization to public.auth_has_clinic_role(), which
-- enforces active membership, `c.deleted_at IS NULL`, role overlap, and
-- `(c.status = 'active' OR c.owner_user_id = auth.uid())` (migration 0017).
-- The clinic id comes from the first folder segment of the object path, and
-- the UUID cast is guarded with a CASE so malformed paths evaluate to false
-- instead of raising a cast error inside the policy.
--
-- Role alignment (mirrors src/lib/auth/roles.ts):
--   - read:   owner, manager, dentist, assistant, nurse, hygienist
--             (all roles with clinical_notes:read — receptionist excluded)
--   - upload: owner, manager, dentist, assistant, nurse, hygienist
--             (receptionist excluded: no clinical document access)
--   - delete: owner, manager, dentist
--
-- The "Patients upload own documents" INSERT policy from 0008 is untouched.
-- Other buckets/policies are untouched. Safe to run idempotently on 0001-0018.

DROP POLICY IF EXISTS "Clinic staff read patient documents" ON storage.objects;
DROP POLICY IF EXISTS "Clinic staff upload patient documents" ON storage.objects;
DROP POLICY IF EXISTS "Clinic staff delete patient documents" ON storage.objects;

-- Policy: Clinical clinic staff may read patient documents.
-- Receptionists lack clinical_notes:read and are intentionally excluded.
-- Locked/suspended clinics deny ordinary staff; only the clinic owner keeps
-- access through auth_has_clinic_role's owner exception.
CREATE POLICY "Clinic staff read patient documents"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'patient-documents'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.auth_has_clinic_role(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner','manager','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
    ELSE false
  END
);

-- Policy: Clinical clinic staff may upload patient documents.
-- Receptionist removed for consistency with clinical document access.
-- Active membership + active-clinic/owner exception are enforced by the helper.
CREATE POLICY "Clinic staff upload patient documents"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'patient-documents'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.auth_has_clinic_role(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner','manager','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
    ELSE false
  END
);

-- Policy: Owner, manager, and dentist may delete patient documents.
-- Receptionist removed (cannot delete clinical files); dentist added so
-- clinicians can delete documents they created.
CREATE POLICY "Clinic staff delete patient documents"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'patient-documents'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.auth_has_clinic_role(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner','manager','dentist']::public.clinic_role[]
    )
    ELSE false
  END
);
