import { useEffect, useState } from "react";
import { Navigate, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, quizEligibility, quizVisibleToStudent, quizStatus, quizStartsAt, formatDhakaDateTime, fetchMyQuizAttempts, type DB } from "../lib/store";
import { supabase, isConfigured } from "../lib/supabase";
import { bnNum } from "../lib/demo";
import { Card, Badge, Empty, btnPrimary } from "../components/ui";
import { Trophy } from "lucide-react";

export default function QuizList() {
  const { session, roles, loading, student } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [filter, setFilter] = useState<"all" | "upcoming" | "live" | "ended">("all");
  // NOTE: preserve already-loaded server attempts — loadFromSupabase()
  // rebuilds the whole DB from demo seed data (its attempts are the demo
  // qa1-qa3 rows), so a plain setDb({...d}) here would wipe the server
  // attempts fetched below if this load finishes after that fetch.
  useEffect(() => { loadFromSupabase().then((d) => d && setDb((prev) => ({ ...d, attempts: prev.attempts }))); }, []);
  // The "চেষ্টা" counter on each quiz card must count REAL server
  // attempts. loadFromSupabase never loads quiz_attempts, so without this
  // fetch the card always showed 0 for every live quiz. Same fetch
  // pattern as QuizResults.
  useEffect(() => {
    if (!isConfigured || !supabase || (!session && !student)) return;
    let cancelled = false;
    (async () => {
      if (student && !session) {
        const mine = await fetchMyQuizAttempts(student.id);
        if (!cancelled && mine) {
          const serverAttempts = mine.map((a) => ({
            id: `qa-${a.quiz_id}-${a.submitted_at}`, quiz_id: a.quiz_id, student_id: student.id,
            student_name: student.full_name, batch_id: student.batch_id || "",
            date: a.submitted_at.slice(0, 10),
            score: a.score, total: a.total_marks, correct: a.correct_count, total_q: a.total_questions,
          }));
          setDb((prev) => ({ ...prev, attempts: serverAttempts }));
        }
        return;
      }
      const { data, error } = await supabase.from("quiz_attempts").select("*").order("submitted_at", { ascending: false }).limit(500);
      if (cancelled || error || !data) return;
      const base = getDB();
      const serverAttempts = (data as any[]).map((r) => {
        const st = base.students.find((s) => s.id === r.student_id);
        return {
          id: String(r.id), quiz_id: r.quiz_id, student_id: r.student_id || r.user_id || "",
          student_name: st?.full_name || student?.full_name || (session?.user.user_metadata as any)?.full_name || "শিক্ষার্থী",
          batch_id: st?.batch_id || "", date: (r.submitted_at || "").slice(0, 10),
          score: Number(r.score ?? 0), total: Number(r.total_marks ?? 0),
          correct: Number(r.correct_count ?? 0), total_q: Number(r.total_questions ?? 0),
        };
      });
      if (!cancelled) setDb((prev) => ({ ...prev, attempts: serverAttempts }));
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, student?.id]);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));
  const myId = student?.id || session?.user.id;
  const myName = student?.full_name || (session?.user.user_metadata as any)?.full_name || "";
  // Contest Quiz is NOT daily — quizzes are scheduled 1-2 times a week on
  // specific dates. Sort: live + upcoming first (soonest first), then ended.
  const list = db.quizzes
    .filter((q) => filter === "all" || quizStatus(q) === filter)
    .sort((a, b) => {
      const sa = quizStatus(a), sb = quizStatus(b);
      if (sa === "ended" && sb !== "ended") return 1;
      if (sa !== "ended" && sb === "ended") return -1;
      if (sa !== "ended" && sb !== "ended") return quizStartsAt(a) - quizStartsAt(b);
      return b.date.localeCompare(a.date);
    });
  // Visibility (list) vs eligibility (take now) are different checks:
  // an upcoming quiz is VISIBLE as "আসন্ন" even though it cannot be
  // started yet. Filtering the list by quizEligibility hid every upcoming
  // quiz from students (finding A). `elig` still gates the Take button.
  const withEligibility = list.map((q) => ({ q, vis: quizVisibleToStudent(db, q, session, roles, student), elig: quizEligibility(db, q, session, roles, student) }));
  const hiddenCount = staff ? 0 : withEligibility.filter((x) => !x.vis.ok).length;
  const visible = staff ? withEligibility : withEligibility.filter((x) => x.vis.ok);
  const fmtWindow = (q: (typeof list)[number]) => {
    if (q.start_at || q.end_at) {
      // Asia/Dhaka, explicitly — the stored values are UTC.
      const loc = lang === "bn" ? "bn-BD" : "en-GB";
      return `${formatDhakaDateTime(q.start_at, loc)} – ${formatDhakaDateTime(q.end_at, loc)}`;
    }
    return q.date;
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-2xl font-bold text-navy flex items-center gap-2"><Trophy className="text-amber-500" /> {t("কন্টেস্ট কুইজ", "Contest Quiz")}</h1>
        <div className="flex gap-2 flex-wrap">{staff && <><Link to="/quiz/new" className={btnPrimary}>{t("নতুন কুইজ তৈরি", "Create quiz")}</Link><Link to="/quiz/question-bank" className="border px-4 py-2 rounded-lg bg-white">{t("প্রশ্ন ব্যাংক", "Question bank")}</Link><Link to="/quiz/results" className="border px-4 py-2 rounded-lg bg-white">{t("কুইজ রেজাল্ট", "Quiz results")}</Link></>}<Link to="/quiz/leaderboard" className="border px-4 py-2 rounded-lg bg-white">{t("লিডারবোর্ড", "Leaderboard")}</Link></div>
      </div>
      <div className="flex gap-2 flex-wrap">
        {([["all", t("সব", "All")], ["upcoming", t("আসন্ন", "Upcoming")], ["live", t("চলমান", "Live now")], ["ended", t("শেষ", "Ended")]] as const).map(([v, label]) => (
          <button key={v} onClick={() => setFilter(v)} className={`px-3 py-1.5 rounded-full text-sm ${filter === v ? "bg-navy text-white" : "bg-white border"}`}>{label}</button>
        ))}
      </div>
      <p className="text-sm text-slate-500">{t("কন্টেস্ট কুইজ প্রতিদিন হয় না — সপ্তাহে ১–২ বার নির্দিষ্ট তারিখ ও সময়ে হয়। কুইজ শুধু তার নির্ধারিত সময়েই দেওয়া যায়।", "Contest Quiz is not daily — it is held 1–2 times a week on specific dates and times. A quiz can only be taken inside its scheduled window.")}</p>
      <Card>
        {visible.length ? visible.map(({ q, elig }) => {
          const myAttempts = db.attempts.filter((a) => a.quiz_id === q.id && (a.student_id === myId || (myName && a.student_name === myName)));
          const myAttempt = myAttempts[0];
          const limit = q.attempt_limit ?? 1;
          const done = myAttempts.length > 0;
          // Staff see the TOTAL attempts on a quiz (how many students took
          // it); students see their own attempts against the limit.
          const totalAttempts = db.attempts.filter((a) => a.quiz_id === q.id).length;
          return (
            <div key={q.id} className="flex flex-wrap justify-between items-center gap-3 py-3 border-b last:border-0">
              <div>
                <div className="flex items-center gap-2 flex-wrap"><b>{q.title}</b><Badge tone={quizStatus(q) === "live" ? "green" : quizStatus(q) === "upcoming" ? "blue" : "slate"}>{quizStatus(q) === "live" ? t("চলমান", "Live now") : quizStatus(q) === "upcoming" ? t("আসন্ন", "Upcoming") : t("শেষ", "Ended")}</Badge></div>
                {q.description && <p className="text-sm text-slate-500">{q.description}</p>}
                <p className="text-sm text-slate-500">{q.subject} · {fmtWindow(q)} · {bnNum(q.questions.length, lang)} {t("প্রশ্ন", "questions")} · {bnNum(q.time_limit_min, lang)} {t("মিনিট", "min")}</p>
                <p className="text-xs text-slate-500">
                  {staff ? <>{t("মোট চেষ্টা:", "Total attempts:")} {bnNum(totalAttempts, lang)}</> : <>{t("চেষ্টা:", "Attempts:")} {bnNum(myAttempts.length, lang)}/{bnNum(limit, lang)}</>}
                  {(q.pass_mark ?? 0) > 0 && <> · {t("পাস মার্ক:", "Pass mark:")} {bnNum(q.pass_mark ?? 0, lang)}</>}
                  {(q.negative_mark ?? 0) > 0 && <> · {t("ভুল উত্তরে", "Wrong answer:")} −{bnNum(q.negative_mark ?? 0, lang)}</>}
                  {q.category && q.category !== "general" && <> · {q.category}</>}
                </p>
                {staff && <p className="text-xs mt-1"><Badge tone={elig.ok ? "green" : "amber"}>{elig.ok ? t("শিক্ষার্থীদের জন্য খোলা", "Open to students") : elig.reason}</Badge>{q.is_active === false && <span className="ml-2"><Badge tone="red">{t("নিষ্ক্রিয়", "Inactive")}</Badge></span>}</p>}
              </div>
              <div className="flex items-center gap-2">
                {myAttempt && <Badge tone="green">{t("স্কোর:", "Score:")} {bnNum(myAttempt.score, lang)}/{bnNum(myAttempt.total, lang)}</Badge>}
                {done && !myAttempt && <Badge tone="green">{t("দেওয়া হয়েছে", "Attempted")}</Badge>}
                {staff || elig.ok || done ? (
                  <Link to={`/quiz/${q.id}`} className={btnPrimary}>{myAttempt ? t("ফল দেখুন", "View result") : t("পরীক্ষা দিন", "Take quiz")}</Link>
                ) : (
                  <span className="text-xs text-slate-400 px-2">{elig.reason}</span>
                )}
              </div>
            </div>
          );
        }) : <Empty text={t("কোনো কুইজ নেই। শিক্ষক নতুন কুইজ তৈরি করলে এখানে দেখা যাবে।", "No quizzes yet.")} />}
      </Card>
      {hiddenCount > 0 && <p className="text-sm text-slate-500">{bnNum(hiddenCount, lang)} {t("টি কুইজ আপনার ব্যাচের জন্য নয় / সময় শেষ — তাই তালিকায় দেখানো হয়নি।", "quizzes are not for your batch / time has ended, so they are hidden from this list.")}</p>}
      <p className="text-sm text-slate-500">{t("নিয়ম: একটি কুইজ একজন শিক্ষার্থী নির্দিষ্ট সংখ্যকবারই দিতে পারবে। সময় শেষ হলে উত্তর নিজে থেকেই জমা হবে। নম্বর সার্ভারে হিসাব হয়।", "Rule: a student may take a quiz only up to its attempt limit. When time runs out, answers auto-submit. Scoring happens on the server.")}</p>
    </div>
  );
}
