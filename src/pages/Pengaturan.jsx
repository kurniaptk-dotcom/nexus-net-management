import { useState, useEffect } from "react";
import {
  Settings,
  Save,
  RotateCcw,
  Server,
  Clock,
  Building2,
  ShieldAlert,
  CheckCircle2,
  Trash2,
  KeyRound,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import {
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  syncAppSettingsFromCloud,
  saveAppSettingsToCloud,
} from "../lib/appSettings";
import { getBackendProvider } from "../services/index.js";
import { API_BASE_URL } from "../services/config.js";
import ConfirmModal from "../components/ConfirmModal";
import { showToast } from "../lib/toast";

const CACHE_KEYS_TO_CLEAR = [
  "xnet_pekerjaan",
  "xnet_leads",
  "xnet_gangguan",
  "xnet_daftar_gangguan_v2",
  "xnet_pengajuan_pemutusan",
  "xnet_pelanggan_radius",
  "xnet_fu_pelanggan",
  "xnet_redaman_tinggi",
  "xnet_tim",
  "xnet_personil",
  "xnet_odpodc",
  "xnet_odc_list",
  "xnet_master_komisi",
  "xnet_incentive_config",
  "xnet_tech_duty_status",
];

export default function Pengaturan() {
  const { changePassword } = useAuth();
  const [form, setForm] = useState(loadAppSettings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmResetCache, setConfirmResetCache] = useState(false);
  const [pwdForm, setPwdForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [savingPwd, setSavingPwd] = useState(false);

  const backendProvider = getBackendProvider();

  useEffect(() => {
    let active = true;
    syncAppSettingsFromCloud().then((remote) => {
      if (active && remote) setForm(remote);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    const cleaned = {
      ...form,
      cutoffHour: Math.min(23, Math.max(0, Number(form.cutoffHour) || 21)),
      cutoffMinute: Math.min(59, Math.max(0, Number(form.cutoffMinute) || 0)),
      monthlyTargetTasks: Math.max(1, Number(form.monthlyTargetTasks) || 25),
      companyName: (form.companyName || "Nexus Net").trim(),
      spkPrefix: (form.spkPrefix || "SPK").trim().toUpperCase(),
    };
    const { settings: saved, syncedCloud } = await saveAppSettingsToCloud(cleaned);
    setForm(saved);
    setSavedNotice(true);
    showToast(
      syncedCloud
        ? "Pengaturan sistem tersimpan & tersinkron ke cloud."
        : "Pengaturan sistem tersimpan di perangkat ini.",
      "success"
    );
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const handleResetDefaults = async () => {
    const { settings: reset } = await saveAppSettingsToCloud(DEFAULT_APP_SETTINGS);
    setForm(reset);
    showToast("Pengaturan dikembalikan ke standar awal.", "info");
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!pwdForm.currentPassword || !pwdForm.newPassword) {
      showToast("Password lama dan baru wajib diisi.", "warning");
      return;
    }
    if (pwdForm.newPassword.length < 6) {
      showToast("Password baru minimal 6 karakter.", "warning");
      return;
    }
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      showToast("Konfirmasi password baru tidak cocok.", "error");
      return;
    }
    setSavingPwd(true);
    try {
      await changePassword(pwdForm.currentPassword, pwdForm.newPassword);
      setPwdForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      showToast("Password akun Anda berhasil diperbarui!", "success");
    } catch (err) {
      showToast(err?.message || "Gagal mengganti password.", "error");
    } finally {
      setSavingPwd(false);
    }
  };

  const executeResetCache = () => {
    try {
      CACHE_KEYS_TO_CLEAR.forEach((k) => localStorage.removeItem(k));
      window.location.reload();
    } catch {
      showToast("Gagal membersihkan cache lokal.", "error");
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#0D1B4A] text-[#F59E0B] flex items-center justify-center shrink-0">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">Pengaturan Sistem</h1>
            <p className="text-xs text-slate-500">
              Konfigurasi profil ISP, batas Cut-Off laporan, koneksi backend, dan pemeliharaan cache lokal.
            </p>
          </div>
        </div>
        {savedNotice && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
            <CheckCircle2 className="w-4 h-4" />
            <span>Tersimpan</span>
          </div>
        )}
      </div>

      {/* Form Pengaturan Operasional */}
      <form onSubmit={handleSave} className="bg-white rounded-2xl p-5 sm:p-6 border border-gray-100 shadow-sm space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-gray-100">
          <Building2 className="w-4 h-4 text-[#0D1B4A]" />
          <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
            Profil ISP & Parameter Operasional
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-company" className="block text-xs font-bold text-slate-700 mb-1.5">
              Nama ISP / Perusahaan
            </label>
            <input
              id="set-company"
              type="text"
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-[#0D1B4A]/20 focus:border-[#0D1B4A] outline-none"
              placeholder="Nexus Net"
            />
          </div>

          <div>
            <label htmlFor="set-wa" className="block text-xs font-bold text-slate-700 mb-1.5">
              Nomor WhatsApp Admin / CS
            </label>
            <input
              id="set-wa"
              type="text"
              value={form.adminWhatsapp}
              onChange={(e) => setForm({ ...form, adminWhatsapp: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:bg-white focus:ring-2 focus:ring-[#0D1B4A]/20 focus:border-[#0D1B4A] outline-none"
              placeholder="62812xxxxxxxx"
            />
          </div>

          <div>
            <label htmlFor="set-cutoff-hour" className="block text-xs font-bold text-slate-700 mb-1.5">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                Jam Batas Cut-Off Laporan (WIB)
              </span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="set-cutoff-hour"
                type="number"
                min={0}
                max={23}
                value={form.cutoffHour}
                onChange={(e) => setForm({ ...form, cutoffHour: e.target.value })}
                className="w-24 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-center focus:bg-white outline-none"
              />
              <span className="font-bold text-slate-400">:</span>
              <input
                id="set-cutoff-min"
                type="number"
                min={0}
                max={59}
                value={form.cutoffMinute}
                onChange={(e) => setForm({ ...form, cutoffMinute: e.target.value })}
                className="w-24 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-center focus:bg-white outline-none"
              />
              <span className="text-xs font-semibold text-slate-500">WIB</span>
            </div>
          </div>

          <div>
            <label htmlFor="set-target" className="block text-xs font-bold text-slate-700 mb-1.5">
              Target Bulanan Teknisi (Tugas / Bulan)
            </label>
            <input
              id="set-target"
              type="number"
              min={1}
              max={500}
              value={form.monthlyTargetTasks}
              onChange={(e) => setForm({ ...form, monthlyTargetTasks: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono focus:bg-white focus:ring-2 focus:ring-[#0D1B4A]/20 focus:border-[#0D1B4A] outline-none"
            />
          </div>

          <div>
            <label htmlFor="set-spk" className="block text-xs font-bold text-slate-700 mb-1.5">
              Prefix Nomor SPK
            </label>
            <input
              id="set-spk"
              type="text"
              value={form.spkPrefix}
              onChange={(e) => setForm({ ...form, spkPrefix: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono uppercase focus:bg-white outline-none"
              placeholder="SPK"
            />
          </div>

          <div>
            <label htmlFor="set-earth" className="block text-xs font-bold text-slate-700 mb-1.5">
              Google Drive Doc ID (KML ODP)
            </label>
            <input
              id="set-earth"
              type="text"
              value={form.googleEarthDocId}
              onChange={(e) => setForm({ ...form, googleEarthDocId: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:bg-white outline-none"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white bg-[#0D1B4A] hover:bg-[#152763] rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>Simpan Pengaturan</span>
          </button>
        </div>
      </form>

      {/* Ganti Password Akun Sendiri */}
      <form onSubmit={handleChangePassword} className="bg-white rounded-2xl p-5 sm:p-6 border border-gray-100 shadow-sm space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-gray-100">
          <KeyRound className="w-4 h-4 text-amber-600" />
          <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
            Keamanan Akun (Ganti Password)
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="pwd-current" className="block text-xs font-bold text-slate-700 mb-1.5">
              Password Saat Ini
            </label>
            <input
              id="pwd-current"
              type="password"
              autoComplete="current-password"
              value={pwdForm.currentPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white outline-none"
              placeholder="••••••••"
            />
          </div>
          <div>
            <label htmlFor="pwd-new" className="block text-xs font-bold text-slate-700 mb-1.5">
              Password Baru (Min. 6)
            </label>
            <input
              id="pwd-new"
              type="password"
              autoComplete="new-password"
              value={pwdForm.newPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white outline-none"
              placeholder="••••••••"
            />
          </div>
          <div>
            <label htmlFor="pwd-confirm" className="block text-xs font-bold text-slate-700 mb-1.5">
              Ulangi Password Baru
            </label>
            <input
              id="pwd-confirm"
              type="password"
              autoComplete="new-password"
              value={pwdForm.confirmPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white outline-none"
              placeholder="••••••••"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPwd}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0D1B4A] hover:bg-[#152763] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-60"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>{savingPwd ? "Menyimpan..." : "Perbarui Password"}</span>
          </button>
        </div>
      </form>

      {/* Info Backend & Migrasi */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-gray-100 shadow-sm space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-gray-100">
          <Server className="w-4 h-4 text-blue-600" />
          <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
            Status Koneksi Backend
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 font-bold uppercase text-[10px]">Provider Aktif</span>
            <p className="font-mono font-bold text-slate-900 mt-1 uppercase">{backendProvider}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 font-bold uppercase text-[10px]">REST API Base URL (Dewaweb)</span>
            <p className="font-mono font-semibold text-slate-700 mt-1 truncate">
              {API_BASE_URL || "(Belum diatur — aktif menggunakan Supabase)"}
            </p>
          </div>
        </div>
      </div>

      {/* Zona Pemeliharaan Cache */}
      <div className="bg-rose-50/50 rounded-2xl p-5 sm:p-6 border border-rose-200/80 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-600" />
          <h2 className="text-sm font-extrabold text-rose-900 uppercase tracking-wider">
            Pemeliharaan Cache Browser (Admin Only)
          </h2>
        </div>
        <p className="text-xs text-rose-800/80 leading-relaxed">
          Gunakan tombol ini hanya jika data di perangkat terasa tidak sinkron dengan server. Cache lokal browser akan dibersihkan lalu aplikasi akan memuat ulang data terbaru dari server.
        </p>
        <button
          type="button"
          onClick={() => setConfirmResetCache(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Kosongkan Cache Lokal & Muat Ulang</span>
        </button>
      </div>

      <ConfirmModal
        isOpen={confirmResetCache}
        onClose={() => setConfirmResetCache(false)}
        onConfirm={executeResetCache}
        title="Kosongkan Cache Lokal Browser?"
        message="Seluruh cache operasional di browser ini akan dihapus dan dimuat ulang dari server. Pastikan tidak ada perubahan offline yang belum tersinkron."
        confirmText="Ya, Kosongkan & Muat Ulang"
        type="danger"
      />
    </div>
  );
}
