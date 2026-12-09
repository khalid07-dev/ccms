import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, mutate, uid } from "../lib/store";
import { Card, Empty, inputCls, btnPrimary } from "../components/ui";

export default function Materials() {
  const { session, roles, loading } = useAuth();
  const { t } = useLang();
  const [db, setDb] = useState(getDB());
  const [title, setTitle] = useState(""); const [subject, setSubject] = useState(""); const [type, setType] = useState("PDF নোট");
  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("স্টাডি ম্যাটেরিয়াল", "Study materials")}</h1>
      <div className="grid md:grid-cols-2 gap-4">
        <Card>{db.materials.length ? db.materials.map((m) => <div key={m.id} className="py-3 border-b last:border-0"><b>{m.title}</b><p className="text-sm text-slate-500">{m.subject} · {m.type} · {m.created_at}</p></div>) : <Empty text={t("কোনো ম্যাটেরিয়াল নেই।", "No materials.")} />}</Card>
        {staff && <Card><h2 className="font-bold mb-3">{t("নতুন ম্যাটেরিয়াল", "New material")}</h2><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); mutate((d) => { d.materials.unshift({ id: uid(), title, subject, type, created_at: new Date().toISOString().slice(0, 10) }); }); setDb({ ...getDB() }); setTitle(""); setSubject(""); }}>
          <input className={inputCls} placeholder={t("শিরোনাম *", "Title *")} value={title} onChange={(e) => setTitle(e.target.value)} required />
          <input className={inputCls} placeholder={t("বিষয়", "Subject")} value={subject} onChange={(e) => setSubject(e.target.value)} />
          <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}><option>PDF নোট</option><option>প্রশ্নপত্র</option><option>ভিডিও</option><option>অন্যান্য</option></select>
          <button className={btnPrimary}>{t("যোগ করুন", "Add")}</button></form></Card>}
      </div>
    </div>
  );
}
