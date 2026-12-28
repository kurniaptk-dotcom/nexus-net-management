import { Layers, Radio, CheckCircle2, AlertTriangle } from "lucide-react";

// Format nomor telepon rapi
export function formatPhoneDisplay(phone) {
  if (!phone) return "-";
  const clean = phone.replace(/[^0-9]/g, "");
  if (clean.length >= 10) {
    return clean.replace(/(\d{4})(\d{4})(\d+)/, "$1-$2-$3");
  }
  return phone;
}

// Evaluasi Kualitas Redaman Optik (dBm)
export function getDbmQuality(val) {
  const num = parseFloat(val);
  if (isNaN(num)) return null;
  const abs = Math.abs(num);
  if (abs >= 15 && abs <= 22.99) {
    return {
      status: "PRIMA",
      label: "Kualitas Prima (-15 s/d -22.9 dBm)",
      color: "text-emerald-700 bg-emerald-50 border-emerald-200",
      dot: "bg-emerald-500",
    };
  }
  if (abs >= 23 && abs <= 25.99) {
    return {
      status: "WASPADA",
      label: "Cukup / Waspada (-23 s/d -25.9 dBm)",
      color: "text-amber-700 bg-amber-50 border-amber-200",
      dot: "bg-amber-500",
    };
  }
  return {
    status: "BURUK",
    label: "Redaman Buruk / Resiko LOS (> -26 dBm)",
    color: "text-rose-700 bg-rose-50 border-rose-200",
    dot: "bg-rose-500",
  };
}

// Status Siaga Teknisi Lapangan
export const DUTY_STATUS_MAP = {
  READY: {
    key: "READY",
    label: "Siap Bertugas",
    badge: "bg-emerald-100 text-emerald-800 border-emerald-300",
    dot: "bg-emerald-500",
    desc: "Siap menerima penugasan & menuju lokasi pelanggan",
  },
  ON_SITE: {
    key: "ON_SITE",
    label: "Sedang di Lokasi",
    badge: "bg-amber-100 text-amber-800 border-amber-300",
    dot: "bg-amber-500",
    desc: "Sedang instalasi/perbaikan di tiang atau rumah pelanggan",
  },
  BREAK: {
    key: "BREAK",
    label: "Istirahat / Off",
    badge: "bg-slate-100 text-slate-700 border-slate-300",
    dot: "bg-slate-400",
    desc: "Sedang istirahat makan / sholat sementara",
  },
};

// 4 Kolom Kanban Sesuai Mockup
export const KANBAN_COLS = [
  {
    key: "WAITING LIST",
    label: "Waiting List",
    sublabel: "Antrean Tugas",
    iconBg: "bg-blue-600 text-white",
    headerBg: "bg-blue-50/40",
    badgeColor: "bg-blue-100 text-blue-800",
    icon: Layers,
  },
  {
    key: "DIJADWALKAN",
    label: "Sedang Berjalan",
    sublabel: "Menuju Lokasi / Proses",
    iconBg: "bg-blue-500 text-white",
    headerBg: "bg-blue-50/40",
    badgeColor: "bg-blue-100 text-blue-800",
    icon: Radio,
  },
  {
    key: "SELESAI",
    label: "Selesai Sukses",
    sublabel: "Redaman & S/N Lengkap",
    iconBg: "bg-emerald-600 text-white",
    headerBg: "bg-emerald-50/40",
    badgeColor: "bg-emerald-100 text-emerald-800",
    icon: CheckCircle2,
  },
  {
    key: "GAGAL",
    label: "Ada Kendala",
    sublabel: "Gagal / Reschedule",
    iconBg: "bg-rose-500 text-white",
    headerBg: "bg-rose-50/40",
    badgeColor: "bg-rose-100 text-rose-800",
    icon: AlertTriangle,
  },
];
