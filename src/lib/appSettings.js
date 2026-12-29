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
    localStorage.setItem(APP_SETTINGS_KEY, JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent("xnet_settings_updated", { detail: merged }));
  } catch {
    // ignore storage errors
  }
  return merged;
}
