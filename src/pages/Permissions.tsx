import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { supabase } from "../lib/supabase";
import {
  PERM_KEYS, PERM_LABELS, loadAdminRows, saveDemoAdminRows,
  type AdminPerms, type AdminRow,
} from "../lib/permissions";
import { Card, Badge, Empty, btnPrimary } from "../components/ui";

const LIMITS_BN = [
  "অ্যাডমিন অন্য অ্যাডমিন বানাতে পারবে না — শুধু super_admin পারবে।",
  "অ্যাডমিন super_admin বানাতে, বদলাতে বা সরাতে পারবে না।",
  "অ্যাডমিন সিস্টেম সিকিউরিটি সেটিংস (ভূমিকা, RLS, নিরাপত্তা) বদলাতে পারবে না।",
  "Super admin এর অনুমতি কখনো সীমিত করা যায় না।",
];
const LIMITS_EN = [
  "Admins cannot create other admins — only a super_admin can.",
  "Admins cannot create, change or remove a super_admin.",
  "Admins cannot change system security settings (roles, RLS, security).",
  "A super admin's permissions can never be limited.",
];

export default function Permissions() {
  const { session, loading, isSuperAdmin } = useAuth();
  const { t, lang } = useLang();
  const [rows, setRows] = useState<AdminRow[]>([]);
  const [draft, setDraft] = useState<Record<string, AdminPerms>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => { if (isSuperAdmin) loadAdminRows().then(setRows); }, [isSuperAdmin]);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!isSuperAdmin) return <Navigate to="/dashboard" replace />;

  const permLabel = (k: (typeof PERM_KEYS)[number]) => (lang === "bn" ? PERM_LABELS[k].bn : PERM_LABELS[k].en);
  const permsOf = (row: AdminRow) => draft[row.id] ?? row.permissions;

  async function saveRow(row: AdminRow) {
    if (row.is_super_admin) return;
    const perms = permsOf(row);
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
      setDraft((d) => { const c = { ...d }; delete c[row.id]; return c; });
      loadAdminRows().then(setRows);
    } catch (e) {
      setMsg(String((e as Error)?.message || e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("অ্যাডমিন অনুমতি", "Admin permissions")}</h1>

      <Card className="border-amber-200 bg-amber-50">
        <h2 className="font-bold text-amber-800">⚠ {t("অ্যাডমিনের সীমা", "Admin limits")}</h2>
        <ul className="text-sm text-amber-900 mt-2 space-y-1 list-disc pl-5">
          {(lang === "bn" ? LIMITS_BN : LIMITS_EN).map((l) => <li key={l}>{l}</li>)}
        </ul>
      </Card>

      {msg && <p className="text-sm text-slate-600">{msg}</p>}

      <Card className="!p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="px-4 py-3 font-semibold text-navy">{t("অ্যাডমিন", "Admin")}</th>
                {PERM_KEYS.map((k) => (
                  <th key={k} className="px-2 py-3 font-semibold text-navy text-center">{permLabel(k)}</th>
                ))}
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const perms = permsOf(row);
                const dirty = Boolean(draft[row.id]);
                return (
                  <tr key={row.id} className="border-t">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-semibold text-navy">{row.full_name || row.email}</p>
                      <p className="text-xs text-slate-500">{row.email}</p>
                      {row.is_super_admin && <Badge tone="red">{t("Super Admin", "Super Admin")}</Badge>}
                    </td>
                    {PERM_KEYS.map((k) => (
                      <td key={k} className="px-2 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={row.is_super_admin ? true : perms[k]}
                          disabled={row.is_super_admin}
                          onChange={(e) => setDraft({ ...draft, [row.id]: { ...perms, [k]: e.target.checked } })}
                          aria-label={`${row.email} — ${permLabel(k)}`}
                        />
                      </td>
                    ))}
                    <td className="px-4 py-3 whitespace-nowrap">
                      {!row.is_super_admin && (
                        <button onClick={() => saveRow(row)} disabled={busy || !dirty} className={btnPrimary + " !px-3 !py-1.5 text-sm disabled:opacity-40"}>
                          {t("সংরক্ষণ", "Save")}
                        </button>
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
    </div>
  );
}
