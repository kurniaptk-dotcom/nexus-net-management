import { BACKEND_PROVIDER, isRestBackend } from "./config.js";
import { supabaseDataProvider, supabaseStorageProvider } from "./providers/supabaseProvider.js";
import { restDataProvider, restStorageProvider } from "./providers/restApiProvider.js";

export const dataService = isRestBackend() ? restDataProvider : supabaseDataProvider;
export const storageService = isRestBackend() ? restStorageProvider : supabaseStorageProvider;

export function getBackendProvider() {
  return BACKEND_PROVIDER;
}
