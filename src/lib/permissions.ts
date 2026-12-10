import { supabase } from "./supabase";

// Per-area permissions for an `admin` (not super_admin). A super_admin is
// never limited by these flags — see canPerm().
export type PermKey =
  | "can_students"
  | "can_teachers"
  | "can_courses"
  | "can_fees"
  | "can_quiz"
  | "can_content"
  | "can_routine"
  | "can_reports"
  | "can_attendance"
  | "can_exams"
  | "can_finance"
  | "can_settings"
  | "can_admins";

export type AdminPerms = Record<PermKey, boolean>;

export const PERM_KEYS: PermKey[] = [
  "can_students",
  "can_teachers",
  "can_courses",
  "can_fees",
  "can_quiz",
  "can_content",
  "can_routine",
  "can_reports",
  "can_attendance",
  "can_exams",
  "can_finance",
  "can_settings",
  "can_admins",
];

export const PERM_LABELS: Record<PermKey, { bn: string; en: string }> = {
  can_students: { bn: "শিক্ষার্থী", en: "Students" },
  can_teachers: { bn: "শিক্ষক", en: "Teachers" },
  can_courses: { bn: "কোর্স", en: "Courses" },
  can_fees: { bn: "ফি", en: "Fees" },
  can_quiz: { bn: "কুইজ", en: "Quiz" },
  can_content: { bn: "কনটেন্ট", en: "Content" },
  can_routine: { bn: "রুটিন", en: "Routine" },
  can_reports: { bn: "রিপোর্ট", en: "Reports" },
  can_attendance: { bn: "উপস্থিতি", en: "Attendance" },
  can_exams: { bn: "পরীক্ষা", en: "Exams" },
  can_finance: { bn: "অর্থ / হিসাব", en: "Finance" },
  can_settings: { bn: "সেটিংস", en: "Settings" },
  can_admins: { bn: "অ্যাডমিন পরিচালনা", en: "Admin management" },
};

export const DEFAULT_ADMIN_PERMS: AdminPerms = {
  can_students: true,
  can_teachers: true,
  can_courses: true,
  can_fees: true,
  can_quiz: true,
  can_content: true,
  can_routine: true,
  can_reports: true,
  can_attendance: true,
  can_exams: true,
  can_finance: true,
  can_settings: true,
  can_admins: true,
};

// Normalise a raw jsonb permissions value. DENY BY DEFAULT: a key that is
// missing from the stored row is denied (false) — an admin created before
// a key existed does NOT silently keep access to that area; the
// super_admin must grant it explicitly on the Permissions page.
export function normalizePerms(raw: unknown): AdminPerms {
  const out: AdminPerms = {
    can_students: false, can_teachers: false, can_courses: false,
    can_fees: false, can_quiz: false, can_content: false,
    can_routine: false, can_reports: false, can_attendance: false,
    can_exams: false, can_finance: false, can_settings: false,
    can_admins: false,
  };
  if (raw && typeof raw === "object") {
    for (const k of PERM_KEYS) {
      const v = (raw as Record<string, unknown>)[k];
      if (typeof v === "boolean") out[k] = v;
    }
  }
  return out;
}

// Load one admin's permissions from the `admins` table (Supabase-first).
// Returns null when Supabase is not configured, the row is missing, or the
// read fails (e.g. RLS) — callers treat null as "no permissions"
// (deny-by-default, see canPerm). A missing row must be fixed by the
// super_admin on the Admins page; it never silently grants access.
export async function loadAdminPerms(email: string | null | undefined): Promise<AdminPerms | null> {
  if (!supabase || !email) return null;
  const { data, error } = await supabase
    .from("admins")
    .select("permissions")
    .eq("email", email.toLowerCase())
    .single();
  if (error || !data) return null;
  return normalizePerms((data as { permissions?: unknown }).permissions);
}

export type RoleLike = string;

// ---------------------------------------------------------------------------
// Admin rows (shared by the Admins and Permissions pages)
// ---------------------------------------------------------------------------
export interface AdminRow {
  id: string;
  user_id?: string | null;
  email: string;
  full_name?: string | null;
  permissions: AdminPerms;
  // True when this email's auth user also holds the super_admin role.
  // Such rows are never editable/revocable from the UI (and the SQL
  // functions refuse them too).
  is_super_admin?: boolean;
}

export const DEMO_ADMINS_KEY = "ccms_admins_v1";

// Supabase-first list of admins; falls back to the local demo list when
// Supabase is not configured or the read fails.
export async function loadAdminRows(): Promise<AdminRow[]> {
  if (supabase) {
    const { data, error } = await supabase
      .from("admins")
      .select("id, user_id, email, full_name, permissions")
      .order("created_at", { ascending: true });
    if (!error && data) {
      // Super_admin user ids (readable by super_admin via user_roles RLS).
      let superIds = new Set<string>();
      const { data: sr } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "super_admin");
      if (sr) superIds = new Set(sr.map((r) => String(r.user_id)));
      return (data as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        user_id: (r.user_id as string | null) ?? null,
        email: String(r.email),
        full_name: (r.full_name as string | null) ?? null,
        permissions: normalizePerms(r.permissions),
        is_super_admin: r.user_id ? superIds.has(String(r.user_id)) : false,
      }));
    }
  }
  try {
    const raw = localStorage.getItem(DEMO_ADMINS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AdminRow[];
    return Array.isArray(parsed) ? parsed.map((r) => ({ ...r, permissions: normalizePerms(r.permissions) })) : [];
  } catch {
    return [];
  }
}

export function saveDemoAdminRows(rows: AdminRow[]): void {
  try {
    localStorage.setItem(DEMO_ADMINS_KEY, JSON.stringify(rows));
  } catch {
    /* ignore */
  }
}
export function canPerm(perms: AdminPerms | null, key: PermKey, roles: RoleLike[]): boolean {
  // super_admin is the root role and is never limited by these flags.
  if (roles.includes("super_admin")) return true;
  if (!roles.includes("admin")) return false;
  // DENY BY DEFAULT: an unknown/missing permission is denied. A missing
  // perms row (null) or a missing key denies access — the super_admin
  // must grant it explicitly. (Previously null perms fell back to
  // DEFAULT_ADMIN_PERMS, i.e. full access for any admin without a row.)
  if (!perms) return false;
  return perms[key] ?? false;
}
