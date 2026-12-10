import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { supabase, isConfigured } from "../lib/supabase";
import { getDB, loadFromSupabase, mutate, uid, findStudentByIdentity, logActivity, displayStudentId, type DB } from "../lib/store";
import { bnNum, todayISO, type Exam, type ExamResult } from "../lib/demo";
import { canPerm } from "../lib/permissions";
import { Card, Empty, inputCls, btnPrimary, btnGhost, Badge } from "../components/ui";

// Grade scale (documented in the UI below): % of total marks.
// A+ >=80 (GPA 5.0), A 70-79 (4.0), A- 60-69 (3.5), B 50-59 (3.0),
// C 40-49 (2.0), D 33-39 (1.0), F <33 (0.0). Pass mark is 33%.
export function gradeFor(marks: number, total: number): { grade: string; gpa: number; pct: number; pass: boolean } {
  const pct = total > 0 ? (marks / total) * 100 : 0;
  if (pct >= 80) return { grade: "A+", gpa: 5.0, pct, pass: true };
  if (pct >= 70) return { grade: "A", gpa: 4.0, pct, pass: true };
  if (pct >= 60) return { grade: "A-", gpa: 3.5, pct, pass: true };
  if (pct >= 50) return { grade: "B", gpa: 3.0, pct, pass: true };
  if (pct >= 40) return { grade: "C", gpa: 2.0, pct, pass: true };
  if (pct >= 33) return { grade: "D", gpa: 1.0, pct, pass: true };
  return { grade: "F", gpa: 0.0, pct, pass: false };
}

/** Merit positions for one exam: rank by marks desc; equal marks share a rank. */
export function meritRanks(results: ExamResult[]): Record<string, number> {
  const sorted = [...results].sort((a, b) => b.marks - a.marks);
  const ranks: Record<string, number> = {};
  let rank = 0;
  sorted.forEach((r, i) => { if (i === 0 || r.marks !== sorted[i - 1].marks) rank = i + 1; ranks[r.student_id] = rank; });
  return ranks;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (id: string) => UUID_RE.test(id);

// ---- Supabase-first helpers (never throw; null/false = demo fallback) ------
async function saveExamToSupabase(exam: Exam): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    // Full payload (022 columns: course_id + mode). If the 022 migration
    // has not been run yet the insert fails on the unknown columns — retry
    // with the base payload so the exam still saves.
    const full: any = { title: exam.title, subject: exam.subject || "", batch_id: exam.batch_id && isUuid(exam.batch_id) ? exam.batch_id : null, course_id: exam.course_id && isUuid(exam.course_id) ? exam.course_id : null, mode: exam.mode || "offline", exam_date: exam.date, total_marks: exam.total_marks };
    const base: any = { title: exam.title, subject: exam.subject || "", batch_id: exam.batch_id && isUuid(exam.batch_id) ? exam.batch_id : null, exam_date: exam.date, total_marks: exam.total_marks };
    let res;
    if (exam.id && isUuid(exam.id)) {
      res = await supabase.from("exams").update(full).eq("id", exam.id).select("id").single();
      if (res.error) res = await supabase.from("exams").update(base).eq("id", exam.id).select("id").single();
    } else {
      res = await supabase.from("exams").insert(full).select("id").single();
      if (res.error) res = await supabase.from("exams").insert(base).select("id").single();
    }
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}
async function deleteExamFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase || !isUuid(id)) return false;
  try { const { error } = await supabase.from("exams").delete().eq("id", id); return !error; } catch { return false; }
}
async function saveMarksToSupabase(examId: string, rows: { student_id: string; marks: number }[]): Promise<{ ok: boolean; error?: string }> {
  if (!isConfigured || !supabase || !isUuid(examId)) return { ok: false, error: "Supabase সংযুক্ত নয়" };
  // Per-row UPSERT on the unique (exam_id, student_id) key — never
  // delete-then-insert. The old code deleted ALL results for the exam
  // first, so one bad row in the re-insert wiped every student's marks
  // for that exam. An upsert touches only the rows it is given, and a
  // failed row reports its error instead of showing success.
  const valid = rows.filter((r) => isUuid(r.student_id));
  if (!valid.length) return { ok: true };
  try {
    const { error } = await supabase.from("exam_results").upsert(
      valid.map((r) => ({ exam_id: examId, student_id: r.student_id, marks: r.marks })),
      { onConflict: "exam_id,student_id" },
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e: any) { return { ok: false, error: e?.message || "সংরক্ষণ ব্যর্থ হয়েছে" }; }
}

export default function Exams() {
  const { session, roles, loading, perms, student, isStudentSession } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [exams, setExams] = useState<Exam[]>(getDB().exams);
  const [results, setResults] = useState<ExamResult[]>(getDB().examResults);
  const [msg, setMsg] = useState("");
  // form
  const [title, setTitle] = useState(""); const [subject, setSubject] = useState("");
  const [courseId, setCourseId] = useState(""); const [mode, setMode] = useState<"offline" | "online">("offline");
  const [batchId, setBatchId] = useState("b1"); const [date, setDate] = useState(todayISO());
  const [total, setTotal] = useState("50"); const [editingId, setEditingId] = useState("");
  const [selExam, setSelExam] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [sheetStudent, setSheetStudent] = useState("");

  useEffect(() => {
    loadFromSupabase().then((d) => d && setDb({ ...d }));
    (async () => {
      if (!isConfigured || !supabase) return;
      try {
        const [ex, rs] = await Promise.all([
          supabase.from("exams").select("*").order("exam_date", { ascending: false }),
          supabase.from("exam_results").select("*"),
        ]);
        if (!ex.error && ex.data) setExams(ex.data.map((e: any) => ({ id: e.id, title: e.title, subject: e.subject || "", batch_id: e.batch_id || "", course_id: e.course_id || undefined, mode: (e.mode as "offline" | "online") || "offline", date: (e.exam_date || "").slice(0, 10), total_marks: Number(e.total_marks) || 100 })));
        if (!rs.error && rs.data) setResults(rs.data.map((r: any) => ({ id: r.id, exam_id: r.exam_id, student_id: r.student_id, marks: Number(r.marks) || 0 })));
      } catch { /* demo fallback already in state */ }
    })();
  }, []);
  // Keep the shared demo store in sync so other pages see the same data.
  useEffect(() => { mutate((d) => { d.exams = exams; d.examResults = results; }); setDb({ ...getDB() }); }, [exams, results]);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;
  // Perm gate (Phase D): super_admin always passes; an admin needs
  // can_exams. Teachers keep access — they create exams and enter marks —
  // and students keep access to their own result dashboard below (Phase D
  // part B); accountants / guardians are sent back to the dashboard.
  if (!canPerm(perms, "can_exams", roles) && !roles.includes("teacher") && !roles.includes("student") && !isStudentSession) return <Navigate to="/dashboard" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));

  // Current student (roll-number session first, then email / full name).
  const me = findStudentByIdentity(db, session, student);
  const myCourseIds = useMemo(() => {
    if (!me) return new Set<string>();
    const ids = new Set<string>();
    db.enrollments.filter((e) => e.student_id === me.id && e.status === "active").forEach((e) => ids.add(e.course_id));
    return ids;
  }, [db, me]);

  const exam = exams.find((x) => x.id === selExam);
  const examStudents = useMemo(() => {
    if (!exam) return [];
    return db.students.filter((s) => s.batch_id === exam.batch_id || db.enrollments.some((e) => e.student_id === s.id && e.batch_id === exam.batch_id && e.status === "active"));
  }, [db, exam]);
  const examResults = useMemo(() => (exam ? results.filter((r) => r.exam_id === exam.id) : []), [results, exam]);
  const ranks = useMemo(() => meritRanks(examResults), [examResults]);
  const stats = useMemo(() => {
    if (!exam || !examResults.length) return null;
    const ms = examResults.map((r) => r.marks);
    const avg = ms.reduce((a, b) => a + b, 0) / ms.length;
    const pass = examResults.filter((r) => gradeFor(r.marks, exam.total_marks).pass).length;
    return { avg, high: Math.max(...ms), low: Math.min(...ms), passPct: Math.round((pass / ms.length) * 100), count: ms.length };
  }, [exam, examResults]);

  // Analytics: per-subject average (across exams) + per-student average.
  const subjectAvg = useMemo(() => {
    const m = new Map<string, { sum: number; n: number }>();
    results.forEach((r) => { const e = exams.find((x) => x.id === r.exam_id); if (!e) return; const c = m.get(e.subject || "—") || { sum: 0, n: 0 }; c.sum += (r.marks / e.total_marks) * 100; c.n += 1; m.set(e.subject || "—", c); });
    return [...m.entries()].map(([subject, v]) => ({ subject, avg: v.sum / v.n })).sort((a, b) => b.avg - a.avg);
  }, [results, exams]);
  const studentAvg = useMemo(() => {
    const m = new Map<string, { sum: number; n: number }>();
    results.forEach((r) => { const e = exams.find((x) => x.id === r.exam_id); if (!e) return; const c = m.get(r.student_id) || { sum: 0, n: 0 }; c.sum += (r.marks / e.total_marks) * 100; c.n += 1; m.set(r.student_id, c); });
    return [...m.entries()].map(([sid, v]) => ({ student: db.students.find((s) => s.id === sid), avg: v.sum / v.n, n: v.n })).filter((x) => x.student).sort((a, b) => b.avg - a.avg);
  }, [results, exams, db]);

  const myResults = useMemo(() => (me ? results.filter((r) => r.student_id === me.id) : []), [results, me]);
  const myGpa = myResults.length ? (myResults.reduce((s, r) => { const e = exams.find((x) => x.id === r.exam_id); return s + (e ? gradeFor(r.marks, e.total_marks).gpa : 0); }, 0) / myResults.length) : null;

  const visibleExams = staff ? exams : exams.filter((e) => {
    if (!me) return false;
    const batch = db.batches.find((b) => b.id === e.batch_id);
    return (batch && myCourseIds.has(batch.course_id)) || db.enrollments.some((en) => en.student_id === me.id && en.batch_id === e.batch_id);
  });
  // Exams live under a course: an exam's course is its own course_id, or
  // its batch's course when the row predates migration 022.
  const courseOfExam = (e: Exam) => {
    if (e.course_id) return db.courses.find((c) => c.id === e.course_id);
    const batch = db.batches.find((b) => b.id === e.batch_id);
    return batch ? db.courses.find((c) => c.id === batch.course_id) : undefined;
  };
  const courseName = (e: Exam) => {
    const c = courseOfExam(e);
    return c ? (lang === "bn" ? c.title_bn : c.title_en) : t("কোর্স নির্ধারিত হয়নি", "No course assigned");
  };
  const filteredExams = courseFilter ? visibleExams.filter((e) => courseOfExam(e)?.id === courseFilter) : visibleExams;
  // Group the visible exams under their course, in course order.
  const examsByCourse = useMemo(() => {
    const groups = new Map<string, { name: string; exams: Exam[] }>();
    filteredExams.forEach((e) => {
      const c = courseOfExam(e);
      const key = c?.id || "none";
      const g = groups.get(key) || { name: c ? (lang === "bn" ? c.title_bn : c.title_en) : t("কোর্স নির্ধারিত হয়নি", "No course assigned"), exams: [] };
      g.exams.push(e);
      groups.set(key, g);
    });
    return [...groups.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredExams, db.courses, db.batches, lang]);

  function startEdit(e: Exam) {
    setEditingId(e.id); setTitle(e.title); setSubject(e.subject); setCourseId(courseOfExam(e)?.id || ""); setMode(e.mode || "offline"); setBatchId(e.batch_id); setDate(e.date); setTotal(String(e.total_marks));
  }
  function resetForm() { setEditingId(""); setTitle(""); setSubject(""); setCourseId(""); setMode("offline"); setBatchId(db.batches[0]?.id || "b1"); setDate(todayISO()); setTotal("50"); }
  async function saveExam(e: FormEvent) {
    e.preventDefault();
    const rec: Exam = { id: editingId || uid(), title: title.trim(), subject: subject.trim(), batch_id: batchId, course_id: courseId || undefined, mode, date, total_marks: Number(total) || 100 };
    if (!rec.title) return;
    const sbId = await saveExamToSupabase(rec);
    if (!sbId && isConfigured) {
      // Live mode: do not silently keep an exam Supabase rejected.
      setMsg(t("Supabase-এ সংরক্ষণ হয়নি — পরীক্ষাটি সংরক্ষিত হয়নি, আবার চেষ্টা করুন।", "Could not save to Supabase — the exam was not saved, please try again."));
      return;
    }
    if (sbId) void logActivity(editingId ? "update" : "create", "exam", sbId, { title: rec.title });
    const finalId = sbId || rec.id;
    setExams((prev) => editingId || sbId ? prev.map((x) => (x.id === editingId || x.id === sbId ? { ...rec, id: finalId } : x)).concat(prev.some((x) => x.id === editingId || x.id === sbId) ? [] : [{ ...rec, id: finalId }]) : [...prev, { ...rec, id: finalId }]);
    setMsg(sbId ? t("পরীক্ষা Supabase-এ সংরক্ষিত হয়েছে।", "Exam saved to Supabase.") : t("Supabase সংযুক্ত নয় — ডেমো মোডে সংরক্ষিত হয়েছে।", "Supabase not connected — saved in demo mode."));
    resetForm();
  }
  async function delExam(id: string) {
    if (!window.confirm(t("এই পরীক্ষা ও এর সব ফলাফল মুছে ফেলবেন?", "Delete this exam and all its results?"))) return;
    if (isConfigured && isUuid(id)) {
      const ok = await deleteExamFromSupabase(id);
      if (!ok) {
        setMsg(t("Supabase থেকে পরীক্ষা মুছা যায়নি — আবার চেষ্টা করুন।", "Could not delete the exam from Supabase — please try again."));
        return;
      }
    } else {
      await deleteExamFromSupabase(id);
    }
    void logActivity("delete", "exam", id, {});
    setExams((p) => p.filter((x) => x.id !== id)); setResults((p) => p.filter((r) => r.exam_id !== id));
    if (selExam === id) setSelExam("");
  }
  async function saveMarks() {
    if (!exam) return;
    const rows = examStudents.map((s) => ({ student_id: s.id, marks: marks[s.id] !== undefined && marks[s.id] !== "" ? Number(marks[s.id]) : (results.find((r) => r.exam_id === exam.id && r.student_id === s.id)?.marks ?? 0) })).filter((r) => marks[r.student_id] !== undefined || results.some((x) => x.exam_id === exam.id && x.student_id === r.student_id));
    const { ok, error } = await saveMarksToSupabase(exam.id, rows);
    if (!ok) {
      // The local results are NOT touched: the server still holds the old
      // marks, and showing the new ones would lie about what is saved.
      setMsg(t("নম্বর সংরক্ষণ হয়নি", "Marks were not saved.") + (error ? ` (${error})` : ""));
      return;
    }
    setResults((prev) => { const rest = prev.filter((r) => r.exam_id !== exam.id); rows.forEach((r) => rest.push({ id: uid(), exam_id: exam.id, student_id: r.student_id, marks: Math.max(0, Math.min(exam.total_marks, r.marks)) })); return rest; });
    setMarks({});
    void logActivity("update", "exam_results", exam.id, { title: exam.title, students: rows.length });
    setMsg(isConfigured ? t("নম্বর Supabase-এ সংরক্ষিত হয়েছে।", "Marks saved to Supabase.") : t("ডেমো মোডে নম্বর সংরক্ষিত হয়েছে।", "Marks saved in demo mode."));
  }
  function exportCsv() {
    if (!exam) return;
    const head = "Student ID,Name,Subject,Obtained,Total,Grade,GPA,Position\n";
    const lines = examResults.map((r) => { const s = db.students.find((x) => x.id === r.student_id); const g = gradeFor(r.marks, exam.total_marks); return [s ? displayStudentId(s) : "", `"${(s?.full_name || "").replace(/"/g, '""')}"`, `"${exam.subject}"`, r.marks, exam.total_marks, g.grade, g.gpa.toFixed(1), ranks[r.student_id] ?? ""].join(","); });
    const blob = new Blob(["\uFEFF" + head + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `results-${exam.title.replace(/[^\w-]+/g, "_")}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }

  const sheetStu = sheetStudent ? db.students.find((s) => s.id === sheetStudent) : undefined;
  const sheetResult = sheetStu && exam ? results.find((r) => r.exam_id === exam.id && r.student_id === sheetStu.id) : undefined;

  return (
    <div className="space-y-5">
      <style>{`@media print { body * { visibility: hidden; } #marksheet-print, #marksheet-print * { visibility: visible; } #marksheet-print { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
      <h1 className="text-2xl font-bold text-navy">{t("অফলাইন পরীক্ষা ও ফলাফল", "Offline Exams & Results")}</h1>
      {msg && <p className="text-sm bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg px-3 py-2">{msg}</p>}
      <p className="text-sm text-slate-600">{t("নিয়মিত পরীক্ষাগুলো অফলাইনে হয় — এডমিন/শিক্ষক এখানে নম্বর বসান, আর শিক্ষার্থীরা নিজের ফলাফল দেখে। পরীক্ষাগুলো কোর্সের আন্ডারে সাজানো থাকে।", "Regular exams are held offline — the admin/teacher enters the marks here, and students view their own results. Exams are organised under their course.")}</p>
      <p className="text-xs text-slate-500">{t("গ্রেড স্কেল: A+ ≥৮০% (GPA ৫.০), A ৭০–৭৯ (৪.০), A- ৬০–৬৯ (৩.৫), B ৫০–৫৯ (৩.০), C ৪০–৪৯ (২.০), D ৩৩–৩৯ (১.০), F <৩৩ (০.০)। পাস নম্বর ৩৩%। সমান নম্বরে মেধা অবস্থান একই হয়।", "Grade scale: A+ ≥80% (GPA 5.0), A 70–79 (4.0), A- 60–69 (3.5), B 50–59 (3.0), C 40–49 (2.0), D 33–39 (1.0), F <33 (0.0). Pass mark 33%. Equal marks share a merit position.")}</p>

      {!staff && me && (
        <Card><h2 className="font-bold mb-3">{t("আমার ফলাফল", "My results")} — {me.full_name} ({displayStudentId(me)}) {myGpa !== null && <Badge tone="green">GPA {myGpa.toFixed(2)}</Badge>}</h2>
          {myResults.length ? (() => {
            const groups = new Map<string, { name: string; rows: { r: ExamResult; e: Exam }[] }>();
            myResults.forEach((r) => {
              const e = exams.find((x) => x.id === r.exam_id);
              if (!e) return;
              const c = courseOfExam(e);
              const key = c?.id || "none";
              const g = groups.get(key) || { name: c ? (lang === "bn" ? c.title_bn : c.title_en) : t("কোর্স নির্ধারিত হয়নি", "No course assigned"), rows: [] };
              g.rows.push({ r, e });
              groups.set(key, g);
            });
            return [...groups.values()].map((g) => (
              <div key={g.name} className="mt-3 first:mt-0">
                <p className="text-xs font-bold text-royal uppercase tracking-wide">{g.name}</p>
                {g.rows.map(({ r, e }) => { const gr = gradeFor(r.marks, e.total_marks); const rk = meritRanks(results.filter((x) => x.exam_id === e.id))[me.id]; return (
                  <div key={r.id} className="flex flex-wrap justify-between gap-2 py-2 border-b last:border-0 text-sm"><span><b>{e.title}</b> · {e.subject} · {e.date}</span><span>{bnNum(r.marks, lang)}/{bnNum(e.total_marks, lang)} · {t("গ্রেড", "Grade")} <b>{gr.grade}</b> · GPA {gr.gpa.toFixed(1)} · {t("মেধা", "Merit")} {bnNum(rk ?? 0, lang)}</span></div>); })}
              </div>
            ));
          })() : <Empty text={t("এখনো কোনো ফলাফল নেই।", "No results yet.")} />}
        </Card>
      )}
      {!staff && !me && <Card><Empty text={t("আপনার ভর্তি তথ্য পাওয়া যায়নি — ফলাফল দেখতে আপনার অ্যাকাউন্টের ইমেইল/নামের সঙ্গে মিল থাকতে হবে।", "Your enrollment record was not found — your account email/name must match a student record to see results.")} /></Card>}

      <div className="grid md:grid-cols-2 gap-4">
        <Card><h2 className="font-bold mb-3">{t("পরীক্ষার তালিকা", "Exam list")}</h2>
          <div className="mb-3">
            <select className={inputCls} value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)} aria-label={t("কোর্স", "Course")}>
              <option value="">{t("সব কোর্স", "All courses")}</option>
              {db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}
            </select>
          </div>
          {examsByCourse.length ? examsByCourse.map((g) => (
            <div key={g.name} className="mt-3 first:mt-0">
              <p className="text-xs font-bold text-royal uppercase tracking-wide border-b pb-1">{g.name}</p>
              {g.exams.map((e) => { const res = results.filter((r) => r.exam_id === e.id); const avg = res.length ? Math.round(res.reduce((a, r) => a + r.marks, 0) / res.length) : null; return (
                <div key={e.id} className={`flex justify-between items-center gap-2 py-3 border-b last:border-0 ${selExam === e.id ? "bg-slate-50" : ""}`}>
                  <button onClick={() => { setSelExam(e.id); setMarks({}); setSheetStudent(""); }} className="text-left flex-1"><b>{e.title}</b><p className="text-sm text-slate-500">{e.subject} · {e.date} · {t("মোট", "Total")} {bnNum(e.total_marks, lang)} {avg !== null ? `· ${t("গড়", "Avg")} ${bnNum(avg, lang)}` : ""}</p></button>
                  <span className="shrink-0"><Badge tone={e.mode === "online" ? "blue" : "slate"}>{e.mode === "online" ? t("অনলাইন", "Online") : t("অফলাইন", "Offline")}</Badge></span>
                  {staff && <span className="flex gap-1 shrink-0"><button onClick={() => startEdit(e)} className="text-xs border rounded px-2 py-1">{t("সম্পাদনা", "Edit")}</button><button onClick={() => delExam(e.id)} className="text-xs border rounded px-2 py-1 text-red-600">{t("মুছুন", "Delete")}</button></span>}
                </div>); })}
            </div>
          )) : <Empty text={t("কোনো পরীক্ষা নেই।", "No exams.")} />}
        </Card>
        {staff && <Card><h2 className="font-bold mb-3">{editingId ? t("পরীক্ষা সম্পাদনা", "Edit exam") : t("নতুন পরীক্ষা", "New exam")}</h2>
          <form onSubmit={saveExam} className="space-y-3">
            <input className={inputCls} placeholder={t("পরীক্ষার নাম *", "Exam name *")} value={title} onChange={(e) => setTitle(e.target.value)} required />
            <input className={inputCls} placeholder={t("বিষয়", "Subject")} value={subject} onChange={(e) => setSubject(e.target.value)} />
            <label className="block text-sm text-slate-500">{t("কোর্স", "Course")}
              <select className={inputCls + " mt-1"} value={courseId} onChange={(e) => { setCourseId(e.target.value); const first = db.batches.find((b) => b.course_id === e.target.value); if (first) setBatchId(first.id); }}>
                <option value="">{t("কোর্স বাছুন", "Choose a course")}</option>
                {db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}
              </select>
            </label>
            <label className="block text-sm text-slate-500">{t("ধরন", "Type")}
              <select className={inputCls + " mt-1"} value={mode} onChange={(e) => setMode(e.target.value as "offline" | "online")}>
                <option value="offline">{t("অফলাইন (সাধারণ)", "Offline (usual)")}</option>
                <option value="online">{t("অনলাইন", "Online")}</option>
              </select>
            </label>
            <select className={inputCls} value={batchId} onChange={(e) => setBatchId(e.target.value)}>{db.batches.filter((b) => !courseId || b.course_id === courseId).map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}</select>
            <label className="block text-sm text-slate-500">{t("পরীক্ষার তারিখ", "Exam date")}<input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
            <input className={inputCls} type="number" min={1} placeholder={t("মোট নম্বর", "Total marks")} value={total} onChange={(e) => setTotal(e.target.value)} />
            <div className="flex gap-2"><button className={btnPrimary}>{editingId ? t("সংরক্ষণ করুন", "Save") : t("যোগ করুন", "Add")}</button>{editingId && <button type="button" onClick={resetForm} className={btnGhost}>{t("বাতিল", "Cancel")}</button>}</div>
          </form></Card>}
      </div>

      {exam && (
        <Card><div className="flex flex-wrap justify-between gap-2 items-center mb-3"><h2 className="font-bold">{exam.title} — {staff ? t("নম্বর দিন", "Enter marks") : t("ফলাফল", "Results")}</h2>
          {staff && examResults.length > 0 && <button onClick={exportCsv} className={btnGhost}>{t("CSV ডাউনলোড", "Download CSV")}</button>}</div>
          {stats && <p className="text-sm text-slate-600 mb-3">{t("গড়", "Avg")} {bnNum(Math.round(stats.avg * 10) / 10, lang)} · {t("সর্বোচ্চ", "Highest")} {bnNum(stats.high, lang)} · {t("সর্বনিম্ন", "Lowest")} {bnNum(stats.low, lang)} · {t("পাস", "Pass")} {bnNum(stats.passPct, lang)}% · {bnNum(stats.count, lang)} {t("জন", "students")}</p>}
          {examStudents.length ? examStudents.map((s) => { const r = results.find((x) => x.exam_id === exam.id && x.student_id === s.id); const g = r ? gradeFor(r.marks, exam.total_marks) : null; const canSee = staff || (me && me.id === s.id); if (!canSee) return null; return (
            <div key={s.id} className="flex flex-wrap justify-between items-center gap-2 py-2 border-b last:border-0 text-sm"><span>{s.full_name} <span className="text-slate-400">({displayStudentId(s)})</span></span>
              <span className="flex items-center gap-2">
                {staff ? <input className="w-24 border rounded-lg px-2 py-1 text-right" type="number" min={0} max={exam.total_marks} placeholder="—" value={marks[s.id] ?? (r ? String(r.marks) : "")} onChange={(e) => setMarks((m) => ({ ...m, [s.id]: e.target.value }))} /> : <b>{r ? `${bnNum(r.marks, lang)}/${bnNum(exam.total_marks, lang)}` : "—"}</b>}
                {g && <><Badge tone={g.pass ? "green" : "red"}>{g.grade}</Badge><span className="text-slate-500">GPA {g.gpa.toFixed(1)} · {t("মেধা", "Merit")} {bnNum(ranks[s.id] ?? 0, lang)}</span></>}
              </span>
            </div>); }) : <Empty text={t("এই ব্যাচে কোনো শিক্ষার্থী নেই।", "No students in this batch.")} />}
          {staff && <button onClick={saveMarks} className={`${btnPrimary} mt-4`}>{t("নম্বর সংরক্ষণ করুন", "Save marks")}</button>}
        </Card>
      )}

      {exam && (staff || me) && (
        <Card><h2 className="font-bold mb-3">{t("মার্কশিট (প্রিন্ট)", "Marksheet (print)")}</h2>
          <div className="flex flex-wrap gap-2 mb-3">
            <select className={inputCls} style={{ maxWidth: 320 }} value={sheetStudent} onChange={(e) => setSheetStudent(e.target.value)}>
              <option value="">{t("শিক্ষার্থী বেছে নিন", "Choose a student")}</option>
              {(staff ? examStudents : me ? [me] : []).map((s) => <option key={s.id} value={s.id}>{s.full_name} ({displayStudentId(s)})</option>)}
            </select>
            <button onClick={() => window.print()} disabled={!sheetResult} className={btnPrimary}>{t("প্রিন্ট করুন", "Print")}</button>
          </div>
          {sheetStu && sheetResult && (() => { const g = gradeFor(sheetResult.marks, exam.total_marks); return (
            <div id="marksheet-print" className="border rounded-xl p-5 max-w-xl bg-white">
              <h3 className="text-lg font-bold text-center">Contest Coaching</h3>
              <p className="text-center text-sm text-slate-500">{t("মার্কশিট", "Marksheet")} — {exam.title}</p>
              <div className="mt-4 space-y-1 text-sm">
                <p>{t("নাম", "Name")}: <b>{sheetStu.full_name}</b></p>
                <p>{t("শিক্ষার্থী আইডি", "Student ID")}: {displayStudentId(sheetStu)}</p>
                <p>{t("বিষয়", "Subject")}: {exam.subject}</p>
                <p>{t("পরীক্ষার তারিখ", "Exam date")}: {exam.date}</p>
                <p>{t("প্রাপ্ত নম্বর", "Obtained")}: <b>{bnNum(sheetResult.marks, lang)}</b> / {bnNum(exam.total_marks, lang)} ({bnNum(Math.round(g.pct), lang)}%)</p>
                <p>{t("গ্রেড", "Grade")}: <b>{g.grade}</b> · GPA {g.gpa.toFixed(1)} · {t("মেধা অবস্থান", "Merit position")}: <b>{bnNum(ranks[sheetStu.id] ?? 0, lang)}</b> · {g.pass ? t("পাস", "Pass") : t("ফেল", "Fail")}</p>
              </div>
            </div>); })()}
          {sheetStu && !sheetResult && <Empty text={t("এই শিক্ষার্থীর এই পরীক্ষায় কোনো ফলাফল নেই।", "This student has no result for this exam.")} />}
        </Card>
      )}

      {(staff || me) && (
        <div className="grid md:grid-cols-2 gap-4">
          <Card><h2 className="font-bold mb-3">{t("বিষয়ভিত্তিক গড় (শতাংশ)", "Subject-wise average (%)")}</h2>
            {subjectAvg.length ? subjectAvg.map((s) => <div key={s.subject} className="mb-2"><div className="flex justify-between text-sm"><span>{s.subject}</span><b>{bnNum(Math.round(s.avg), lang)}%</b></div><div className="h-2 bg-slate-100 rounded"><div className="h-2 bg-royal rounded" style={{ width: `${Math.min(100, s.avg)}%` }} /></div></div>) : <Empty text={t("এখনো ফলাফল নেই।", "No results yet.")} />}
          </Card>
          <Card><h2 className="font-bold mb-3">{t("শিক্ষার্থীভিত্তিক গড় (শতাংশ)", "Student-wise average (%)")}</h2>
            {studentAvg.length ? studentAvg.slice(0, 10).map((s) => <div key={s.student!.id} className="flex justify-between py-1.5 border-b last:border-0 text-sm"><span>{s.student!.full_name}</span><span><b>{bnNum(Math.round(s.avg), lang)}%</b> · {bnNum(s.n, lang)} {t("পরীক্ষা", "exams")}</span></div>) : <Empty text={t("এখনো ফলাফল নেই।", "No results yet.")} />}
          </Card>
        </div>
      )}
    </div>
  );
}
