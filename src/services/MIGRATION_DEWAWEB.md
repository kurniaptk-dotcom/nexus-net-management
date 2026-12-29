# Panduan Migrasi Backend ke Dewaweb (REST API)

Frontend sudah dipisahkan melalui lapisan abstraksi di `src/services/`. Saat backend baru di Dewaweb (PHP/Laravel/Node.js + MySQL/PostgreSQL) siap, Anda cukup mengganti environment variable tanpa membongkar halaman React.

## 1. Konfigurasi `.env`
```env
VITE_BACKEND_PROVIDER=rest
VITE_API_BASE_URL=https://api.domain-anda.com/api
```

## 2. Kontrak Endpoint REST API (`src/services/providers/restApiProvider.js`)
Semua request otomatis mengirim header `Authorization: Bearer <token>` dari `localStorage.getItem("xnet_api_token")`.

| Operasi | Method & Path | Body / Response |
|---|---|---|
| Ambil semua data tabel | `GET /api/:table` | Response: `Array<Row>` atau `{ "data": Array<Row> }` |
| Tambah 1 baris | `POST /api/:table` | Body: `Row`, Response: `Row` |
| Update 1 baris | `PATCH /api/:table/:id` | Body: `Partial<Row>`, Response: `Row` |
| Hapus 1 baris | `DELETE /api/:table/:id` | Response: `204 No Content` |
| Upsert massal | `POST /api/:table/upsert` | Body: `{ rows, onConflict }`, Response: `Array<Row>` |
| Upload foto bukti | `POST /api/storage/upload` | `multipart/form-data` (`file`, `path`, `bucket`), Response: `{ "url": "https://..." }` |

## 3. Nama Tabel (`:table`) yang Dipakai Frontend

**Tabel operasional utama (sudah aktif sync):**
- `pekerjaan`
- `leads`
- `gangguan`
- `daftar_gangguan`
- `tim`
- `odp_odc`
- `pengajuan_pemutusan`
- `pelanggan_radius`
- `profiles`

**Tabel konfigurasi & operasional tambahan (saat ini masih `localStorage`, wajib dibuatkan tabel di Dewaweb agar sinkron lintas perangkat):**
- `personil` (`xnet_personil` — profil & NIK teknisi individu)
- `master_komisi` (`xnet_master_komisi` — katalog tarif komisi pekerjaan)
- `incentive_config` (`xnet_incentive_config` — aturan bonus & payroll)
- `odc_list` (`xnet_odc_list` — daftar master ODC)
- `tech_duty_status` (`xnet_tech_duty_status` — status siaga teknisi)
- `app_settings` (`xnet_app_settings` — pengaturan global ISP, WA admin, jam Cut-Off)

## 4. Langkah Terakhir Saat Cutover
- Arahkan autentikasi di `src/contexts/AuthContext.jsx` ke endpoint login/me Dewaweb (simpan JWT ke `localStorage.setItem("xnet_api_token", token)`).
- Uji dengan `npm test` dan `npm run build` sebelum deploy.
