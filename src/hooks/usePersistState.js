import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "../lib/supabase";
import { dataService as db } from "../services/index.js";
import { isRestBackend } from "../services/config.js";

// Global BroadcastChannel for instant sub-millisecond tab-to-tab & PWA synchronization
const liveBroadcast = typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
  ? new BroadcastChannel("xnet_live_sync_bus")
  : null;

const TABLE_MAP = {
  xnet_pekerjaan: "pekerjaan",
  xnet_leads: "leads",
  xnet_gangguan: "gangguan",
  xnet_daftar_gangguan_v2: "daftar_gangguan",
  xnet_tim: "tim",
  xnet_odpodc: "odp_odc",
  xnet_pengajuan_pemutusan: "pengajuan_pemutusan",
  xnet_pelanggan_radius: "pelanggan_radius",
  xnet_personil: "personil",
  xnet_odc_list: "odc_list",
};

const BASE_PEKERJAAN_COLUMNS = ["tim", "jenis", "alamat", "pelanggan", "status", "tanggal", "keterangan"];

const ALLOWED_COLUMNS = {
  pekerjaan: [
    "tim",
    "jenis",
    "alamat",
    "pelanggan",
    "odp",
    "status",
    "tanggal",
    "keterangan",
    "spk_no",
    "prioritas",
    "sesi",
    "telepon",
    "port",
    "shareloc",
    "redaman",
    "sn_modem",
    "evidence",
    "komisi_items",
    "komisi_total",
    "waktu_selesai",
    "revisi_catatan",
    "waktu_lapor",
    "cutoff_status",
    "cutoff_label",
    "foto_bukti_utama",
    "teknisi_list",
    "is_started",
    "waktu_mulai",
    "paket",
    "janji_jam",
    "alasan_pemutusan",
    "perangkat_ditarik",
    "kategori_gangguan",
    "jenis_gangguan_odp",
    "odc",
    "user_terdampak",
    "alamat_baru",
    "odp_baru",
    "port_baru",
    "timeline",
  ],
  daftar_gangguan: ["nama", "keterangan", "kontak", "tanggal_mulai", "follow_up", "hasil_fu"],
  gangguan: ["tanggal", "kategori", "pelanggan", "alamat", "status", "keterangan", "user_terdampak"],
  leads: [
    "nama",
    "sumber",
    "status",
    "tanggal",
    "telepon",
    "alamat",
    "paket",
    "shareloc",
    "odp_terdekat",
    "jarak_odp",
    "lat",
    "lng",
    "redaman",
    "biaya_kabel",
    "keterangan_survey",
  ],
  tim: ["nama", "telepon", "area", "anggota"],
  odp_odc: ["odc", "nama", "keterangan", "status", "port_kapasitas", "port_terpakai"],
  pengajuan_pemutusan: ["nama", "kontak", "alasan", "tanggal"],
  pelanggan_radius: [
    "id_pelanggan",
    "nama",
    "telepon",
    "alamat",
    "odp",
    "paket",
    "status",
    "ip_address",
    "tgl_daftar",
  ],
  personil: ["nik", "nama", "panggilan", "peran", "telepon", "tim_nama", "status"],
  odc_list: ["nama", "lokasi", "kapasitas", "keterangan"],
};

// Helper: defer cross-component/cross-tab sync outside React state updaters
function emitStorageUpdate(key, value) {
  queueMicrotask(() => {
    try {
      window.dispatchEvent(new CustomEvent("xnet_storage_update", { detail: { key, value } }));
      if (liveBroadcast) {
        liveBroadcast.postMessage({ key, value });
      }
    } catch {
      // ignore
    }
  });
}

// Helper: deduplicate array rows by id while preserving newest/merged fields
function dedupeRowsById(rows) {
  if (!Array.isArray(rows)) return rows;
  const seen = new Map();
  const result = [];
  for (const row of rows) {
    if (!row || row.id === undefined || row.id === null) {
      result.push(row);
      continue;
    }
    if (seen.has(row.id)) {
      const idx = seen.get(row.id);
      result[idx] = { ...result[idx], ...row };
    } else {
      seen.set(row.id, result.length);
      result.push(row);
    }
  }
  return result;
}

// Helper: retry Supabase insert/update by stripping ONLY the specific missing column reported by PostgREST
async function writeWithColumnFallback(writeFn, initialPayload) {
  const payload = { ...initialPayload };
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      return await writeFn(payload);
    } catch (e) {
      const msg = e?.message || "";
      const missingColMatch =
        msg.match(/Could not find the '([^']+)' column/i) ||
        msg.match(/column "([^"]+)" of relation/i) ||
        msg.match(/column "([^"]+)" does not exist/i);
      if (missingColMatch?.[1] && Object.prototype.hasOwnProperty.call(payload, missingColMatch[1])) {
        delete payload[missingColMatch[1]];
        continue;
      }
      throw e;
    }
  }
  return await writeFn(payload);
}

// Helper: check if a realtime INSERT matches a pending local temp-ID row
function isMatchingTempRow(localRow, remoteRow) {
  if (!localRow || !remoteRow || localRow.id < 1000000000000) return false;
  if (localRow.spk_no && remoteRow.spk_no && localRow.spk_no === remoteRow.spk_no) return true;
  if (
    localRow.pelanggan &&
    remoteRow.pelanggan &&
    localRow.pelanggan === remoteRow.pelanggan &&
    localRow.jenis === remoteRow.jenis &&
    localRow.tanggal === remoteRow.tanggal
  ) {
    return true;
  }
  if (localRow.nama && remoteRow.nama && localRow.nama === remoteRow.nama && localRow.telepon === remoteRow.telepon) {
    return true;
  }
  return false;
}

function sanitizeForTable(tableName, row, useBaseColumnsOnly = false) {
  let allowed = ALLOWED_COLUMNS[tableName];
  if (tableName === "pekerjaan" && useBaseColumnsOnly) {
    allowed = BASE_PEKERJAAN_COLUMNS;
  }
  if (!allowed) return row;
  const clean = {};
  for (const col of allowed) {
    if (row[col] !== undefined) {
      clean[col] = row[col];
    }
  }

  // Safety guards for PostgreSQL check constraints & data types
  if (tableName === "leads") {
    const validStatus = ["BARU", "KONTAK", "DIJADWALKAN", "SELESAI"];
    if (clean.status && !validStatus.includes(clean.status)) {
      clean.status = "BARU";
    }
    const validSumber = ["IKLAN", "AFFILIATE", "MARKETING"];
    if (clean.sumber && !validSumber.includes(clean.sumber)) {
      clean.sumber = "IKLAN";
    }
    if (clean.jarak_odp !== undefined && clean.jarak_odp !== null) {
      const num = parseInt(clean.jarak_odp, 10);
      clean.jarak_odp = isNaN(num) ? null : num;
    }
    if (clean.lat !== undefined && clean.lat !== null) {
      const num = parseFloat(clean.lat);
      clean.lat = isNaN(num) ? null : num;
    }
    if (clean.lng !== undefined && clean.lng !== null) {
      const num = parseFloat(clean.lng);
      clean.lng = isNaN(num) ? null : num;
    }
  } else if (tableName === "odp_odc") {
    const validStatus = ["", "Aman", "Diperbaiki"];
    if (clean.status && !validStatus.includes(clean.status)) {
      clean.status = (clean.status || "").toLowerCase().includes("perbaik") ? "Diperbaiki" : "Aman";
    }
  } else if (tableName === "pekerjaan") {
    const validStatus = ["WAITING LIST", "DIJADWALKAN", "MENUNGGU VALIDASI", "SELESAI", "GAGAL"];
    if (clean.status && !validStatus.includes(clean.status)) {
      clean.status = "WAITING LIST";
    }
    const validJenis = ["PEMASANGAN", "PERBAIKAN", "PEMUTUSAN", "RELOKASI", "PERBAIKAN KHUSUS (ODP/ODC)"];
    if (clean.jenis && !validJenis.includes(clean.jenis)) {
      clean.jenis = "PEMASANGAN";
    }
  } else if (tableName === "pelanggan_radius") {
    const validStatus = ["BARU", "AKTIF", "ISOLIR", "PUTUS"];
    if (clean.status && !validStatus.includes(clean.status)) {
      clean.status = "AKTIF";
    }
  }

  return clean;
}

function toCamel(row) {
  if (!row) return row;
  const out = { ...row };
  if (out.user_terdampak !== undefined) { out.userTerdampak = out.user_terdampak; delete out.user_terdampak; }
  if (out.tanggal_mulai !== undefined) { out.tanggalMulai = out.tanggal_mulai; delete out.tanggal_mulai; }
  if (out.follow_up !== undefined) { out.followUp = out.follow_up; delete out.follow_up; }
  if (out.hasil_fu !== undefined) { out.hasilFU = out.hasil_fu; delete out.hasil_fu; }
  if (out.tim_nama !== undefined) { out.timNama = out.tim_nama; delete out.tim_nama; }
  delete out.created_at;
  return out;
}

function toSnake(row) {
  if (!row) return row;
  const out = { ...row };
  if (out.userTerdampak !== undefined) { out.user_terdampak = out.userTerdampak; delete out.userTerdampak; }
  if (out.tanggalMulai !== undefined) { out.tanggal_mulai = out.tanggalMulai; delete out.tanggalMulai; }
  if (out.followUp !== undefined) { out.follow_up = out.followUp; delete out.followUp; }
  if (out.hasilFU !== undefined) { out.hasil_fu = out.hasilFU; delete out.hasilFU; }
  if (out.timNama !== undefined) { out.tim_nama = out.timNama; delete out.timNama; }
  delete out.id;
  delete out.created_at;
  delete out.pemasangan;
  delete out.perbaikan;
  delete out.pemutusan;
  return out;
}

// Proteksi LocalStorage: Jangan menghapus data demo/lokal secara otomatis
// agar data operasional lapangan tidak hilang saat browser dimuat ulang

/**
 * Penyimpanan LocalStorage Aman dengan Proteksi Batas Kuota Browser (5MB limit)
 * - Mencegah crash jika kuota browser penuh saat upload foto teknisi
 * - Otomatis memangkas foto base64 pada tugas selesai lama (>7 hari) jika kuota menipis
 * - Menjaga data pekerjaan, tanggal, komisi, dan status tetap 100% utuh
 */
export function safeSetLocalStorage(key, value) {
  if (typeof window === "undefined" || !window.localStorage) return;
  const stringified = JSON.stringify(value);
  try {
    localStorage.setItem(key, stringified);
  } catch (err) {
    const isQuotaErr =
      err &&
      (err.name === "QuotaExceededError" ||
        err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
        err.code === 22 ||
        err.code === 1014);

    if (isQuotaErr) {
      console.warn(`[STORAGE QUOTA] Kuota browser penuh saat menyimpan "${key}". Memulai auto-pruning foto riwayat...`);
      try {
        const rawPekerjaan = localStorage.getItem("xnet_pekerjaan");
        if (rawPekerjaan) {
          const list = JSON.parse(rawPekerjaan);
          if (Array.isArray(list)) {
            let prunedCount = 0;
            const now = Date.now();
            const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

            const prunedList = list.map((task) => {
              const taskDate = task.tanggal ? new Date(task.tanggal).getTime() : 0;
              const isOldCompleted = task.status === "SELESAI" && (now - taskDate > sevenDaysMs || !taskDate);

              if (isOldCompleted) {
                const hadPhoto = task.foto_opm || task.foto_dropcore || task.foto_modem;
                if (hadPhoto) prunedCount++;
                return {
                  ...task,
                  foto_opm: typeof task.foto_opm === "string" && task.foto_opm.startsWith("data:") ? "[Tersimpan di Cloud/Lokal]" : task.foto_opm,
                  foto_dropcore: typeof task.foto_dropcore === "string" && task.foto_dropcore.startsWith("data:") ? "[Tersimpan di Cloud/Lokal]" : task.foto_dropcore,
                  foto_modem: typeof task.foto_modem === "string" && task.foto_modem.startsWith("data:") ? "[Tersimpan di Cloud/Lokal]" : task.foto_modem,
                  evidence: task.evidence
                    ? {
                        ...task.evidence,
                        foto_opm: typeof task.evidence.foto_opm === "string" && task.evidence.foto_opm.startsWith("data:") ? "[Cloud Backup]" : task.evidence.foto_opm,
                        foto_dropcore: typeof task.evidence.foto_dropcore === "string" && task.evidence.foto_dropcore.startsWith("data:") ? "[Cloud Backup]" : task.evidence.foto_dropcore,
                        foto_modem: typeof task.evidence.foto_modem === "string" && task.evidence.foto_modem.startsWith("data:") ? "[Cloud Backup]" : task.evidence.foto_modem,
                      }
                    : task.evidence,
                };
              }
              return task;
            });

            if (prunedCount > 0) {
              localStorage.setItem("xnet_pekerjaan", JSON.stringify(prunedList));
              console.info(`[STORAGE QUOTA] Berhasil membebaskan kuota dari ${prunedCount} foto tugas historis.`);
            }
          }
        }

        // Coba simpan kembali item target
        localStorage.setItem(key, stringified);
      } catch (retryErr) {
        console.error(`[STORAGE QUOTA] Gagal menyimpan item "${key}" bahkan setelah pruning:`, retryErr);
      }
    } else {
      console.warn(`usePersistState safeSetLocalStorage "${key}":`, err);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Shared data layer: dedup fetch (TTL cache) + 1 realtime channel/table */
/* ------------------------------------------------------------------ */

const FETCH_TTL_MS = 30000;
const CHANNEL_TEARDOWN_GRACE_MS = 5000;

// table -> { promise, at }
const fetchCache = new Map();

/**
 * Fetch semua baris tabel, tapi di-share antar komponen:
 * - Request yang sedang berjalan dipakai bersama (in-flight dedup)
 * - Hasil di-cache selama FETCH_TTL_MS
 */
function fetchTableShared(table, forceFresh = false) {
  if (forceFresh) fetchCache.delete(table);
  const cached = fetchCache.get(table);
  if (!forceFresh && cached && Date.now() - cached.at < FETCH_TTL_MS) return cached.promise;
  const promise = db.fetchAll(table).catch((err) => {
    fetchCache.delete(table);
    throw err;
  });
  fetchCache.set(table, { promise, at: Date.now() });
  return promise;
}

export function invalidateTableCache(table) {
  if (table) fetchCache.delete(table);
  else fetchCache.clear();
}

// Terapkan event realtime ke cache agar komponen yang mount belakangan tidak dapat data basi
function patchFetchCache(table, payload) {
  const cached = fetchCache.get(table);
  if (!cached) return;
  const promise = cached.promise.then((rows) => {
    const list = Array.isArray(rows) ? rows : [];
    if (payload.eventType === "INSERT" && payload.new) {
      return list.some((r) => r.id === payload.new.id) ? list : [payload.new, ...list];
    }
    if (payload.eventType === "UPDATE" && payload.new) {
      return list.map((r) => (r.id === payload.new.id ? { ...r, ...payload.new } : r));
    }
    if (payload.eventType === "DELETE" && payload.old?.id) {
      return list.filter((r) => r.id !== payload.old.id);
    }
    return list;
  });
  promise.catch(() => {});
  fetchCache.set(table, { promise, at: cached.at });
}

// table -> { channel, listeners:Set, teardownTimer }
const realtimeRegistry = new Map();
const realtimeStatus = new Map(); // table -> status string

export function getRealtimeStatus() {
  return Object.fromEntries(realtimeStatus);
}

/**
 * Satu channel Supabase per tabel, dipakai bersama oleh semua hook (ref-counted).
 * Channel ditutup setelah grace period saat tidak ada listener, agar pindah halaman
 * tidak memicu unsubscribe/subscribe berulang.
 */
function subscribeTable(table, listener) {
  let entry = realtimeRegistry.get(table);
  if (!entry) {
    entry = { channel: null, listeners: new Set(), teardownTimer: null };
    realtimeRegistry.set(table, entry);
    const current = entry;
    try {
      // Suffix unik: hindari mengambil channel lama yang masih proses ditutup
      const channelId = `rt_shared_${table}_${Math.random().toString(36).substring(2, 9)}`;
      current.channel = supabase
        .channel(channelId)
        .on("postgres_changes", { event: "*", schema: "public", table }, (payload) => {
          patchFetchCache(table, payload);
          current.listeners.forEach((fn) => {
            try {
              fn(payload);
            } catch (e) {
              console.warn(`[REALTIME] listener ${table}:`, e);
            }
          });
        })
        .subscribe((status) => {
          realtimeStatus.set(table, status);
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("xnet_realtime_status_changed", {
                detail: { table, status, all: Object.fromEntries(realtimeStatus) },
              })
            );
          }
        });
    } catch (err) {
      console.warn(`[REALTIME] subscribe ${table}:`, err);
    }
  }

  if (entry.teardownTimer) {
    clearTimeout(entry.teardownTimer);
    entry.teardownTimer = null;
  }
  entry.listeners.add(listener);

  return () => {
    entry.listeners.delete(listener);
    if (entry.listeners.size > 0) return;
    entry.teardownTimer = setTimeout(() => {
      if (entry.listeners.size > 0) return;
      if (realtimeRegistry.get(table) === entry) realtimeRegistry.delete(table);
      realtimeStatus.delete(table);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("xnet_realtime_status_changed", {
            detail: { table, status: "CLOSED", all: Object.fromEntries(realtimeStatus) },
          })
        );
      }
      if (entry.channel) {
        try {
          supabase.removeChannel(entry.channel);
        } catch {
          // ignore
        }
      }
    }, CHANNEL_TEARDOWN_GRACE_MS);
  };
}

/**
 * Hook untuk memantau status koneksi Realtime & Jaringan Browser (Online/Offline)
 */
export function useRealtimeStatus() {
  const [online, setOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [statuses, setStatuses] = useState(() => getRealtimeStatus());

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    const handleRealtime = (e) => {
      setStatuses(e.detail?.all || getRealtimeStatus());
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("xnet_realtime_status_changed", handleRealtime);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("xnet_realtime_status_changed", handleRealtime);
    };
  }, []);

  const tables = Object.keys(statuses);
  const activeCount = tables.filter((t) => statuses[t] === "SUBSCRIBED").length;

  let overall = "STANDBY";
  if (!online) {
    overall = "OFFLINE";
  } else if (activeCount > 0) {
    overall = "CONNECTED";
  } else if (tables.length > 0) {
    overall = "CONNECTING";
  }

  return {
    isOnline: online,
    overallStatus: overall, // "CONNECTED" | "CONNECTING" | "OFFLINE" | "STANDBY"
    activeChannelsCount: activeCount,
    tableStatuses: statuses,
  };
}

export function usePersistState(key, initialValue) {
  const table = TABLE_MAP[key];

  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Jika data di localStorage kosong padahal initialValue memiliki dataset riil (1.101 pekerjaan dll), prioritaskan initialValue!
        if (Array.isArray(parsed) && parsed.length === 0 && Array.isArray(initialValue) && initialValue.length > 0) {
          safeSetLocalStorage(key, initialValue);
          return initialValue;
        }
        return parsed;
      }
      return initialValue;
    } catch {
      return initialValue;
    }
  });

  const baselineStateRef = useRef(null);

  // Listen for storage events across tabs & BroadcastChannel (sub-millisecond live sync)
  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === key && e.newValue) {
        try {
          setState(JSON.parse(e.newValue));
        } catch {}
      }
    };
    const handleCustom = (e) => {
      if (e.detail?.key === key && e.detail?.value !== undefined) {
        setState(e.detail.value);
      }
    };
    const handleBroadcast = (e) => {
      if (e.data?.key === key && e.data?.value !== undefined) {
        setState(e.data.value);
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("xnet_storage_update", handleCustom);
    if (liveBroadcast) {
      liveBroadcast.addEventListener("message", handleBroadcast);
    }
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("xnet_storage_update", handleCustom);
      if (liveBroadcast) {
        liveBroadcast.removeEventListener("message", handleBroadcast);
      }
    };
  }, [key]);

  // On mount: fetch from Supabase (shared + cached) and merge with Zero Data Loss
  useEffect(() => {
    if (!table) return;
    let cancelled = false;
    (async () => {
      try {
        const rows = await fetchTableShared(table);
        if (cancelled || !rows) return;
        const camelRows = rows.map(toCamel);
        
        setState((current) => {
          // Jika Supabase kosong (0 rows), JANGAN pernah mengosongkan data lokal/initialValue!
          if (camelRows.length === 0) {
            if (Array.isArray(current) && current.length > 0) {
              safeSetLocalStorage(key, current);
              return current;
            }
            if (Array.isArray(initialValue) && initialValue.length > 0) {
              safeSetLocalStorage(key, initialValue);
              return initialValue;
            }
            return current || [];
          }

          const currentList = Array.isArray(current) ? current : [];

          // PENTING: Pertahankan semua item lokal yang belum tercatat di server (Zero Data Loss)
          const remoteIds = new Set(camelRows.map((r) => r.id));
          const localOnly = currentList.filter((r) => !remoteIds.has(r.id));
          
          // Merge remote rows with local, keeping any local frontend-only attributes (e.g. odp, userTerdampak)
          const mergedRemote = camelRows.map((remote) => {
            const local = currentList.find((c) => c.id === remote.id);
            return local ? { ...local, ...remote } : remote;
          });

          const merged = [...mergedRemote, ...localOnly];
          safeSetLocalStorage(key, merged);
          return merged;
        });
      } catch (err) {
        console.warn(`usePersistState fetch ${key}:`, err);
      }
    })();
    return () => { cancelled = true; };
  }, [table, key, initialValue]);

  // Real-time: daftar ke channel bersama per tabel (khusus provider Supabase; REST memakai polling 20s + on-focus)
  useEffect(() => {
    if (!table || isRestBackend()) return;

    const listener = (payload) => {
      if (payload.eventType === "INSERT") {
        const newItem = toCamel(payload.new);
        setState((prev) => {
          const list = Array.isArray(prev) ? prev : [];
          if (list.some((r) => r.id === newItem.id)) return prev;
          // Jika cocok dengan item lokal temp-ID yang baru dibuat, ganti in-place agar tidak duplikat!
          const tempIdx = list.findIndex((r) => isMatchingTempRow(r, newItem));
          let next;
          if (tempIdx !== -1) {
            next = list.map((r, i) => (i === tempIdx ? { ...r, ...newItem, id: newItem.id } : r));
          } else {
            next = [newItem, ...list];
          }
          next = dedupeRowsById(next);
          safeSetLocalStorage(key, next);
          return next;
        });
      } else if (payload.eventType === "UPDATE") {
        const updatedItem = toCamel(payload.new);
        setState((prev) => {
          const list = Array.isArray(prev) ? prev : [];
          const next = list.map((r) => (r.id === updatedItem.id ? { ...r, ...updatedItem } : r));
          safeSetLocalStorage(key, next);
          return next;
        });
      } else if (payload.eventType === "DELETE") {
        const deletedId = payload.old?.id;
        if (deletedId) {
          setState((prev) => {
            const list = Array.isArray(prev) ? prev : [];
            const next = list.filter((r) => r.id !== deletedId);
            safeSetLocalStorage(key, next);
            return next;
          });
        }
      }
    };

    return subscribeTable(table, listener);
  }, [table, key]);

  // Background Delta Polling & Window Focus Auto-Refresh antar perangkat
  useEffect(() => {
    if (!table) return;

    const pullDelta = async (isManual = false) => {
      if (!navigator.onLine) return;
      if (!isManual && typeof document !== "undefined" && document.visibilityState === "hidden") return;

      try {
        const fresh = await fetchTableShared(table, true);
        if (fresh && Array.isArray(fresh) && fresh.length > 0) {
          const camel = fresh.map(toCamel);
          setState((prev) => {
            if (!Array.isArray(prev)) return prev;
            const prevMap = new Map(prev.map((p) => [p.id, p]));
            let changed = false;

            const next = prev.map((item) => {
              const rem = camel.find((c) => c.id === item.id);
              if (rem) {
                const mergedItem = { ...item, ...rem };
                if (JSON.stringify(mergedItem) !== JSON.stringify(item)) {
                  changed = true;
                  return mergedItem;
                }
              }
              return item;
            });

            // Tambahkan item baru yang masuk dari perangkat lain (hindari duplikat dengan temp-ID lokal)
            camel.forEach((rem) => {
              if (!prevMap.has(rem.id)) {
                const tempIdx = next.findIndex((r) => isMatchingTempRow(r, rem));
                if (tempIdx !== -1) {
                  next[tempIdx] = { ...next[tempIdx], ...rem, id: rem.id };
                } else {
                  next.unshift(rem);
                }
                changed = true;
              }
            });

            if (changed) {
              const deduped = dedupeRowsById(next);
              safeSetLocalStorage(key, deduped);
              emitStorageUpdate(key, deduped);
              return deduped;
            }
            return prev;
          });
        }
      } catch  {
        // Abaikan kegagalan polling periodik di background
      }
    };

    // Polling setiap 20 detik jika tab aktif
    const pollTimer = setInterval(() => pullDelta(false), 20000);

    // Refresh segera saat teknisi atau admin kembali membuka tab aplikasi
    const handleFocus = () => pullDelta(true);
    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(pollTimer);
      window.removeEventListener("focus", handleFocus);
    };
  }, [table, key]);

  // Persist to localStorage on change safely
  useEffect(() => {
    safeSetLocalStorage(key, state);
  }, [key, state]);

  // Smart Sync to Supabase: handles insert, update, and delete cleanly with auto-upsert
  const syncTimer = useRef(null);
  const syncToSupabase = useCallback((prevRows, newState) => {
    if (!table || !Array.isArray(newState)) return;
    if (!baselineStateRef.current) {
      baselineStateRef.current = prevRows || [];
    }
    clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(async () => {
      try {
        const base = baselineStateRef.current || [];
        baselineStateRef.current = null;

        const prevMap = new Map(base.map((r) => [r.id, r]));
        const nextIds = new Set(newState.map((r) => r.id));

        // 1. Deleted items
        const deletedRows = base.filter((r) => !nextIds.has(r.id) && r.id < 1000000000000);
        for (const d of deletedRows) {
          try {
            await db.remove(table, d.id);
          } catch (e) {
            console.warn(`[SYNC] Remove ${table} id=${d.id} error:`, e.message);
          }
        }

        // 2. Added items (new client items have temporary Date.now() timestamp IDs)
        const addedRows = newState.filter((r) => r.id >= 1000000000000);
        for (const a of addedRows) {
          try {
            const snake = sanitizeForTable(table, toSnake(a));
            const inserted = await writeWithColumnFallback((p) => db.insert(table, p), snake);
            if (inserted && inserted.id) {
              setState((current) => {
                const mapped = (current || []).map((row) =>
                  row.id === a.id ? { ...row, ...toCamel(inserted), id: inserted.id } : row
                );
                const updated = dedupeRowsById(mapped);
                safeSetLocalStorage(key, updated);
                emitStorageUpdate(key, updated);
                return updated;
              });
            }
          } catch (e) {
            console.warn(`[SYNC] Insert ${table} error:`, e.message);
          }
        }

        // 3. Updated items (termasuk item lokal yang belum tercatat di cloud)
        const updatedRows = newState.filter((r) => {
          if (r.id >= 1000000000000) return false;
          const old = prevMap.get(r.id);
          return !old || JSON.stringify(old) !== JSON.stringify(r);
        });
        for (const u of updatedRows) {
          try {
            const snake = sanitizeForTable(table, toSnake(u));
            await writeWithColumnFallback((p) => db.update(table, u.id, p), snake);
          } catch (e) {
            if (e.code === "PGRST116" || e.message?.includes("0 rows") || e.message?.includes("no rows")) {
              // Row belum ada di server Supabase! Otomatis INSERT agar data dari perangkat teknisi masuk ke cloud
              try {
                const snake = sanitizeForTable(table, toSnake(u));
                await writeWithColumnFallback((p) => db.insert(table, p), snake);
              } catch (insErr) {
                console.warn(`[SYNC] Upsert on missing row error:`, insErr.message);
              }
            } else {
              console.warn(`[SYNC] Update ${table} id=${u.id} error:`, e.message);
            }
          }
        }
      } catch (err) {
        console.warn(`usePersistState sync ${key}:`, err);
      } finally {
        invalidateTableCache(table);
      }
    }, 400);
  }, [table, key]);

  const setPersistState = useCallback((updater) => {
    setState((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      safeSetLocalStorage(key, next);
      emitStorageUpdate(key, next);
      syncToSupabase(prev, next);
      return next;
    });
  }, [key, syncToSupabase]);

  return [state, setPersistState];
}
