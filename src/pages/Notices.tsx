import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, mutate, uid } from "../lib/store";
import { Card, Empty, inputCls, btnPrimary, Badge } from "../components/ui";

export default function Notices() {
  const { session, roles, loading } = useAuth();
  const { t } = useLang();
  const [db, setDb] = useState(getDB());
  const [title, setTitle] = useState(""); const [body, setBody] = useState("");
  const staff = roles.some((r) => ["super_admin", "admin"].includes(r));
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("নোটিশ বোর্ড", "Notice board")}</h1>
      <div className="grid md:grid-cols-2 gap-4">
        <Card>{db.notices.length ? db.notices.map((n) => <div key={n.id} className="py-3 border-b last:border-0"><div className="flex gap-2 items-center"><b>{n.title}</b>{n.pinned && <Badge tone="amber">{t("গুরুত্বপূর্ণ", "Pinned")}</Badge>}</div><p className="text-sm text-slate-600 mt-1">{n.body}</p><p className="text-xs text-slate-400 mt-1">{n.date}</p></div>) : <Empty text={t("কোনো নোটিশ নেই।", "No notices.")} />}</Card>
        {staff && <Card><h2 className="font-bold mb-3">{t("নতুন নোটিশ", "New notice")}</h2><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); mutate((d) => { d.notices.unshift({ id: uid(), title, body, date: new Date().toISOString().slice(0, 10), pinned: false }); }); setDb({ ...getDB() }); setTitle(""); setBody(""); }}>
          <input className={inputCls} placeholder={t("শিরোনাম *", "Title *")} value={title} onChange={(e) => setTitle(e.target.value)} required />
          <textarea className={inputCls} rows={4} placeholder={t("বিস্তারিত", "Details")} value={body} onChange={(e) => setBody(e.target.value)} />
          <button className={btnPrimary}>{t("প্রকাশ করুন", "Publish")}</button></form></Card>}
      </div>
    </div>
  );
}
