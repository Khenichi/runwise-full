-- RunWise manual RPE migration. Run in Supabase SQL Editor after backup.
-- Compatible with existing schema; NO DROP TABLE / DELETE data.
BEGIN;
ALTER TABLE public.running_activity
  ADD COLUMN IF NOT EXISTS age_years numeric;
ALTER TABLE public.running_activity
  ADD COLUMN IF NOT EXISTS rpe smallint;
-- Allow prior rows from no-RPE version to remain null, but new UI supplies RPE 1–10.
ALTER TABLE public.running_activity ALTER COLUMN rpe DROP NOT NULL;
ALTER TABLE public.recommendation
  ADD COLUMN IF NOT EXISTS training_goal text,
  ADD COLUMN IF NOT EXISTS model_version text,
  ADD COLUMN IF NOT EXISTS model_features jsonb,
  ADD COLUMN IF NOT EXISTS training_plan jsonb,
  ADD COLUMN IF NOT EXISTS recommendation_reason text;
COMMIT;
-- Keep historic bpm_std/hr_samples if they already exist; they are not used by the 9-feature version.
-- Existing RPE values are preserved. Review RLS and backing-up production data.
