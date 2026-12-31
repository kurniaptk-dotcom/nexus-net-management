// ==============================================================================
// Cloudflare Worker Backend — Nexus Net Management (XNET WiFi Manager)
// Full-stack 1-roof backend: Auth (JWT + PBKDF2), D1 CRUD, R2 Storage, GIS API
// ==============================================================================
import { checkTablePermission } from "./rbac.js";

const JSON_COLUMNS = new Set([
  "evidence",
  "komisi_items",
  "teknisi_list",
  "perangkat_ditarik",
  "timeline",
  "anggota",
  "allowed_menus",
]);

const BOOL_COLUMNS = new Set(["is_started"]);

const TABLE_COLUMNS = {
  pekerjaan: [
    "tim", "jenis", "alamat", "pelanggan", "odp", "status", "tanggal", "keterangan",
    "spk_no", "prioritas", "sesi", "telepon", "port", "shareloc", "redaman", "sn_modem",
    "evidence", "komisi_items", "komisi_total", "waktu_selesai", "revisi_catatan",
    "waktu_lapor", "cutoff_status", "cutoff_label", "foto_bukti_utama", "teknisi_list",
    "is_started", "waktu_mulai", "paket", "janji_jam", "alasan_pemutusan",
    "perangkat_ditarik", "kategori_gangguan", "jenis_gangguan_odp", "odc",
    "user_terdampak", "alamat_baru", "odp_baru", "port_baru", "timeline",
  ],
  leads: [
    "nama", "sumber", "status", "tanggal", "telepon", "alamat", "paket", "shareloc",
    "odp_terdekat", "jarak_odp", "lat", "lng", "redaman", "biaya_kabel", "keterangan_survey",
  ],
  gangguan: ["tanggal", "kategori", "pelanggan", "alamat", "status", "keterangan", "user_terdampak"],
  daftar_gangguan: ["nama", "keterangan", "kontak", "tanggal_mulai", "follow_up", "hasil_fu"],
  tim: ["nama", "telepon", "area", "anggota"],
  odp_odc: ["odc", "nama", "keterangan", "status", "port_kapasitas", "port_terpakai"],
  pengajuan_pemutusan: ["nama", "kontak", "alasan", "tanggal"],
  pelanggan_radius: [
    "id_pelanggan", "nama", "telepon", "alamat", "odp", "paket", "status", "ip_address", "tgl_daftar",
  ],
  personil: ["nik", "nama", "panggilan", "peran", "telepon", "tim_nama", "status"],
  odc_list: ["nama", "lokasi", "kapasitas", "keterangan"],
  app_settings: [
    "id", "company_name", "admin_whatsapp", "cutoff_hour", "cutoff_minute",
    "monthly_target_tasks", "spk_prefix", "google_earth_doc_id", "updated_at",
  ],
};

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      ...extraHeaders,
    },
  });
}

// ---------- Crypto helpers (Web Crypto API) ----------
function toBase64Url(bytes) {
  let binary = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(password)),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    key,
    256
  );
  return `pbkdf2_sha256$100000$${toBase64Url(salt)}$${toBase64Url(new Uint8Array(bits))}`;
}

async function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;
  const iterations = parseInt(parts[1], 10);
  const salt = fromBase64Url(parts[2]);
  const expected = fromBase64Url(parts[3]);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(password)),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    256
  );
  return timingSafeEqual(new Uint8Array(bits), expected);
}

async function signJwt(payload, secret) {
  const header = toBase64Url(new TextEncoder().encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        ...payload,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14, // 14 days
      })
    )
  );
  const data = `${header}.${body}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return `${data}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifyJwt(token, secret) {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const data = `${parts[0]}.${parts[1]}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    fromBase64Url(parts[2]),
    new TextEncoder().encode(data)
  );
  if (!valid) return null;
  const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1])));
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

function getJwtSecret(env) {
  return env.JWT_SECRET || "xnet-local-dev-jwt-secret-change-in-prod";
}

function formatProfile(row) {
  if (!row) return null;
  let allowedMenus = null;
  if (row.allowed_menus) {
    try {
      allowedMenus = typeof row.allowed_menus === "string" ? JSON.parse(row.allowed_menus) : row.allowed_menus;
    } catch {
      allowedMenus = null;
    }
  }
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    tim: row.tim || "",
    allowed_menus: allowedMenus,
    created_at: row.created_at,
  };
}

async function authenticateRequest(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const payload = await verifyJwt(token, getJwtSecret(env));
  if (!payload?.sub) return null;
  const row = await env.DB.prepare("SELECT * FROM profiles WHERE id = ?").bind(payload.sub).first();
  return formatProfile(row);
}

// ---------- Serialization helpers for D1 ----------
function deserializeRow(row) {
  if (!row) return row;
  const out = { ...row };
  for (const col of JSON_COLUMNS) {
    if (typeof out[col] === "string" && (out[col].startsWith("{") || out[col].startsWith("["))) {
      try {
        out[col] = JSON.parse(out[col]);
      } catch {
        // keep string if not valid JSON
      }
    }
  }
  for (const col of BOOL_COLUMNS) {
    if (out[col] !== undefined && out[col] !== null) {
      out[col] = Boolean(out[col]);
    }
  }
  return out;
}

function serializeValue(col, val) {
  if (val === undefined) return null;
  if (val === null) return null;
  if (JSON_COLUMNS.has(col) && typeof val === "object") {
    return JSON.stringify(val);
  }
  if (BOOL_COLUMNS.has(col)) {
    return val ? 1 : 0;
  }
  return val;
}

// ---------- GIS Handlers ----------
async function handleResolveLocation(url) {
  const inputUrl = url.searchParams.get("url");
  if (!inputUrl) {
    return jsonResponse({ success: false, error: "Parameter 'url' wajib disertakan." }, 400);
  }

  try {
    const directCoordRegex = /([+-]?\d{1,2}\.\d+)[,\s]+([+-]?\d{1,3}\.\d+)/;
    const directMatch = decodeURIComponent(inputUrl).match(directCoordRegex);
    if (directMatch) {
      const lat = parseFloat(directMatch[1]);
      const lng = parseFloat(directMatch[2]);
      if (!isNaN(lat) && !isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return jsonResponse({ success: true, lat, lng, source: "direct_param" });
      }
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(inputUrl);
    } catch {
      return jsonResponse({ success: false, error: "Format URL tidak valid." }, 400);
    }

    const ALLOWED_HOSTS = new Set([
      "maps.app.goo.gl", "goo.gl", "maps.google.com",
      "www.google.com", "google.com", "maps.google.co.id", "www.google.co.id",
    ]);
    if (parsedUrl.protocol !== "https:" || !ALLOWED_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
      return jsonResponse({ success: false, error: "Hanya tautan HTTPS dari Google Maps yang diperbolehkan." }, 400);
    }

    const resp = await fetch(parsedUrl.toString(), {
      method: "HEAD",
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    const finalUrl = resp.url || "";
    const patterns = [
      /@([+-]?\d+\.\d+),([+-]?\d+\.\d+)/,
      /[?&]q=([+-]?\d+\.\d+),([+-]?\d+\.\d+)/,
      /[?&]ll=([+-]?\d+\.\d+),([+-]?\d+\.\d+)/,
      /[?&]daddr=([+-]?\d+\.\d+),([+-]?\d+\.\d+)/,
      /\/place\/([+-]?\d+\.\d+)[,+]([+-]?\d+\.\d+)/,
      /([+-]?\d{1,2}\.\d+)[,\s]+([+-]?\d{1,3}\.\d+)/,
    ];
    for (const pat of patterns) {
      const m = finalUrl.match(pat);
      if (m) {
        const lat = parseFloat(m[1]);
        const lng = parseFloat(m[2]);
        if (!isNaN(lat) && !isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
          return jsonResponse({ success: true, lat, lng, finalUrl, source: "redirect_resolved" });
        }
      }
    }
    return jsonResponse({ success: false, error: "Gagal menemukan koordinat dari tautan tersebut.", finalUrl }, 404);
  } catch (err) {
    return jsonResponse({ success: false, error: "Gagal mengurai tautan: " + err.message }, 500);
  }
}

async function handleSyncEarth(url) {
  const rawDocId = (url.searchParams.get("docId") || "").trim();
  const docId = rawDocId || "1jjol-j_FNp2XN5HD9YS9x2QPbfY9-PHf";
  if (!/^[a-zA-Z0-9_-]{10,100}$/.test(docId)) {
    return jsonResponse({ success: false, error: "Format parameter 'docId' Google Drive tidak valid." }, 400);
  }

  try {
    const driveUrl = `https://drive.usercontent.google.com/download?id=${docId}&export=download`;
    const response = await fetch(driveUrl, {
      headers: { "User-Agent": "Mozilla/5.0" },
      redirect: "follow",
    });
    if (!response.ok) {
      return jsonResponse({ success: false, error: `Gagal mengunduh KML (Status: ${response.status}).` }, response.status);
    }
    const text = await response.text();
    if (text.includes("accounts.google.com") || text.includes('id="gaia_loginform"')) {
      return jsonResponse({ success: false, isRestricted: true, error: "Akses Google Earth masih Restricted." }, 403);
    }
    if (!text.includes("<kml") && !text.includes("<Placemark")) {
      return jsonResponse({ success: false, error: "File bukan format KML yang valid." }, 400);
    }

    const matches = text.match(/<Placemark[\s\S]*?<\/Placemark>/g) || [];
    const points = [];
    const lines = [];

    matches.forEach((p) => {
      const nameMatch = p.match(/<name>(.*?)<\/name>/);
      const name = nameMatch
        ? nameMatch[1].replace(/&amp;/g, "&").replace(/&gt;/g, ">").replace(/&lt;/g, "<").trim()
        : "Unnamed";
      const pointMatch = p.match(/<Point>[\s\S]*?<coordinates>\s*([^\s<]+)\s*<\/coordinates>/);
      if (pointMatch) {
        const [lng, lat, alt] = pointMatch[1].split(",").map(Number);
        if (!isNaN(lat) && !isNaN(lng)) {
          let type = "ODP";
          if (name.toUpperCase().includes("KANTOR")) type = "HEADEND";
          else if (name.toUpperCase().startsWith("ODC") || name.toUpperCase().includes(" ODC")) type = "ODC";
          else if (name.toUpperCase().includes("SUB ODP")) type = "SUB_ODP";
          points.push({ id: "kml-pt-" + points.length, name, type, lat: Number(lat.toFixed(7)), lng: Number(lng.toFixed(7)), alt: Math.round(alt || 0) });
        }
      }
      const lineMatch = p.match(/<LineString>[\s\S]*?<coordinates>\s*([\s\S]*?)\s*<\/coordinates>/);
      if (lineMatch) {
        const coords = [];
        lineMatch[1].trim().split(/\s+/).forEach((c) => {
          const parts = c.split(",").map(Number);
          if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
            coords.push([Number(parts[1].toFixed(7)), Number(parts[0].toFixed(7))]);
          }
        });
        if (coords.length > 0) lines.push({ id: "kml-line-" + lines.length, name, coords });
      }
    });

    return jsonResponse({
      success: true,
      lastSync: new Date().toISOString(),
      office: points.find((p) => p.type === "HEADEND") || points[0],
      totalPoints: points.length,
      totalLines: lines.length,
      points,
      lines,
    });
  } catch (err) {
    return jsonResponse({ success: false, error: "Gagal sinkronisasi Google Earth: " + err.message }, 500);
  }
}

// ---------- Main Fetch Handler ----------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === "OPTIONS" && pathname.startsWith("/api/")) {
      return jsonResponse({ ok: true }, 200);
    }

    if (!pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    try {
      // 1. Health check
      if (pathname === "/api/health" && request.method === "GET") {
        return jsonResponse({ ok: true, provider: "cloudflare-d1-r2", timestamp: new Date().toISOString() });
      }

      // 2. Public GIS utility endpoints
      if (pathname === "/api/resolve-location") return handleResolveLocation(url);
      if (pathname === "/api/sync-earth") return handleSyncEarth(url);

      // 3. R2 Media Serving (public image URL for evidence thumbnails)
      if (pathname.startsWith("/api/storage/file/") && request.method === "GET") {
        const key = decodeURIComponent(pathname.slice("/api/storage/file/".length));
        if (!key || key.includes("..")) return jsonResponse({ error: "Invalid file key" }, 400);
        const obj = await env.MEDIA.get(key);
        if (!obj) return new Response("Not Found", { status: 404 });
        const headers = new Headers();
        obj.writeHttpMetadata(headers);
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
        return new Response(obj.body, { headers });
      }

      // 4. Auth Endpoints
      if (pathname === "/api/auth/login" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const cleanEmail = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        if (!cleanEmail || !password) {
          return jsonResponse({ error: "Email dan password wajib diisi." }, 400);
        }

        let targetEmail = cleanEmail;
        if (cleanEmail === "admin@nexus.net") targetEmail = "demo_admin@nexus.net";
        else if (cleanEmail === "ais@nexus.net" || cleanEmail === "teknisi@nexus.net") targetEmail = "gatra@nexus.net";

        let userRow = await env.DB.prepare("SELECT * FROM profiles WHERE email = ?").bind(targetEmail).first();
        if (!userRow && targetEmail !== cleanEmail) {
          userRow = await env.DB.prepare("SELECT * FROM profiles WHERE email = ?").bind(cleanEmail).first();
        }
        if (!userRow) {
          return jsonResponse({ error: "Invalid login credentials" }, 401);
        }

        const ok = await verifyPassword(password, userRow.password_hash);
        if (!ok) {
          return jsonResponse({ error: "Invalid login credentials" }, 401);
        }

        const profile = formatProfile(userRow);
        const token = await signJwt({ sub: profile.id, email: profile.email, role: profile.role }, getJwtSecret(env));
        return jsonResponse({
          token,
          user: { id: profile.id, email: profile.email, user_metadata: { full_name: profile.full_name, tim: profile.tim } },
          profile,
        });
      }

      if (pathname === "/api/auth/me" && request.method === "GET") {
        const profile = await authenticateRequest(request, env);
        if (!profile) return jsonResponse({ error: "Unauthorized" }, 401);
        return jsonResponse({
          user: { id: profile.id, email: profile.email, user_metadata: { full_name: profile.full_name, tim: profile.tim } },
          profile,
        });
      }

      // Everything below requires valid JWT authentication
      const currentUser = await authenticateRequest(request, env);
      if (!currentUser) {
        return jsonResponse({ error: "Unauthorized. Silakan login terlebih dahulu." }, 401);
      }

      // 4b. Change Own Password (Authenticated user)
      if (pathname === "/api/auth/change-password" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const currentPassword = String(body.currentPassword || "");
        const newPassword = String(body.newPassword || "");
        if (!currentPassword || !newPassword) {
          return jsonResponse({ error: "Password lama dan password baru wajib diisi." }, 400);
        }
        if (newPassword.length < 6) {
          return jsonResponse({ error: "Password baru minimal 6 karakter." }, 400);
        }
        const userRow = await env.DB.prepare("SELECT * FROM profiles WHERE id = ?").bind(currentUser.id).first();
        if (!userRow) return jsonResponse({ error: "Akun tidak ditemukan." }, 404);
        const valid = await verifyPassword(currentPassword, userRow.password_hash);
        if (!valid) {
          return jsonResponse({ error: "Password lama tidak sesuai." }, 400);
        }
        const nextHash = await hashPassword(newPassword);
        await env.DB.prepare("UPDATE profiles SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
          .bind(nextHash, currentUser.id)
          .run();
        return jsonResponse({ success: true, message: "Password berhasil diperbarui." });
      }

      // 5. R2 Storage Upload
      if (pathname === "/api/storage/upload" && request.method === "POST") {
        const formData = await request.formData();
        const file = formData.get("file");
        const rawPath = String(formData.get("path") || `evidence/${crypto.randomUUID()}.jpg`).replace(/^\/+/, "");
        if (!file || typeof file.arrayBuffer !== "function") {
          return jsonResponse({ error: "File wajib disertakan." }, 400);
        }
        if (rawPath.includes("..")) {
          return jsonResponse({ error: "Path tidak valid." }, 400);
        }
        await env.MEDIA.put(rawPath, await file.arrayBuffer(), {
          httpMetadata: { contentType: file.type || "image/jpeg" },
        });
        return jsonResponse({
          success: true,
          path: rawPath,
          url: `${url.origin}/api/storage/file/${encodeURIComponent(rawPath)}`,
        });
      }

      // 6. Admin Users Management (/api/admin-users)
      if (pathname === "/api/admin-users") {
        if (currentUser.role !== "admin") {
          return jsonResponse({ error: "Akses ditolak. Hanya Administrator yang diizinkan." }, 403);
        }
        if (request.method === "GET") {
          const { results } = await env.DB.prepare("SELECT * FROM profiles ORDER BY created_at ASC").all();
          return jsonResponse({ data: (results || []).map(formatProfile) });
        }
        if (request.method === "POST") {
          const { email, password, fullName = "", role = "user", allowedMenus = null, tim = "" } = await request.json();
          const cleanEmail = String(email || "").trim().toLowerCase();
          if (!cleanEmail || !password) {
            return jsonResponse({ error: "Email dan password wajib diisi." }, 400);
          }
          const id = crypto.randomUUID();
          const hash = await hashPassword(password);
          await env.DB.prepare(
            "INSERT INTO profiles (id, email, password_hash, full_name, role, tim, allowed_menus) VALUES (?, ?, ?, ?, ?, ?, ?)"
          )
            .bind(id, cleanEmail, hash, fullName, role, tim, allowedMenus ? JSON.stringify(allowedMenus) : null)
            .run();
          const created = await env.DB.prepare("SELECT * FROM profiles WHERE id = ?").bind(id).first();
          const prof = formatProfile(created);
          return jsonResponse({ success: true, user: prof, profile: prof }, 201);
        }
        if (request.method === "PATCH") {
          const { userId, password, updates } = await request.json();
          if (!userId) return jsonResponse({ error: "Parameter 'userId' wajib disertakan." }, 400);
          if (password) {
            const hash = await hashPassword(password);
            await env.DB.prepare("UPDATE profiles SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
              .bind(hash, userId)
              .run();
          }
          if (updates && typeof updates === "object") {
            const fields = [];
            const vals = [];
            for (const col of ["full_name", "role", "tim", "allowed_menus"]) {
              if (updates[col] !== undefined) {
                fields.push(`${col} = ?`);
                vals.push(col === "allowed_menus" && typeof updates[col] === "object" ? JSON.stringify(updates[col]) : updates[col]);
              }
            }
            if (fields.length > 0) {
              fields.push("updated_at = datetime('now')");
              vals.push(userId);
              await env.DB.prepare(`UPDATE profiles SET ${fields.join(", ")} WHERE id = ?`).bind(...vals).run();
            }
          }
          const updated = await env.DB.prepare("SELECT * FROM profiles WHERE id = ?").bind(userId).first();
          return jsonResponse({ success: true, data: formatProfile(updated) });
        }
        if (request.method === "DELETE") {
          const userId = url.searchParams.get("userId");
          if (!userId) return jsonResponse({ error: "Parameter 'userId' wajib disertakan." }, 400);
          if (userId === currentUser.id) {
            return jsonResponse({ error: "Anda tidak dapat menghapus akun sendiri." }, 400);
          }
          await env.DB.prepare("DELETE FROM profiles WHERE id = ?").bind(userId).run();
          return jsonResponse({ success: true, deletedUserId: userId });
        }
      }

      // 7. Profiles read for authenticated users (safe fields only, no password_hash)
      if (pathname === "/api/profiles" && request.method === "GET") {
        const { results } = await env.DB.prepare("SELECT * FROM profiles ORDER BY created_at ASC").all();
        return jsonResponse({ data: (results || []).map(formatProfile) });
      }

      // 8. Generic Table CRUD: /api/:table, /api/:table/:id, /api/:table/upsert
      const segments = pathname.slice("/api/".length).split("/").filter(Boolean);
      const table = segments[0];
      const allowedCols = TABLE_COLUMNS[table];
      if (!allowedCols) {
        return jsonResponse({ error: `Endpoint tidak ditemukan: ${pathname}` }, 404);
      }

      // Server-side RBAC check
      const perm = checkTablePermission(currentUser.role, table, request.method);
      if (!perm.allowed) {
        return jsonResponse({ error: perm.reason || "Akses ditolak." }, 403);
      }

      // GET /api/:table
      if (segments.length === 1 && request.method === "GET") {
        const { results } = await env.DB.prepare(`SELECT * FROM ${table} ORDER BY id ASC LIMIT 5000`).all();
        return jsonResponse({ data: (results || []).map(deserializeRow) });
      }

      // POST /api/:table
      if (segments.length === 1 && request.method === "POST") {
        const body = await request.json();
        const cols = [];
        const vals = [];
        for (const col of allowedCols) {
          if (body[col] !== undefined) {
            cols.push(col);
            vals.push(serializeValue(col, body[col]));
          }
        }
        if (cols.length === 0) return jsonResponse({ error: "Payload kosong." }, 400);
        const placeholders = cols.map(() => "?").join(", ");
        const res = await env.DB.prepare(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`)
          .bind(...vals)
          .run();
        const insertedId = table === "app_settings" ? body.id || "default" : res.meta?.last_row_id;
        const row = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(insertedId).first();
        return jsonResponse({ data: deserializeRow(row) }, 201);
      }

      // POST /api/:table/upsert
      if (segments.length === 2 && segments[1] === "upsert" && request.method === "POST") {
        const { rows = [] } = await request.json();
        const out = [];
        for (const item of Array.isArray(rows) ? rows : [rows]) {
          const cols = [];
          const vals = [];
          if (item.id !== undefined && table === "app_settings") {
            cols.push("id");
            vals.push(item.id);
          }
          for (const col of allowedCols) {
            if (col === "id" && cols.includes("id")) continue;
            if (item[col] !== undefined) {
              cols.push(col);
              vals.push(serializeValue(col, item[col]));
            }
          }
          if (cols.length === 0) continue;
          const placeholders = cols.map(() => "?").join(", ");
          const updates = cols.filter((c) => c !== "id").map((c) => `${c} = excluded.${c}`).join(", ");
          const sql = updates
            ? `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${placeholders}) ON CONFLICT(id) DO UPDATE SET ${updates}`
            : `INSERT OR REPLACE INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`;
          const res = await env.DB.prepare(sql).bind(...vals).run();
          const rowId = item.id ?? res.meta?.last_row_id;
          const saved = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(rowId).first();
          if (saved) out.push(deserializeRow(saved));
        }
        return jsonResponse({ data: out });
      }

      // PATCH /api/:table/:id
      if (segments.length === 2 && (request.method === "PATCH" || request.method === "PUT")) {
        const rowId = segments[1];
        const body = await request.json();
        const fields = [];
        const vals = [];
        for (const col of allowedCols) {
          if (col !== "id" && body[col] !== undefined) {
            fields.push(`${col} = ?`);
            vals.push(serializeValue(col, body[col]));
          }
        }
        if (fields.length === 0) return jsonResponse({ error: "Tidak ada kolom yang diperbarui." }, 400);
        vals.push(rowId);
        await env.DB.prepare(`UPDATE ${table} SET ${fields.join(", ")} WHERE id = ?`).bind(...vals).run();
        const updated = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(rowId).first();
        if (!updated) return jsonResponse({ error: "0 rows updated" }, 404);
        return jsonResponse({ data: deserializeRow(updated) });
      }

      // DELETE /api/:table/:id
      if (segments.length === 2 && request.method === "DELETE") {
        const rowId = segments[1];
        await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(rowId).run();
        return new Response(null, {
          status: 204,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      }

      return jsonResponse({ error: "Method atau endpoint tidak didukung." }, 405);
    } catch (err) {
      console.error("[WORKER ERROR]", pathname, err);
      return jsonResponse({ error: err?.message || "Internal Server Error" }, 500);
    }
  },
};
