import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { loadAdminPerms, type AdminPerms } from "../lib/permissions";

export type Role = "super_admin" | "admin" | "accountant" | "teacher" | "student" | "guardian";
type Ctx = { session: Session | null; roles: Role[]; loading: boolean; signOut: () => Promise<void>; perms: AdminPerms | null; isSuperAdmin: boolean };

const AuthCtx = createContext<Ctx>({ session: null, roles: [], loading: false, signOut: async () => {}, perms: null, isSuperAdmin: false });
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [rolesState, setRolesState] = useState<{ uid: string; roles: Role[] } | null>(null);
  const [perms, setPerms] = useState<AdminPerms | null>(null);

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
  // the `admins` table. A missing row means full default perms (see canPerm).
  // Super_admins and other roles never need a perms row.
  useEffect(() => {
    if (!rolesReady || !uid) { setPerms(null); return; }
    if (!roles.includes("admin") || roles.includes("super_admin")) { setPerms(null); return; }
    let cancelled = false;
    loadAdminPerms(session?.user.email).then((p) => { if (!cancelled) setPerms(p); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolesReady, uid, roles.join(",")]);

  const signOut = async () => { await supabase?.auth.signOut(); };

  return <AuthCtx.Provider value={{ session, roles, loading: !ready || !rolesReady, signOut, perms, isSuperAdmin }}>{children}</AuthCtx.Provider>;
}
