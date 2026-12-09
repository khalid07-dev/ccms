import { useEffect, useState } from "react";
import { Navigate, useParams, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, type DB } from "../lib/store";
import { bdt } from "../lib/demo";
import { Card, Badge, Empty, inputCls } from "../components/ui";

export default function Students() {
  const { session, loading } = useAuth();
  const { t, lang } = useLang();
  const { id } = useParams();
  const [db, setDb] = useState<DB>(getDB());
  const [q, setQ] = useState("");
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (id) {
    const s = db.students.find((x) => x.id === id);
    if (!s) return <p>{t("শিক্ষার্থী পাওয়া যায়নি।", "Student not found.")}</p>;
    const paid = db.payments.filter((p) => p.student_id === s.id).reduce((a, p) => a + p.amount, 0);
    const batch = db.batches.find((b) => b.id === s.batch_id);
    const results = db.examResults.filter((r) => r.student_id === s.id);
    const att = db.attendance.filter((a) => a.student_id === s.id);
    const present = att.filter((a) => a.status !== "absent").length;
    return (
      <div className="space-y-5">
        <Link to="/students" className="text-royal text-sm">← {t("সব শিক্ষার্থী", "All students")}</Link>
        <Card><h1 className="text-2xl font-bold text-navy">{s.full_name}</h1>
          <p className="text-slate-500 mt-1">{s.student_id} · {s.mobile} · {s.email || ""}</p>
          <p className="text-sm mt-2">{s.institution} · {s.class_level} · {s.group_name} · {batch?.name || ""}</p>
          <Badge tone={s.status === "active" ? "green" : "slate"}>{s.status}</Badge></Card>
        <div className="grid md:grid-cols-3 gap-4">
          <Card><h3 className="font-bold">{t("ফি", "Fees")}</h3><p className="mt-2 text-sm">{t("মোট পরিশোধ:", "Total paid:")} <b>{bdt(paid, lang)}</b></p>{db.payments.filter((p) => p.student_id === s.id).map((p) => <p key={p.id} className="text-sm text-slate-500">{p.date} — {bdt(p.amount, lang)} ({p.method}) · {p.receipt_no}</p>)}</Card>
          <Card><h3 className="font-bold">{t("উপস্থিতি", "Attendance")}</h3><p className="mt-2 text-sm">{att.length ? `${present}/${att.length} ${t("দিন উপস্থিত", "days present")}` : t("কোনো রেকর্ড নেই।", "No records.")}</p></Card>
          <Card><h3 className="font-bold">{t("পরীক্ষার ফল", "Exam results")}</h3>{results.length ? results.map((r) => { const e = db.exams.find((x) => x.id === r.exam_id); return <p key={r.id} className="text-sm mt-1">{e?.title} — <b>{r.marks}/{e?.total_marks}</b></p>; }) : <p className="text-sm text-slate-500 mt-2">{t("কোনো ফল নেই।", "No results.")}</p>}</Card>
        </div>
      </div>
    );
  }
  const list = db.students.filter((s) => !q || s.full_name.includes(q) || s.mobile.includes(q) || s.student_id.includes(q));
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("শিক্ষার্থী", "Students")}</h1>
      <input className={inputCls + " max-w-sm"} placeholder={t("নাম / মোবাইল / আইডি দিয়ে খুঁজুন", "Search by name, mobile or ID")} value={q} onChange={(e) => setQ(e.target.value)} />
      <Card>{list.length ? list.map((s) => (
        <Link key={s.id} to={`/students/${s.id}`} className="flex flex-wrap justify-between gap-2 py-3 border-b last:border-0 hover:bg-slate-50">
          <span><b>{s.full_name}</b> <span className="text-slate-400">· {s.student_id}</span><br /><span className="text-sm text-slate-500">{s.mobile} · {s.class_level} · {s.institution}</span></span>
          <Badge tone={s.status === "active" ? "green" : "slate"}>{s.status}</Badge>
        </Link>
      )) : <Empty text={t("কোনো শিক্ষার্থী পাওয়া যায়নি।", "No students found.")} />}</Card>
    </div>
  );
}
