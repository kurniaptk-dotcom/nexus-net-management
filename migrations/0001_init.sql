-- ==============================================================================
-- Cloudflare D1 Schema: Nexus Net Management (XNET WiFi Manager)
-- ==============================================================================

-- 1. Users & Profiles (JWT Auth + RBAC)
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user',
  tim TEXT DEFAULT '',
  allowed_menus TEXT, -- JSON array
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- 2. Tim Teknisi
CREATE TABLE IF NOT EXISTS tim (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL,
  telepon TEXT,
  area TEXT,
  anggota TEXT, -- JSON
  created_at TEXT DEFAULT (datetime('now'))
);

-- 3. Pekerjaan Lapangan (5 jenis SPK)
CREATE TABLE IF NOT EXISTS pekerjaan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tim TEXT,
  jenis TEXT,
  alamat TEXT,
  pelanggan TEXT,
  odp TEXT,
  status TEXT DEFAULT 'WAITING LIST',
  tanggal TEXT,
  keterangan TEXT,
  spk_no TEXT,
  prioritas TEXT,
  sesi TEXT,
  telepon TEXT,
  port TEXT,
  shareloc TEXT,
  redaman TEXT,
  sn_modem TEXT,
  evidence TEXT, -- JSON
  komisi_items TEXT, -- JSON
  komisi_total REAL DEFAULT 0,
  waktu_selesai TEXT,
  revisi_catatan TEXT,
  waktu_lapor TEXT,
  cutoff_status TEXT,
  cutoff_label TEXT,
  foto_bukti_utama TEXT,
  teknisi_list TEXT, -- JSON
  is_started INTEGER DEFAULT 0,
  waktu_mulai TEXT,
  paket TEXT,
  janji_jam TEXT,
  alasan_pemutusan TEXT,
  perangkat_ditarik TEXT, -- JSON
  kategori_gangguan TEXT,
  jenis_gangguan_odp TEXT,
  odc TEXT,
  user_terdampak INTEGER DEFAULT 0,
  alamat_baru TEXT,
  odp_baru TEXT,
  port_baru TEXT,
  timeline TEXT, -- JSON
  created_at TEXT DEFAULT (datetime('now'))
);

-- 4. Calon Pelanggan (Leads)
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL,
  sumber TEXT,
  status TEXT DEFAULT 'BARU',
  tanggal TEXT,
  telepon TEXT,
  alamat TEXT,
  paket TEXT,
  shareloc TEXT,
  odp_terdekat TEXT,
  jarak_odp INTEGER,
  lat REAL,
  lng REAL,
  redaman TEXT,
  biaya_kabel REAL,
  keterangan_survey TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 5. Gangguan Umum
CREATE TABLE IF NOT EXISTS gangguan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal TEXT,
  kategori TEXT,
  pelanggan TEXT,
  alamat TEXT,
  status TEXT,
  keterangan TEXT,
  user_terdampak INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 6. Daftar Gangguan (Follow-Up)
CREATE TABLE IF NOT EXISTS daftar_gangguan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT,
  keterangan TEXT,
  kontak TEXT,
  tanggal_mulai TEXT,
  follow_up TEXT,
  hasil_fu TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 7. ODP / ODC
CREATE TABLE IF NOT EXISTS odp_odc (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  odc TEXT,
  nama TEXT,
  keterangan TEXT,
  status TEXT,
  port_kapasitas INTEGER DEFAULT 8,
  port_terpakai INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 8. Pengajuan Pemutusan
CREATE TABLE IF NOT EXISTS pengajuan_pemutusan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT,
  kontak TEXT,
  alasan TEXT,
  tanggal TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 9. Pelanggan Radius
CREATE TABLE IF NOT EXISTS pelanggan_radius (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  id_pelanggan TEXT,
  nama TEXT NOT NULL,
  telepon TEXT,
  alamat TEXT,
  odp TEXT,
  paket TEXT,
  status TEXT DEFAULT 'AKTIF',
  ip_address TEXT,
  tgl_daftar TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 10. Personil Teknisi Individu
CREATE TABLE IF NOT EXISTS personil (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nik TEXT,
  nama TEXT NOT NULL,
  panggilan TEXT,
  peran TEXT,
  telepon TEXT,
  tim_nama TEXT,
  status TEXT DEFAULT 'AKTIF',
  created_at TEXT DEFAULT (datetime('now'))
);

-- 11. Master ODC
CREATE TABLE IF NOT EXISTS odc_list (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT UNIQUE NOT NULL,
  lokasi TEXT,
  kapasitas INTEGER DEFAULT 144,
  keterangan TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 12. Pengaturan Global Aplikasi
CREATE TABLE IF NOT EXISTS app_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  company_name TEXT DEFAULT 'Nexus Net',
  admin_whatsapp TEXT DEFAULT '',
  cutoff_hour INTEGER DEFAULT 21,
  cutoff_minute INTEGER DEFAULT 0,
  monthly_target_tasks INTEGER DEFAULT 25,
  spk_prefix TEXT DEFAULT 'SPK',
  google_earth_doc_id TEXT DEFAULT '1jjol-j_FNp2XN5HD9YS9x2QPbfY9-PHf',
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Indexes for fast queries
CREATE INDEX IF NOT EXISTS idx_pekerjaan_status ON pekerjaan(status);
CREATE INDEX IF NOT EXISTS idx_pekerjaan_tim ON pekerjaan(tim);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
CREATE INDEX IF NOT EXISTS idx_pelanggan_status ON pelanggan_radius(status);
CREATE INDEX IF NOT EXISTS idx_odp_odc ON odp_odc(odc);
