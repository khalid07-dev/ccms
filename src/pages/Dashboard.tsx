import { useEffect, useState } from "react";
import { Navigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Users, BookOpen, UserPlus, Wallet, Trophy, ClipboardCheck } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { isStaffRole } from "../components/Layout";
import { getDB, loadFromSupabase, leaderboard, quizStatus, nextScheduledQuiz, findStudentByIdentity, formatDhakaTime, type DB } from "../lib/store";
import { studentLedger } from "../lib/finance";
import { supabase, isConfigured } from "../lib/supabase";
import { gradeFor } from "./Exams";
import { bdt, bnNum, todayISO, type Exam } from "../lib/demo";
import { Card, Badge, Reveal } from "../components/ui";

export default function Dashboard() {
  const { session, roles, loading, student, isStudentSession } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [dashNotices, setDashNotices] = useState<{ title: string; body: string; date: string; attachment_url?: string; attachment_name?: string }[]>([]);
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  // Latest notices for the student dashboard. Published + not-expired
  // only; students additionally see only general notices and notices for
  // their own batch/course/student (the Notices page is the full board).
  // The query selects the scope columns so the filter can run client-side.
  useEffect(() => {
    if (!isConfigured || !supabase) { setDashNotices(getDB().notices.map((n) => ({ title: n.title, body: n.body, date: n.date, attachment_url: n.attachment_url, attachment_name: n.attachment_name }))); return; }
    supabase.from("notices").select("title, body, created_at, attachment_url, attachment_name, scope, batch_id, course_id, student_id, is_published, publish_date, expiry_date").order("created_at", { ascending: false }).limit(20)
      .then(({ data, error }) => {
        if (error || !data) { setDashNotices(getDB().notices.map((n) => ({ title: n.title, body: n.body, date: n.date, attachment_url: n.attachment_url, attachment_name: n.attachment_name }))); return; }
        const today = todayISO();
        let rows = (data as any[]).filter((r) => r.is_published !== false && (!r.expiry_date || r.expiry_date >= today) && (!r.publish_date || r.publish_date <= today));
        if (isStudentSession && student) {
          const d = getDB();
          const me = findStudentByIdentity(d, session, student);
          const batchIds = new Set<string>([student.batch_id].filter(Boolean) as string[]);
          const courseIds = new Set<string>();
          if (me) {
            (d.enrollments || []).filter((e) => e.student_id === me.id && e.status === "active").forEach((e) => { batchIds.add(e.batch_id); courseIds.add(e.course_id); });
            const b = d.batches.find((x) => x.id === me.batch_id);
            if (b) courseIds.add(b.course_id);
          }
          rows = rows.filter((r) => {
            const sc = r.scope || "general";
            if (sc === "general") return true;
            if (sc === "batch") return !!r.batch_id && batchIds.has(r.batch_id);
            if (sc === "course") return !!r.course_id && courseIds.has(r.course_id);
            if (sc === "student") return !!r.student_id && r.student_id === me?.id;
            return false;
          });
        }
        setDashNotices(rows.slice(0, 5).map((r: any) => ({ title: r.title, body: r.body || "", date: (r.created_at || "").slice(0, 10), attachment_url: r.attachment_url || undefined, attachment_name: r.attachment_name || undefined })));
      });
  }, []);
  if (loading) return <div className="min-h-screen grid place-items-center text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;
  const pending = db.admissions.filter((a) => a.status === "pending").length;
  const collected = db.payments.reduce((s, p) => s + p.amount, 0);
  // Contest Quiz is NOT daily — it is scheduled 1–2 times a week. Show the
  // NEXT scheduled quiz (live first, then the nearest upcoming one).
  const nextQuiz = nextScheduledQuiz(db);
  const top = leaderboard(db, "", "").slice(0, 5);

  // ---- Student self-scoping (RBAC) -----------------------------------------
  // A student-only user sees ONLY their own numbers — never global totals.
  // A roll-number student session identifies the student directly; a legacy
  // Supabase-auth student is matched by login email, then by name/admission.
  const studentOnly = isStudentSession || (roles.includes("student") && !isStaffRole(roles));
  const own = (() => {
    if (!studentOnly) return null;
    const s = findStudentByIdentity(db, session, student);
    if (!s) return null;
    const myEnroll = (db.enrollments || []).filter((e) => e.student_id === s!.id && e.status === "active");
    const batchIds = new Set([s.batch_id, ...myEnroll.map((e) => e.batch_id)].filter(Boolean) as string[]);
    const courseIds = new Set(myEnroll.map((e) => e.course_id));
    batchIds.forEach((bid) => { const b = db.batches.find((x) => x.id === bid); if (b) courseIds.add(b.course_id); });
    const myPayments = db.payments.filter((p) => p.student_id === s!.id);
    const paid = myPayments.reduce((a, p) => a + p.amount, 0);
    // ONE source of truth with the admin Fees page: studentLedger
    // (course fee structures + admission fee, minus confirmed payments).
    // The old inline formula omitted the admission fee, so the student
    // dashboard showed ৳1,000 due while Fees showed ৳6,000 (finding D).
    // studentLedger takes the student object so it also works for the
    // synthesized identity of a roll-number login (no db row as anon).
    const ledger = studentLedger(db, s!);
    const due = ledger ? ledger.totalFee : 0;
    const att = db.attendance.filter((a) => a.student_id === s!.id);
    const attPct = att.length ? Math.round((att.filter((a) => a.status !== "absent").length / att.length) * 100) : 0;
    const attempts = db.attempts.filter((a) => a.student_id === s!.id).length;
    // Upcoming routines this week (Saturday-first week): published classes
    // for my batches on today or a later weekday.
    const daysOrder = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    const todayIdx = daysOrder.indexOf(daysOrder[(new Date().getDay() + 1) % 7]);
    const upcomingRoutines = db.classRoutines.filter((r) =>
      batchIds.has(r.batch_id) && r.status === "published" && daysOrder.indexOf(r.day_of_week) >= todayIdx).length;
    const myCourses = [...courseIds].map((cid) => db.courses.find((c) => c.id === cid)).filter(Boolean);
    return { student: s, batchIds, courseIds, paid, due, attPct, attempts, upcomingRoutines, myCourses };
  })();

  const ownStats = own ? [
    { icon: BookOpen, label: t("আমার কোর্স", "My courses"), value: bnNum(own.courseIds.size, lang), tone: "bg-blue-100 text-blue-700" },
    { icon: ClipboardCheck, label: t("আমার উপস্থিতি", "My attendance"), value: bnNum(own.attPct, lang) + "%", tone: "bg-emerald-100 text-emerald-700" },
    { icon: Wallet, label: t("আমার ফি (পরিশোধ / বাকি)", "My fees (paid / due)"), value: `${bdt(own.paid, lang)} / ${bdt(Math.max(0, own.due - own.paid), lang)}`, tone: "bg-violet-100 text-violet-700" },
    { icon: Trophy, label: t("আমার কুইজ প্রচেষ্টা", "My quiz attempts"), value: bnNum(own.attempts, lang), tone: "bg-amber-100 text-amber-700" },
  ] : [];
  // Student dashboard extras: today's classes, latest results + average GPA.
  const daysEn = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const todayName = daysEn[new Date().getDay()];
  const todayClasses = own
    ? db.classRoutines.filter((r) => own.batchIds.has(r.batch_id) && r.status === "published" && r.day_of_week === todayName)
        .sort((a, b) => a.start_time.localeCompare(b.start_time))
    : [];
  const allMyResults = own ? db.examResults.filter((r) => r.student_id === own.student.id) : [];
  const myAvgGpa = allMyResults.length
    ? allMyResults.reduce((s, r) => { const e = db.exams.find((x) => x.id === r.exam_id); return s + (e ? gradeFor(r.marks, e.total_marks).gpa : 0); }, 0) / allMyResults.length
    : null;
  const myLatestResults = allMyResults
    .map((r) => ({ r, e: db.exams.find((x) => x.id === r.exam_id) }))
    .filter((x) => x.e)
    .sort((a, b) => (b.e!.date || "").localeCompare(a.e!.date || ""))
    .slice(0, 5);
  // Students only see quizzes they are actually eligible for.
  // nextScheduledQuiz already filters by visibility for students (live
  // or upcoming, right batch) — no extra eligibility gate here, or
  // upcoming quizzes would be hidden again (finding A).
  const nextQuizShown = nextQuiz;
  // My latest quiz attempt (own results) — links to the dedicated results page.
  const myLatestAttempt = own
    ? db.attempts.filter((a) => a.student_id === own.student.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0]
    : undefined;
  // Exam results grouped by course (an exam's course is its own course_id,
  // or its batch's course when the row predates migration 022).
  const courseOfExam = (e: Exam) => {
    if (e.course_id) { const c = db.courses.find((x) => x.id === e.course_id); if (c) return c; }
    const b = db.batches.find((x) => x.id === e.batch_id);
    return b ? db.courses.find((x) => x.id === b.course_id) : undefined;
  };
  const myResultsByCourse = (() => {
    const groups = new Map<string, { name: string; rows: { r: (typeof myLatestResults)[number]["r"]; e: Exam }[] }>();
    myLatestResults.forEach(({ r, e }) => {
      const c = courseOfExam(e!);
      const key = c?.id || "none";
      const name = c ? (lang === "bn" ? c.title_bn : c.title_en) : t("কোর্স নির্ধারিত হয়নি", "No course assigned");
      const g = groups.get(key) || { name, rows: [] };
      g.rows.push({ r, e: e! });
      groups.set(key, g);
    });
    return [...groups.values()];
  })();
  const stats = studentOnly ? ownStats : [
    { icon: Users, label: t("মোট শিক্ষার্থী", "Total students"), value: bnNum(db.students.length, lang), tone: "bg-blue-100 text-blue-700" },
    { icon: BookOpen, label: t("কোর্স", "Courses"), value: bnNum(db.courses.length, lang), tone: "bg-emerald-100 text-emerald-700" },
    { icon: UserPlus, label: t("অপেক্ষমাণ ভর্তি", "Pending admissions"), value: bnNum(pending, lang), tone: "bg-amber-100 text-amber-700" },
    { icon: Wallet, label: t("ফি আদায়", "Fees collected"), value: bdt(collected, lang), tone: "bg-violet-100 text-violet-700" },
  ];
  const now = new Date();
  const thisMonth = db.admissions.filter((a) => { const d = new Date(a.created_at); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); }).length;
  const currentYear = (db.academicYears || []).find((y) => y.is_current)?.name || String(now.getFullYear());
  const totalStudents = db.students.length;
  const activeStudents = db.students.filter((s) => s.status === "active").length;
  const inactiveStudents = db.students.filter((s) => s.status === "inactive" || s.status === "archived").length;
  const currentStudents = db.students.filter((s) => s.status === "active" && (String(s.admission_year) === currentYear || (db.academicYears || []).find((y) => y.id === s.academic_year_id)?.name === currentYear)).length;
  const yearCounts = (() => {
    const m = new Map<string, number>();
    db.students.forEach((s) => { const y = s.admission_year ? String(s.admission_year) : t("অজানা", "Unknown"); m.set(y, (m.get(y) || 0) + 1); });
    return [...m.entries()].sort((a, b) => Number(b[0]) - Number(a[0]));
  })();
  // Per-batch student counts, derived from the SAME source as the
  // Batches page: student_enrollments (+ legacy students.batch_id).
  // Counting students by s.batch_id alone showed 0 everywhere, because
  // live students have no batch_id (finding F).
  const batchCounts = db.batches.map((b) => {
    const ids = new Set<string>();
    db.students.forEach((s) => { if (s.batch_id === b.id) ids.add(s.id); });
    (db.enrollments || []).forEach((e) => { if (e.batch_id === b.id) ids.add(e.student_id); });
    return { name: b.name, count: ids.size };
  });
  const maxYear = Math.max(1, ...yearCounts.map(([, c]) => c));
  const maxBatch = Math.max(1, ...batchCounts.map((b) => b.count));
  const studentStats = [
    { label: t("মোট শিক্ষার্থী", "Total students"), value: totalStudents },
    { label: t("বর্তমান শিক্ষার্থী", "Current students") + ` (${currentYear})`, value: currentStudents },
    { label: t("এই মাসে নতুন ভর্তি", "New admissions this month"), value: thisMonth },
    { label: t("সক্রিয়", "Active"), value: activeStudents },
    { label: t("নিষ্ক্রিয় / আর্কাইভ", "Inactive / archived"), value: inactiveStudents },
  ];
  return (
    <div className="space-y-6">
      <Reveal><div><h1 className="text-2xl md:text-3xl font-bold text-navy">{t("ড্যাশবোর্ড", "Dashboard")}</h1>
      <p className="text-slate-500 mt-1">{isStudentSession && student ? `${student.full_name} · ${t("রোল:", "Roll:")} ${student.registration_no}` : `${session?.user.email} · ${roles.length ? roles.join(", ") : t("ভূমিকা পাওয়া যায়নি", "No role yet")}`}</p></div></Reveal>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
            <Card><s.icon className={`mb-3 ${s.tone} rounded-lg p-1.5`} size={32} /><div className="text-2xl font-bold">{s.value}</div><div className="text-sm text-slate-500">{s.label}</div></Card>
          </motion.div>
        ))}
      </div>
      {studentOnly && !own && (
        <Reveal><Card>
          <p className="text-sm text-slate-600">{t("apnar student profile ekhono link kora hoyni — admin er sathe jogajog korun", "Your student profile is not linked yet — please contact an admin.")}</p>
        </Card></Reveal>
      )}
      {studentOnly && own && (
        <Reveal><Card>
          <h2 className="font-bold text-navy mb-3">{t("আমার কোর্স ও ব্যাচ", "My courses & batches")}</h2>
          {own.myCourses.length ? own.myCourses.map((c) => (
            <p key={c!.id} className="text-sm py-1 border-b last:border-0">
              <b>{lang === "bn" ? c!.title_bn : c!.title_en}</b>
              {[...own.batchIds].map((bid) => db.batches.find((b) => b.id === bid && b.course_id === c!.id)?.name).filter(Boolean).map((n) => ` · ${n}`).join("")}
            </p>
          )) : <p className="text-sm text-slate-500">{t("কোনো কোর্সে ভর্তি নেই।", "Not enrolled in any course.")}</p>}
          <p className="text-sm text-slate-500 mt-3">{t("এই সপ্তাহে আসন্ন ক্লাস:", "Upcoming classes this week:")} <b>{bnNum(own.upcomingRoutines, lang)}</b></p>
          <Link to="/students" className="text-royal text-sm font-medium inline-block mt-2">{t("আমার প্রোফাইল দেখুন →", "View my profile →")}</Link>
        </Card></Reveal>
      )}
      {studentOnly && own && (
        <div className="grid md:grid-cols-2 gap-4">
          <Reveal><Card>
            <h2 className="font-bold text-navy mb-3">{t("আজকের ক্লাস", "Today's classes")}</h2>
            {todayClasses.length ? todayClasses.map((r) => {
              const batch = db.batches.find((b) => b.id === r.batch_id);
              const teacher = db.teachers.find((x) => x.id === r.teacher_id);
              return (
                <div key={r.id} className="flex items-center justify-between py-2 border-b last:border-0 text-sm">
                  <div><p className="font-medium">{r.subject}</p><p className="text-xs text-slate-500">{batch?.name || ""}{teacher ? ` · ${teacher.full_name}` : ""}{r.room ? ` · ${t("রুম", "Room")} ${r.room}` : ""}</p></div>
                  <b className="whitespace-nowrap">{r.start_time}{r.end_time ? `–${r.end_time}` : ""}</b>
                </div>
              );
            }) : <p className="text-sm text-slate-500">{t("আজ কোনো ক্লাস নেই।", "No classes today.")}</p>}
            <Link to="/routine" className="text-royal text-sm font-medium">{t("পূর্ণ রুটিন দেখুন →", "View full routine →")}</Link>
          </Card></Reveal>
          <Reveal delay={0.1}><Card>
            <h2 className="font-bold text-navy mb-3">{t("আমার সাম্প্রতিক ফলাফল", "My recent results")}{myAvgGpa != null ? ` · ${t("গড় GPA", "Avg GPA")} ${myAvgGpa.toFixed(2)}` : ""}</h2>
            {myResultsByCourse.length ? myResultsByCourse.map((g) => (
              <div key={g.name} className="mt-2 first:mt-0">
                <p className="text-xs font-bold text-royal uppercase tracking-wide">{g.name}</p>
                {g.rows.map(({ r, e }) => {
                  const gr = gradeFor(r.marks, e.total_marks);
                  return (
                    <div key={r.id} className="flex items-center justify-between py-2 border-b last:border-0 text-sm">
                      <div><p className="font-medium">{e.title}</p><p className="text-xs text-slate-500">{e.date} · {e.subject}</p></div>
                      <span><b>{bnNum(r.marks, lang)}/{bnNum(e.total_marks, lang)}</b> · <Badge tone={gr.pass ? "green" : "red"}>{gr.grade}</Badge></span>
                    </div>
                  );
                })}
              </div>
            )) : <p className="text-sm text-slate-500">{t("এখনো কোনো পরীক্ষার ফল নেই।", "No exam results yet.")}</p>}
            <Link to="/exams" className="text-royal text-sm font-medium">{t("সব ফলাফল দেখুন →", "View all results →")}</Link>
          </Card></Reveal>
        </div>
      )}
      {studentOnly && dashNotices.length > 0 && (
        <Reveal><Card>
          <h2 className="font-bold text-navy mb-3">{t("নোটিশ", "Notices")}</h2>
          {dashNotices.map((n, i) => (
            <div key={i} className="py-2 border-b last:border-0"><p className="font-medium text-sm">{n.title}</p><p className="text-sm text-slate-500">{n.body}</p>
              {n.attachment_url && <a href={n.attachment_url} target="_blank" rel="noreferrer" className="inline-block mt-1 text-sm font-semibold text-royal">📄 {t("ফলাফল শিট (PDF) ডাউনলোড", "Download result sheet (PDF)")} — {n.attachment_name || "result-sheet.pdf"}</a>}
              <p className="text-xs text-slate-400 mt-1">{n.date}</p></div>
          ))}
          <Link to="/notices" className="text-royal text-sm font-medium">{t("সব নোটিশ দেখুন →", "View all notices →")}</Link>
        </Card></Reveal>
      )}
      {/* Student statistics — Phase A (staff only) */}
      {!studentOnly && <Reveal><Card>
        <h2 className="font-bold text-navy mb-4">{t("শিক্ষার্থী পরিসংখ্যান", "Student statistics")}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {studentStats.map((s) => (
            <div key={s.label} className="rounded-xl bg-mist p-4 text-center">
              <div className="text-2xl font-bold text-navy">{bnNum(s.value, lang)}</div>
              <div className="text-xs text-slate-500 mt-1">{s.label}</div>
            </div>
          ))}
        </div>
        <div className="grid md:grid-cols-2 gap-6 mt-6">
          <div>
            <h3 className="font-semibold text-navy mb-3">{t("বছর অনুযায়ী শিক্ষার্থী", "Students by admission year")}</h3>
            {yearCounts.length ? yearCounts.map(([y, c]) => (
              <div key={y} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="w-14 shrink-0 font-medium">{y}</span>
                <div className="flex-1 h-4 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-royal rounded-full" style={{ width: `${Math.round((c / maxYear) * 100)}%` }} /></div>
                <span className="w-8 text-right font-semibold">{bnNum(c, lang)}</span>
              </div>
            )) : <p className="text-sm text-slate-500">{t("কোনো তথ্য নেই।", "No data.")}</p>}
          </div>
          <div>
            <h3 className="font-semibold text-navy mb-3">{t("ব্যাচ অনুযায়ী শিক্ষার্থী", "Students by batch")}</h3>
            {batchCounts.length ? batchCounts.map((b) => (
              <div key={b.name} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="w-28 shrink-0 font-medium truncate">{b.name}</span>
                <div className="flex-1 h-4 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-emerald rounded-full" style={{ width: `${Math.round((b.count / maxBatch) * 100)}%` }} /></div>
                <span className="w-8 text-right font-semibold">{bnNum(b.count, lang)}</span>
              </div>
            )) : <p className="text-sm text-slate-500">{t("কোনো তথ্য নেই।", "No data.")}</p>}
          </div>
        </div>
        <Link to="/students" className="text-royal text-sm font-medium inline-block mt-4">{t("সব শিক্ষার্থী দেখুন →", "View all students →")}</Link>
      </Card></Reveal>}
      <div className="grid md:grid-cols-2 gap-4">
        <Reveal><Card>
          <h2 className="font-bold text-navy mb-3">{t("পরবর্তী কন্টেস্ট কুইজ", "Next Contest Quiz")}</h2>
          {nextQuizShown ? (
            <div className="flex items-center justify-between py-2 border-b last:border-0">
              <div>
                <p className="font-medium">{nextQuizShown.title}</p>
                <p className="text-xs text-slate-500">{quizStatus(nextQuizShown) === "live" ? t("চলমান — এখন দেওয়া যাবে", "Live now — you can take it") : `${t("তারিখ:", "Date:")} ${nextQuizShown.date}${nextQuizShown.start_at ? ` · ${formatDhakaTime(nextQuizShown.start_at, lang === "bn" ? "bn-BD" : "en-GB")}` : ""}${nextQuizShown.end_at ? `–${formatDhakaTime(nextQuizShown.end_at, lang === "bn" ? "bn-BD" : "en-GB")}` : ""}`}</p>
                <p className="text-xs text-slate-500">{nextQuizShown.subject} · {bnNum(nextQuizShown.questions.length, lang)} {t("প্রশ্ন", "questions")} · {bnNum(nextQuizShown.time_limit_min, lang)} {t("মিনিট", "min")}</p>
              </div>
              <Link to={`/quiz/${nextQuizShown.id}`} className="bg-navy text-white px-3 py-1.5 rounded-lg text-sm whitespace-nowrap">{t("কুইজ দেখুন", "View quiz")}</Link>
            </div>
          ) : <p className="text-sm text-slate-500">{t("এই মুহূর্তে কোনো আসন্ন কন্টেস্ট কুইজ নেই।", "No upcoming Contest Quiz right now.")}</p>}
          {studentOnly && myLatestAttempt && <p className="text-sm mt-3">{t("আমার সর্বশেষ কুইজ ফল:", "My latest quiz result:")} <b>{bnNum(myLatestAttempt.score, lang)}/{bnNum(myLatestAttempt.total, lang)}</b> · <Link to="/quiz/results" className="text-royal underline underline-offset-2">{t("আমার সব কুইজ রেজাল্ট", "All my quiz results")}</Link></p>}
          <Link to="/quiz" className="text-royal text-sm font-medium">{t("সব কুইজ দেখুন →", "View all quizzes →")}</Link>
        </Card></Reveal>
        <Reveal delay={0.1}><Card>
          <h2 className="font-bold text-navy mb-3 flex items-center gap-2"><Trophy size={18} className="text-amber-500" /> {t("সেরা ৫", "Top 5")}</h2>
          {top.length ? top.map((r, i) => (
            <div key={r.student_id} className="flex justify-between py-2 border-b last:border-0 text-sm"><span>#{bnNum(i + 1, lang)} {r.name}</span><b>{bnNum(r.score, lang)} / {bnNum(r.total, lang)}</b></div>
          )) : <p className="text-sm text-slate-500">{t("এখনো কেউ পরীক্ষা দেয়নি।", "No attempts yet.")}</p>}
          <Link to="/quiz/leaderboard" className="text-royal text-sm font-medium">{t("পূর্ণ লিডারবোর্ড দেখুন →", "Full leaderboard →")}</Link>
        </Card></Reveal>
      </div>
      {!studentOnly && <Reveal><Card>
        <h2 className="font-bold text-navy mb-3">{t("সাম্প্রতিক ভর্তি আবেদন", "Recent admissions")}</h2>
        {db.admissions.slice(0, 5).map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 border-b last:border-0 text-sm">
            <span><b>{a.student_name}</b> · {a.application_no} · {a.mobile}</span>
            <Badge tone={a.status === "approved" ? "green" : a.status === "rejected" ? "red" : "amber"}>{a.status === "approved" ? t("অনুমোদিত", "Approved") : a.status === "rejected" ? t("বাতিল", "Rejected") : t("অপেক্ষমাণ", "Pending")}</Badge>
          </div>
        ))}
        <div className="mt-4 flex gap-2 flex-wrap">
          <Link to="/admissions" className="bg-navy text-white px-4 py-2 rounded-lg text-sm">{t("ভর্তি দেখুন", "View admissions")}</Link>
          <Link to="/attendance" className="border px-4 py-2 rounded-lg text-sm flex items-center gap-1"><ClipboardCheck size={16} /> {t("উপস্থিতি", "Attendance")}</Link>
        </div>
      </Card></Reveal>}
    </div>
  );
}
