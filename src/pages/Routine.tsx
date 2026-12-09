import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB } from "../lib/store";
import { Card, Empty } from "../components/ui";
export default function Routine() {
  const { session, loading } = useAuth();
  const { t } = useLang();
  const db = getDB();
  const days = [...new Set(db.routines.map((r) => r.day))];
  const [day, setDay] = useState(days[0] || "");
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const list = db.routines.filter((r) => r.day === day);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("ক্লাস রুটিন", "Class routine")}</h1>
      <div className="flex gap-2 flex-wrap">{days.map((d) => <button key={d} onClick={() => setDay(d)} className={`px-3 py-1.5 rounded-full text-sm ${day === d ? "bg-navy text-white" : "bg-white border"}`}>{d}</button>)}</div>
      <Card>{list.length ? list.map((r, i) => (
        <div key={i} className="flex flex-wrap justify-between gap-2 py-3 border-b last:border-0"><span><b>{r.subject}</b> · {r.batch}</span><span className="text-sm text-slate-500">{r.time} · {r.teacher}</span></div>
      )) : <Empty text={t("এই দিনে কোনো ক্লাস নেই।", "No class on this day.")} />}</Card>
    </div>
  );
}
