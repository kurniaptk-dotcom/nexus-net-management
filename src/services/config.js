export const BACKEND_PROVIDER =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_BACKEND_PROVIDER) || "supabase";

export function isRestBackend() {
  return BACKEND_PROVIDER.toLowerCase() === "rest";
}

export const API_BASE_URL =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) ||
  (isRestBackend() ? "/api" : "");

export const AUTH_TOKEN_STORAGE_KEY = "xnet_api_token";
