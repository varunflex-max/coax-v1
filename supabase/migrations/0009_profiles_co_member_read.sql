-- ============================================================================
-- COAX V1 — Migration 0009: Co-Member Profile Read (RLS availability fix)
-- ============================================================================
-- Migration 0003 restricted public.profiles SELECT to the caller's own row
-- (profiles_select_own). PostgREST applies the calling role's RLS to embedded
-- resources, so every user-scoped query that embeds a colleague's profile
-- (staff roster, dentist names on dashboard/appointments/schedules/patient
-- detail) returned NULL for everyone except the caller.
--
-- Fix: allow active members of a shared clinic to read each other's profile
-- rows. Scope is limited to shared ACTIVE clinic memberships, so tenant
-- isolation is preserved and no clinical/patient data is involved (profiles
-- contains identity fields only: full_name, email, phone, avatar).

CREATE POLICY profiles_clinic_member_read ON public.profiles
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM public.clinic_memberships own
      JOIN public.clinic_memberships other
        ON other.clinic_id = own.clinic_id
      WHERE own.user_id = auth.uid()
        AND own.status = 'active'
        AND other.user_id = profiles.id
        AND other.status = 'active'
    )
  );
