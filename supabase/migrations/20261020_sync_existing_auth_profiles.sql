-- RunWise: memperbaiki profil yang tidak muncul setelah login.
-- Jalankan melalui Supabase SQL Editor (role administrator), setelah backup.
-- TIDAK menghapus akun atau menimpa profil yang sudah ada.

BEGIN;

-- Hanya menambahkan profil untuk auth.users yang belum memiliki public.users.
INSERT INTO public.users (
  user_id, name, birth_date, gender, height_cm, weight_kg
)
SELECT
  au.id,
  COALESCE(NULLIF(au.raw_user_meta_data->>'name', ''),
           NULLIF(split_part(au.email, '@', 1), ''), 'RunWise User'),
  CASE
    WHEN (au.raw_user_meta_data->>'birth_date') ~ '^\d{4}-\d{2}-\d{2}$'
    THEN (au.raw_user_meta_data->>'birth_date')::date
    ELSE DATE '2000-01-01'
  END,
  COALESCE(NULLIF(au.raw_user_meta_data->>'gender', ''), 'Unknown'),
  CASE WHEN (au.raw_user_meta_data->>'height_cm') ~ '^\d+(\.\d+)?$'
    THEN (au.raw_user_meta_data->>'height_cm')::numeric
    ELSE 170 END,
  CASE WHEN (au.raw_user_meta_data->>'weight_kg') ~ '^\d+(\.\d+)?$'
    THEN (au.raw_user_meta_data->>'weight_kg')::numeric
    ELSE 60 END
FROM auth.users au
WHERE NOT EXISTS (
  SELECT 1 FROM public.users pu WHERE pu.user_id = au.id
)
ON CONFLICT (user_id) DO NOTHING;

-- Pastikan profil dapat dibaca oleh pemilik akun yang login.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own profile select" ON public.users;
CREATE POLICY "own profile select"
ON public.users FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = user_id);

COMMIT;

-- Pemeriksaan (jalankan sebagai admin):
-- SELECT count(*) FROM auth.users;
-- SELECT count(*) FROM public.users;
-- SELECT au.id, au.email FROM auth.users au
-- LEFT JOIN public.users pu ON pu.user_id=au.id WHERE pu.user_id IS NULL;
