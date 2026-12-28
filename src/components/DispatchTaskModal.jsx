import { useState, useMemo, useEffect } from "react";
import { showToast } from "../lib/toast";
import {
  X,
  HardHat,
  Send,
  Phone,
  MapPin,
  Calendar,
  Clock,
  Network,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Copy,
  ExternalLink,
  MessageCircle,
  Wifi,
  XCircle,
  Wrench,
  Navigation,
  FileText,
  User,
  Info,
  ClipboardCheck,
  Zap,
  Check,
} from "lucide-react";
import {
  TASK_TYPES,
  TASK_PRIORITIES,
  TIME_SESSIONS,
  DEFAULT_TEAMS,
  generateSpkNumber,
  formatSpkWaText,
  generateSpkWaUrl,
  getTeamWorkload,
  formatPhoneWa,
} from "../lib/spkGenerator";
import { checkPortCollision, getOdpPortMap } from "../lib/portCollision";
import { enrichOdpWithPortUtilization } from "../lib/odpUtilization";
import { usePersistState } from "../hooks/usePersistState";
import {
  KOMISI_PEKERJAAN_MASTER,
  getDefaultWorkItemsForTask,
  calculateKomisiItemsTotal,
} from "../lib/incentives";
import { initialPersonilList, initialLeads } from "../data/mockData";

// Wrapper: hooks live in DispatchTaskModalContent so they always run in the same order.
export default function DispatchTaskModal(props) {
  if (!props.isOpen) return null;
  return <DispatchTaskModalContent {...props} />;
}

function DispatchTaskModalContent({
  isOpen,
  onClose,
  initialData = {},
  onSave,
  odpList = [],
  pelangganList = [],
  timList = [],
  taskList = [],
}) {
  // Tim teknisi gabungan (dari DB atau default jika kosong)
  const availableTeams = useMemo(() => {
    if (Array.isArray(timList) && timList.length > 0) return timList;
    return DEFAULT_TEAMS;
  }, [timList]);

  // Perkaya ODP dengan status utilisasi real-time
  const enrichedOdps = useMemo(() => {
    return enrichOdpWithPortUtilization(odpList, pelangganList);
  }, [odpList, pelangganList]);

  // Nomor SPK yang akan diterbitkan
  const [spkNo, setSpkNo] = useState("");

  const [masterKomisi] = usePersistState("xnet_master_komisi", KOMISI_PEKERJAAN_MASTER);
  const [personilList] = usePersistState("xnet_personil", initialPersonilList);
  const [leadsData] = usePersistState("xnet_leads", initialLeads);

  // Daftar calon pelanggan dari Leads (urutkan yang aktif/siap pasang lebih dulu)
  const activeLeads = useMemo(() => {
    if (!Array.isArray(leadsData)) return [];
    return [...leadsData].sort((a, b) => {
      if (a.status === "SELESAI" && b.status !== "SELESAI") return 1;
      if (a.status !== "SELESAI" && b.status === "SELESAI") return -1;
      return 0;
    });
  }, [leadsData]);

  // Form State
  const [form, setForm] = useState({
    jenis: "PEMASANGAN",
    prioritas: "NORMAL",
    tim: availableTeams[0]?.nama || "AZWAR - RIO",
    tanggal: new Date().toISOString().split("T")[0],
    sesi: "Pagi (08:30 - 12:00 WIB)",
    pelanggan: "",
    telepon: "",
    alamat: "",
    shareloc: "",
    odp: "",
    port: "",
    paket: "Home Fiber 30 Mbps",
    keterangan: "",
    sourceModule: "", // "LEADS" | "GANGGUAN" | "RADIUS" | "MANUAL"
    sourceId: null,
    komisi_items: [],
    komisi_total: 0,
    janji_jam: "",
    // Field spesialisasi tiap jenis
    alasan_pemutusan: "Menunggak Tagihan > 2 Bulan",
    perangkat_ditarik: [
      "Modem ONT (Cek Serial Number)",
      "Adaptor Power Original",
      "Kabel Patchcord Fiber",
      "Cabut Dropcore dari ODP Tiang",
    ],
    kategori_gangguan: "Lampu LOS Merah (Kabel Putus / Redaman Anjlok)",
    jenis_gangguan_odp: "Splitter Pasif Rusak / Redaman Port Drop",
    odc: "",
    user_terdampak: "",
    alamat_baru: "",
    odp_baru: "",
    port_baru: "",
  });

  const [copiedWa, setCopiedWa] = useState(false);
  const [showWaPreview, setShowWaPreview] = useState(false);

  // Inisialisasi data form saat modal dibuka dengan initialData
  useEffect(() => {
    if (isOpen) {
      const detectedJenis = initialData.jenis || (initialData.sourceModule === "GANGGUAN" ? "PERBAIKAN" : "PEMASANGAN");
      const existingNo = initialData.spk_no || generateSpkNumber(detectedJenis, initialData.sourceId || Date.now());
      setSpkNo(existingNo);

      // Cari ODP awal (bisa dari ODP terdekat survey atau ODP pelanggan eksisting)
      let initialOdpName = initialData.odp || initialData.odp_terdekat || "";
      if (initialOdpName && initialOdpName.includes(" - ")) {
        initialOdpName = initialOdpName.split(" - ")[0].trim();
      }

      const initialWorkItems = Array.isArray(initialData.komisi_items) && initialData.komisi_items.length > 0
        ? initialData.komisi_items
        : [];
      const initialWorkTotal = initialData.komisi_total !== undefined && initialData.komisi_total !== null
        ? initialData.komisi_total
        : 0;

      setForm({
        jenis: detectedJenis,
        prioritas: initialData.prioritas || (detectedJenis === "PERBAIKAN" || detectedJenis === "PERBAIKAN KHUSUS (ODP/ODC)" ? "TINGGI" : "NORMAL"),
        tim: initialData.tim || availableTeams[0]?.nama || "AZWAR - RIO",
        tanggal: initialData.tanggal || new Date().toISOString().split("T")[0],
        sesi: initialData.sesi || "Pagi (08:30 - 12:00 WIB)",
        janji_jam: initialData.janji_jam || "",
        pelanggan: initialData.pelanggan || initialData.nama || "",
        telepon: initialData.telepon || initialData.kontak || "",
        alamat: initialData.alamat || "",
        shareloc: initialData.shareloc || "",
        odp: initialOdpName || (enrichedOdps[0]?.nama || "ODP 1.1"),
        port: initialData.port || "",
        paket: initialData.paket || "Home Fiber 30 Mbps",
        keterangan: initialData.keterangan || initialData.keterangan_survey || "",
        sourceModule: initialData.sourceModule || "MANUAL",
        sourceId: initialData.sourceId || null,
        jarak_odp: initialData.jarak_odp || "",
        redaman: initialData.redaman || "",
        komisi_items: initialWorkItems,
        komisi_total: initialWorkTotal,
        // Field terspesialisasi
        alasan_pemutusan: initialData.alasan_pemutusan || "Menunggak Tagihan > 2 Bulan",
        perangkat_ditarik: Array.isArray(initialData.perangkat_ditarik) && initialData.perangkat_ditarik.length > 0
          ? initialData.perangkat_ditarik
          : [
              "Modem ONT (Cek Serial Number)",
              "Adaptor Power Original",
              "Kabel Patchcord Fiber",
              "Cabut Dropcore dari ODP Tiang",
            ],
        kategori_gangguan: initialData.kategori_gangguan || "Lampu LOS Merah (Kabel Putus / Redaman Anjlok)",
        jenis_gangguan_odp: initialData.jenis_gangguan_odp || "Splitter Pasif Rusak / Redaman Port Drop",
        odc: initialData.odc || "",
        user_terdampak: initialData.user_terdampak || "",
        alamat_baru: initialData.alamat_baru || "",
        odp_baru: initialData.odp_baru || "",
        port_baru: initialData.port_baru || "",
      });
    }
  }, [isOpen, initialData, availableTeams, enrichedOdps, masterKomisi]);

  // Tutup modal dengan tombol Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Cek detail ODP yang sedang dipilih
  const selectedOdpInfo = useMemo(() => {
    if (!form.odp) return null;
    return enrichedOdps.find((o) => o.nama?.toUpperCase() === form.odp.toUpperCase()) || null;
  }, [form.odp, enrichedOdps]);

  // Port mapping & collision check
  const portMap = useMemo(() => {
    if (!form.odp) return [];
    return getOdpPortMap(form.odp, enrichedOdps, pelangganList);
  }, [form.odp, enrichedOdps, pelangganList]);

  const collisionCheck = useMemo(() => {
    if (!form.odp || !form.port) return { isConflict: false };
    return checkPortCollision(form.odp, form.port, enrichedOdps, pelangganList);
  }, [form.odp, form.port, enrichedOdps, pelangganList]);

  // Daftar ODC unik dari enrichedOdps
  const odcList = useMemo(() => {
    const set = new Set();
    enrichedOdps.forEach((o) => {
      if (o.odc) set.add(o.odc);
    });
    return Array.from(set).sort();
  }, [enrichedOdps]);

  // Daftar ODP terfilter berdasarkan ODC (jika ODC dipilih)
  const odpListFilteredByOdc = useMemo(() => {
    if (!form.odc) return enrichedOdps;
    return enrichedOdps.filter((o) => o.odc === form.odc);
  }, [enrichedOdps, form.odc]);

  // Port map & info untuk ODP Baru (pada Relokasi)
  const newOdpPortMap = useMemo(() => {
    const targetOdp = form.odp_baru || form.odp;
    if (!targetOdp) return [];
    return getOdpPortMap(targetOdp, enrichedOdps, pelangganList);
  }, [form.odp_baru, form.odp, enrichedOdps, pelangganList]);

  // Toggle checklist perangkat yang ditarik (pada Pemutusan)
  const togglePerangkatDitarik = (item) => {
    setForm((prev) => {
      const current = Array.isArray(prev.perangkat_ditarik) ? prev.perangkat_ditarik : [];
      if (current.includes(item)) {
        return { ...prev, perangkat_ditarik: current.filter((x) => x !== item) };
      } else {
        return { ...prev, perangkat_ditarik: [...current, item] };
      }
    });
  };

  // Dapatkan nomor telepon tim / teknisi terpilih
  const selectedTeamObj = useMemo(() => {
    const t = availableTeams.find((item) => item.nama === form.tim);
    if (t) return t;
    if (form.tim && form.tim.endsWith("(Solo)")) {
      const soloName = form.tim.replace(" (Solo)", "").trim();
      const p = (personilList || []).find((item) => (item.panggilan || item.nama) === soloName);
      if (p) return { nama: form.tim, telepon: p.telepon, area: p.peran || "Teknisi Solo" };
    }
    return null;
  }, [form.tim, availableTeams, personilList]);

  // Rekomendasi tim terdekat berdasarkan klaster ODC yang sama
  const clusterTeamRecommendation = useMemo(() => {
    if (!selectedOdpInfo?.odc || !Array.isArray(taskList) || taskList.length === 0) return null;
    const currentOdc = selectedOdpInfo.odc;
    const targetDate = form.tanggal;

    const teamCounts = {};
    taskList.forEach((t) => {
      if (
        t &&
        t.tanggal === targetDate &&
        (t.status === "WAITING LIST" || t.status === "DIJADWALKAN" || t.status === "PROSES" || t.is_started)
      ) {
        // Cek apakah ODP tugas ini satu ODC
        const matchingOdp = enrichedOdps.find((o) => o.nama === t.odp);
        if (matchingOdp && matchingOdp.odc === currentOdc && t.tim) {
          teamCounts[t.tim] = (teamCounts[t.tim] || 0) + 1;
        }
      }
    });

    let bestTeam = null;
    let maxCount = 0;
    Object.entries(teamCounts).forEach(([tName, count]) => {
      if (count > maxCount) {
        maxCount = count;
        bestTeam = tName;
      }
    });

    if (bestTeam && maxCount > 0) {
      return {
        teamName: bestTeam,
        count: maxCount,
        odc: currentOdc,
      };
    }
    return null;
  }, [selectedOdpInfo, taskList, form.tanggal, enrichedOdps]);

  // Naskah teks WhatsApp live preview
  const waPreviewText = useMemo(() => {
    return formatSpkWaText({ ...form, spk_no: spkNo }, spkNo);
  }, [form, spkNo]);

  const handleCopyWa = () => {
    navigator.clipboard.writeText(waPreviewText);
    setCopiedWa(true);
    setTimeout(() => setCopiedWa(false), 2500);
  };

  const handleSubmit = (action = "copy") => {
    let trimmedPelanggan = (form.pelanggan || "").trim();

    if (form.jenis === "PERBAIKAN KHUSUS (ODP/ODC)") {
      if (!trimmedPelanggan) {
        trimmedPelanggan = `Perbaikan Jaringan ${form.odp || form.odc || "Distribusi"}`;
      }
    } else {
      if (!trimmedPelanggan) {
        showToast("Silakan masukkan nama pelanggan / tujuan pekerjaan.", "warning");
        return;
      }
    }

    if (form.jenis === "RELOKASI" && !form.alamat_baru?.trim()) {
      showToast("Silakan masukkan alamat tujuan baru untuk relokasi.", "warning");
      return;
    }

    const cleanPhone = formatPhoneWa(form.telepon);
    const assignedTeam = availableTeams.find((t) => t.nama === form.tim);
    let assignedMembers = [];
    if (assignedTeam && Array.isArray(assignedTeam.anggota) && assignedTeam.anggota.length > 0) {
      assignedMembers = assignedTeam.anggota;
    } else if (form.tim && form.tim.endsWith("(Solo)")) {
      const soloName = form.tim.replace(" (Solo)", "").trim();
      assignedMembers = [soloName];
    } else {
      assignedMembers = [form.tim];
    }

    const payload = {
      ...form,
      teknisi_list: assignedMembers,
      pelanggan: trimmedPelanggan,
      telepon: cleanPhone || (form.telepon || "").trim(),
      alamat: (form.alamat || "").trim(),
      shareloc: (form.shareloc || "").trim(),
      keterangan: (form.keterangan || "").trim(),
      janji_jam: (form.janji_jam || "").trim(),
      id: initialData.id || Date.now(),
      spk_no: spkNo,
      status: initialData.status || "WAITING LIST",
      created_at: initialData.created_at || new Date().toISOString(),
      timeline: Array.isArray(initialData.timeline) && initialData.timeline.length > 0
        ? [
            ...initialData.timeline,
            {
              timestamp: new Date().toISOString(),
              action: "SPK Diperbarui",
              actor: "CS / Dispatcher",
              status: initialData.status || "WAITING LIST",
              color: "blue",
              notes: `Jadwal: ${form.tanggal || "-"} (${form.sesi || "Reguler"}${form.janji_jam ? ` - Janji: ${form.janji_jam}` : ""}). Ditugaskan ke ${form.tim}.`,
            },
          ]
        : [
            {
              timestamp: new Date().toISOString(),
              action: "SPK Diterbitkan",
              actor: "CS / Dispatcher",
              status: "WAITING LIST",
              color: "blue",
              notes: `SPK ${spkNo} diterbitkan untuk pekerjaan ${form.jenis}. Dijadwalkan tanggal ${form.tanggal || "-"} (${form.sesi || "Reguler"}${form.janji_jam ? ` - Janji: ${form.janji_jam}` : ""}) ke Tim ${form.tim}.`,
            },
          ],
      komisi_items: form.komisi_items || [],
      komisi_total: form.komisi_total !== undefined
        ? Number(form.komisi_total)
        : calculateKomisiItemsTotal(form.komisi_items || [], masterKomisi),
    };

    onSave(payload, action === "wa" || action === true);

    try {
      const currentRaw = localStorage.getItem("xnet_pekerjaan");
      const currentList = currentRaw ? JSON.parse(currentRaw) : (taskList || []);
      const updatedList = [payload, ...currentList.filter((t) => t.id !== payload.id)];
      localStorage.setItem("xnet_pekerjaan", JSON.stringify(updatedList));
      window.dispatchEvent(
        new CustomEvent("xnet_storage_update", {
          detail: { key: "xnet_pekerjaan", value: updatedList },
        })
      );
    } catch (e) {
      console.warn("[DISPATCH SYNC EVENT]", e);
    }

    if (action === "copy") {
      const textToCopy = formatSpkWaText({ ...payload, spk_no: spkNo }, spkNo);
      try {
        navigator.clipboard?.writeText(textToCopy);
      } catch (err) {
        console.warn("[CLIPBOARD COPY ERROR]", err);
      }
      showToast(`✅ SPK ${spkNo} disimpan & teks berhasil disalin ke clipboard!`, "success");
    } else if (action === "wa" || action === true) {
      const waUrl = generateSpkWaUrl(payload, selectedTeamObj?.telepon, spkNo);
      window.open(waUrl, "_blank");
      showToast(`SPK ${spkNo} disimpan & membuka WhatsApp...`, "info");
    } else {
      showToast(`✅ SPK ${spkNo} berhasil disimpan ke antrean kanban!`, "success");
    }

    onClose();
  };

  // ==========================================
  // 1. RENDER FORM: PEMASANGAN (PSB)
  // ==========================================
  const renderPsbForm = () => (
    <div className="space-y-4">
      {/* Data Calon Pelanggan (Leads) */}
      <div className="p-4 bg-slate-50/70 rounded-2xl border border-slate-200/80 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <User className="w-4 h-4 text-[#0D1B4A]" />
            <span>Data Calon Pelanggan Baru (Modul Leads)</span>
          </div>
          {activeLeads.length > 0 && (
            <span className="text-[10px] font-bold text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded-full flex items-center gap-1 border border-amber-200">
              <Zap className="w-3 h-3 text-amber-600" />
              {activeLeads.length} Calon Pelanggan (Leads)
            </span>
          )}
        </div>

        {/* Quick Fill Dropdown dari Leads */}
        {activeLeads.length > 0 && (
          <select
            onChange={(e) => {
              const selectedId = e.target.value;
              if (!selectedId) return;
              const lead = activeLeads.find((l) => String(l.id) === String(selectedId));
              if (lead) {
                let odpName = lead.odp_terdekat || lead.odp || "";
                if (odpName && odpName.includes(" - ")) {
                  odpName = odpName.split(" - ")[0].trim();
                }
                setForm((prev) => ({
                  ...prev,
                  pelanggan: lead.nama || prev.pelanggan,
                  telepon: lead.telepon || lead.kontak || prev.telepon,
                  alamat: lead.alamat || prev.alamat,
                  shareloc: (lead.lat && lead.lng) ? `${lead.lat},${lead.lng}` : (lead.shareloc || prev.shareloc),
                  odp: odpName || prev.odp,
                  paket: lead.paket || prev.paket,
                  keterangan: lead.keterangan_survey || lead.keterangan || prev.keterangan,
                  sourceModule: "LEADS",
                  sourceId: lead.id,
                  jarak_odp: lead.jarak_odp || "",
                  redaman: lead.redaman || "",
                }));
              }
            }}
            className="w-full px-3 py-1.5 bg-amber-50/80 hover:bg-amber-100/60 border border-amber-200 rounded-xl text-xs font-semibold text-amber-950 focus:bg-white focus:ring-2 focus:ring-amber-400 outline-none cursor-pointer"
          >
            <option value="">⚡ Pilih Calon Pelanggan dari Modul Leads (Auto-Fill Alamat & ODP)...</option>
            {activeLeads.map((l) => (
              <option key={l.id} value={l.id}>
                [{l.status || "LEAD"}] {l.nama} · {l.alamat ? (l.alamat.length > 40 ? l.alamat.slice(0, 40) + "..." : l.alamat) : "Tanpa Alamat"} ({l.odp_terdekat || "ODP Belum Dipilih"})
              </option>
            ))}
          </select>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Nama Calon Pelanggan <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={form.pelanggan}
              onChange={(e) => setForm({ ...form, pelanggan: e.target.value })}
              placeholder="Contoh: Bpk. Kurnia / Toko Berkah"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-[#0D1B4A] outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Nomor WhatsApp Calon Pelanggan <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={form.telepon}
                onChange={(e) => setForm({ ...form, telepon: e.target.value })}
                placeholder="081234567890"
                className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-[#0D1B4A] outline-none"
                required
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Alamat Lengkap Pemasangan
          </label>
          <div className="relative">
            <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={form.alamat}
              onChange={(e) => setForm({ ...form, alamat: e.target.value })}
              placeholder="Jl. Perintis Kemerdekaan No. 12 (Samping Masjid)"
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-[#0D1B4A] outline-none"
            />
          </div>
        </div>

        {form.shareloc && (
          <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between text-xs text-blue-900">
            <span className="truncate pr-2">📍 Peta/Shareloc: {form.shareloc}</span>
            <a
              href={form.shareloc.startsWith("http") ? form.shareloc : `https://maps.google.com/?q=${form.shareloc}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline shrink-0"
            >
              <span>Buka Peta</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Paket Langganan Internet
          </label>
          <select
            value={form.paket}
            onChange={(e) => setForm({ ...form, paket: e.target.value })}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-[#0D1B4A] outline-none"
          >
            <option value="Home Fiber 20 Mbps">Home Fiber 20 Mbps</option>
            <option value="Home Fiber 30 Mbps">Home Fiber 30 Mbps</option>
            <option value="Home Fiber 50 Mbps">Home Fiber 50 Mbps</option>
            <option value="Home Fiber 100 Mbps">Home Fiber 100 Mbps</option>
            <option value="Bisnis Dedicated 50 Mbps">Bisnis Dedicated 50 Mbps</option>
          </select>
        </div>
      </div>

      {/* Titik ODP & Kapasitas Port */}
      <div className="p-4 bg-slate-50/70 rounded-2xl border border-slate-200/80 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <Network className="w-4 h-4 text-purple-600" />
            <span>Titik ODP & Alokasi Port Jaringan</span>
          </div>
          {selectedOdpInfo && (
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                selectedOdpInfo.port_is_full
                  ? "bg-rose-100 text-rose-800 border border-rose-300"
                  : "bg-emerald-100 text-emerald-800 border border-emerald-300"
              }`}
            >
              {selectedOdpInfo.port_is_full
                ? "⛔ ODP PENUH"
                : `Sisa ${selectedOdpInfo.port_sisa || 0} dari ${selectedOdpInfo.port_kapasitas || 8} Port`}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Pilih ODP Target <span className="text-rose-500">*</span>
            </label>
            <select
              value={form.odp}
              onChange={(e) => setForm({ ...form, odp: e.target.value })}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-[#0D1B4A] outline-none"
            >
              {enrichedOdps.map((o) => (
                <option key={o.id || o.nama} value={o.nama}>
                  {o.nama} ({o.odc || "ODC"} · {o.port_is_full ? "PENUH" : `Sisa ${o.port_sisa} Port`})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Nomor Port ODP (Opsional / Ditentukan Teknisi)
            </label>
            <select
              value={form.port}
              onChange={(e) => setForm({ ...form, port: e.target.value })}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-[#0D1B4A] outline-none"
            >
              <option value="">-- Ditentukan Teknisi di Lapangan --</option>
              {portMap.map((p) => (
                <option key={p.portNumber} value={p.portNumber}>
                  Port {p.portNumber} {p.isOccupied ? `(Terisi: ${p.customerName})` : "(Kosong)"}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedOdpInfo && selectedOdpInfo.port_is_full && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">PERINGATAN: ODP {form.odp} Sudah Penuh!</p>
              <p className="text-[11px] text-rose-700 mt-0.5">
                Semua {selectedOdpInfo.port_kapasitas || 8} port sudah digunakan pelanggan aktif.
                Pemasangan baru di tiang ini berisiko tabrakan port kecuali splitter diganti atau dialihkan ke ODP terdekat lainnya.
              </p>
            </div>
          </div>
        )}

        {collisionCheck.isConflict && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Port {form.port} Sudah Terisi!</p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Port ini sedang terpakai oleh pelanggan <b>{collisionCheck.conflictingCustomer}</b>.
                Pilih port yang masih berstatus (Kosong) untuk menghindari putusnya koneksi pelanggan lain.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // ==========================================
  // 2. RENDER FORM: PEMUTUSAN (DISMANTLE)
  // ==========================================
  const renderDismantleForm = () => (
    <div className="p-4 bg-rose-50/40 rounded-2xl border border-rose-200/80 space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-rose-950">
          <XCircle className="w-4 h-4 text-rose-600" />
          <span>Data Pelanggan &amp; Pemutusan Layanan (Dismantle)</span>
        </div>
        {Array.isArray(pelangganList) && pelangganList.length > 0 && (
          <span className="text-[10px] font-bold text-rose-800 bg-rose-100/90 px-2.5 py-0.5 rounded-full flex items-center gap-1 border border-rose-200">
            <User className="w-3 h-3 text-rose-600" />
            {pelangganList.length} Pelanggan Terdaftar
          </span>
        )}
      </div>

      {/* Quick Select dari Pelanggan Eksisting */}
      {Array.isArray(pelangganList) && pelangganList.length > 0 && (
        <select
          onChange={(e) => {
            const selectedId = e.target.value;
            if (!selectedId) return;
            const cust = pelangganList.find((p) => String(p.id_pelanggan || p.id) === String(selectedId));
            if (cust) {
              setForm((prev) => ({
                ...prev,
                pelanggan: cust.nama || prev.pelanggan,
                telepon: cust.telepon || cust.kontak || cust.no_wa || prev.telepon,
                alamat: cust.alamat || prev.alamat,
                odp: cust.odp || prev.odp,
                port: cust.port || prev.port,
                sourceModule: "RADIUS",
                sourceId: cust.id_pelanggan || cust.id,
              }));
            }
          }}
          className="w-full px-3 py-1.5 bg-white border border-rose-300 rounded-xl text-xs font-semibold text-rose-950 focus:ring-2 focus:ring-rose-500 outline-none cursor-pointer"
        >
          <option value="">⚡ Pilih Pelanggan Aktif yang Akan Diputus (Auto-Fill Alamat & ODP)...</option>
          {pelangganList.map((p) => (
            <option key={p.id_pelanggan || p.id} value={p.id_pelanggan || p.id}>
              [{p.status || "AKTIF"}] {p.nama} {p.id_pelanggan ? `(${p.id_pelanggan})` : ""} · {p.odp || "Tanpa ODP"} {p.port ? `(Port ${p.port})` : ""}
            </option>
          ))}
        </select>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Pelanggan <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={form.pelanggan}
            onChange={(e) => setForm({ ...form, pelanggan: e.target.value })}
            placeholder="Nama Pelanggan"
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-rose-500 outline-none"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nomor Telepon / WhatsApp <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={form.telepon}
              onChange={(e) => setForm({ ...form, telepon: e.target.value })}
              placeholder="081234567890"
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-rose-500 outline-none"
              required
            />
          </div>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Alamat Rumah / Lokasi Penarikan
        </label>
        <div className="relative">
          <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={form.alamat}
            onChange={(e) => setForm({ ...form, alamat: e.target.value })}
            placeholder="Alamat lengkap rumah pelanggan"
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-rose-500 outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Alasan Pemutusan Layanan <span className="text-rose-500">*</span>
          </label>
          <select
            value={form.alasan_pemutusan}
            onChange={(e) => setForm({ ...form, alasan_pemutusan: e.target.value })}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-rose-500 outline-none"
          >
            <option value="Menunggak Tagihan > 2 Bulan">Menunggak Tagihan &gt; 2 Bulan</option>
            <option value="Permintaan Pelanggan Sendiri (Berhenti)">Permintaan Pelanggan Sendiri (Berhenti)</option>
            <option value="Pindah Alamat ke Luar Area Coverage">Pindah Alamat ke Luar Area Coverage</option>
            <option value="Komplain Layanan / Tidak Puas">Komplain Layanan / Tidak Puas</option>
            <option value="Rumah Kosong / Pelanggan Pindah Tanpa Kabar">Rumah Kosong / Pelanggan Pindah Tanpa Kabar</option>
            <option value="Lainnya">Lainnya</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            ODP &amp; Port yang Akan Dibebaskan
          </label>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.odp}
              onChange={(e) => setForm({ ...form, odp: e.target.value })}
              className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-rose-500 outline-none"
            >
              {enrichedOdps.map((o) => (
                <option key={o.id || o.nama} value={o.nama}>{o.nama}</option>
              ))}
            </select>
            <input
              type="text"
              value={form.port ? `Port ${form.port}` : ""}
              onChange={(e) => setForm({ ...form, port: e.target.value.replace(/[^0-9]/g, "") })}
              placeholder="No Port (1-8)"
              className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-rose-500 outline-none"
            />
          </div>
        </div>
      </div>

      {/* Checklist Perangkat yang Wajib Ditarik */}
      <div>
        <label className="block text-xs font-bold text-rose-950 uppercase tracking-wider mb-1.5">
          Checklist Perangkat Wajib Ditarik Teknisi:
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            "Modem ONT (Cek Serial Number)",
            "Adaptor Power Original",
            "Kabel Patchcord Fiber",
            "Cabut Dropcore dari ODP Tiang",
          ].map((item) => {
            const isChecked = Array.isArray(form.perangkat_ditarik) && form.perangkat_ditarik.includes(item);
            return (
              <button
                key={item}
                type="button"
                onClick={() => togglePerangkatDitarik(item)}
                className={`p-2 rounded-xl text-left text-xs font-semibold border transition-all cursor-pointer flex items-center gap-2 ${
                  isChecked
                    ? "bg-rose-100/90 border-rose-300 text-rose-950 shadow-2xs"
                    : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                }`}
              >
                <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${isChecked ? "bg-rose-600 border-rose-600 text-white" : "border-slate-300 bg-white"}`}>
                  {isChecked && <Check className="w-3 h-3" />}
                </div>
                <span className="text-[11px] leading-tight truncate">{item}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-3 bg-rose-100/70 border border-rose-200 rounded-xl text-xs text-rose-900 flex items-start gap-2">
        <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
        <p className="text-[11px] leading-relaxed">
          <b>Siklus Port:</b> Setelah teknisi menyelesaikan tugas ini dan mencabut konektor di tiang, <b>1 port pada {form.odp || "ODP"} otomatis dibebaskan</b> dan status pelanggan diubah menjadi <b>PUTUS</b>.
        </p>
      </div>
    </div>
  );

  // ==========================================
  // 3. RENDER FORM: PERBAIKAN (RPR)
  // ==========================================
  const renderTroubleshootForm = () => (
    <div className="p-4 bg-amber-50/40 rounded-2xl border border-amber-200/80 space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
          <Wrench className="w-4 h-4 text-amber-600" />
          <span>Data Pelanggan &amp; Laporan Gangguan (Troubleshoot)</span>
        </div>
        {Array.isArray(pelangganList) && pelangganList.length > 0 && (
          <span className="text-[10px] font-bold text-amber-800 bg-amber-100/90 px-2.5 py-0.5 rounded-full flex items-center gap-1 border border-amber-200">
            <User className="w-3 h-3 text-amber-600" />
            {pelangganList.length} Pelanggan Terdaftar
          </span>
        )}
      </div>

      {/* Quick Select dari Pelanggan Eksisting */}
      {Array.isArray(pelangganList) && pelangganList.length > 0 && (
        <select
          onChange={(e) => {
            const selectedId = e.target.value;
            if (!selectedId) return;
            const cust = pelangganList.find((p) => String(p.id_pelanggan || p.id) === String(selectedId));
            if (cust) {
              setForm((prev) => ({
                ...prev,
                pelanggan: cust.nama || prev.pelanggan,
                telepon: cust.telepon || cust.kontak || cust.no_wa || prev.telepon,
                alamat: cust.alamat || prev.alamat,
                odp: cust.odp || prev.odp,
                port: cust.port || prev.port,
                sourceModule: "GANGGUAN",
                sourceId: cust.id_pelanggan || cust.id,
              }));
            }
          }}
          className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-xl text-xs font-semibold text-amber-950 focus:ring-2 focus:ring-amber-500 outline-none cursor-pointer"
        >
          <option value="">⚡ Pilih Pelanggan Pelapor Gangguan (Auto-Fill Alamat & ODP)...</option>
          {pelangganList.map((p) => (
            <option key={p.id_pelanggan || p.id} value={p.id_pelanggan || p.id}>
              [{p.status || "AKTIF"}] {p.nama} {p.id_pelanggan ? `(${p.id_pelanggan})` : ""} · {p.odp || "Tanpa ODP"} {p.port ? `(Port ${p.port})` : ""}
            </option>
          ))}
        </select>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Pelanggan / Pelapor <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={form.pelanggan}
            onChange={(e) => setForm({ ...form, pelanggan: e.target.value })}
            placeholder="Nama Pelanggan"
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nomor WhatsApp Pelanggan <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={form.telepon}
              onChange={(e) => setForm({ ...form, telepon: e.target.value })}
              placeholder="081234567890"
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none"
              required
            />
          </div>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Alamat Rumah Pelanggan
        </label>
        <div className="relative">
          <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={form.alamat}
            onChange={(e) => setForm({ ...form, alamat: e.target.value })}
            placeholder="Alamat lengkap rumah pelanggan"
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Gejala / Kategori Gangguan <span className="text-rose-500">*</span>
          </label>
          <select
            value={form.kategori_gangguan}
            onChange={(e) => setForm({ ...form, kategori_gangguan: e.target.value })}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none"
          >
            <option value="Lampu LOS Merah (Kabel Putus / Redaman Anjlok)">🔴 Lampu LOS Merah (Kabel Putus / Redaman Anjlok)</option>
            <option value="Redaman Drop / Koneksi Sering RTO & Lambat">📉 Redaman Drop / Koneksi Sering RTO &amp; Lambat</option>
            <option value="Modem ONT Mati Total / Adaptor Rusak">🔌 Modem ONT Mati Total / Adaptor Rusak</option>
            <option value="WiFi Error / Sinyal Tidak Terdeteksi">📶 WiFi Error / Sinyal Tidak Terdeteksi</option>
            <option value="No Browsing (IP Tidak Didapat)">🌐 No Browsing (IP Tidak Didapat)</option>
            <option value="Pindah Titik Modem di Dalam Rumah">🏠 Pindah Titik Modem di Dalam Rumah</option>
            <option value="Lainnya">⚠️ Lainnya</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            ODP &amp; Port Terhubung Saat Ini
          </label>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.odp}
              onChange={(e) => setForm({ ...form, odp: e.target.value })}
              className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-amber-500 outline-none"
            >
              {enrichedOdps.map((o) => (
                <option key={o.id || o.nama} value={o.nama}>{o.nama}</option>
              ))}
            </select>
            <select
              value={form.port}
              onChange={(e) => setForm({ ...form, port: e.target.value })}
              className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-amber-500 outline-none"
            >
              <option value="">Port Bebas</option>
              {portMap.map((p) => (
                <option key={p.portNumber} value={p.portNumber}>
                  Port {p.portNumber} {p.isOccupied ? `(${p.customerName})` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="p-3 bg-amber-100/70 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <p className="text-[11px] leading-relaxed">
          <b>SOP Perbaikan:</b> Pastikan teknisi membawa <b>Optical Power Meter (OPM)</b> dan <b>Visual Fault Locator (VFL / senter laser)</b> untuk memeriksa titik tekukan/putus kabel.
        </p>
      </div>
    </div>
  );

  // ==========================================
  // 4. RENDER FORM: PERBAIKAN KHUSUS (ODP/ODC)
  // ==========================================
  const renderDistributionForm = () => (
    <div className="p-4 bg-purple-50/40 rounded-2xl border border-purple-200/80 space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-purple-950">
          <Network className="w-4 h-4 text-purple-600" />
          <span>Infrastruktur Jaringan Distribusi (ODC &amp; ODP)</span>
        </div>
        <span className="text-[10px] font-bold text-purple-800 bg-purple-100 px-2.5 py-0.5 rounded-full flex items-center gap-1 border border-purple-200">
          <Zap className="w-3 h-3 text-purple-600" />
          Perbaikan Khusus Distribusi
        </span>
      </div>

      {/* Cascading ODC & ODP Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Pilih Klaster / ODC Induk
          </label>
          <select
            value={form.odc}
            onChange={(e) => {
              const newOdc = e.target.value;
              const matchingOdps = newOdc ? enrichedOdps.filter((o) => o.odc === newOdc) : enrichedOdps;
              setForm((prev) => ({
                ...prev,
                odc: newOdc,
                odp: matchingOdps[0]?.nama || prev.odp,
              }));
            }}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-purple-500 outline-none cursor-pointer"
          >
            <option value="">Semua ODC / Bebas</option>
            {odcList.map((odcName) => (
              <option key={odcName} value={odcName}>{odcName}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Titik ODP Sasaran <span className="text-rose-500">*</span>
          </label>
          <select
            value={form.odp}
            onChange={(e) => {
              const selectedOdpName = e.target.value;
              const target = enrichedOdps.find((o) => o.nama === selectedOdpName);
              setForm((prev) => ({
                ...prev,
                odp: selectedOdpName,
                odc: target?.odc || prev.odc,
                alamat: target?.alamat || prev.alamat,
              }));
            }}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-purple-500 outline-none cursor-pointer"
          >
            {odpListFilteredByOdc.map((o) => (
              <option key={o.id || o.nama} value={o.nama}>
                {o.nama} ({o.odc || "ODC"} · {o.port_terpakai || 0}/{o.port_kapasitas || 8} User)
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Jenis Kerusakan / Masalah Distribusi <span className="text-rose-500">*</span>
          </label>
          <select
            value={form.jenis_gangguan_odp}
            onChange={(e) => setForm({ ...form, jenis_gangguan_odp: e.target.value })}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-purple-500 outline-none cursor-pointer"
          >
            <option value="Splitter Pasif Rusak / Redaman Port Drop">Splitter Pasif Rusak / Redaman Port Drop</option>
            <option value="Kabel Feeder / Distribusi Putus (Tersangkut/Pohon)">Kabel Feeder / Distribusi Putus (Tersangkut/Pohon)</option>
            <option value="Boks ODP Rusak / Pintu Pecah / Kemasukan Air">Boks ODP Rusak / Pintu Pecah / Kemasukan Air</option>
            <option value="Perapian Tiang / Kabel Sembrawut / Tiang Roboh">Perapian Tiang / Kabel Sembrawut / Tiang Roboh</option>
            <option value="Splicing Ulang Core FOSC / Distribusi">Splicing Ulang Core FOSC / Distribusi</option>
            <option value="Lainnya">Lainnya</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Estimasi User Terdampak
          </label>
          <input
            type="text"
            value={form.user_terdampak}
            onChange={(e) => setForm({ ...form, user_terdampak: e.target.value })}
            placeholder="Contoh: 8 Pelanggan (1 ODP Penuh)"
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-purple-500 outline-none"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Lokasi / Patokan Tiang ODP
        </label>
        <div className="relative">
          <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={form.alamat}
            onChange={(e) => setForm({ ...form, alamat: e.target.value })}
            placeholder="Contoh: Tiang depan Masjid Al-Ikhlas, samping tiang PLN No. 42"
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-purple-500 outline-none"
          />
        </div>
      </div>

      <div className="p-3 bg-purple-100/70 border border-purple-200 rounded-xl text-xs text-purple-900 flex items-start gap-2">
        <Info className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
        <p className="text-[11px] leading-relaxed">
          <b>Peralatan Wajib:</b> Pekerjaan infrastruktur ODP/ODC membutuhkan <b>Fusion Splicer</b>, <b>Protection Sleeve</b>, <b>Kabel Feeder/Splitter Cadangan</b>, dan tangga tiang standar K3.
        </p>
      </div>
    </div>
  );

  // ==========================================
  // 5. RENDER FORM: RELOKASI (REL)
  // ==========================================
  const renderRelocationForm = () => (
    <div className="p-4 bg-cyan-50/40 rounded-2xl border border-cyan-200/80 space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-950">
          <Navigation className="w-4 h-4 text-cyan-600" />
          <span>Data Pelanggan &amp; Relokasi Alamat (Pindah Rumah)</span>
        </div>
        {Array.isArray(pelangganList) && pelangganList.length > 0 && (
          <span className="text-[10px] font-bold text-cyan-800 bg-cyan-100/90 px-2.5 py-0.5 rounded-full flex items-center gap-1 border border-cyan-200">
            <User className="w-3 h-3 text-cyan-600" />
            {pelangganList.length} Pelanggan Terdaftar
          </span>
        )}
      </div>

      {/* Quick Select dari Pelanggan Eksisting */}
      {Array.isArray(pelangganList) && pelangganList.length > 0 && (
        <select
          onChange={(e) => {
            const selectedId = e.target.value;
            if (!selectedId) return;
            const cust = pelangganList.find((p) => String(p.id_pelanggan || p.id) === String(selectedId));
            if (cust) {
              setForm((prev) => ({
                ...prev,
                pelanggan: cust.nama || prev.pelanggan,
                telepon: cust.telepon || cust.kontak || cust.no_wa || prev.telepon,
                alamat: cust.alamat || prev.alamat,
                odp: cust.odp || prev.odp,
                port: cust.port || prev.port,
                paket: cust.paket || prev.paket,
                sourceModule: "RADIUS",
                sourceId: cust.id_pelanggan || cust.id,
              }));
            }
          }}
          className="w-full px-3 py-1.5 bg-white border border-cyan-300 rounded-xl text-xs font-semibold text-cyan-950 focus:ring-2 focus:ring-cyan-500 outline-none cursor-pointer"
        >
          <option value="">⚡ Pilih Pelanggan Eksisting yang Akan Relokasi (Auto-Fill Alamat & ODP Lama)...</option>
          {pelangganList.map((p) => (
            <option key={p.id_pelanggan || p.id} value={p.id_pelanggan || p.id}>
              [{p.status || "AKTIF"}] {p.nama} {p.id_pelanggan ? `(${p.id_pelanggan})` : ""} · ODP Asal: {p.odp || "Tanpa ODP"} {p.port ? `(Port ${p.port})` : ""}
            </option>
          ))}
        </select>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Pelanggan <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={form.pelanggan}
            onChange={(e) => setForm({ ...form, pelanggan: e.target.value })}
            placeholder="Nama Pelanggan"
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-cyan-500 outline-none"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nomor WhatsApp Pelanggan <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={form.telepon}
              onChange={(e) => setForm({ ...form, telepon: e.target.value })}
              placeholder="081234567890"
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-cyan-500 outline-none"
              required
            />
          </div>
        </div>
      </div>

      {/* 2 Kolom Bersebelahan: Titik Asal (Cabut) vs Titik Baru (Pasang) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Titik Asal (Lama) */}
        <div className="p-3 bg-white rounded-xl border border-rose-200 shadow-2xs space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 border-b border-rose-100 pb-1">
            <XCircle className="w-3.5 h-3.5" />
            <span>1. Titik Asal (Dismantle &amp; Cabut)</span>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Alamat Lama</label>
            <input
              type="text"
              value={form.alamat}
              onChange={(e) => setForm({ ...form, alamat: e.target.value })}
              placeholder="Alamat rumah lama"
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">ODP Asal</label>
              <select
                value={form.odp}
                onChange={(e) => setForm({ ...form, odp: e.target.value })}
                className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold"
              >
                {enrichedOdps.map((o) => (
                  <option key={o.id || o.nama} value={o.nama}>{o.nama}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Port Dicabut</label>
              <input
                type="text"
                value={form.port ? `Port ${form.port}` : ""}
                onChange={(e) => setForm({ ...form, port: e.target.value.replace(/[^0-9]/g, "") })}
                placeholder="No Port"
                className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold"
              />
            </div>
          </div>
        </div>

        {/* Titik Tujuan Baru (Pasang) */}
        <div className="p-3 bg-white rounded-xl border border-emerald-200 shadow-2xs space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 border-b border-emerald-100 pb-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>2. Titik Baru (Pasang Kembali)</span>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
              Alamat Baru <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={form.alamat_baru}
              onChange={(e) => setForm({ ...form, alamat_baru: e.target.value })}
              placeholder="Alamat rumah baru pelanggan"
              className="w-full px-2.5 py-1.5 bg-emerald-50/40 border border-emerald-200 rounded-lg text-xs font-medium"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">ODP Target Baru</label>
              <select
                value={form.odp_baru || form.odp}
                onChange={(e) => setForm({ ...form, odp_baru: e.target.value })}
                className="w-full px-2 py-1.5 bg-emerald-50/40 border border-emerald-200 rounded-lg text-xs font-semibold"
              >
                <option value="">Pilih ODP Baru...</option>
                {enrichedOdps.map((o) => (
                  <option key={o.id || o.nama} value={o.nama}>
                    {o.nama} ({o.port_is_full ? "PENUH" : `Sisa ${o.port_sisa}`})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Port Baru</label>
              <select
                value={form.port_baru}
                onChange={(e) => setForm({ ...form, port_baru: e.target.value })}
                className="w-full px-2 py-1.5 bg-emerald-50/40 border border-emerald-200 rounded-lg text-xs font-semibold"
              >
                <option value="">Bebas / Lapangan</option>
                {newOdpPortMap.map((p) => (
                  <option key={p.portNumber} value={p.portNumber}>
                    Port {p.portNumber} {p.isOccupied ? "(Terisi)" : "(Kosong)"}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="p-3 bg-cyan-100/70 border border-cyan-200 rounded-xl text-xs text-cyan-900 flex items-start gap-2">
        <Navigation className="w-4 h-4 text-cyan-600 shrink-0 mt-0.5" />
        <p className="text-[11px] leading-relaxed">
          <b>Alur Kerja Teknisi:</b> Cabut konektor dari ODP lama, bawa modem ke rumah baru, lakukan penarikan dropcore ke ODP baru, dan ukur redaman akhir sebelum serah terima ke pelanggan.
        </p>
      </div>
    </div>
  );

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex sm:items-center sm:justify-center p-0 sm:p-4 animate-in fade-in overflow-hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-3xl rounded-t-3xl sm:rounded-3xl shadow-2xl border-t sm:border border-slate-100 mt-auto sm:my-auto overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[90vh]"
      >
        {/* Mobile Swipe Bar Indicator */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center bg-gradient-to-r from-slate-900 via-[#0D1B4A] to-slate-900">
          <div className="w-12 h-1 bg-white/30 rounded-full" />
        </div>

        {/* Header Modal */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-slate-900 via-[#0D1B4A] to-slate-900 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-400/20 text-amber-300 flex items-center justify-center font-bold shrink-0 border border-amber-400/30">
              <HardHat className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-extrabold text-base text-white">
                  {initialData?.isEdit || initialData?.id ? "Edit Surat Perintah Kerja (SPK)" : "Surat Perintah Kerja (SPK) Lapangan"}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-black bg-amber-400 text-slate-950">
                  {spkNo}
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Sistem Penugasan Tim Teknisi · Distribusi Tugas & Dispatch Operasional
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Modal */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1 text-slate-800">
          {/* 1. Pilih Jenis Penugasan */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                1. Jenis Penugasan Lapangan <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] font-semibold text-slate-400 hidden sm:inline">
                Pilih jenis alur penugasan & format SPK
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 sm:gap-2">
              {Object.values(TASK_TYPES).map((type) => {
                const isSelected = form.jenis === type.key;
                const shortLabel =
                  type.key === "PERBAIKAN KHUSUS (ODP/ODC)"
                    ? "Perbaikan ODP"
                    : type.key === "PEMASANGAN"
                    ? "Pasang Baru"
                    : type.key === "PEMUTUSAN"
                    ? "Pemutusan"
                    : type.key === "PERBAIKAN"
                    ? "Perbaikan"
                    : "Relokasi";

                return (
                  <button
                    key={type.key}
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({
                        ...prev,
                        jenis: type.key,
                        komisi_items: [],
                        komisi_total: 0,
                        prioritas: (type.key === "PERBAIKAN" || type.key === "PERBAIKAN KHUSUS (ODP/ODC)") ? "TINGGI" : prev.prioritas,
                      }));
                      setSpkNo(generateSpkNumber(type.key, initialData.sourceId || Date.now()));
                    }}
                    className={`py-2 px-2.5 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? "border-[#0D1B4A] bg-[#0D1B4A] text-white shadow-sm ring-2 ring-[#0D1B4A]/20"
                        : "border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-[10px] font-black uppercase tracking-wider ${isSelected ? "text-amber-400" : "text-slate-400"}`}>
                        {type.code}
                      </span>
                      {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />}
                    </div>
                    <span className="text-xs font-extrabold truncate leading-tight">
                      {shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Info Operasional: Rincian Item Pekerjaan Riil Diinput oleh Teknisi */}
          <div className="px-3 py-2 bg-blue-50/70 border border-blue-200/80 rounded-xl flex items-center gap-2.5 text-xs text-blue-900 shadow-2xs">
            <ClipboardCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <p className="text-[11px] leading-tight flex-1">
              <span className="font-bold text-blue-950">SOP Lapangan:</span> Rincian material, meter dropcore, & redaman OPM diisi riil oleh teknisi saat penyelesaian tugas, lalu divalidasi oleh Supervisor.
            </p>
          </div>

          {/* 2. Form Terspesialisasi Berdasarkan Jenis Penugasan */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                2. Detail Form Khusus &amp; Parameter Lapangan <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] font-semibold text-slate-400 hidden sm:inline">
                Disesuaikan otomatis untuk alur {form.jenis}
              </span>
            </div>

            {form.jenis === "PEMASANGAN" && renderPsbForm()}
            {form.jenis === "PEMUTUSAN" && renderDismantleForm()}
            {form.jenis === "PERBAIKAN" && renderTroubleshootForm()}
            {form.jenis === "PERBAIKAN KHUSUS (ODP/ODC)" && renderDistributionForm()}
            {form.jenis === "RELOKASI" && renderRelocationForm()}
          </div>

          {/* 3. Pemilihan Tim, Tanggal, Sesi & Prioritas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Tim Teknisi */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Tugaskan Ke Tim Teknisi <span className="text-rose-500">*</span>
              </label>
              <select
                value={form.tim}
                onChange={(e) => setForm({ ...form, tim: e.target.value })}
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-900 focus:ring-2 focus:ring-[#0D1B4A] outline-none"
              >
                <optgroup label="Regu Kerja (Tim)">
                  {availableTeams.map((t) => {
                    const workload = getTeamWorkload(t.nama, taskList);
                    const membersStr = Array.isArray(t.anggota) && t.anggota.length > 0 ? ` (${t.anggota.join(", ")})` : "";
                    const isOverload = workload >= 5;
                    return (
                      <option key={t.id || t.nama} value={t.nama}>
                        {t.nama}{membersStr} {isOverload ? `⚠️ OVERLOAD (${workload} Tugas Aktif)` : workload > 0 ? `(${workload} Tugas Aktif)` : "(Siap / Bebas)"}
                      </option>
                    );
                  })}
                </optgroup>
                <optgroup label="Teknisi Personal (Solo)">
                  {(personilList || []).map((p) => {
                    const pName = p.panggilan || p.nama;
                    const workload = getTeamWorkload(pName, taskList);
                    const isOverload = workload >= 5;
                    return (
                      <option key={`solo_${p.id}`} value={`${pName} (Solo)`}>
                        {p.nama} ({pName}) - Solo {isOverload ? `⚠️ OVERLOAD (${workload} Tugas)` : workload > 0 ? `(${workload} Tugas)` : "(Siap)"}
                      </option>
                    );
                  })}
                </optgroup>
              </select>

              {/* Rekomendasi Klaster Wilayah / ODC Terdekat */}
              {clusterTeamRecommendation && clusterTeamRecommendation.teamName !== form.tim && (
                <div className="mt-2 p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center justify-between gap-2 animate-in fade-in">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="truncate">
                      💡 <b>Rekomendasi Klaster:</b> Tim <b>{clusterTeamRecommendation.teamName}</b> punya {clusterTeamRecommendation.count} tugas lain di <b>{clusterTeamRecommendation.odc}</b> hari ini.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, tim: clusterTeamRecommendation.teamName }))}
                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold shrink-0 cursor-pointer transition-colors shadow-2xs"
                  >
                    Tugaskan ke Tim Ini
                  </button>
                </div>
              )}

              {(() => {
                const curWorkload = getTeamWorkload(form.tim?.replace(" (Solo)", ""), taskList);
                if (curWorkload >= 5) {
                  return (
                    <div className="mt-2 p-2.5 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-900 flex items-start gap-2 animate-in fade-in">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">Peringatan: Tim {form.tim} Sedang Overload ({curWorkload} Tugas Aktif)!</p>
                        <p className="text-[11px] text-rose-700 mt-0.5 leading-relaxed">
                          Beban kerja tim ini telah mencapai {curWorkload} SPK aktif hari ini. Penugasan baru berisiko menyebabkan penundaan dan keterlambatan melewati cut-off 21:00 WIB.
                        </p>
                      </div>
                    </div>
                  );
                }
                return null;
              })()}
              {selectedTeamObj && (
                <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                  <span>📱 WA Tim: {selectedTeamObj.telepon || "Tidak dicatat"}</span>
                  {selectedTeamObj.area && <span>· Area: {selectedTeamObj.area}</span>}
                </p>
              )}
            </div>

            {/* Tingkat Prioritas */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Tingkat Prioritas (SLA)
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {Object.values(TASK_PRIORITIES).map((prio) => {
                  const isSel = form.prioritas === prio.key;
                  return (
                    <button
                      key={prio.key}
                      type="button"
                      onClick={() => setForm({ ...form, prioritas: prio.key })}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                        isSel
                          ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${prio.dot}`} />
                      <span className="truncate">{prio.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tanggal Pelaksanaan */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Target Tanggal Pengerjaan <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="date"
                  value={form.tanggal}
                  onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                  className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-[#0D1B4A] outline-none"
                  required
                />
              </div>
            </div>

            {/* Sesi Waktu & Janji Jam Spesifik */}
            <div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    Sesi Kunjungan
                  </label>
                  <select
                    value={form.sesi}
                    onChange={(e) => setForm({ ...form, sesi: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-[#0D1B4A] outline-none"
                  >
                    {TIME_SESSIONS.map((s) => (
                      <option key={s.key} value={s.label}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider truncate">
                      Janji Jam Pelanggan
                    </label>
                  </div>
                  <div className="relative">
                    <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={form.janji_jam || ""}
                      onChange={(e) => setForm({ ...form, janji_jam: e.target.value })}
                      placeholder="Contoh: 14:00 WIB"
                      className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-[#0D1B4A] outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4. Catatan & Instruksi Khusus */}
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              4. Catatan & Instruksi Khusus Lapangan
            </label>
            <textarea
              rows={2}
              value={form.keterangan}
              onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
              placeholder={
                form.jenis === "PEMUTUSAN"
                  ? "Contoh: Bawa formulir pengembalian modem ONT, pastikan adaptor dan kabel patchcord ditarik."
                  : form.jenis === "PERBAIKAN"
                  ? "Contoh: Laporan LOS kabel putus terkena dahan pohon di dekat tiang listrik."
                  : form.jenis === "PERBAIKAN KHUSUS (ODP/ODC)"
                  ? "Contoh: Splicing ulang core distribusi di tiang depan ruko."
                  : form.jenis === "RELOKASI"
                  ? "Contoh: Pelanggan pindah rumah di blok sebelah, kabel lama dicabut."
                  : "Contoh: Pelanggan minta dipasang sore jam 16:00, perkiraan kabel 85 meter."
              }
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-[#0D1B4A] outline-none"
            />
          </div>

          {/* 5. Pratinjau Teks WhatsApp SPK (Collapsible) */}
          <div className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50">
            <button
              type="button"
              onClick={() => setShowWaPreview(!showWaPreview)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <div className="flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                <span>Pratinjau Format Surat Perintah Kerja (WhatsApp SPK)</span>
              </div>
              <span className="text-slate-400 font-normal">
                {showWaPreview ? "Sembunyikan ▲" : "Lihat Format Pesan ▼"}
              </span>
            </button>

            {showWaPreview && (
              <div className="p-4 border-t border-slate-200 space-y-2">
                <pre className="p-3 bg-slate-900 text-emerald-400 rounded-xl text-[11px] font-mono whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                  {waPreviewText}
                </pre>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleCopyWa}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all cursor-pointer ${
                      copiedWa
                        ? "bg-emerald-600 text-white border border-emerald-600"
                        : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {copiedWa ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedWa ? "Teks SPK Tersalin!" : "Salin Teks SPK"}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-3.5 sm:p-5 border-t border-slate-200/80 bg-white/95 backdrop-blur-md flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0 sticky bottom-0 z-20 shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
          <div className="text-xs text-slate-500 flex items-center gap-1.5 order-2 sm:order-1">
            <Info className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Tugas otomatis masuk ke antrean papan kanban teknisi.</span>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto order-1 sm:order-2">
            <button
              type="button"
              onClick={onClose}
              className="col-span-1 sm:flex-none px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => handleSubmit("save")}
              className="col-span-1 sm:flex-none px-4 py-2.5 min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
            >
              Simpan Saja
            </button>
            <button
              type="button"
              onClick={() => handleSubmit("copy")}
              className="col-span-2 sm:col-span-1 sm:flex-none px-4 py-2.5 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-black flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer"
            >
              <Copy className="w-4 h-4 shrink-0" />
              <span>{initialData?.isEdit || initialData?.id ? "Simpan Perubahan & Salin SPK" : "Simpan & Salin SPK"}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSubmit("wa")}
              title="Kirim dan buka langsung via WhatsApp Web"
              className="hidden sm:inline-flex items-center justify-center p-2.5 min-h-[42px] rounded-xl border border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs font-bold transition-colors cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 text-emerald-600" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
