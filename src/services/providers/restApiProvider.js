import { API_BASE_URL, AUTH_TOKEN_STORAGE_KEY } from "../config.js";

function getBaseUrl() {
  return (API_BASE_URL || "").replace(/\/+$/, "");
}

function getAuthHeaders(extra = {}) {
  let token = "";
  try {
    token = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || "";
  } catch {
    // ignore storage errors in non-browser environments
  }
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function requestJson(path, options = {}) {
  const url = `${getBaseUrl()}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: getAuthHeaders({
      "Content-Type": "application/json",
      ...(options.headers || {}),
    }),
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const body = await response.json();
      message = body?.error || body?.message || message;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(message);
  }

  if (response.status === 204) return null;
  const payload = await response.json();
  return payload?.data !== undefined ? payload.data : payload;
}

/**
 * REST API adapter untuk migrasi backend ke Dewaweb (PHP/Laravel/Node + MySQL/PostgreSQL).
 * Aktifkan dengan VITE_BACKEND_PROVIDER=rest dan VITE_API_BASE_URL=https://api.domain-anda.com/api
 */
export const restDataProvider = {
  async fetchAll(table) {
    return requestJson(`/${encodeURIComponent(table)}`);
  },

  async insert(table, row) {
    return requestJson(`/${encodeURIComponent(table)}`, {
      method: "POST",
      body: JSON.stringify(row),
    });
  },

  async update(table, id, updates) {
    return requestJson(`/${encodeURIComponent(table)}/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(updates),
    });
  },

  async remove(table, id) {
    return requestJson(`/${encodeURIComponent(table)}/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  async upsert(table, rows, onConflict = "id") {
    return requestJson(`/${encodeURIComponent(table)}/upsert`, {
      method: "POST",
      body: JSON.stringify({ rows, onConflict }),
    });
  },
};

export const restStorageProvider = {
  async uploadFile(filePath, blob, { bucket = "evidence-photos" } = {}) {
    const form = new FormData();
    form.append("file", blob, filePath.split("/").pop() || "upload.jpg");
    form.append("path", filePath);
    form.append("bucket", bucket);

    const response = await fetch(`${getBaseUrl()}/storage/upload`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: form,
    });

    if (!response.ok) {
      throw new Error(`Upload failed (HTTP ${response.status})`);
    }
    const payload = await response.json();
    return payload?.url || payload?.publicUrl || payload?.data?.url || null;
  },
};
