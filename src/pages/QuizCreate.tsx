import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, mutate, saveQuizToSupabase, uid, type DB } from "../lib/store";
import { isConfigured } from "../lib/supabase";
import { uploadCMSImage } from "../lib/cms";
import { bnNum, todayISO, type QuestionBankItem } from "../lib/demo";
import { Card, inputCls, btnPrimary, btnGhost } from "../components/ui";
import type { QuizQ } from "../lib/demo";

const blankQ = (): QuizQ => ({ q: "", options: ["", "", "", ""], answer: 0, marks: 1 });
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : undefined);

export default function QuizCreate() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const nav = useNavigate();
  const [db] = useState<DB>(getDB());
  const [title, setTitle] = useState(""); const [subject, setSubject] = useState(""); const [batchId, setBatchId] = useState(db.batches[0]?.id || ""); const [date, setDate] = useState(todayISO()); const [limit, setLimit] = useState("10");
  const [description, setDescription] = useState(""); const [category, setCategory] = useState("general");
  const [startAt, setStartAt] = useState(""); const [endAt, setEndAt] = useState("");
  const [attemptLimit, setAttemptLimit] = useState("1"); const [negativeMark, setNegativeMark] = useState("0"); const [passMark, setPassMark] = useState("0");
  const [isActive, setIsActive] = useState(true);
  const [qs, setQs] = useState<QuizQ[]>([blankQ(), blankQ()]);
  const [bankFilter, setBankFilter] = useState("");
  const [bankSubject, setBankSubject] = useState("");
  const [imgBusy, setImgBusy] = useState<number | null>(null);
  const [imgErr, setImgErr] = useState("");
  const [msg, setMsg] = useState("");
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!roles.some((r) => ["super_admin", "admin", "teacher"].includes(r))) return <Navigate to="/dashboard" replace />;
  const setQ = (i: number, patch: Partial<QuizQ>) => setQs((p) => p.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  // Optional image on a question (diagram / photo), uploaded from the
  // device into the cms-images bucket. In demo mode (no Supabase) the
  // image is kept as a local data URL so it still shows.
  async function onQuestionImage(i: number, file?: File) {
    if (!file) return;
    setImgBusy(i); setImgErr("");
    const { url, error } = await uploadCMSImage(file);
    if (url) { setQ(i, { image_url: url }); setImgBusy(null); return; }
    if (error) { setImgErr(t("ছবি আপলোড হয়নি: ", "Image upload failed: ") + error); setImgBusy(null); return; }
    const reader = new FileReader();
    reader.onload = () => { setQ(i, { image_url: String(reader.result || "") }); setImgBusy(null); };
    reader.onerror = () => { setImgErr(t("ছবি পড়া যায়নি।", "Could not read the image.")); setImgBusy(null); };
    reader.readAsDataURL(file);
  }
  const setOpt = (i: number, oi: number, v: string) => setQs((p) => p.map((q, j) => (j === i ? { ...q, options: q.options.map((o, k) => (k === oi ? v : o)) } : q)));
  const addFromBank = (item: QuestionBankItem) =>
    setQs((p) => [...p, { q: item.question_text, options: [...item.options], answer: item.correct_index, marks: item.marks }]);
  // Subject-wise bank picker: distinct subjects with counts, same source
  // as the Question Bank page, so a quiz can be built subject by subject.
  // Derived on every render (see QuestionBank.tsx): the bank array is
  // mutated in place, so a memo keyed on its reference would go stale.
  const bankSubjects = (() => {
    const counts = new Map<string, number>();
    (db.questionBank || []).forEach((b) => { const s = (b.subject || "সাধারণ").trim(); counts.set(s, (counts.get(s) || 0) + 1); });
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], "bn"));
  })();
  const bankList = (db.questionBank || []).filter((b) =>
    (!bankSubject || (b.subject || "সাধারণ").trim() === bankSubject) &&
    (!bankFilter.trim() || b.question_text.toLowerCase().includes(bankFilter.toLowerCase()) || (b.subject || "").toLowerCase().includes(bankFilter.toLowerCase())));
  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = qs.filter((q) => q.q.trim() && q.options.every((o) => o.trim()));
    if (!title.trim() || clean.length === 0) return setMsg(t("শিরোনাম ও অন্তত একটি সম্পূর্ণ প্রশ্ন দিন।", "Add a title and at least one complete question."));
    if (startAt && endAt && new Date(startAt) >= new Date(endAt)) return setMsg(t("শুরুর সময় শেষের সময়ের আগে হতে হবে।", "Start time must be before end time."));
    const quiz = {
      id: uid(), title, subject: subject || "সাধারণ", batch_id: batchId, date, time_limit_min: Number(limit) || 10,
      questions: clean, description: description.trim() || undefined, category: category.trim() || "general",
      start_at: fromLocalInput(startAt), end_at: fromLocalInput(endAt),
      attempt_limit: Math.max(1, Number(attemptLimit) || 1), negative_mark: Math.max(0, Number(negativeMark) || 0),
      pass_mark: Math.max(0, Number(passMark) || 0), is_active: isActive,
    };
    // Supabase first: only add locally + navigate when the server saved it.
    // A failed save used to navigate away as if published (local-only quiz).
    // In demo mode (no Supabase) the local save is the only path, so allow it.
    const saved = await saveQuizToSupabase(quiz);
    if (isConfigured && !saved.ok) return setMsg(t("Supabase-এ সংরক্ষণ হয়নি", "Could not save to Supabase") + (saved.error ? ": " + saved.error : "") + t(" — আবার চেষ্টা করুন।", " — please try again."));
    mutate((d) => { d.quizzes.unshift(quiz as any); });
    nav("/quiz");
  }
  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-2xl font-bold text-navy">{t("নতুন কন্টেস্ট কুইজ তৈরি", "Create a new Contest Quiz")}</h1>
      <p className="text-sm text-slate-500">{t("কন্টেস্ট কুইজ প্রতিদিন হয় না — সপ্তাহে ১–২ বার নির্দিষ্ট তারিখ ও সময়ে হয়। নিচে কুইজের তারিখ, শুরুর সময় ও শেষের সময় ঠিক করে দিন — শিক্ষার্থীরা শুধু ওই সময়েই কুইজ দিতে পারবে।", "Contest Quiz is not daily — it is held 1–2 times a week on specific dates. Set the quiz date, start time and end time below — students can only take it inside that window.")}</p>
      <Card><form onSubmit={submit} className="space-y-4">
        <input className={inputCls} placeholder={t("কুইজের শিরোনাম *", "Quiz title *")} value={title} onChange={(e) => setTitle(e.target.value)} required />
        <textarea className={inputCls} rows={2} placeholder={t("বিবরণ (ঐচ্ছিক)", "Description (optional)")} value={description} onChange={(e) => setDescription(e.target.value)} />
        <div className="grid sm:grid-cols-2 gap-3">
          <input className={inputCls} placeholder={t("বিষয়", "Subject")} value={subject} onChange={(e) => setSubject(e.target.value)} />
          <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="general">{t("সাধারণ", "General")}</option>
            <option value="weekly">{t("সাপ্তাহিক", "Weekly")}</option>
            <option value="model">{t("মডেল টেস্ট", "Model test")}</option>
            <option value="admission">{t("ভর্তি প্রস্তুতি", "Admission prep")}</option>
          </select>
          <select className={inputCls} value={batchId} onChange={(e) => setBatchId(e.target.value)}>{db.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <label className="text-sm text-slate-500">{t("কুইজের তারিখ", "Quiz date")}<input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <input className={inputCls} type="number" min={1} placeholder={t("সময়সীমা (মিনিট)", "Time limit (min)")} value={limit} onChange={(e) => setLimit(e.target.value)} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> {t("সক্রিয় (শিক্ষার্থীরা দিতে পারবে)", "Active (students can take it)")}</label>
          <label className="text-sm text-slate-500">{t("শুরুর সময় (তারিখ ও সময়)", "Start time (date & time)")}<input className={inputCls} type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} /></label>
          <label className="text-sm text-slate-500">{t("শেষের সময় (তারিখ ও সময়)", "End time (date & time)")}<input className={inputCls} type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} /></label>
          <label className="text-sm text-slate-500">{t("চেষ্টার সংখ্যা", "Attempt limit")}<input className={inputCls} type="number" min={1} value={attemptLimit} onChange={(e) => setAttemptLimit(e.target.value)} /></label>
          <label className="text-sm text-slate-500">{t("নেগেটিভ মার্ক (ভুল উত্তরে)", "Negative mark (per wrong answer)")}<input className={inputCls} type="number" min={0} step="0.25" value={negativeMark} onChange={(e) => setNegativeMark(e.target.value)} /></label>
          <label className="text-sm text-slate-500">{t("পাস মার্ক", "Pass mark")}<input className={inputCls} type="number" min={0} step="0.5" value={passMark} onChange={(e) => setPassMark(e.target.value)} /></label>
        </div>

        <div className="border rounded-xl p-4 space-y-2 bg-slate-50">
          <b>{t("প্রশ্ন ব্যাংক থেকে যোগ করুন", "Add from question bank")}</b>
          <select className={inputCls} value={bankSubject} onChange={(e) => setBankSubject(e.target.value)} aria-label={t("বিষয় দিয়ে ফিল্টার", "Filter by subject")}>
            <option value="">{t("সব বিষয়", "All subjects")}</option>
            {bankSubjects.map(([s, n]) => <option key={s} value={s}>{s} ({bnNum(n, lang)})</option>)}
          </select>
          <input className={inputCls} placeholder={t("ব্যাংকে খুঁজুন (বিষয়/প্রশ্ন)", "Search bank (subject/question)")} value={bankFilter} onChange={(e) => setBankFilter(e.target.value)} />
          {bankList.length ? (
            <div className="max-h-56 overflow-y-auto space-y-2">
              {bankList.map((b) => (
                <div key={b.id} className="flex justify-between items-start gap-2 bg-white border rounded-lg p-2">
                  <div className="text-sm"><b>{b.question_text}</b><p className="text-xs text-slate-500">{b.subject}{b.category ? ` · ${b.category}` : ""} · {b.marks} {t("নম্বর", "marks")}</p></div>
                  <button type="button" className={btnGhost} onClick={() => addFromBank(b)}>{t("+ যোগ করুন", "+ Add")}</button>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-slate-500">{t("প্রশ্ন ব্যাংক খালি। প্রথমে প্রশ্ন ব্যাংকে প্রশ্ন যোগ করুন।", "Question bank is empty. Add questions to the question bank first.")}</p>}
        </div>

        {qs.map((q, i) => (
          <div key={i} className="border rounded-xl p-4 space-y-2 bg-slate-50">
            <div className="flex justify-between items-center"><b>{t("প্রশ্ন", "Question")} {i + 1}</b><button type="button" className="text-red-600 text-sm" onClick={() => setQs((p) => p.filter((_, j) => j !== i))}>{t("মুছুন", "Delete")}</button></div>
            <input className={inputCls} placeholder={t("প্রশ্ন লিখুন", "Write the question")} value={q.q} onChange={(e) => setQ(i, { q: e.target.value })} />
            {q.image_url ? (
              <div>
                <img src={q.image_url} alt="" className="max-h-48 w-auto rounded-lg border object-contain" />
                <button type="button" className="text-red-600 text-sm mt-1" onClick={() => setQ(i, { image_url: undefined })}>{t("ছবি মুছুন", "Remove image")}</button>
              </div>
            ) : (
              <label className="inline-flex items-center gap-2 text-sm text-royal border border-dashed border-royal/40 rounded-lg px-3 py-2 cursor-pointer w-fit bg-white">
                <input type="file" accept="image/*" className="hidden" onChange={(e) => onQuestionImage(i, e.target.files?.[0])} />
                {imgBusy === i ? t("ছবি আপলোড হচ্ছে...", "Uploading image...") : t("📷 প্রশ্নের ছবি যোগ করুন (ঐচ্ছিক)", "📷 Add a question image (optional)")}
              </label>
            )}
            {imgErr && <p className="text-xs text-red-600">{imgErr}</p>}
            {q.options.map((o, oi) => (
              <div key={oi} className="flex items-center gap-2">
                <input type="radio" name={`ans-${i}`} checked={q.answer === oi} onChange={() => setQ(i, { answer: oi })} aria-label={t("সঠিক উত্তর", "Correct answer")} />
                <input className={inputCls} placeholder={`${t("অপশন", "Option")} ${oi + 1}`} value={o} onChange={(e) => setOpt(i, oi, e.target.value)} />
              </div>
            ))}
            <div className="flex items-center gap-2"><label className="text-xs text-slate-500">{t("নম্বর", "Marks")}</label><input className={`${inputCls} w-20`} type="number" min={1} value={q.marks} onChange={(e) => setQ(i, { marks: Math.max(1, Number(e.target.value) || 1) })} /></div>
            <p className="text-xs text-slate-500">{t("সঠিক উত্তরের পাশের গোল চিহ্নটি বেছে নিন।", "Select the circle next to the correct answer.")}</p>
          </div>
        ))}
        <div className="flex gap-2 flex-wrap"><button type="button" onClick={() => setQs((p) => [...p, blankQ()])} className={btnGhost}>{t("+ প্রশ্ন যোগ করুন", "+ Add question")}</button><button className={btnPrimary}>{t("কুইজ প্রকাশ করুন", "Publish quiz")}</button></div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <p className="text-xs text-slate-500">{t("নম্বর সার্ভারে হিসাব হয় — শিক্ষার্থীর কাছে সঠিক উত্তর পাঠানো হয় না।", "Scoring happens on the server — correct answers are never sent to the student.")}</p>
      </form></Card>
    </div>
  );
}
