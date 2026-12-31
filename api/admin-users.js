import { createClient } from "@supabase/supabase-js";

function getAdminClient() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

async function verifyAdminRequest(req, adminClient) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return { ok: false, status: 401, error: "Token otorisasi diperlukan." };
  }

  const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { ok: false, status: 401, error: "Sesi tidak valid atau sudah kedaluwarsa." };
  }

  const { data: prof, error: profErr } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (profErr || prof?.role !== "admin") {
    return { ok: false, status: 403, error: "Akses ditolak. Hanya Administrator yang diizinkan." };
  }

  return { ok: true, adminUser: userData.user };
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const adminClient = getAdminClient();
  if (!adminClient) {
    return res.status(503).json({
      success: false,
      error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server Vercel.",
    });
  }

  const authCheck = await verifyAdminRequest(req, adminClient);
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ success: false, error: authCheck.error });
  }

  try {
    // DELETE /api/admin-users?userId=<uuid>
    if (req.method === "DELETE") {
      const userId = req.query?.userId || req.body?.userId;
      if (!userId || typeof userId !== "string") {
        return res.status(400).json({ success: false, error: "Parameter 'userId' wajib disertakan." });
      }
      if (userId === authCheck.adminUser.id) {
        return res.status(400).json({ success: false, error: "Anda tidak dapat menghapus akun sendiri." });
      }

      await adminClient.from("profiles").delete().eq("id", userId);
      const { error: delAuthErr } = await adminClient.auth.admin.deleteUser(userId);
      if (delAuthErr && !delAuthErr.message?.toLowerCase().includes("not found")) {
        return res.status(500).json({ success: false, error: delAuthErr.message });
      }
      return res.status(200).json({ success: true, deletedUserId: userId });
    }

    // POST /api/admin-users (Create user + profile cleanly)
    if (req.method === "POST") {
      const { email, password, fullName, role = "user", allowedMenus = null, tim = "" } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ success: false, error: "Email dan password wajib diisi." });
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: String(email).trim().toLowerCase(),
        password: String(password),
        email_confirm: true,
        user_metadata: { full_name: fullName || "", role, tim: tim || "" },
      });
      if (createErr) {
        return res.status(400).json({ success: false, error: createErr.message });
      }

      const profilePayload = {
        id: created.user.id,
        email: created.user.email,
        full_name: fullName || "",
        role,
        tim: tim || "",
        ...(allowedMenus ? { allowed_menus: allowedMenus } : {}),
      };
      await adminClient.from("profiles").upsert(profilePayload);
      return res.status(201).json({ success: true, user: created.user });
    }

    // PATCH /api/admin-users (Reset password / update user by admin)
    if (req.method === "PATCH") {
      const { userId, password, updates } = req.body || {};
      if (!userId) {
        return res.status(400).json({ success: false, error: "Parameter 'userId' wajib disertakan." });
      }
      if (password) {
        const { error: pwdErr } = await adminClient.auth.admin.updateUserById(userId, { password });
        if (pwdErr) return res.status(400).json({ success: false, error: pwdErr.message });
      }
      if (updates && typeof updates === "object") {
        const { error: upErr } = await adminClient.from("profiles").update(updates).eq("id", userId);
        if (upErr) return res.status(400).json({ success: false, error: upErr.message });
      }
      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ success: false, error: "Method tidak didukung." });
  } catch (err) {
    return res.status(500).json({ success: false, error: err?.message || "Kesalahan server." });
  }
}
