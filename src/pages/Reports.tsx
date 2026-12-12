import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, type DB } from "../lib/store";
import { studentLedger } from "../lib/finance";
import { supabase, isConfigured } from "../lib/supabase";
import { bdt, bnNum } from "../lib/demo";
import { Card, Empty } from "../components/ui";
import { isAdminRole } from "../components/Layout";

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  return <div className="flex items-center gap-3 py-1.5 text-sm"><span className="w-24 shrink-0">{label}</span><div className="flex-1 bg-slate-100 rounded-full h-3 overflow-hidden"><div className="bg-emerald h-full rounded-full" style={{ width: Math.max(4, (value / Math.max(1, max)) * 100) + "%" }} /></div><b className="w-12 text-right">{value}</b></div>;
}

function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

type ReportKind = "admissions" | "year" | "course" | "batch" | "teacher" | "attendance" | "payment" | "due" | "income" | "expense" | "exam";

const REPORTS: { id: ReportKind; bn: string; en: string }[] = [
  { id: "admissions", bn: "ভর্তি", en: "Admissions" },
  { id: "year", bn: "বছরভিত্তিক শিক্ষার্থী", en: "Year-wise students" },
  { id: "course", bn: "কোর্সভিত্তিক শিক্ষার্থী", en: "Course-wise students" },
  { id: "batch", bn: "ব্যাচভিত্তিক শিক্ষার্থী", en: "Batch-wise students" },
  { id: "teacher", bn: "শিক্ষক পারফরম্যান্স", en: "Teacher performance" },
  { id: "attendance", bn: "উপস্থিতি", en: "Attendance" },
  { id: "payment", bn: "পেমেন্ট", en: "Payment" },
  { id: "due", bn: "বকেয়া ফি", en: "Due payment" },
  { id: "income", bn: "মাসিক আয়", en: "Monthly income" },
  { id: "expense", bn: "খরচ", en: "Expense" },
  { id: "exam", bn: "পরীক্ষা", en: "Examination" },
];

export default function Reports() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [kind, setKind] = useState<ReportKind>("admissions");

  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);

  // Quiz attempts: loadFromSupabase never loads them, so db.attempts was
  // the demo seed (qa1–qa3) and the exam tab reported "৩টি কুইজ প্রচেষ্টা"
  // that never happened. Fetch the server rows (staff only) like the
  // Dashboard does, so Reports counts real attempts only.
  useEffect(() => {
    if (!isConfigured || !supabase || !session) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase.from("quiz_attempts").select("*").order("submitted_at", { ascending: false }).limit(500);
        if (cancelled || error || !data) return;
        const base = getDB();
        const serverAttempts = (data as any[]).map((r) => {
          const st = base.students.find((s) => s.id === r.student_id);
          return { id: String(r.id), quiz_id: r.quiz_id, student_id: r.student_id || r.user_id || "", student_name: st?.full_name || (session?.user.user_metadata as any)?.full_name || "শিক্ষার্থী", batch_id: st?.batch_id || "", date: (r.submitted_at || "").slice(0, 10), score: Number(r.score ?? 0), total: Number(r.total_marks ?? 0), correct: Number(r.correct_count ?? 0), total_q: Number(r.total_questions ?? 0) };
        });
        if (!cancelled) setDb((prev) => ({ ...prev, attempts: serverAttempts }));
      } catch { /* keep current attempts on failure */ }
    })();
    return () => { cancelled = true; };
  }, [session?.user.id]);

  // Students per batch: batch membership lives in student_enrollments —
  // the legacy students.batch_id column is empty for live students, so
  // counting by it showed ০ for every batch. Count enrolments (active),
  // falling back to the legacy column for rows that still use it.
  const batchStudentCount = (batchId: string): number => {
    const ids = new Set<string>();
    db.enrollments.filter((e) => e.batch_id === batchId && e.status === "active").forEach((e) => ids.add(e.student_id));
    db.students.filter((s) => s.batch_id === batchId).forEach((s) => ids.add(s.id));
    return ids.size;
  };

  // Expected fee per student: the SAME ledger total the Fees page, the
  // student profile and Finance use (course fee + admission fee). The old
  // code summed only the fee structures, so it understated every total
  // (e.g. মানবিক ৳১,০০০ instead of ৳৬,০০০) and Reports disagreed with
  // Finance — মোট ফি ৳৯০,০০০ instead of ৳১০৬,০০০.
  const expectedFee = (studentId: string): number => studentLedger(db, studentId)?.totalFee ?? 0;

  const collected = useMemo(() => db.payments.reduce((a, p) => a + p.amount, 0), [db]);
  const byMethod = ["cash", "bKash", "Nagad", "bank"].map((m) => ({ m, v: db.payments.filter((p) => p.method === m).reduce((a, p) => a + p.amount, 0) }));
  const maxMethod = Math.max(1, ...byMethod.map((x) => x.v));
  const attTotal = db.attendance.length;
  const attPresent = db.attendance.filter((a) => a.status !== "absent").length;

  const report = useMemo((): { cards: { label: string; value: string }[]; headers: string[]; rows: (string | number)[][]; filename: string } => {
    switch (kind) {
      case "admissions": {
        const byStatus = (s: string) => db.admissions.filter((a) => a.status === s).length;
        return {
          cards: [
            { label: t("মোট আবেদন", "Total applications"), value: bnNum(db.admissions.length, lang) },
            { label: t("অনুমোদিত", "Approved"), value: bnNum(byStatus("approved"), lang) },
            { label: t("অপেক্ষমাণ", "Pending"), value: bnNum(byStatus("pending"), lang) },
            { label: t("বাতিল", "Rejected"), value: bnNum(byStatus("rejected"), lang) },
          ],
          headers: [t("আবেদন নম্বর", "Application No"), t("নাম", "Name"), t("মোবাইল", "Mobile"), t("কোর্স", "Course"), t("অবস্থা", "Status"), t("তারিখ", "Date")],
          rows: db.admissions.map((a) => [a.application_no, a.student_name, a.mobile, db.courses.find((c) => c.id === a.course_id)?.title_bn || "", a.status, a.created_at]),
          filename: "admissions-report.csv",
        };
      }
      case "year": {
        const years = [...new Set(db.students.map((s) => s.admission_year).filter((y): y is number => y != null))].sort((a, b) => b - a);
        return {
          cards: [{ label: t("মোট শিক্ষার্থী", "Total students"), value: bnNum(db.students.length, lang) }],
          headers: [t("ভর্তির বছর", "Admission year"), t("শিক্ষার্থী", "Students")],
          rows: years.map((y) => [String(y), db.students.filter((s) => s.admission_year === y).length]),
          filename: "year-wise-students.csv",
        };
      }
      case "course": {
        return {
          cards: [{ label: t("মোট কোর্স", "Total courses"), value: bnNum(db.courses.length, lang) }, { label: t("মোট শিক্ষার্থী", "Total students"), value: bnNum(db.students.length, lang) }],
          headers: [t("কোর্স", "Course"), t("শিক্ষার্থী", "Students"), t("ব্যাচ", "Batches")],
          rows: db.courses.map((c) => {
            const batchIds = db.batches.filter((b) => b.course_id === c.id).map((b) => b.id);
            const count = db.students.filter((s) => batchIds.includes(s.batch_id || "") || db.enrollments.some((e) => e.student_id === s.id && e.course_id === c.id)).length;
            return [c.title_bn, count, batchIds.length];
          }),
          filename: "course-wise-students.csv",
        };
      }
      case "batch": {
        return {
          cards: [{ label: t("মোট ব্যাচ", "Total batches"), value: bnNum(db.batches.length, lang) }],
          headers: [t("ব্যাচ", "Batch"), t("কোড", "Code"), t("কোর্স", "Course"), t("শিক্ষার্থী", "Students"), t("ধারণক্ষমতা", "Capacity")],
          rows: db.batches.map((b) => [b.name, b.code, db.courses.find((c) => c.id === b.course_id)?.title_bn || "", batchStudentCount(b.id), b.capacity]),
          filename: "batch-wise-students.csv",
        };
      }
      case "teacher": {
        const rows = db.teachers.map((teacher) => {
          const recs = db.teacherClassRecords.filter((r) => r.teacher_id === teacher.id);
          const pays = db.teacherPayments.filter((p) => p.teacher_id === teacher.id);
          const earned = recs.reduce((a, r) => a + Number(r.amount || 0), 0);
          const paid = pays.reduce((a, p) => a + Number(p.amount || 0), 0);
          return [teacher.full_name, teacher.subject, recs.length, recs.reduce((a, r) => a + Number(r.duration_min || 0), 0), earned, paid, earned - paid];
        });
        const totalEarned = rows.reduce((a, r) => a + Number(r[4]), 0);
        const totalPaid = rows.reduce((a, r) => a + Number(r[5]), 0);
        return {
          cards: [
            { label: t("মোট শিক্ষক", "Total teachers"), value: bnNum(db.teachers.length, lang) },
            { label: t("মোট ক্লাস", "Total classes"), value: bnNum(db.teacherClassRecords.length, lang) },
            { label: t("মোট অর্জিত", "Total earned"), value: bdt(totalEarned, lang) },
            { label: t("মোট পরিশোধিত", "Total paid"), value: bdt(totalPaid, lang) },
          ],
          headers: [t("শিক্ষক", "Teacher"), t("বিষয়", "Subject"), t("ক্লাস সংখ্যা", "Classes"), t("মোট মিনিট", "Total minutes"), t("অর্জিত (৳)", "Earned (BDT)"), t("পরিশোধিত (৳)", "Paid (BDT)"), t("বকেয়া (৳)", "Due (BDT)")],
          rows, filename: "teacher-performance.csv",
        };
      }
      case "attendance": {
        const present = db.attendance.filter((a) => a.status === "present").length;
        const late = db.attendance.filter((a) => a.status === "late").length;
        const absent = db.attendance.filter((a) => a.status === "absent").length;
        const rows = db.batches.map((b) => {
          const recs = db.attendance.filter((a) => a.batch_id === b.id);
          const p = recs.filter((a) => a.status !== "absent").length;
          return [b.name, recs.length, recs.filter((a) => a.status === "present").length, recs.filter((a) => a.status === "late").length, recs.filter((a) => a.status === "absent").length, recs.length ? Math.round((p / recs.length) * 100) + "%" : "—"];
        });
        return {
          cards: [
            { label: t("মোট রেকর্ড", "Total records"), value: bnNum(attTotal, lang) },
            { label: t("উপস্থিত", "Present"), value: bnNum(present, lang) },
            { label: t("দেরি", "Late"), value: bnNum(late, lang) },
            { label: t("অনুপস্থিত", "Absent"), value: bnNum(absent, lang) },
            { label: t("উপস্থিতির হার", "Attendance rate"), value: attTotal ? Math.round((attPresent / attTotal) * 100) + "%" : "—" },
          ],
          headers: [t("ব্যাচ", "Batch"), t("মোট", "Total"), t("উপস্থিত", "Present"), t("দেরি", "Late"), t("অনুপস্থিত", "Absent"), t("হার", "Rate")],
          rows, filename: "attendance-report.csv",
        };
      }
      case "payment": {
        return {
          cards: [
            { label: t("মোট আদায়", "Total collected"), value: bdt(collected, lang) },
            { label: t("মোট পেমেন্ট", "Total payments"), value: bnNum(db.payments.length, lang) },
          ],
          headers: [t("রসিদ নম্বর", "Receipt No"), t("শিক্ষার্থী", "Student"), t("পরিমাণ (৳)", "Amount (BDT)"), t("মাধ্যম", "Method"), t("তারিখ", "Date"), t("লেনদেন আইডি", "Transaction ID")],
          rows: [...db.payments].sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((p) => [p.receipt_no, db.students.find((s) => s.id === p.student_id)?.full_name || p.student_id, p.amount, p.method, p.date, p.transaction_id || ""]),
          filename: "payment-report.csv",
        };
      }
      case "due": {
        const rows = db.students.map((s) => {
          const expected = expectedFee(s.id);
          const paid = db.payments.filter((p) => p.student_id === s.id).reduce((a, p) => a + p.amount, 0);
          return [s.full_name, s.student_id, expected, paid, Math.max(0, expected - paid)];
        });
        const totalDue = rows.reduce((a, r) => a + Number(r[4]), 0);
        const totalExpected = rows.reduce((a, r) => a + Number(r[2]), 0);
        return {
          cards: [
            { label: t("মোট প্রত্যাশিত ফি", "Total expected fee"), value: bdt(totalExpected, lang) },
            { label: t("মোট আদায়", "Total collected"), value: bdt(collected, lang) },
            { label: t("মোট বকেয়া", "Total due"), value: bdt(totalDue, lang) },
            { label: t("বকেয়া আছে", "Students with due"), value: bnNum(rows.filter((r) => Number(r[4]) > 0).length, lang) },
          ],
          headers: [t("শিক্ষার্থী", "Student"), t("আইডি", "ID"), t("প্রত্যাশিত ফি (৳)", "Expected (BDT)"), t("পরিশোধিত (৳)", "Paid (BDT)"), t("বকেয়া (৳)", "Due (BDT)")],
          rows, filename: "due-payment-report.csv",
        };
      }
      case "income": {
        const months = [...new Set([...db.payments.map((p) => (p.date || "").slice(0, 7)), ...db.expenses.map((e) => (e.date || "").slice(0, 7))].filter(Boolean))].sort().reverse();
        const rows = months.map((m) => {
          const inc = db.payments.filter((p) => (p.date || "").startsWith(m)).reduce((a, p) => a + p.amount, 0);
          const exp = db.expenses.filter((e) => (e.date || "").startsWith(m)).reduce((a, e) => a + e.amount, 0);
          return [m, inc, exp, inc - exp];
        });
        const totalExp = db.expenses.reduce((a, e) => a + e.amount, 0);
        return {
          cards: [
            { label: t("মোট আয়", "Total income"), value: bdt(collected, lang) },
            { label: t("মোট খরচ", "Total expense"), value: bdt(totalExp, lang) },
            { label: t("নিট", "Net"), value: bdt(collected - totalExp, lang) },
          ],
          headers: [t("মাস", "Month"), t("আয় (৳)", "Income (BDT)"), t("খরচ (৳)", "Expense (BDT)"), t("নিট (৳)", "Net (BDT)")],
          rows, filename: "monthly-income.csv",
        };
      }
      case "expense": {
        const totalExp = db.expenses.reduce((a, e) => a + e.amount, 0);
        const cats = [...new Set(db.expenses.map((e) => e.category))];
        return {
          cards: [
            { label: t("মোট খরচ", "Total expense"), value: bdt(totalExp, lang) },
            { label: t("মোট রেকর্ড", "Total records"), value: bnNum(db.expenses.length, lang) },
            ...cats.slice(0, 2).map((c) => ({ label: c, value: bdt(db.expenses.filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0), lang) })),
          ],
          headers: [t("তারিখ", "Date"), t("শিরোনাম", "Title"), t("বিভাগ", "Category"), t("পরিমাণ (৳)", "Amount (BDT)"), t("মাধ্যম", "Method"), t("রসিদ", "Receipt")],
          rows: [...db.expenses].sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((e) => [e.date, e.title, e.category, e.amount, e.method, e.receipt_no || ""]),
          filename: "expense-report.csv",
        };
      }
      case "exam": {
        // Pass mark: 40% of total marks (shown in the table header note).
        const rows = db.exams.map((ex) => {
          const results = db.examResults.filter((r) => r.exam_id === ex.id);
          const avg = results.length ? results.reduce((a, r) => a + Number(r.marks || 0), 0) / results.length : 0;
          const passed = results.filter((r) => Number(r.marks || 0) >= ex.total_marks * 0.4).length;
          return [ex.title, ex.subject, db.batches.find((b) => b.id === ex.batch_id)?.name || "", ex.date, ex.total_marks, results.length, avg.toFixed(2), results.length ? Math.round((passed / results.length) * 100) + "%" : "—"];
        });
        return {
          cards: [
            { label: t("মোট পরীক্ষা", "Total exams"), value: bnNum(db.exams.length, lang) },
            { label: t("মোট ফলাফল", "Total results"), value: bnNum(db.examResults.length, lang) },
            { label: t("কুইজে অংশগ্রহণ", "Quiz attempts"), value: bnNum(db.attempts.length, lang) },
          ],
          headers: [t("পরীক্ষা", "Exam"), t("বিষয়", "Subject"), t("ব্যাচ", "Batch"), t("তারিখ", "Date"), t("মোট নম্বর", "Total marks"), t("পরীক্ষার্থী", "Candidates"), t("গড় নম্বর", "Average"), t("পাসের হার (৪০%)", "Pass rate (40%)")],
          rows, filename: "examination-report.csv",
        };
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, db, lang]);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!isAdminRole(roles)) return <Navigate to="/dashboard" replace />;

  const active = REPORTS.find((r) => r.id === kind)!;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-navy">{t("রিপোর্ট", "Reports")}</h1>
        <button className="border border-slate-300 px-4 py-2 rounded-lg hover:bg-slate-50 transition text-sm" onClick={() => window.print()}>{t("প্রিন্ট করুন", "Print")}</button>
      </div>

      {/* Existing overview bars (kept) */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card><h2 className="font-bold mb-3">{t("ভর্তি", "Admissions")}</h2>
          <Bar label={t("মোট", "Total")} value={db.admissions.length} max={db.admissions.length} />
          <Bar label={t("অনুমোদিত", "Approved")} value={db.admissions.filter((a) => a.status === "approved").length} max={db.admissions.length} />
          <Bar label={t("অপেক্ষমাণ", "Pending")} value={db.admissions.filter((a) => a.status === "pending").length} max={db.admissions.length} />
          <Bar label={t("বাতিল", "Rejected")} value={db.admissions.filter((a) => a.status === "rejected").length} max={db.admissions.length} />
        </Card>
        <Card><h2 className="font-bold mb-3">{t("ফি আদায়", "Fees collected")} — {bdt(collected, lang)}</h2>
          {byMethod.map((x) => <Bar key={x.m} label={x.m} value={x.v} max={maxMethod} />)}
          <p className="text-xs text-slate-500 mt-2">{t("উপরের বারগুলো টাকার পরিমাণ দেখায়।", "Bars show amounts in BDT.")}</p>
        </Card>
        <Card><h2 className="font-bold mb-3">{t("উপস্থিতি সারাংশ", "Attendance summary")}</h2>
          <p className="text-sm">{t("মোট রেকর্ড:", "Total records:")} <b>{bnNum(attTotal, lang)}</b> · {t("উপস্থিত:", "Present:")} <b>{bnNum(attPresent, lang)}</b> ({attTotal ? Math.round((attPresent / attTotal) * 100) : 0}%)</p>
          <p className="text-sm mt-2">{t("মোট পরীক্ষা:", "Total exams:")} <b>{bnNum(db.exams.length, lang)}</b> · {t("কুইজে অংশগ্রহণ:", "Quiz attempts:")} <b>{bnNum(db.attempts.length, lang)}</b></p>
        </Card>
        <Card><h2 className="font-bold mb-3">{t("ব্যাচ অনুযায়ী শিক্ষার্থী", "Students by batch")}</h2>
          {db.batches.map((b) => <Bar key={b.id} label={b.code} value={batchStudentCount(b.id)} max={Math.max(1, ...db.batches.map((x) => batchStudentCount(x.id)))} />)}
        </Card>
      </div>

      {/* Report type selector */}
      <div className="flex gap-2 flex-wrap">
        {REPORTS.map((r) => (
          <button key={r.id} onClick={() => setKind(r.id)}
            className={`px-3 py-1.5 rounded-full text-sm border transition ${kind === r.id ? "bg-navy text-white border-navy" : "bg-white border-slate-300 hover:bg-slate-50"}`}>
            {t(r.bn, r.en)}
          </button>
        ))}
      </div>

      <Card>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="font-bold">{t(active.bn, active.en)}</h2>
          <div className="flex gap-2">
            <button className="border border-slate-300 px-3 py-1.5 rounded-lg hover:bg-slate-50 transition text-sm" onClick={() => downloadCSV(report.filename, report.headers, report.rows)}>CSV {t("ডাউনলোড", "Download")}</button>
            <button className="border border-slate-300 px-3 py-1.5 rounded-lg hover:bg-slate-50 transition text-sm" onClick={() => window.print()}>{t("প্রিন্ট", "Print")}</button>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
          {report.cards.map((c) => (
            <div key={c.label} className="bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-500">{c.label}</p>
              <p className="text-lg font-bold text-navy mt-1">{c.value}</p>
            </div>
          ))}
        </div>
        <div className="overflow-x-auto mt-4">
          {report.rows.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b">{report.headers.map((h) => <th key={h} className="py-2 pr-3 font-semibold text-slate-600">{h}</th>)}</tr></thead>
              <tbody>
                {report.rows.map((row, i) => (
                  <tr key={i} className="border-b last:border-0">
                    {row.map((cell, j) => <td key={j} className={`py-2 pr-3 ${j === 0 ? "font-medium" : ""}`}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty text={t("এই রিপোর্টের জন্য কোনো তথ্য নেই।", "No data for this report.")} />}
        </div>
        {kind === "due" && <p className="text-xs text-slate-500 mt-3">{t("প্রত্যাশিত ফি: কোর্স ফি + ভর্তি ফি — ফি পেজ, শিক্ষার্থী প্রোফাইল ও অ্যাকাউন্টসের মতোই।", "Expected fee: course fee + admission fee — the same as the Fees page, student profile and Accounts.")}</p>}
        {kind === "exam" && <p className="text-xs text-slate-500 mt-3">{t("পাসের হার মোট নম্বরের ৪০% ধরে হিসাব করা হয়েছে।", "Pass rate is calculated at 40% of total marks.")}</p>}
      </Card>
    </div>
  );
}
