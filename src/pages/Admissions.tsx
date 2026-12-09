import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, approveAdmissionRPC, mutate, type DB } from "../lib/store";
import { Card, Badge, Empty, btnPrimary, btnGhost } from "../components/ui";
import { Navigate } from "react-router-dom";
import { isAdminRole } from "../components/Layout";

export default function Admissions() {
  const { session, roles, loading } = useAuth();
  const { t } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [filter, setFilter] = useState("all");
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!isAdminRole(roles)) return <Navigate to="/dashboard" replace />;
  const list = db.admissions.filter((a) => filter === "all" || a.status === filter);
  async function approve(id: string) { await approveAdmissionRPC(id); setDb({ ...getDB() }); }
  function reject(id: string) { mutate((d) => { const a = d.admissions.find((x) => x.id === id); if (a) a.status = "rejected"; }); setDb({ ...getDB() }); }
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("ভর্তি তালিকা", "Admissions")}</h1>
      <div className="flex gap-2 flex-wrap">{["all", "pending", "approved", "rejected"].map((f) => (
        <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 rounded-full text-sm ${filter === f ? "bg-navy text-white" : "bg-white border"}`}>{f === "all" ? t("সব", "All") : f === "pending" ? t("অপেক্ষমাণ", "Pending") : f === "approved" ? t("অনুমোদিত", "Approved") : t("বাতিল", "Rejected")}</button>
      ))}</div>
      <Card>
        {list.length ? list.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 border-b last:border-0">
            <div><p className="font-semibold">{a.student_name} <span className="text-slate-400 font-normal">· {a.application_no}</span></p>
            <p className="text-sm text-slate-500">{a.mobile} · {a.class_level} · {a.course_mode} · {a.created_at}</p></div>
            <div className="flex items-center gap-2">
              <Badge tone={a.status === "approved" ? "green" : a.status === "rejected" ? "red" : "amber"}>{a.status === "approved" ? t("অনুমোদিত", "Approved") : a.status === "rejected" ? t("বাতিল", "Rejected") : t("অপেক্ষমাণ", "Pending")}</Badge>
              {a.status === "pending" && (<><button onClick={() => approve(a.id)} className={btnPrimary}>{t("অনুমোদন", "Approve")}</button><button onClick={() => reject(a.id)} className={btnGhost}>{t("বাতিল", "Reject")}</button></>)}
            </div>
          </div>
        )) : <Empty text={t("কোনো আবেদন নেই।", "No applications.")} />}
      </Card>
      <p className="text-xs text-slate-500">{t("অনুমোদন করলে শিক্ষার্থীর রেকর্ড তৈরি হয় (Supabase-এ approve_admission ফাংশন, না থাকলে ডেমো মোডে স্থানীয়ভাবে)।", "Approving creates the student record (approve_admission in Supabase, or locally in demo mode).")}</p>
    </div>
  );
}
