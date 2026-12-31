import { createContext, useContext, useState, useEffect } from "react";
import { supabase, createUnpersistedClient } from "../lib/supabase";
import { isRestBackend, API_BASE_URL, AUTH_TOKEN_STORAGE_KEY } from "../services/config.js";

const AuthContext = createContext(null);
const IS_DEMO_MODE =
  typeof import.meta !== "undefined" &&
  import.meta.env?.VITE_ENABLE_DEMO_MODE === "true";

function getRestBaseUrl() {
  return (API_BASE_URL || "/api").replace(/\/+$/, "");
}

function getRestToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  async function fetchProfile(userId) {
    try {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).single();
      if (error) {
        console.error("fetchProfile error:", error.message);
        setProfile(null);
      } else {
        // Merge with local permissions cache if DB column not yet migrated
        let merged = { ...data };
        try {
          const cached = localStorage.getItem(`xnet_perms_${userId}`);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed.allowedMenus && !merged.allowed_menus) {
              merged.allowed_menus = parsed.allowedMenus;
            }
            if (parsed.role && merged.role === "user" && parsed.role !== "user") {
              merged.role = parsed.role;
            }
            if (parsed.tim && !merged.tim) {
              merged.tim = parsed.tim;
            }
          }
          if (!merged.tim && user?.user_metadata?.tim) {
            merged.tim = user.user_metadata.tim;
          }
        } catch  {
          // ignore
        }
        if (merged.email === 'ais@nexus.net') {
          if (!merged.tim) merged.tim = 'GATRA - AIS';
          if (merged.role === 'user') merged.role = 'teknisi';
          if (!merged.allowed_menus) merged.allowed_menus = ['/teknisi'];
        }
        setProfile(merged);
      }
    } catch (err) {
      console.error("fetchProfile exception:", err);
      setProfile(null);
    }
    setLoading(false);
  }

  useEffect(() => {
    console.log('[AUTH] Checking session...');
    let cachedDemo = null;
    if (IS_DEMO_MODE) {
      cachedDemo = localStorage.getItem("nexus_demo_session");
      if (cachedDemo) {
        try {
          const parsed = JSON.parse(cachedDemo);
          if (parsed.user && parsed.profile) {
            setUser(parsed.user);
            setProfile(parsed.profile);
            setLoading(false);
          }
        } catch  {}
      }
    } else {
      // Production mode: purge any forged or stale demo session
      localStorage.removeItem("nexus_demo_session");
    }

    if (isRestBackend()) {
      const token = getRestToken();
      if (!token) {
        if (!cachedDemo) setLoading(false);
        return;
      }
      fetch(`${getRestBaseUrl()}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(async (res) => {
          if (!res.ok) {
            localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
            setUser(null);
            setProfile(null);
            return;
          }
          const data = await res.json();
          setUser(data.user);
          setProfile(data.profile);
        })
        .catch((e) => console.error("[AUTH] REST session error:", e))
        .finally(() => setLoading(false));
      return;
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      console.log('[AUTH] Session:', session ? 'found' : 'none');
      if (session?.user) {
        setUser(session.user);
        fetchProfile(session.user.id);
      } else if (!cachedDemo) {
        setLoading(false);
      }
    }).catch(e => {
      console.error('[AUTH] getSession error:', e);
      if (!cachedDemo) setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      console.log('[AUTH] State change:', session ? 'found' : 'none');
      if (session?.user) {
        setUser(session.user);
        fetchProfile(session.user.id);
      } else if (!(IS_DEMO_MODE && localStorage.getItem("nexus_demo_session"))) {
        setUser(null);
        setProfile(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function signUp(email, password, fullName, role = "user", allowedMenus = null, tim = "") {
    if (isRestBackend()) {
      const resp = await fetch(`${getRestBaseUrl()}/admin-users`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getRestToken()}`,
        },
        body: JSON.stringify({ email, password, fullName, role, allowedMenus, tim }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(body?.error || `Gagal membuat akun (HTTP ${resp.status})`);
      return body;
    }

    // Gunakan unpersisted client agar sesi admin saat ini tidak terganti oleh user baru
    const client = profile?.role === "admin" ? createUnpersistedClient() : supabase;

    // Kirim role default aman ('user') ke auth.signUp agar trigger database Supabase
    // tidak gagal jika database memiliki constraint role lama (seperti profiles_role_check)
    let { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          role: "user",
          tim: tim || "",
        },
      },
    });

    // Jika terjadi "Database error saving new user" (akibat trigger database Supabase bermasalah/error),
    // lakukan retry pendaftaran tanpa options.data agar auth.users tetap berhasil dibuat
    if (error && error.message?.includes("Database error saving new user")) {
      console.warn("Auth trigger error detected, retrying without metadata...");
      const retry = await client.auth.signUp({
        email,
        password,
      });
      if (retry.error) throw retry.error;
      data = retry.data;
      error = null;
    } else if (error) {
      const isAlreadyRegistered =
        error.message?.toLowerCase().includes("already registered") ||
        error.message?.toLowerCase().includes("already in use") ||
        error.status === 400 ||
        error.status === 422;

      if (isAlreadyRegistered) {
        // Cek apakah user sudah ada di profiles
        const { data: existingProf } = await supabase
          .from("profiles")
          .select("*")
          .eq("email", email)
          .maybeSingle();

        if (existingProf) {
          // Profil sudah ada di tabel profiles! Perbarui info dan permissions
          try {
            await updateProfile(existingProf.id, {
              full_name: fullName,
              role,
              allowed_menus: allowedMenus,
              tim: tim || "",
            });
          } catch (e) {
            console.warn("Failed to auto-update existing profile:", e);
          }
          return { user: existingProf, isExisting: true };
        } else {
          // User ada di auth.users tetapi belum ada di profiles (orphaned auth)
          // Coba login dengan password yang dimasukkan untuk mengambil user.id
          try {
            const loginRes = await client.auth.signInWithPassword({ email, password });
            if (loginRes.data?.user) {
              const uId = loginRes.data.user.id;
              try {
                const payload = {
                  id: uId,
                  email,
                  full_name: fullName,
                  role: role === "admin" ? "admin" : "user",
                };
                await supabase.from("profiles").upsert(payload);
              } catch  {}

              try {
                localStorage.setItem(
                  `xnet_perms_${uId}`,
                  JSON.stringify({
                    role,
                    allowedMenus,
                    tim: tim || "",
                    updatedAt: new Date().toISOString(),
                  })
                );
              } catch  {}

              return { user: loginRes.data.user, isExisting: true, recovered: true };
            }
          } catch (loginErr) {
            console.warn("Auto-recovery signIn failed:", loginErr);
          }
        }
      }
      throw error;
    }

    // Insert/upsert profile directly
    if (data?.user) {
      try {
        const payload = {
          id: data.user.id,
          email,
          full_name: fullName,
          role,
          tim: tim || "",
        };
        if (allowedMenus) payload.allowed_menus = allowedMenus;

        const { error: upsertErr } = await supabase.from("profiles").upsert(payload);
        if (upsertErr) {
          console.warn("Retrying profile upsert with safe role:", upsertErr.message);
          // Fallback if role constraint, allowed_menus or tim column not yet migrated
          await supabase.from("profiles").upsert({
            id: data.user.id,
            email,
            full_name: fullName,
            role: role === "admin" ? "admin" : "user",
          });
        }
      } catch (err) {
        console.warn("Profile upsert exception:", err);
      }

      // Simpan ke cache lokal permissions & tim
      try {
        localStorage.setItem(
          `xnet_perms_${data.user.id}`,
          JSON.stringify({
            role,
            allowedMenus,
            tim: tim || "",
            updatedAt: new Date().toISOString(),
          })
        );
      } catch  {
        // ignore
      }
    }
    return data;
  }

  async function signIn(email, password) {
    const cleanEmail = (email || "").toLowerCase().trim();
    
    // Resolusi email alias ke akun cloud Supabase yang terdaftar & aktif
    let targetEmail = cleanEmail;
    if (cleanEmail === "admin@nexus.net") {
      targetEmail = "demo_admin@nexus.net";
    } else if (cleanEmail === "ais@nexus.net" || cleanEmail === "teknisi@nexus.net") {
      targetEmail = "gatra@nexus.net";
    }

    try {
      if (isRestBackend()) {
        const resp = await fetch(`${getRestBaseUrl()}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data?.error || "Invalid login credentials");
        localStorage.removeItem("nexus_demo_session");
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, data.token);
        setUser(data.user);
        setProfile(data.profile);
        return data;
      }

      // 1. Coba login ke cloud Supabase dengan target email
      let res = await supabase.auth.signInWithPassword({ email: targetEmail, password });
      
      // Jika targetEmail beda dan gagal, coba email asli
      if (res.error && targetEmail !== cleanEmail) {
        res = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      }

      if (res.error) throw res.error;

      if (res.data?.user) {
        // Berhasil terautentikasi ke Supabase Cloud secara live!
        localStorage.removeItem("nexus_demo_session");
        setUser(res.data.user);
        await fetchProfile(res.data.user.id);
        return res.data;
      }
      return res.data;
    } catch (err) {
      // Hanya izinkan fallback sesi demo lokal jika VITE_ENABLE_DEMO_MODE=true secara eksplisit
      if (!IS_DEMO_MODE) {
        throw err;
      }

      console.warn("[AUTH] Cloud login failed in DEMO mode, falling back to local demo profile:", err.message);

      if (cleanEmail === "admin@nexus.net" || cleanEmail === "demo_admin@nexus.net") {
        const demoUser = { id: "demo-admin-id", email: cleanEmail, user_metadata: { full_name: "Nexus Admin" } };
        const demoProf = { id: "demo-admin-id", email: cleanEmail, full_name: "Nexus Admin", role: "admin" };
        localStorage.setItem("nexus_demo_session", JSON.stringify({ user: demoUser, profile: demoProf }));
        setUser(demoUser);
        setProfile(demoProf);
        return { user: demoUser, session: { user: demoUser } };
      }
      if (cleanEmail === "ais@nexus.net" || cleanEmail === "gatra@nexus.net" || cleanEmail === "teknisi@nexus.net") {
        const demoUser = { id: "demo-teknisi-id", email: cleanEmail, user_metadata: { full_name: "Gatra (Ais)", tim: "GATRA - AIS" } };
        const demoProf = { id: "demo-teknisi-id", email: cleanEmail, full_name: "Gatra (Ais)", role: "teknisi", tim: "GATRA - AIS", allowed_menus: ["/teknisi"] };
        localStorage.setItem("nexus_demo_session", JSON.stringify({ user: demoUser, profile: demoProf }));
        setUser(demoUser);
        setProfile(demoProf);
        return { user: demoUser, session: { user: demoUser } };
      }
      throw err;
    }
  }

  async function signOut() {
    localStorage.removeItem("nexus_demo_session");
    localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    if (!isRestBackend()) {
      try {
        await supabase.auth.signOut();
      } catch  {}
    }
    setUser(null);
    setProfile(null);
  }

  async function deleteUser(userId) {
    if (isRestBackend()) {
      return deleteUserCompletely(userId);
    }
    const { error } = await supabase.from("profiles").delete().eq("id", userId);
    if (error) throw error;
  }

  async function deleteUserCompletely(userId) {
    if (isRestBackend()) {
      const resp = await fetch(`${getRestBaseUrl()}/admin-users?userId=${encodeURIComponent(userId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${getRestToken()}` },
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body?.error || `Gagal menghapus user (HTTP ${resp.status})`);
      }
      return;
    }

    // 1. Prioritaskan penghapusan penuh (profiles + auth.users) via Vercel API server-side
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (accessToken) {
        const resp = await fetch(`/api/admin-users?userId=${encodeURIComponent(userId)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (resp.ok) {
          return;
        }
        const errBody = await resp.json().catch(() => ({}));
        console.warn("[AUTH] /api/admin-users fallback:", errBody?.error || resp.status);
      }
    } catch (apiErr) {
      console.warn("[AUTH] /api/admin-users unreachable, fallback to profiles delete:", apiErr?.message);
    }

    // 2. Fallback: hapus dari tabel profiles jika SUPABASE_SERVICE_ROLE_KEY belum dipasang di Vercel
    const profileError = await supabase.from("profiles").delete().eq("id", userId);
    if (profileError.error) throw profileError.error;
  }

  async function updateProfile(userId, updates) {
    if (isRestBackend()) {
      const resp = await fetch(`${getRestBaseUrl()}/admin-users`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getRestToken()}`,
        },
        body: JSON.stringify({ userId, updates }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(body?.error || `Gagal memperbarui profil (HTTP ${resp.status})`);
      const savedData = body.data || updates;
      if (userId === user?.id) {
        setProfile((prev) => ({ ...prev, ...savedData }));
      }
      return savedData;
    }

    let savedData = null;
    try {
      const { data, error } = await supabase.from("profiles").update(updates).eq("id", userId).select().single();
      if (!error) {
        savedData = data;
      } else {
        console.warn("Direct updateProfile failed, using safe fallback:", error.message);
        const safeUpdates = { ...updates };
        if (safeUpdates.role && safeUpdates.role !== "admin" && safeUpdates.role !== "user") {
          safeUpdates.role = "user";
        }
        delete safeUpdates.allowed_menus;
        delete safeUpdates.tim;
        const { data: fallbackData, error: fbError } = await supabase.from("profiles").update(safeUpdates).eq("id", userId).select().single();
        if (fbError) throw fbError;
        savedData = { ...fallbackData, ...updates };
      }
    } catch (err) {
      throw err;
    }

    // Selalu perbarui cache lokal permissions
    try {
      const existingRaw = localStorage.getItem(`xnet_perms_${userId}`);
      const existing = existingRaw ? JSON.parse(existingRaw) : {};
      localStorage.setItem(
        `xnet_perms_${userId}`,
        JSON.stringify({
          ...existing,
          role: updates.role || savedData?.role || existing.role,
          allowedMenus: updates.allowed_menus || savedData?.allowed_menus || existing.allowedMenus,
          tim: updates.tim !== undefined ? updates.tim : (savedData?.tim || existing.tim || ""),
          updatedAt: new Date().toISOString(),
        })
      );
    } catch  {
      // ignore
    }

    if (userId === user?.id) {
      setProfile((prev) => ({ ...prev, ...savedData }));
    }
    return savedData;
  }

  async function resetPassword(email) {
    if (isRestBackend()) {
      throw new Error("Reset password mandiri via email belum aktif. Silakan hubungi Administrator untuk mereset password melalui menu Manajemen User.");
    }
    const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) throw error;
    return data;
  }

  async function changePassword(currentPassword, newPassword) {
    if (isRestBackend()) {
      const resp = await fetch(`${getRestBaseUrl()}/auth/change-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getRestToken()}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(body?.error || `Gagal mengganti password (HTTP ${resp.status})`);
      return body;
    }
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return data;
  }

  async function adminResetPassword(userId, newPassword) {
    if (!newPassword || String(newPassword).length < 6) {
      throw new Error("Password baru minimal 6 karakter.");
    }
    const token = isRestBackend()
      ? getRestToken()
      : (await supabase.auth.getSession())?.data?.session?.access_token;
    const baseUrl = isRestBackend() ? getRestBaseUrl() : "/api";
    const resp = await fetch(`${baseUrl}/admin-users`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token || ""}`,
      },
      body: JSON.stringify({ userId, password: newPassword }),
    });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(body?.error || `Gagal mereset password (HTTP ${resp.status})`);
    return body;
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        signIn,
        signUp,
        signOut,
        deleteUser,
        deleteUserCompletely,
        updateProfile,
        resetPassword,
        changePassword,
        adminResetPassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
