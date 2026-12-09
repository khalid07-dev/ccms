import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, uid, type DB } from "../lib/store";
import { todayISO, bnNum } from "../lib/demo";
import { Card, Empty, btnPrimary } from "../components/ui";

export default function Attendance() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [batchId, setBatchId] = useState("b1");
  const [date, setDate] = useState(todayISO());
  const [marks, setMarks] = useState<Record<string, string>>({});
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const isTeacher = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));
  const students = db.students.filter((s) => s.batch_id === batchId);
  const saved = db.attendance.filter((a) => a.batch_id === batchId && a.date === date);
  function save() {
    mutate((d) => {
      d.attendance = d.attendance.filter((a) => !(a.batch_id === batchId && a.date === date));
      students.forEach((s) => d.attendance.push({ id: uid(), batch_id: batchId, date, student_id: s.id, status: (marks[s.id] as any) || "present" }));
    });
    setDb({ ...getDB() });
  }
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("উপস্থিতি", "Attendance")}</h1>
      <div className="flex gap-3 flex-wrap">
        <select className="border rounded-lg px-3 py-2 bg-white" value={batchId} onChange={(e) => setBatchId(e.target.value)}>{db.batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}</select>
        <input type="date" className="border rounded-lg px-3 py-2 bg-white" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <Card>
        {students.length ? students.map((s) => {
          const rec = saved.find((a) => a.student_id === s.id);
          const val = marks[s.id] || rec?.status || "present";
          return (
            <div key={s.id} className="flex flex-wrap justify-between items-center gap-2 py-3 border-b last:border-0">
              <span><b>{s.full_name}</b> <span className="text-slate-400 text-sm">· {s.student_id}</span></span>
              {isTeacher ? (
                <div className="flex gap-1">{(["present", "absent", "late"] as const).map((st) => (
                  <button key={st} onClick={() => setMarks((m) => ({ ...m, [s.id]: st }))} className={`px-3 py-1 rounded-full text-xs ${val === st ? "bg-navy text-white" : "bg-slate-100"}`}>{st === "present" ? t("উপস্থিত", "Present") : st === "absent" ? t("অনুপস্থিত", "Absent") : t("দেরি", "Late")}</button>
                ))}</div>
              ) : <span className="text-sm">{rec ? (rec.status === "present" ? t("উপস্থিত", "Present") : rec.status === "absent" ? t("অনুপস্থিত", "Absent") : t("দেরি", "Late")) : t("রেকর্ড নেই", "No record")}</span>}
            </div>
          );
        }) : <Empty text={t("এই ব্যাচে কোনো শিক্ষার্থী নেই।", "No students in this batch.")} />}
        {isTeacher && students.length > 0 && <button onClick={save} className={`${btnPrimary} mt-4`}>{t("উপস্থিতি সংরক্ষণ করুন", "Save attendance")}</button>}
      </Card>
      <p className="text-sm text-slate-500">{t("আজকের সংরক্ষিত:", "Saved today:")} {bnNum(saved.length, lang)} {t("জন", "students")}</p>
    </div>
  );
}
