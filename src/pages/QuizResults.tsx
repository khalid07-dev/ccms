import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, findStudentByIdentity, fetchMyQuizAttempts, type DB } from "../lib/store";
import { supabase, isConfigured } from "../lib/supabase";
import { bnNum } from "../lib/demo";
import { Card, Badge, Empty, inputCls } from "../components/ui";

export default function QuizResults() {
  const { session, roles, loading, student } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [quizId, setQuizId] = useState("");
  const [studentFilter, setStudentFilter] = useState("");
  const [sbLoaded, setSbLoaded] = useState(false);
  // NOTE: preserve already-loaded server attempts — loadFromSupabase()
  // rebuilds the whole DB from demo seed data (its attempts are the demo
  // qa1-qa3 rows), so a plain setDb({...d}) here would wipe the server
  // attempts fetched below if this load finishes after that fetch.
  useEffect(() => { loadFromSupabase().then((d) => d && setDb((prev) => ({ ...d, attempts: prev.attempts }))); }, []);
  // Supabase quiz_attempts are NOT loaded by loadFromSupabase; fetch them
  // best-effort here and REPLACE the display list with them (demo
  // db.attempts otherwise). A roll-number student session has no auth
  // user, so its attempts are fetched by student_id instead of user_id.
  // REPLACE, never merge: the demo seed attempts (qa1-qa3, for demo
  // quizzes q1/q2, dated the day the seed was generated) otherwise
  // pollute the totals, and old daily-quiz-era rows point at quizzes
  // that no longer exist. No rows are deleted — orphans are just excluded
  // from display (see the quiz-exists filter in `visible` below).
  useEffect(() => {
    if (!isConfigured || !supabase || (!session && !student)) return;
    let cancelled = false;
    (async () => {
      // Roll-number student (no auth session): anon cannot read
      // quiz_attempts at all — use the 026 RPC for their own attempts.
      // If the RPC is unavailable (026 not run yet), fall through to the
      // direct select below, which fails for anon and leaves the list.
      if (student && !session) {
        const mine = await fetchMyQuizAttempts(student.id);
        if (!cancelled && mine) {
          const serverAttempts = mine.map((a) => ({
            id: `qa-${a.quiz_id}-${a.submitted_at}`, quiz_id: a.quiz_id, student_id: student.id,
            student_name: student.full_name, batch_id: student.batch_id || "",
            date: a.submitted_at.slice(0, 10),
            score: a.score, total: a.total_marks, correct: a.correct_count, total_q: a.total_questions,
          }));
          setDb((prev) => ({ ...prev, attempts: serverAttempts })); setSbLoaded(true);
          return;
        }
      }
      let q = supabase.from("quiz_attempts").select("*").order("submitted_at", { ascending: false }).limit(500);
      if (student && !session) q = q.eq("student_id", student.id);
      const { data, error } = await q;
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
      if (!cancelled) { setDb((prev) => ({ ...prev, attempts: serverAttempts })); setSbLoaded(true); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, student?.id]);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));
  // "Me as a student": roll-number session first, then legacy auth matching.
  const me = findStudentByIdentity(db, session, student);
  const myName = me?.full_name || student?.full_name || (session?.user.user_metadata as any)?.full_name || session?.user.email?.split("@")[0] || "";
  // Students see ONLY their own attempts/results. Attempts whose quiz no
  // longer exists are excluded for everyone (old daily-quiz-era rows).
  const visible = useMemo(() => {
    const liveQuizIds = new Set(db.quizzes.map((q) => q.id));
    const all = db.attempts.filter((a) => liveQuizIds.has(a.quiz_id));
    if (staff) return all;
    return all.filter((a) => (me && a.student_id === me.id) || (session && a.student_id === session.user.id) || (myName && a.student_name === myName));
  }, [db.attempts, db.quizzes, staff, session?.user.id, me?.id, myName]);
  const filtered = visible.filter((a) =>
    (!quizId || a.quiz_id === quizId) &&
    (!studentFilter.trim() || a.student_name.toLowerCase().includes(studentFilter.toLowerCase())));
  const quizOf = (id: string) => db.quizzes.find((q) => q.id === id);
  const pct = (a: { score: number; total: number }) => (a.total > 0 ? Math.round((a.score / a.total) * 100) : 0);
  const passed = (a: { score: number; quiz_id: string }) => a.score >= (quizOf(a.quiz_id)?.pass_mark ?? 0);
  // Merit rank inside each quiz: highest score first, equal scores share a rank.
  const ranks = useMemo(() => {
    const byQuiz = new Map<string, { id: string; score: number }[]>();
    visible.forEach((a) => {
      const list = byQuiz.get(a.quiz_id) || [];
      list.push({ id: a.id, score: a.score });
      byQuiz.set(a.quiz_id, list);
    });
    const out = new Map<string, number>();
    byQuiz.forEach((list) => {
      const sorted = [...list].sort((x, y) => y.score - x.score);
      let rank = 0;
      sorted.forEach((x, i) => { if (i === 0 || x.score !== sorted[i - 1].score) rank = i + 1; out.set(x.id, rank); });
    });
    return out;
  }, [visible]);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("কুইজ রেজাল্ট", "Quiz Results")}</h1>
      <p className="text-sm text-slate-500">{t("প্রতিটি কন্টেস্ট কুইজের বিস্তারিত ফলাফল — নম্বর, মেধা অবস্থান ও পাস/ফেল। র‍্যাংকিং (লিডারবোর্ড) আলাদা পেজে দেখুন।", "Detailed results for each Contest Quiz — score, merit rank and pass/fail. The ranking (leaderboard) is on its own page.")}</p>
      <Card>
        <div className="flex flex-wrap gap-3">
          <select className={inputCls} style={{ maxWidth: 320 }} value={quizId} onChange={(e) => setQuizId(e.target.value)}>
            <option value="">{t("সব কুইজ", "All quizzes")}</option>
            {db.quizzes.map((q) => <option key={q.id} value={q.id}>{q.title} ({q.date})</option>)}
          </select>
          {staff && <input className={inputCls} style={{ maxWidth: 260 }} placeholder={t("শিক্ষার্থীর নাম দিয়ে খুঁজুন", "Filter by student name")} value={studentFilter} onChange={(e) => setStudentFilter(e.target.value)} />}
        </div>
        {!staff && <p className="text-xs text-slate-500 mt-2">{t("এখানে শুধু আপনার নিজের ফলাফল দেখানো হয়।", "Only your own results are shown here.")}</p>}
      </Card>
      <Card>
        {filtered.length ? (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-slate-500 border-b">
              <th className="py-2 pr-2">{t("কুইজ", "Quiz")}</th>
              {staff && <th className="py-2 pr-2">{t("শিক্ষার্থী", "Student")}</th>}
              <th className="py-2 pr-2">{t("স্কোর", "Score")}</th>
              <th className="py-2 pr-2">{t("মেধা", "Rank")}</th>
              <th className="py-2 pr-2">{t("সঠিক", "Correct")}</th>
              <th className="py-2 pr-2">%</th>
              <th className="py-2 pr-2">{t("ফল", "Result")}</th>
              <th className="py-2">{t("তারিখ", "Date")}</th>
            </tr></thead>
            <tbody>
              {filtered.map((a) => {
                const q = quizOf(a.quiz_id);
                const ok = passed(a);
                return (
                  <tr key={a.id} className="border-b last:border-0">
                    <td className="py-2 pr-2">{q?.title || a.quiz_id}</td>
                    {staff && <td className="py-2 pr-2">{a.student_name}</td>}
                    <td className="py-2 pr-2 font-semibold">{bnNum(a.score, lang)} / {bnNum(a.total, lang)}</td>
                    <td className="py-2 pr-2">#{bnNum(ranks.get(a.id) ?? 0, lang)}</td>
                    <td className="py-2 pr-2">{bnNum(a.correct, lang)} / {bnNum(a.total_q, lang)}</td>
                    <td className="py-2 pr-2">{bnNum(pct(a), lang)}%</td>
                    <td className="py-2 pr-2"><Badge tone={ok ? "green" : "red"}>{ok ? t("পাস", "Pass") : t("ফেল", "Fail")}</Badge>{q && (q.pass_mark ?? 0) > 0 && <span className="text-xs text-slate-500"> ({t("পাস মার্ক:", "Pass mark:")} {bnNum(q.pass_mark ?? 0, lang)})</span>}</td>
                    <td className="py-2">{a.date}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        ) : <Empty text={t("কোনো ফলাফল পাওয়া যায়নি।", "No results found.")} />}
      </Card>
      <Card>
        <h2 className="font-bold mb-2">{t("চেষ্টার ইতিহাস", "Attempt history")}</h2>
        {filtered.length ? (
          <div className="space-y-1 text-sm">
            {[...filtered].sort((a, b) => b.date.localeCompare(a.date)).map((a) => (
              <div key={a.id} className="flex flex-wrap justify-between gap-2 py-2 border-b last:border-0">
                <span>{staff ? `${a.student_name} — ` : ""}{quizOf(a.quiz_id)?.title || a.quiz_id} · {a.date}</span>
                <span><b>{bnNum(a.score, lang)}/{bnNum(a.total, lang)}</b> · {bnNum(pct(a), lang)}% · <Badge tone={passed(a) ? "green" : "red"}>{passed(a) ? t("পাস", "Pass") : t("ফেল", "Fail")}</Badge></span>
              </div>
            ))}
          </div>
        ) : <Empty text={t("এখনো কোনো চেষ্টা নেই।", "No attempts yet.")} />}
        {sbLoaded && <p className="text-xs text-slate-500 mt-2">{t("সার্ভার থেকে সর্বশেষ ফলাফল আনা হয়েছে।", "Latest results loaded from the server.")}</p>}
      </Card>
    </div>
  );
}
