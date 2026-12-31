import { supabase } from "./supabase.js";

export const APP_SETTINGS_KEY = "xnet_app_settings";

export const DEFAULT_APP_SETTINGS = {
  companyName: "Nexus Net",
  adminWhatsapp: "",
  cutoffHour: 21,
  cutoffMinute: 0,
  monthlyTargetTasks: 25,
  spkPrefix: "SPK",
  googleEarthDocId: "1jjol-j_FNp2XN5HD9YS9x2QPbfY9-PHf",
};

export function loadAppSettings() {
  try {
    if (typeof localStorage === "undefined") return { ...DEFAULT_APP_SETTINGS };
    const raw = localStorage.getItem(APP_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    return { ...DEFAULT_APP_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export function saveAppSettings(next) {
  const merged = { ...DEFAULT_APP_SETTINGS, ...next };
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(APP_SETTINGS_KEY, JSON.stringify(merged));
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("xnet_settings_updated", { detail: merged }));
    }
  } catch {
    // ignore storage errors
  }
  return merged;
}

function rowToSettings(row) {
  if (!row) return null;
  return {
    companyName: row.company_name ?? DEFAULT_APP_SETTINGS.companyName,
    adminWhatsapp: row.admin_whatsapp ?? DEFAULT_APP_SETTINGS.adminWhatsapp,
    cutoffHour: row.cutoff_hour ?? DEFAULT_APP_SETTINGS.cutoffHour,
    cutoffMinute: row.cutoff_minute ?? DEFAULT_APP_SETTINGS.cutoffMinute,
    monthlyTargetTasks: row.monthly_target_tasks ?? DEFAULT_APP_SETTINGS.monthlyTargetTasks,
    spkPrefix: row.spk_prefix ?? DEFAULT_APP_SETTINGS.spkPrefix,
    googleEarthDocId: row.google_earth_doc_id ?? DEFAULT_APP_SETTINGS.googleEarthDocId,
  };
}

export async function syncAppSettingsFromCloud() {
  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();
    if (error || !data) return loadAppSettings();
    return saveAppSettings(rowToSettings(data));
  } catch {
    return loadAppSettings();
  }
}

export async function saveAppSettingsToCloud(next) {
  const savedLocal = saveAppSettings(next);
  try {
    const { error } = await supabase.from("app_settings").upsert(
      {
        id: "default",
        company_name: savedLocal.companyName,
        admin_whatsapp: savedLocal.adminWhatsapp,
        cutoff_hour: Number(savedLocal.cutoffHour),
        cutoff_minute: Number(savedLocal.cutoffMinute),
        monthly_target_tasks: Number(savedLocal.monthlyTargetTasks),
        spk_prefix: savedLocal.spkPrefix,
        google_earth_doc_id: savedLocal.googleEarthDocId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    return { settings: savedLocal, syncedCloud: !error };
  } catch {
    return { settings: savedLocal, syncedCloud: false };
  }
}
