import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

export type Role = "super_admin" | "admin" | "accountant" | "teacher" | "student" | "guardian";
type Ctx = { session: Session | null; roles: Role[]; loading: boolean; signOut: () => Promise<void> };

const AuthCtx = createContext<Ctx>({ session: null, roles: [], loading: false, signOut: async () => {} });
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [rolesState, setRolesState] = useState<{ uid: string; roles: Role[] } | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id;
  useEffect(() => {
    if (!supabase || !uid) return;
    let cancelled = false;
    // Roles via the SECURITY DEFINER my_roles() RPC first (RLS-proof),
    // falling back to the direct user_roles read.
    supabase.rpc("my_roles").then(({ data, error }) => {
      if (cancelled) return;
      if (!error && Array.isArray(data)) {
        setRolesState({ uid, roles: data as Role[] });
      } else {
        supabase.from("user_roles").select("role").eq("user_id", uid)
          .then(({ data: d2 }) => { if (!cancelled) setRolesState({ uid, roles: (d2 ?? []).map((r) => r.role as Role) }); });
      }
    });
    return () => { cancelled = true; };
  }, [uid]);

  const rolesReady = !uid || rolesState?.uid === uid;
  const roles = uid && rolesState?.uid === uid ? rolesState.roles : [];
  const signOut = async () => { await supabase?.auth.signOut(); };

  return <AuthCtx.Provider value={{ session, roles, loading: !ready || !rolesReady, signOut }}>{children}</AuthCtx.Provider>;
}
