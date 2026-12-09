import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, mutate, saveAttemptToSupabase, uid } from "../lib/store";
import { bnNum } from "../lib/demo";
import { Card, btnPrimary } from "../components/ui";

export default function QuizTake() {
  const { session, loading } = useAuth();
  const { t, lang } = useLang();
  const { id } = useParams();
  const db = getDB();
  const quiz = db.quizzes.find((q) => q.id === id);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [idx, setIdx] = useState(0);
  const [left, setLeft] = useState(0);
  const [done, setDone] = useState<any>(null);
  const submitted = useRef(false);
  const myName = (session?.user.user_metadata as any)?.full_name || session?.user.email?.split("@")[0] || "শিক্ষার্থী";
  const myAttempt = useMemo(() => db.attempts.find((a) => a.quiz_id === id && a.student_id === session?.user.id), [db, id, session]);
  useEffect(() => { if (quiz) setLeft(quiz.time_limit_min * 60); }, [quiz?.id]);
  useEffect(() => {
    if (!quiz || done || myAttempt) return;
    const iv = setInterval(() => setLeft((s) => { if (s <= 1) { clearInterval(iv); submit(); return 0; } return s - 1; }), 1000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz?.id, done, myAttempt]);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!quiz) return <div className="p-8"><p>{t("কুইজ পাওয়া যায়নি।", "Quiz not found.")}</p><Link to="/quiz" className="text-royal">← {t("কুইজ তালিকা", "Quiz list")}</Link></div>;
  // One attempt per student (by user id in Supabase mode; in demo mode also by name so the demo user can see the rule)
  const alreadyByName = db.attempts.find((a) => a.quiz_id === id && a.student_name === myName && a.student_id !== session.user.id);
  const existing = myAttempt || alreadyByName;
  function submit() {
    if (submitted.current) return; submitted.current = true;
    let correct = 0, score = 0;
    quiz.questions.forEach((q, i) => { if (answers[i] === q.answer) { correct++; score += q.marks; } });
    const total = quiz.questions.reduce((a, q) => a + q.marks, 0);
    const attempt = { id: uid(), quiz_id: quiz.id, student_id: session!.user.id, student_name: myName, batch_id: quiz.batch_id, date: quiz.date, score, total, correct, total_q: quiz.questions.length };
    mutate((d) => { d.attempts.unshift(attempt); });
    saveAttemptToSupabase(attempt, quiz.questions.map((_, i) => answers[i] ?? -1));
    setDone(attempt);
  }
  if (existing && !done) {
    return <div className="max-w-xl mx-auto py-10 px-4"><Card><h1 className="text-xl font-bold">{quiz.title}</h1><p className="mt-3">{t("আপনি এই কুইজটি ইতিমধ্যে দিয়েছেন।", "You have already taken this quiz.")}</p><p className="mt-2 text-lg">{t("আপনার স্কোর:", "Your score:")} <b>{bnNum(existing.score, lang)} / {bnNum(existing.total, lang)}</b> · {t("সঠিক:", "Correct:")} {bnNum(existing.correct, lang)}/{bnNum(existing.total_q, lang)}</p><div className="mt-4 flex gap-2"><Link to="/quiz/leaderboard" className={btnPrimary}>{t("র‍্যাংকিং দেখুন", "View ranking")}</Link><Link to="/quiz" className="border px-4 py-2 rounded-lg">{t("অন্য কুইজ", "Other quizzes")}</Link></div></Card></div>;
  }
  if (done) {
    const rank = [...getDB().attempts.filter((a) => a.quiz_id === quiz.id)].sort((a, b) => b.score - a.score).findIndex((a) => a.id === done.id) + 1;
    return <div className="max-w-xl mx-auto py-10 px-4"><motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}><Card><h1 className="text-xl font-bold text-center">{t("ফলাফল", "Result")}</h1><p className="text-center text-4xl font-bold mt-4">{bnNum(done.score, lang)} / {bnNum(done.total, lang)}</p><p className="text-center text-slate-500 mt-1">{t("সঠিক উত্তর:", "Correct:")} {bnNum(done.correct, lang)} / {bnNum(done.total_q, lang)} · {t("এই কুইজে আপনার অবস্থান:", "Your rank in this quiz:")} #{bnNum(rank, lang)}</p><div className="mt-6 flex gap-2 justify-center"><Link to="/quiz/leaderboard" className={btnPrimary}>{t("র‍্যাংকিং দেখুন", "View ranking")}</Link><Link to="/quiz" className="border px-4 py-2 rounded-lg">{t("অন্য কুইজ", "Other quizzes")}</Link></div></Card></motion.div></div>;
  }
  const q = quiz.questions[idx];
  const mm = Math.floor(left / 60), ss = left % 60;
  return (
    <div className="max-w-2xl mx-auto py-8 px-4 space-y-4">
      <div className="flex justify-between items-center"><h1 className="font-bold text-lg">{quiz.title}</h1><span className={`font-bold px-3 py-1 rounded-full ${left < 60 ? "bg-red-100 text-red-700" : "bg-slate-100"}`}>{t("সময়:", "Time:")} {bnNum(mm, lang)}:{String(ss).padStart(2, "0")}</span></div>
      <div className="h-2 bg-slate-200 rounded-full overflow-hidden"><div className="bg-emerald h-full transition-all" style={{ width: ((idx + 1) / quiz.questions.length) * 100 + "%" }} /></div>
      <Card>
        <p className="text-sm text-slate-500">{t("প্রশ্ন", "Question")} {bnNum(idx + 1, lang)} / {bnNum(quiz.questions.length, lang)} · {bnNum(q.marks, lang)} {t("নম্বর", "marks")}</p>
        <h2 className="text-xl font-bold mt-2">{q.q}</h2>
        <div className="mt-4 space-y-2">
          {q.options.map((o, i) => (
            <button key={i} onClick={() => setAnswers((a) => ({ ...a, [idx]: i }))} className={`w-full text-left border rounded-xl px-4 py-3 transition ${answers[idx] === i ? "border-royal bg-blue-50 ring-2 ring-royal/30" : "hover:bg-slate-50"}`}>{["ক", "খ", "গ", "ঘ"][i]}. {o}</button>
          ))}
        </div>
        <div className="mt-5 flex justify-between">
          <button disabled={idx === 0} onClick={() => setIdx(idx - 1)} className="border px-4 py-2 rounded-lg disabled:opacity-40">← {t("আগের", "Previous")}</button>
          {idx < quiz.questions.length - 1 ? <button onClick={() => setIdx(idx + 1)} className={btnPrimary}>{t("পরের", "Next")} →</button> : <button onClick={submit} className={btnPrimary}>{t("জমা দিন", "Submit")}</button>}
        </div>
      </Card>
      <p className="text-xs text-slate-500 text-center">{t("সময় শেষ হলে উত্তর নিজে থেকেই জমা হবে।", "Answers auto-submit when time runs out.")}</p>
    </div>
  );
}
