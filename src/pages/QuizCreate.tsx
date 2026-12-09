import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, mutate, saveQuizToSupabase, uid, type DB } from "../lib/store";
import { todayISO } from "../lib/demo";
import { Card, inputCls, btnPrimary, btnGhost } from "../components/ui";
import type { QuizQ } from "../lib/demo";

const blankQ = (): QuizQ => ({ q: "", options: ["", "", "", ""], answer: 0, marks: 1 });

export default function QuizCreate() {
  const { session, roles, loading } = useAuth();
  const { t } = useLang();
  const nav = useNavigate();
  const [db] = useState<DB>(getDB());
  const [title, setTitle] = useState(""); const [subject, setSubject] = useState(""); const [batchId, setBatchId] = useState(db.batches[0]?.id || ""); const [date, setDate] = useState(todayISO()); const [limit, setLimit] = useState("10");
  const [qs, setQs] = useState<QuizQ[]>([blankQ(), blankQ()]);
  const [msg, setMsg] = useState("");
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!roles.some((r) => ["super_admin", "admin", "teacher"].includes(r))) return <Navigate to="/dashboard" replace />;
  const setQ = (i: number, patch: Partial<QuizQ>) => setQs((p) => p.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const setOpt = (i: number, oi: number, v: string) => setQs((p) => p.map((q, j) => (j === i ? { ...q, options: q.options.map((o, k) => (k === oi ? v : o)) } : q)));
  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = qs.filter((q) => q.q.trim() && q.options.every((o) => o.trim()));
    if (!title.trim() || clean.length === 0) return setMsg(t("শিরোনাম ও অন্তত একটি সম্পূর্ণ প্রশ্ন দিন।", "Add a title and at least one complete question."));
    const quiz = { id: uid(), title, subject: subject || "সাধারণ", batch_id: batchId, date, time_limit_min: Number(limit) || 10, questions: clean };
    mutate((d) => { d.quizzes.unshift(quiz as any); });
    await saveQuizToSupabase(quiz);
    nav("/quiz");
  }
  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-2xl font-bold text-navy">{t("নতুন কুইজ তৈরি", "Create a new quiz")}</h1>
      <Card><form onSubmit={submit} className="space-y-4">
        <input className={inputCls} placeholder={t("কুইজের শিরোনাম *", "Quiz title *")} value={title} onChange={(e) => setTitle(e.target.value)} required />
        <div className="grid sm:grid-cols-2 gap-3">
          <input className={inputCls} placeholder={t("বিষয়", "Subject")} value={subject} onChange={(e) => setSubject(e.target.value)} />
          <select className={inputCls} value={batchId} onChange={(e) => setBatchId(e.target.value)}>{db.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <input className={inputCls} type="number" min={1} placeholder={t("সময়সীমা (মিনিট)", "Time limit (min)")} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </div>
        {qs.map((q, i) => (
          <div key={i} className="border rounded-xl p-4 space-y-2 bg-slate-50">
            <div className="flex justify-between items-center"><b>{t("প্রশ্ন", "Question")} {i + 1}</b><button type="button" className="text-red-600 text-sm" onClick={() => setQs((p) => p.filter((_, j) => j !== i))}>{t("মুছুন", "Delete")}</button></div>
            <input className={inputCls} placeholder={t("প্রশ্ন লিখুন", "Write the question")} value={q.q} onChange={(e) => setQ(i, { q: e.target.value })} />
            {q.options.map((o, oi) => (
              <div key={oi} className="flex items-center gap-2">
                <input type="radio" name={`ans-${i}`} checked={q.answer === oi} onChange={() => setQ(i, { answer: oi })} aria-label={t("সঠিক উত্তর", "Correct answer")} />
                <input className={inputCls} placeholder={`${t("অপশন", "Option")} ${oi + 1}`} value={o} onChange={(e) => setOpt(i, oi, e.target.value)} />
              </div>
            ))}
            <p className="text-xs text-slate-500">{t("সঠিক উত্তরের পাশের গোল চিহ্নটি বেছে নিন।", "Select the circle next to the correct answer.")}</p>
          </div>
        ))}
        <div className="flex gap-2"><button type="button" onClick={() => setQs((p) => [...p, blankQ()])} className={btnGhost}>{t("+ প্রশ্ন যোগ করুন", "+ Add question")}</button><button className={btnPrimary}>{t("কুইজ প্রকাশ করুন", "Publish quiz")}</button></div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
      </form></Card>
    </div>
  );
}
