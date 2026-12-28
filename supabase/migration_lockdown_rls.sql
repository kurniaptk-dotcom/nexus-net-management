-- ============================================================================
-- Migration: Production RLS Lockdown (Revoke anonymous access)
-- Jalankan di Supabase SQL Editor untuk menutup akses baca/tulis publik (anon)
-- pada seluruh tabel operasional dan profiles.
-- ============================================================================

DO $$
DECLARE
  tbl text;
  pol record;
  tables text[] := ARRAY[
    'tim',
    'pekerjaan',
    'leads',
    'gangguan',
    'odp_odc',
    'pengajuan_pemutusan',
    'daftar_gangguan',
    'pelanggan_radius'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

    -- Hapus semua policy lama yang mengizinkan role anon
    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, tbl);
    END LOOP;

    -- Buat policy baru khusus pengguna yang sudah terautentikasi (authenticated)
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true);',
      'Authenticated users can access ' || tbl,
      tbl
    );
  END LOOP;
END $$;

-- Pastikan tabel profiles juga hanya bisa diakses oleh pengguna terautentikasi
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public profiles are viewable by everyone." ON public.profiles;
DROP POLICY IF EXISTS "Anon can read profiles" ON public.profiles;
DROP POLICY IF EXISTS "Authenticated users can view profiles" ON public.profiles;
CREATE POLICY "Authenticated users can view profiles"
  ON public.profiles FOR SELECT TO authenticated USING (true);
