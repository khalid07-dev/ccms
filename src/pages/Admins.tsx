import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { supabase } from "../lib/supabase";
import {
  DEFAULT_ADMIN_PERMS, PERM_KEYS, PERM_LABELS, loadAdminRows, saveDemoAdminRows,
  canPerm, type AdminPerms, type AdminRow,
} from "../lib/permissions";
import { Card, Badge, Empty, inputCls, btnPrimary, btnGhost } from "../components/ui";

const NO_ACCOUNT_MSG_BN = "oi email e ekhono kono auth account nei. Supabase Dashboard -> Authentication -> Add user theke oi email er account khulun (ar Dashboard -> Authentication -> Settings e sign-up bondho rakhun), tarpor ekhane admin banan.";
const NO_ACCOUNT_MSG_EN = "No auth account exists for that email yet. Create it in the Supabase Dashboard (Authentication -> Add user, with sign-ups disabled in Authentication -> Settings), then make them an admin here.";

export default function Admins() {
  const { session, roles, loading, isSuperAdmin, perms } = useAuth();
  const { t, lang } = useLang();
  const [rows, setRows] = useState<AdminRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [newPerms, setNewPerms] = useState<AdminPerms>({ ...DEFAULT_ADMIN_PERMS });
  const [editPerms, setEditPerms] = useState<Record<string, AdminPerms>>({});

  const refresh = () => { loadAdminRows().then(setRows); };
  useEffect(() => { if (isSuperAdmin) refresh(); }, [isSuperAdmin]);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!isSuperAdmin) return <Navigate to="/dashboard" replace />;
  // can_admins for completeness (super_admin always passes canPerm, so this
  // is a no-op for them — the isSuperAdmin check above is the real gate).
  if (!canPerm(perms, "can_admins", roles)) return <Navigate to="/dashboard" replace />;

  const permLabel = (k: (typeof PERM_KEYS)[number]) => (lang === "bn" ? PERM_LABELS[k].bn : PERM_LABELS[k].en);

  async function addAdmin() {
    const em = email.trim().toLowerCase();
    if (!em) { setMsg(t("ইমেইল দিন।", "Enter an email.")); return; }
    setBusy(true); setMsg("");
    try {
      if (supabase) {
        // The SQL function returns false when there is no auth account for
        // this email, or when the target is a super_admin.
        const { data, error } = await supabase.rpc("assign_admin_role", { p_email: em });
        if (error) throw error;
        if (data !== true) {
          setMsg(lang === "bn" ? NO_ACCOUNT_MSG_BN : NO_ACCOUNT_MSG_EN);
          setBusy(false);
          return;
        }
        if (fullName.trim()) {
          await supabase.from("admins").update({ full_name: fullName.trim() }).eq("email", em);
        }
        await supabase.rpc("set_admin_permissions", { p_email: em, p_perms: newPerms });
        setMsg(t("অ্যাডমিন যোগ হয়েছে।", "Admin added."));
      } else {
        if (rows.some((r) => r.email.toLowerCase() === em)) {
          setMsg(t("এই ইমেইল ইতিমধ্যে অ্যাডমিন।", "This email is already an admin."));
          setBusy(false);
          return;
        }
        const next = [...rows, { id: `demo-${Date.now()}`, email: em, full_name: fullName.trim() || null, permissions: { ...newPerms } }];
        saveDemoAdminRows(next);
        setRows(next);
        setMsg(t("অ্যাডমিন যোগ হয়েছে (ডেমো)।", "Admin added (demo)."));
      }
      setEmail(""); setFullName(""); setNewPerms({ ...DEFAULT_ADMIN_PERMS });
      refresh();
    } catch (e) {
      setMsg(t("অ্যাডমিন যোগ করা যায়নি।", "Could not add admin.") + " " + String((e as Error)?.message || e));
    } finally {
      setBusy(false);
    }
  }

  async function savePerms(row: AdminRow) {
    const perms = editPerms[row.id] ?? row.permissions;
    setBusy(true); setMsg("");
    try {
      if (supabase) {
        const { data, error } = await supabase.rpc("set_admin_permissions", { p_email: row.email, p_perms: perms });
        if (error) throw error;
        if (data !== true) { setMsg(t("এই অ্যাডমিনের অনুমতি বদলানো যাবে না।", "This admin's permissions cannot be changed.")); setBusy(false); return; }
        setMsg(t("অনুমতি সংরক্ষিত হয়েছে।", "Permissions saved."));
      } else {
        const next = rows.map((r) => (r.id === row.id ? { ...r, permissions: perms } : r));
        saveDemoAdminRows(next);
        setRows(next);
        setMsg(t("অনুমতি সংরক্ষিত হয়েছে (ডেমো)।", "Permissions saved (demo)."));
      }
      setEditPerms((m) => { const c = { ...m }; delete c[row.id]; return c; });
      refresh();
    } catch (e) {
      setMsg(String((e as Error)?.message || e));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(row: AdminRow) {
    if (row.is_super_admin) return; // UI guard; the SQL function refuses too.
    if (!window.confirm(t(`${row.email} কে অ্যাডমিন থেকে সরাবেন?`, `Remove ${row.email} as admin?`))) return;
    setBusy(true); setMsg("");
    try {
      if (supabase) {
        const { data, error } = await supabase.rpc("revoke_admin_role", { p_email: row.email });
        if (error) throw error;
        if (data !== true) { setMsg(t("এই অ্যাকাউন্টের অ্যাডমিন ভূমিকা সরানো যাবে না (হয়তো super_admin)।", "This account's admin role cannot be removed (it may be a super_admin).")); setBusy(false); return; }
        setMsg(t("অ্যাডমিন সরানো হয়েছে।", "Admin removed."));
      } else {
        const next = rows.filter((r) => r.id !== row.id);
        saveDemoAdminRows(next);
        setRows(next);
        setMsg(t("অ্যাডমিন সরানো হয়েছে (ডেমো)।", "Admin removed (demo)."));
      }
      refresh();
    } catch (e) {
      setMsg(String((e as Error)?.message || e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("অ্যাডমিন ব্যবস্থাপনা", "Admin management")}</h1>

      <Card className="border-amber-200 bg-amber-50">
        <h2 className="font-bold text-amber-800">⚠ {t("অ্যাডমিনের সীমা", "Admin limits")}</h2>
        <ul className="text-sm text-amber-900 mt-2 space-y-1 list-disc pl-5">
          <li>{t("অ্যাডমিন অন্য অ্যাডমিন বানাতে পারবে না — শুধু super_admin পারবে।", "Admins cannot create other admins — only a super_admin can.")}</li>
          <li>{t("অ্যাডমিন super_admin বানাতে, বদলাতে বা সরাতে পারবে না।", "Admins cannot create, change or remove a super_admin.")}</li>
          <li>{t("অ্যাডমিন সিস্টেম সিকিউরিটি সেটিংস (ভূমিকা, RLS, নিরাপত্তা) বদলাতে পারবে না।", "Admins cannot change system security settings (roles, RLS, security).")}</li>
          <li>{t("নতুন অ্যাডমিন বানাতে হলে ওই ইমেইলে আগে সাইটে অ্যাকাউন্ট থাকতে হবে।", "To make someone an admin, they must already have an account on the site with that email.")}</li>
        </ul>
      </Card>

      <Card>
        <h2 className="font-bold text-navy mb-3">{t("নতুন অ্যাডমিন যোগ করুন", "Add a new admin")}</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <input className={inputCls} type="email" placeholder={t("ইমেইল", "Email")} value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className={inputCls} placeholder={t("পুরো নাম", "Full name")} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          {PERM_KEYS.map((k) => (
            <label key={k} className="flex items-center gap-1.5 text-sm border rounded-lg px-3 py-1.5 cursor-pointer">
              <input type="checkbox" checked={newPerms[k]} onChange={(e) => setNewPerms({ ...newPerms, [k]: e.target.checked })} />
              {permLabel(k)}
            </label>
          ))}
        </div>
        <button onClick={addAdmin} disabled={busy} className={btnPrimary + " mt-4"}>{t("অ্যাডমিন যোগ করুন", "Add admin")}</button>
        {msg && <p className="text-sm mt-3 text-slate-600">{msg}</p>}
      </Card>

      <Card className="!p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="px-4 py-3 font-semibold text-navy">{t("অ্যাডমিন", "Admin")}</th>
                <th className="px-4 py-3 font-semibold text-navy">{t("অনুমতি", "Permissions")}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const perms = editPerms[row.id] ?? row.permissions;
                const dirty = Boolean(editPerms[row.id]);
                return (
                  <tr key={row.id} className="border-t align-top">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy">{row.full_name || row.email}</p>
                      <p className="text-xs text-slate-500">{row.email}</p>
                      {row.is_super_admin && <Badge tone="red" >{t("Super Admin", "Super Admin")}</Badge>}
                    </td>
                    <td className="px-4 py-3">
                      {row.is_super_admin ? (
                        <p className="text-xs text-slate-500">{t("Super admin এর সব অনুমতি আছে — বদলানো যায় না।", "A super admin has all permissions — cannot be changed.")}</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {PERM_KEYS.map((k) => (
                            <label key={k} className="flex items-center gap-1 text-xs border rounded-full px-2 py-1 cursor-pointer">
                              <input type="checkbox" checked={perms[k]} onChange={(e) => setEditPerms({ ...editPerms, [row.id]: { ...perms, [k]: e.target.checked } })} />
                              {permLabel(k)}
                            </label>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      {!row.is_super_admin && (
                        <>
                          <button onClick={() => savePerms(row)} disabled={busy || !dirty} className={btnPrimary + " !px-3 !py-1.5 text-sm mr-2 disabled:opacity-40"}>{t("সংরক্ষণ", "Save")}</button>
                          <button onClick={() => revoke(row)} disabled={busy} className="border border-red-200 text-red-700 px-3 py-1.5 rounded-lg text-sm hover:bg-red-50">{t("সরান", "Revoke")}</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <Empty text={t("কোনো অ্যাডমিন নেই।", "No admins yet.")} />}
        </div>
      </Card>
      <p className="text-xs text-slate-400">{t("বর্তমান ভূমিকা:", "Current roles:")} {roles.join(", ")}</p>
    </div>
  );
}
