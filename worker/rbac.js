/**
 * Server-side Role-Based Access Control (RBAC) rules for Cloudflare Worker API.
 * Enforces permissions on database table mutations so field technicians cannot
 * delete master records or alter system settings directly via API.
 */

const ADMIN_ONLY_WRITE_TABLES = new Set(["app_settings", "tim", "personil"]);
const TEKNISI_WRITABLE_TABLES = new Set(["pekerjaan", "gangguan", "daftar_gangguan"]);

/**
 * @param {string} role - user role ('admin', 'user', 'teknisi', or custom)
 * @param {string} table - target D1 table name
 * @param {string} method - HTTP method ('GET', 'POST', 'PATCH', 'PUT', 'DELETE')
 * @returns {{ allowed: boolean, reason?: string }}
 */
export function checkTablePermission(role, table, method) {
  const normRole = String(role || "user").toLowerCase();
  const normMethod = String(method || "GET").toUpperCase();

  // Reads are allowed for any authenticated user (needed for Dashboard, Cek ODP, etc.)
  if (normMethod === "GET") {
    return { allowed: true };
  }

  // Administrators have full write access
  if (normRole === "admin") {
    return { allowed: true };
  }

  // System settings & team/personnel master tables are admin-only for writes
  if (ADMIN_ONLY_WRITE_TABLES.has(table)) {
    return {
      allowed: false,
      reason: `Hanya Administrator yang diizinkan mengubah data ${table}.`,
    };
  }

  // Technicians: never allowed to DELETE records, and only allowed to update field work & trouble tickets
  if (normRole === "teknisi") {
    if (normMethod === "DELETE") {
      return {
        allowed: false,
        reason: "Role Teknisi tidak diizinkan menghapus data dari sistem.",
      };
    }
    if (!TEKNISI_WRITABLE_TABLES.has(table)) {
      return {
        allowed: false,
        reason: `Role Teknisi tidak diizinkan mengubah tabel ${table}.`,
      };
    }
  }

  return { allowed: true };
}
