export const BACKEND_PROVIDER =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_BACKEND_PROVIDER) || "supabase";

export const API_BASE_URL =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) || "";

export const AUTH_TOKEN_STORAGE_KEY = "xnet_api_token";

export function isRestBackend() {
  return BACKEND_PROVIDER.toLowerCase() === "rest";
}
