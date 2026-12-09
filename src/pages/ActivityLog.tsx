import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { supabase, isConfigured } from "../lib/supabase";
import { Card, Empty, inputCls, Badge } from "../components/ui";

interface LogRow {
  id: string; actor_id?: string | null; actor_email?: string | null;
  action: string; entity: string; entity_id?: string | null;
  details?: Record<string, unknown> | null; created_at: string;
  source: "activity_logs" | "audit_logs";
}

export default function ActivityLog() {
  const { session, roles, loading } = useAuth();
  const { t } = useLang();
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [source, setSource] = useState<"activity_logs" | "audit_logs" | "none">("none");
  const [loaded, setLoaded] = useState(false);
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    if (!session || !roles.includes("super_admin")) return;
    let cancelled = false;
    (async () => {
      if (isConfigured && supabase) {
        // Primary: the app-facing activity_logs (migration 015).
        const r = await supabase.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(500);
        if (!cancelled && !r.error && r.data) {
          setLogs(r.data.map((x: any) => ({ id: x.id, actor_id: x.actor_id, actor_email: x.actor_email || undefined, action: x.action, entity: x.entity, entity_id: x.entity_id || undefined, details: x.details || undefined, created_at: (x.created_at || "").slice(0, 19).replace("T", " "), source: "activity_logs" as const })));
          setSource("activity_logs");
          setLoaded(true);
          return;
        }
        // Fallback: the 001 audit_logs table. Never invent entries — only
        // rows that actually exist in the database are shown.
        const r2 = await supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(500);
        if (!cancelled && !r2.error && r2.data) {
          setLogs(r2.data.map((x: any) => ({ id: x.id, actor_id: x.actor_id, actor_email: undefined, action: x.action, entity: x.entity, entity_id: x.entity_id || undefined, details: x.details || undefined, created_at: (x.created_at || "").slice(0, 19).replace("T", " "), source: "audit_logs" as const })));
          setSource("audit_logs");
          setLoaded(true);
          return;
        }
      }
      if (!cancelled) setLoaded(true);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, roles.join(",")]);

  const filtered = useMemo(() => logs.filter((l) => {
    const q = actor.trim().toLowerCase();
    if (q && !(l.actor_email || "").toLowerCase().includes(q) && !(l.actor_id || "").toLowerCase().includes(q)) return false;
    const a = action.trim().toLowerCase();
    if (a && !l.action.toLowerCase().includes(a) && !l.entity.toLowerCase().includes(a)) return false;
    const d = (l.created_at || "").slice(0, 10);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  }), [logs, actor, action, from, to]);

  const actors = useMemo(() => [...new Set(logs.map((l) => l.actor_email || l.actor_id || "").filter(Boolean))], [logs]);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!roles.includes("super_admin")) return <Navigate to="/dashboard" replace />;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("অ্যাক্টিভিটি লগ", "Activity log")}</h1>
      <Card>
        <p className="text-sm text-slate-600">{t("এই লগ শুধুমাত্র super_admin দেখতে পারেন। লগ শুধু যোগ হয় — কখনো মোছা যায় না (append-only)।", "Only super_admin can view this log. Entries are append-only — they can never be deleted.")}</p>
        <p className="text-xs text-slate-500 mt-1">
          {source === "activity_logs" && t("উৎস: activity_logs (মাইগ্রেশন ০১৫)।", "Source: activity_logs (migration 015).")}
          {source === "audit_logs" && t("উৎস: audit_logs (মাইগ্রেশন ০০১) — activity_logs টেবিল এখনো পাওয়া যায়নি, তাই পুরনো লগ দেখানো হচ্ছে।", "Source: audit_logs (migration 001) — the activity_logs table was not found yet, so the legacy log is shown.")}
          {source === "none" && loaded && t("কোনো লগ টেবিল পাওয়া যায়নি বা কোনো লগ নেই। মাইগ্রেশন ০১৫ চালানোর পর এখানে লগ দেখা যাবে।", "No log table was found, or there are no logs yet. Logs will appear here after migration 015 is applied.")}
        </p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
          <label className="text-sm">{t("কার্যকারী (অভিনেতা)", "Actor")}
            <input className={inputCls + " mt-1"} list="activity-actors" placeholder={t("ইমেইল বা আইডি", "Email or ID")} value={actor} onChange={(e) => setActor(e.target.value)} />
            <datalist id="activity-actors">{actors.map((a) => <option key={a} value={a} />)}</datalist>
          </label>
          <label className="text-sm">{t("কাজ / এনটিটি", "Action / entity")}
            <input className={inputCls + " mt-1"} placeholder={t("যেমন: create, notice", "e.g. create, notice")} value={action} onChange={(e) => setAction(e.target.value)} />
          </label>
          <label className="text-sm">{t("শুরু", "From")}
            <input type="date" className={inputCls + " mt-1"} value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="text-sm">{t("শেষ", "To")}
            <input type="date" className={inputCls + " mt-1"} value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
      </Card>
      <Card>
        <div className="flex items-center gap-2 mb-2">
          <h2 className="font-bold">{t("লগ তালিকা", "Log entries")}</h2>
          <Badge tone="blue">{filtered.length}</Badge>
        </div>
        {filtered.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b">
                <th className="py-2 pr-3 font-semibold text-slate-600">{t("সময়", "When")}</th>
                <th className="py-2 pr-3 font-semibold text-slate-600">{t("কে", "Who")}</th>
                <th className="py-2 pr-3 font-semibold text-slate-600">{t("কাজ", "Action")}</th>
                <th className="py-2 pr-3 font-semibold text-slate-600">{t("এনটিটি", "Entity")}</th>
                <th className="py-2 pr-3 font-semibold text-slate-600">{t("বিস্তারিত", "Details")}</th>
              </tr></thead>
              <tbody>
                {filtered.map((l) => (
                  <tr key={l.id} className="border-b last:border-0 align-top">
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-500">{l.created_at}</td>
                    <td className="py-2 pr-3">{l.actor_email || l.actor_id || "—"}</td>
                    <td className="py-2 pr-3"><Badge tone="slate">{l.action}</Badge></td>
                    <td className="py-2 pr-3">{l.entity}{l.entity_id ? <span className="text-xs text-slate-400 block">{String(l.entity_id).slice(0, 8)}…</span> : ""}</td>
                    <td className="py-2 pr-3 text-slate-600 break-words">{l.details ? JSON.stringify(l.details) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text={loaded ? t("কোনো লগ এন্ট্রি পাওয়া যায়নি।", "No log entries found.") : t("লোড হচ্ছে...", "Loading...")} />}
      </Card>
    </div>
  );
}
