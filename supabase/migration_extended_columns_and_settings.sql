-- ==============================================================================
-- MIGRATION: EXTENDED OPERATIONAL COLUMNS & CONFIG TABLES (XNET WIFI MANAGER)
-- Jalankan di Supabase Dashboard -> SQL Editor (aman dijalankan berulang / idempotent)
-- ==============================================================================

-- 1. Kolom tambahan pada tabel 'pekerjaan' (Relokasi, Pemutusan, Janji Jam, Timeline)
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS paket text;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS janji_jam text;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS alasan_pemutusan text;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS perangkat_ditarik jsonb;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS kategori_gangguan text;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS jenis_gangguan_odp text;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS odc text;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS user_terdampak integer DEFAULT 0;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS alamat_baru text;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS odp_baru text;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS port_baru text;
ALTER TABLE public.pekerjaan ADD COLUMN IF NOT EXISTS timeline jsonb;

-- Pastikan constraint jenis pekerjaan mencakup 'RELOKASI'
DO $$
BEGIN
  ALTER TABLE public.pekerjaan DROP CONSTRAINT IF EXISTS pekerjaan_jenis_check;
  ALTER TABLE public.pekerjaan ADD CONSTRAINT pekerjaan_jenis_check
    CHECK (jenis IN ('PEMASANGAN', 'PERBAIKAN', 'PEMUTUSAN', 'RELOKASI', 'PERBAIKAN KHUSUS (ODP/ODC)'));
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;

-- 2. Kolom tambahan pada tabel 'leads'
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS paket text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS shareloc text;

-- 3. Kolom tambahan pada tabel 'tim'
ALTER TABLE public.tim ADD COLUMN IF NOT EXISTS telepon text;
ALTER TABLE public.tim ADD COLUMN IF NOT EXISTS area text;
ALTER TABLE public.tim ADD COLUMN IF NOT EXISTS anggota jsonb;

-- 4. Buat 6 tabel konfigurasi & operasional tambahan (agar sinkron lintas perangkat)
CREATE TABLE IF NOT EXISTS public.personil (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nik text,
  nama text NOT NULL,
  panggilan text,
  peran text,
  telepon text,
  tim_nama text,
  status text DEFAULT 'AKTIF',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.master_komisi (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kode text UNIQUE,
  nama text NOT NULL,
  kategori text,
  tarif numeric DEFAULT 0,
  satuan text,
  aktif boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.incentive_config (
  id text PRIMARY KEY DEFAULT 'default',
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.odc_list (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama text UNIQUE NOT NULL,
  lokasi text,
  kapasitas integer DEFAULT 144,
  keterangan text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tech_duty_status (
  personil_key text PRIMARY KEY,
  status text NOT NULL DEFAULT 'READY',
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.app_settings (
  id text PRIMARY KEY DEFAULT 'default',
  company_name text DEFAULT 'Nexus Net',
  admin_whatsapp text DEFAULT '',
  cutoff_hour integer DEFAULT 21,
  cutoff_minute integer DEFAULT 0,
  monthly_target_tasks integer DEFAULT 25,
  spk_prefix text DEFAULT 'SPK',
  google_earth_doc_id text,
  updated_at timestamptz DEFAULT now()
);

-- 5. Aktifkan RLS (Authenticated Only) & Realtime pada 6 tabel baru
DO $$
DECLARE
  tbl text;
  new_tables text[] := ARRAY[
    'personil',
    'master_komisi',
    'incentive_config',
    'odc_list',
    'tech_duty_status',
    'app_settings'
  ];
BEGIN
  FOREACH tbl IN ARRAY new_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', 'Authenticated users can access ' || tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true);',
      'Authenticated users can access ' || tbl,
      tbl
    );
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL;', tbl);
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END $$;
