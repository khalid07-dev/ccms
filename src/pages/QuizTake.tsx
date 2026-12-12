import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, quizEligibility, saveAttemptToSupabase, submitQuizAttemptSecure, submitQuizAttemptSecureForStudent, quizSubmitErrorMessage, findStudentByIdentity, uid, type DB } from "../lib/store";
import { supabase, isConfigured } from "../lib/supabase";
import { bnNum } from "../lib/demo";
import { Card, btnPrimary } from "../components/ui";

export default function QuizTake() {
  const { session, roles, loading, student } = useAuth();
  const { t, lang } = useLang();
  const { id } = useParams();
  const [db, setDb] = useState<DB>(getDB());
  const [sbAttemptCount, setSbAttemptCount] = useState(0);
  const quiz = db.quizzes.find((q) => q.id === id);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [idx, setIdx] = useState(0);
  const [left, setLeft] = useState(0);
  const [done, setDone] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const submitted = useRef(false);
  // "Me as a student": a roll-number session identifies the student directly;
  // a Supabase-auth login falls back to email/name matching.
  const me = useMemo(() => findStudentByIdentity(db, session, student), [db, session, student]);
  const myId = me?.id || session?.user.id;
  const myName = student?.full_name || me?.full_name || (session?.user.user_metadata as any)?.full_name || session?.user.email?.split("@")[0] || "শিক্ষার্থী";
  const myAttempt = useMemo(() => db.attempts.find((a) => a.quiz_id === id && myId && a.student_id === myId), [db, id, myId]);
  const alreadyByName = useMemo(() => db.attempts.find((a) => a.quiz_id === id && a.student_name === myName && a.student_id !== myId), [db, id, myName, myId]);
  const existing = myAttempt || alreadyByName;
  // Eligibility (batch enrolment, active flag, time window, attempt limit).
  // Staff always pass. Supabase attempt count is merged in so the limit is
  // enforced even when local demo attempts do not include server attempts.
  const eligibility = useMemo(() => {
    if (!quiz || (!session && !student)) return { ok: false, reason: "" };
    const base = quizEligibility(db, quiz, session, roles, student);
    if (!base.ok) return base;
    const limit = quiz.attempt_limit ?? 1;
    const localUsed = db.attempts.filter((a) => a.quiz_id === quiz.id && (a.student_id === myId || a.student_name === myName)).length;
    if (Math.max(localUsed, sbAttemptCount) >= limit) return { ok: false, reason: t(`আপনি এই কুইজটি ইতিমধ্যে ${limit} বার দিয়েছেন।`, `You have already taken this quiz ${limit} time(s).`) };
    return { ok: true, reason: "" };
  }, [db, quiz, session, student, roles, sbAttemptCount, myName, myId, t]);

  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  // Server attempt count for this quiz + user (loadFromSupabase does not
  // load attempts). Best-effort; 0 when Supabase is not configured.
  useEffect(() => {
    if (!isConfigured || !supabase || !session || !id) return;
    let cancelled = false;
    supabase.from("quiz_attempts").select("id", { count: "exact", head: true }).eq("quiz_id", id).eq("user_id", session.user.id)
      .then(({ count }) => { if (!cancelled && typeof count === "number") setSbAttemptCount(count); });
    return () => { cancelled = true; };
  }, [session, id]);

  useEffect(() => { if (quiz) setLeft(quiz.time_limit_min * 60); }, [quiz?.id]);
  useEffect(() => {
    if (!quiz || done || existing || !eligibility.ok) return;
    const iv = setInterval(() => setLeft((s) => { if (s <= 1) { clearInterval(iv); submit(); return 0; } return s - 1; }), 1000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz?.id, done, existing, eligibility.ok]);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;
  if (!quiz) return <div className="p-8"><p>{t("কুইজ পাওয়া যায়নি।", "Quiz not found.")}</p><Link to="/quiz" className="text-royal">← {t("কুইজ তালিকা", "Quiz list")}</Link></div>;
  if (existing && !done) {
    return <div className="max-w-xl mx-auto py-10 px-4"><Card><h1 className="text-xl font-bold">{quiz.title}</h1><p className="mt-3">{t("আপনি এই কুইজটি ইতিমধ্যে দিয়েছেন।", "You have already taken this quiz.")}</p><p className="mt-2 text-lg">{t("আপনার স্কোর:", "Your score:")} <b>{bnNum(existing.score, lang)} / {bnNum(existing.total, lang)}</b> · {t("সঠিক:", "Correct:")} {bnNum(existing.correct, lang)}/{bnNum(existing.total_q, lang)}</p><div className="mt-4 flex gap-2"><Link to="/quiz/leaderboard" className={btnPrimary}>{t("লিডারবোর্ড দেখুন", "View leaderboard")}</Link><Link to="/quiz" className="border px-4 py-2 rounded-lg">{t("অন্য কুইজ", "Other quizzes")}</Link></div></Card></div>;
  }
  if (!eligibility.ok && !done) {
    return <div className="max-w-xl mx-auto py-10 px-4"><Card><h1 className="text-xl font-bold">{quiz.title}</h1><p className="mt-3">{eligibility.reason || t("এই কুইজটি আপনি দিতে পারবেন না।", "You cannot take this quiz.")}</p><div className="mt-4 flex gap-2"><Link to="/quiz" className={btnPrimary}>← {t("কুইজ তালিকা", "Quiz list")}</Link></div></Card></div>;
  }
  async function submit() {
    if (submitted.current || !quiz) return; submitted.current = true;
    setSubmitting(true); setSubmitError("");
    const selected = quiz.questions.map((_, i) => answers[i] ?? -1);
    // Secure path first: server scores from selected indexes only. A
    // roll-number student uses the 021 student RPC (the 010 RPC needs an
    // auth session); staff / auth students use the 010 RPC as before.
    const { result: secure, error: secureError } = student && me
      ? await submitQuizAttemptSecureForStudent(quiz.id, me.id, selected)
      : await submitQuizAttemptSecure(quiz.id, selected);
    if (secure) {
      const attempt = { id: uid(), quiz_id: quiz.id, student_id: myId || "", student_name: myName, batch_id: quiz.batch_id, date: quiz.date, score: secure.score, total: secure.total, correct: secure.correct, total_q: secure.total_q };
      mutate((d) => { d.attempts.unshift(attempt); });
      setDb({ ...getDB() });
      setDone({ ...attempt, passed: secure.passed });
      setSubmitting(false);
      return;
    }
    // Supabase mode: the server refused the attempt (attempt limit, time
    // window, not enrolled, ...). NEVER fall back to client-side scoring
    // here — students' questions carry answer -1, so local scoring would
    // be wrong (unanswered questions would even count as correct), and a
    // fake score would be shown. Show the real reason and allow a retry.
    if (isConfigured && supabase) {
      setSubmitError(quizSubmitErrorMessage(secureError));
      submitted.current = false;
      setSubmitting(false);
      return;
    }
    // Demo mode only (no Supabase): legacy client scoring — the only path
    // available, and demo questions carry the real answer key locally.
    let correct = 0, score = 0;
    quiz.questions.forEach((q, i) => {
      if (answers[i] === q.answer) { correct++; score += q.marks; }
      else if (answers[i] != null && answers[i] >= 0) { score -= quiz.negative_mark ?? 0; }
    });
    if (score < 0) score = 0;
    const total = quiz.questions.reduce((a, q) => a + q.marks, 0);
    const attempt = { id: uid(), quiz_id: quiz.id, student_id: myId || "", student_name: myName, batch_id: quiz.batch_id, date: quiz.date, score, total, correct, total_q: quiz.questions.length };
    mutate((d) => { d.attempts.unshift(attempt); });
    setDb({ ...getDB() });
    saveAttemptToSupabase(attempt, selected);
    setDone({ ...attempt, passed: score >= (quiz.pass_mark ?? 0) });
    setSubmitting(false);
  }
  if (done) {
    const rank = [...getDB().attempts.filter((a) => a.quiz_id === quiz.id)].sort((a, b) => b.score - a.score).findIndex((a) => a.id === done.id) + 1;
    // After submission show score / correct count / rank / pass-fail only —
    // never the answer key.
    return <div className="max-w-xl mx-auto py-10 px-4"><motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}><Card><h1 className="text-xl font-bold text-center">{t("ফলাফল", "Result")}</h1><p className="text-center text-4xl font-bold mt-4">{bnNum(done.score, lang)} / {bnNum(done.total, lang)}</p><p className="text-center text-slate-500 mt-1">{t("সঠিক উত্তর:", "Correct:")} {bnNum(done.correct, lang)} / {bnNum(done.total_q, lang)} · {t("এই কুইজে আপনার অবস্থান:", "Your rank in this quiz:")} #{bnNum(rank, lang)}</p><p className={`text-center font-bold mt-2 ${done.passed ? "text-emerald-700" : "text-red-600"}`}>{done.passed ? t("অভিনন্দন! আপনি পাস করেছেন।", "Congratulations! You passed.") : t("দুঃখিত, পাস মার্ক হয়নি।", "Sorry, you did not reach the pass mark.")}</p><div className="mt-6 flex gap-2 justify-center"><Link to="/quiz/leaderboard" className={btnPrimary}>{t("লিডারবোর্ড দেখুন", "View leaderboard")}</Link><Link to="/quiz" className="border px-4 py-2 rounded-lg">{t("অন্য কুইজ", "Other quizzes")}</Link></div></Card></motion.div></div>;
  }
  const q = quiz.questions[idx];
  if (!q) return <div className="p-8"><p>{t("এই কুইজে কোনো প্রশ্ন নেই।", "This quiz has no questions.")}</p><Link to="/quiz" className="text-royal">← {t("কুইজ তালিকা", "Quiz list")}</Link></div>;
  const mm = Math.floor(left / 60), ss = left % 60;
  return (
    <div className="max-w-2xl mx-auto py-8 px-4 space-y-4">
      <div className="flex justify-between items-center"><h1 className="font-bold text-lg">{quiz.title}</h1><span className={`font-bold px-3 py-1 rounded-full ${left < 60 ? "bg-red-100 text-red-700" : "bg-slate-100"}`}>{t("সময়:", "Time:")} {bnNum(mm, lang)}:{String(ss).padStart(2, "0")}</span></div>
      {(quiz.negative_mark ?? 0) > 0 && <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{t("সতর্কতা: ভুল উত্তরে নেগেটিভ মার্ক আছে।", "Note: wrong answers carry negative marking.")} (−{bnNum(quiz.negative_mark ?? 0, lang)} {t("প্রতি ভুলে", "per wrong answer")})</p>}
      <div className="h-2 bg-slate-200 rounded-full overflow-hidden"><div className="bg-emerald h-full transition-all" style={{ width: ((idx + 1) / quiz.questions.length) * 100 + "%" }} /></div>
      <Card>
        <p className="text-sm text-slate-500">{t("প্রশ্ন", "Question")} {bnNum(idx + 1, lang)} / {bnNum(quiz.questions.length, lang)} · {bnNum(q.marks, lang)} {t("নম্বর", "marks")}</p>
        <h2 className="text-xl font-bold mt-2">{q.q}</h2>
        {q.image_url && <img src={q.image_url} alt="" className="mt-3 max-h-64 w-auto rounded-xl border object-contain" />}
        <div className="mt-4 space-y-2">
          {q.options.map((o, i) => (
            <button key={i} onClick={() => setAnswers((a) => ({ ...a, [idx]: i }))} className={`w-full text-left border rounded-xl px-4 py-3 transition ${answers[idx] === i ? "border-royal bg-blue-50 ring-2 ring-royal/30" : "hover:bg-slate-50"}`}>{["ক", "খ", "গ", "ঘ"][i]}. {o}</button>
          ))}
        </div>
        <div className="mt-5 flex justify-between">
          <button disabled={idx === 0} onClick={() => setIdx(idx - 1)} className="border px-4 py-2 rounded-lg disabled:opacity-40">← {t("আগের", "Previous")}</button>
          {idx < quiz.questions.length - 1 ? <button onClick={() => setIdx(idx + 1)} className={btnPrimary}>{t("পরের", "Next")} →</button> : <button onClick={submit} disabled={submitting} className={btnPrimary}>{submitting ? t("জমা হচ্ছে...", "Submitting...") : t("জমা দিন", "Submit")}</button>}
        </div>
        {submitError && <p className="mt-3 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{submitError}</p>}
      </Card>
      <p className="text-xs text-slate-500 text-center">{t("সময় শেষ হলে উত্তর নিজে থেকেই জমা হবে। নম্বর সার্ভারে হিসাব হয়।", "Answers auto-submit when time runs out. Scoring happens on the server.")}</p>
    </div>
  );
}
