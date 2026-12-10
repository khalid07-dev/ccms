import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, isConfigured } from "../lib/supabase";
import { loadAdminPerms, type AdminPerms } from "../lib/permissions";
import { loadStudentSession, saveStudentSession, studentLogin, validateStudentSession, resetLocalDB, type StudentLoginResult, type StudentSession } from "../lib/store";

export type Role = "super_admin" | "admin" | "accountant" | "teacher" | "student" | "guardian";
// Two login kinds share this context:
//   - staff: Supabase Auth session (email + password) + roles from user_roles.
//   - student: roll-number login (migration 021) — a localStorage session
//     with NO Supabase session and NO staff permissions (roles stay empty).
type Ctx = { session: Session | null; roles: Role[]; loading: boolean; signOut: () => Promise<void>; perms: AdminPerms | null; isSuperAdmin: boolean; student: StudentSession | null; isStudentSession: boolean; studentLogin: (roll: string, password: string) => Promise<StudentLoginResult>; studentLogout: () => void };

const AuthCtx = createContext<Ctx>({ session: null, roles: [], loading: false, signOut: async () => {}, perms: null, isSuperAdmin: false, student: null, isStudentSession: false, studentLogin: async () => ({ ok: false, error: "" }), studentLogout: () => {} });
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [rolesState, setRolesState] = useState<{ uid: string; roles: Role[] } | null>(null);
  const [perms, setPerms] = useState<AdminPerms | null>(null);
  // Roll-number student session (localStorage; loads synchronously).
  // loadStudentSession() already drops expired sessions (24h TTL).
  const [student, setStudent] = useState<StudentSession | null>(() => loadStudentSession());
  const isStudentSession = !!student;

  // Revalidate a roll session against the server on load (migration 025):
  // if the student no longer exists or is no longer active, the session
  // ends. An inconclusive check (RPC not run yet / offline) keeps the
  // session — the 24h expiry above is still enforced client-side.
  useEffect(() => {
    if (!student) return;
    let cancelled = false;
    validateStudentSession(student.id).then((ok) => {
      if (!cancelled && ok === false) {
        setStudent(null);
        saveStudentSession(null);
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student?.id]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id;
  useEffect(() => {
    if (!supabase || !uid) return;
    const sb = supabase; // keep the non-null narrowing inside the callbacks
    let cancelled = false;
    // Roles via the SECURITY DEFINER my_roles() RPC first (RLS-proof),
    // falling back to the direct user_roles read.
    sb.rpc("my_roles").then(({ data, error }) => {
      if (cancelled) return;
      if (!error && Array.isArray(data)) {
        setRolesState({ uid, roles: data as Role[] });
      } else {
        sb.from("user_roles").select("role").eq("user_id", uid)
          .then(({ data: d2 }) => { if (!cancelled) setRolesState({ uid, roles: (d2 ?? []).map((r) => r.role as Role) }); });
      }
    });
    return () => { cancelled = true; };
  }, [uid]);

  const rolesReady = !uid || rolesState?.uid === uid;
  const roles = uid && rolesState?.uid === uid ? rolesState.roles : [];
  const isSuperAdmin = roles.includes("super_admin");

  // Admin (non-super_admin) permissions: loaded once roles are known, from
  // the `admins` table. A missing row means NO permissions (deny-by-default;
  // see canPerm) — the super_admin must create the row on the Admins page.
  // Super_admins and other roles never need a perms row.
  useEffect(() => {
    if (!rolesReady || !uid) { setPerms(null); return; }
    if (!roles.includes("admin") || roles.includes("super_admin")) { setPerms(null); return; }
    let cancelled = false;
    loadAdminPerms(session?.user.email).then((p) => { if (!cancelled) setPerms(p); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolesReady, uid, roles.join(",")]);

  const signOut = async () => {
    // Logging out ends BOTH kinds of login (a staff member and a student
    // never share a browser session here, but clearing both is the safe
    // default — a leftover student session must never survive a logout).
    setStudent(null);
    saveStudentSession(null);
    // In live mode the local DB cache may hold the previous user's live
    // rows (loadFromSupabase merges into localStorage). Drop it so the
    // next login starts from the clean demo seed instead of the previous
    // session's data — a student must never see a cached admin data set.
    if (isConfigured) resetLocalDB();
    await supabase?.auth.signOut();
  };

  const doStudentLogin = async (roll: string, password: string): Promise<StudentLoginResult> => {
    const r = await studentLogin(roll, password);
    if (r.ok && r.student) {
      // Same cache hygiene as signOut: never let a student session start
      // on top of a previous (staff) session's cached live rows.
      if (isConfigured) resetLocalDB();
      setStudent(r.student);
      saveStudentSession(r.student);
    }
    return r;
  };

  const studentLogout = () => {
    setStudent(null);
    saveStudentSession(null);
    if (isConfigured) resetLocalDB();
  };

  return <AuthCtx.Provider value={{ session, roles, loading: !ready || !rolesReady, signOut, perms, isSuperAdmin, student, isStudentSession, studentLogin: doStudentLogin, studentLogout }}>{children}</AuthCtx.Provider>;
}
