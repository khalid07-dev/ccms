import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, uid, type DB } from "../lib/store";
import { bnNum } from "../lib/demo";
import { Card, Empty, inputCls, btnPrimary } from "../components/ui";

export default function Exams() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [title, setTitle] = useState(""); const [subject, setSubject] = useState(""); const [batchId, setBatchId] = useState("b1"); const [total, setTotal] = useState("50");
  const [selExam, setSelExam] = useState("");
  const [marks, setMarks] = useState<Record<string, string>>({});
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));
  function addExam(e: FormEvent) { e.preventDefault(); mutate((d) => { d.exams.push({ id: uid(), title, subject, batch_id: batchId, date: new Date().toISOString().slice(0, 10), total_marks: Number(total) || 100 }); }); setDb({ ...getDB() }); setTitle(""); setSubject(""); }
  function saveMarks() { if (!selExam) return; mutate((d) => { d.examResults = d.examResults.filter((r) => r.exam_id !== selExam); Object.entries(marks).forEach(([sid, m]) => { if (m !== "") d.examResults.push({ id: uid(), exam_id: selExam, student_id: sid, marks: Number(m) || 0 }); }); }); setDb({ ...getDB() }); }
  const exam = db.exams.find((x) => x.id === selExam);
  const examStudents = exam ? db.students.filter((s) => s.batch_id === exam.batch_id) : [];
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("পরীক্ষা ও ফলাফল", "Exams & Results")}</h1>
      <div className="grid md:grid-cols-2 gap-4">
        <Card><h2 className="font-bold mb-3">{t("পরীক্ষার তালিকা", "Exam list")}</h2>
          {db.exams.length ? db.exams.map((e) => { const res = db.examResults.filter((r) => r.exam_id === e.id); const avg = res.length ? Math.round(res.reduce((a, r) => a + r.marks, 0) / res.length) : null; return (
            <button key={e.id} onClick={() => setSelExam(e.id)} className={`w-full text-left py-3 border-b last:border-0 ${selExam === e.id ? "bg-slate-50" : ""}`}>
              <b>{e.title}</b><p className="text-sm text-slate-500">{e.subject} · {e.date} · {t("মোট", "Total")} {bnNum(e.total_marks, lang)} {avg !== null ? `· ${t("গড়", "Avg")} ${bnNum(avg, lang)}` : ""}</p>
            </button>); }) : <Empty text={t("কোনো পরীক্ষা নেই।", "No exams.")} />}
        </Card>
        {staff && <Card><h2 className="font-bold mb-3">{t("নতুন পরীক্ষা", "New exam")}</h2>
          <form onSubmit={addExam} className="space-y-3">
            <input className={inputCls} placeholder={t("পরীক্ষার নাম *", "Exam name *")} value={title} onChange={(e) => setTitle(e.target.value)} required />
            <input className={inputCls} placeholder={t("বিষয়", "Subject")} value={subject} onChange={(e) => setSubject(e.target.value)} />
            <select className={inputCls} value={batchId} onChange={(e) => setBatchId(e.target.value)}>{db.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
            <input className={inputCls} type="number" placeholder={t("মোট নম্বর", "Total marks")} value={total} onChange={(e) => setTotal(e.target.value)} />
            <button className={btnPrimary}>{t("যোগ করুন", "Add")}</button>
          </form></Card>}
      </div>
      {exam && (
        <Card><h2 className="font-bold mb-3">{exam.title} — {t("নম্বর দিন", "Enter marks")}</h2>
          {examStudents.map((s) => { const r = db.examResults.find((x) => x.exam_id === exam.id && x.student_id === s.id); return (
            <div key={s.id} className="flex justify-between items-center gap-2 py-2 border-b last:border-0"><span>{s.full_name}</span>
              {staff ? <input className="w-24 border rounded-lg px-2 py-1 text-right" type="number" min={0} max={exam.total_marks} placeholder="—" value={marks[s.id] ?? (r ? String(r.marks) : "")} onChange={(e) => setMarks((m) => ({ ...m, [s.id]: e.target.value }))} /> : <b>{r ? `${bnNum(r.marks, lang)}/${bnNum(exam.total_marks, lang)}` : "—"}</b>}
            </div>); })}
          {staff && <button onClick={saveMarks} className={`${btnPrimary} mt-4`}>{t("নম্বর সংরক্ষণ করুন", "Save marks")}</button>}
        </Card>
      )}
    </div>
  );
}
