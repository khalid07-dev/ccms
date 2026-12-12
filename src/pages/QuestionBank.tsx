import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, saveQuestionBankItemToSupabase, deleteQuestionBankItemFromSupabase, uid, type DB } from "../lib/store";
import { bnNum, type QuestionBankItem } from "../lib/demo";
import { Card, inputCls, btnPrimary, btnGhost, Badge, Empty } from "../components/ui";

const blankItem = (): QuestionBankItem => ({ id: "", subject: "", category: "general", question_text: "", options: ["", "", "", ""], correct_index: 0, marks: 1 });

export default function QuestionBank() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [form, setForm] = useState<QuestionBankItem>(blankItem());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [subjectFocus, setSubjectFocus] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!roles.some((r) => ["super_admin", "admin", "teacher"].includes(r))) return <Navigate to="/dashboard" replace />;

  // Subject-wise bank: every distinct subject in the bank, with its
  // question count. Picking one shows only that subject's questions.
  // Derived on every render on purpose: the bank array is mutated in
  // place (unshift), so a memo keyed on its reference would go stale
  // after adding a question and the new subject would only appear
  // after a page reload.
  const subjects = (() => {
    const counts = new Map<string, number>();
    (db.questionBank || []).forEach((b) => { const s = (b.subject || "সাধারণ").trim(); counts.set(s, (counts.get(s) || 0) + 1); });
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], "bn"));
  })();
  // The chosen subject may stop existing (its last question was deleted);
  // fall back to "all subjects" instead of showing a stale filter.
  const activeSubject = subjects.some(([s]) => s === subjectFilter) ? subjectFilter : "";
  const items = (db.questionBank || []).filter((b) =>
    (!activeSubject || (b.subject || "সাধারণ").trim() === activeSubject) &&
    (!filter.trim() || b.question_text.toLowerCase().includes(filter.toLowerCase()) || (b.subject || "").toLowerCase().includes(filter.toLowerCase()) || (b.category || "").toLowerCase().includes(filter.toLowerCase())));
  // Suggestions for the subject field: existing subjects, narrowed by
  // what is typed (all of them while the field is empty). A native
  // <datalist> was tried first, but its popup is browser UI — invisible
  // in screenshots and unreliable on phones — so this is a real dropdown.
  const subjectMatches = subjects.filter(([s]) =>
    s !== form.subject.trim() && (!form.subject.trim() || s.toLowerCase().includes(form.subject.trim().toLowerCase())));
  const setOpt = (oi: number, v: string) => setForm((f) => ({ ...f, options: f.options.map((o, k) => (k === oi ? v : o)) }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.question_text.trim() || !form.options.every((o) => o.trim())) return setMsg(t("প্রশ্ন ও চারটি অপশনই দিন।", "Add the question and all four options."));
    const item: QuestionBankItem = { ...form, id: editingId || uid(), subject: form.subject.trim() || "সাধারণ", category: form.category.trim() || "general" };
    const savedId = await saveQuestionBankItemToSupabase(item);
    // Supabase-first; demo fallback keeps the local copy in sync either way.
    mutate((d) => {
      const i = d.questionBank.findIndex((x) => x.id === item.id || (savedId && x.id === savedId));
      const stored = { ...item, id: savedId || item.id };
      if (i >= 0) d.questionBank[i] = stored; else d.questionBank.unshift(stored);
    });
    setDb({ ...getDB() });
    setForm(blankItem()); setEditingId(null); setMsg("");
  }

  async function remove(id: string) {
    await deleteQuestionBankItemFromSupabase(id);
    mutate((d) => { d.questionBank = d.questionBank.filter((x) => x.id !== id); });
    setDb({ ...getDB() });
  }

  function edit(item: QuestionBankItem) {
    setForm({ ...item, options: [...item.options] });
    setEditingId(item.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-2xl font-bold text-navy">{t("প্রশ্ন ব্যাংক", "Question bank")}</h1>
      <Card><form onSubmit={submit} className="space-y-3">
        <h2 className="font-bold">{editingId ? t("প্রশ্ন সম্পাদনা", "Edit question") : t("নতুন প্রশ্ন যোগ করুন", "Add a new question")}</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="relative">
            <input className={inputCls} placeholder={t("বিষয়", "Subject")} value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} onFocus={() => setSubjectFocus(true)} onBlur={() => setTimeout(() => setSubjectFocus(false), 150)} />
            {subjectFocus && subjectMatches.length > 0 && (
              <div className="absolute z-10 mt-1 w-full bg-white border rounded-lg shadow-lg overflow-hidden">
                {subjectMatches.map(([s, n]) => (
                  <button key={s} type="button" className="block w-full text-left px-3 py-2 text-sm hover:bg-slate-50" onMouseDown={(e) => { e.preventDefault(); setForm((f) => ({ ...f, subject: s })); }}>{s} <span className="text-slate-400">({bnNum(n, lang)})</span></button>
                ))}
              </div>
            )}
            <p className="text-xs text-slate-500 mt-1">{t("বিষয়ের ঘরে ক্লিক করলে আগের বিষয়গুলো দেখাবে — একই বিষয় একই বানানে লিখলে ব্যাংক বিষয়ভিত্তিক সাজানো থাকবে।", "Clicking the subject field shows earlier subjects — using the same spelling keeps the bank organised by subject.")}</p>
          </div>
          <input className={inputCls} placeholder={t("ক্যাটাগরি (যেমন: general/weekly/model)", "Category (e.g. general/weekly/model)")} value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} />
        </div>
        <input className={inputCls} placeholder={t("প্রশ্ন লিখুন *", "Write the question *")} value={form.question_text} onChange={(e) => setForm((f) => ({ ...f, question_text: e.target.value }))} required />
        {form.options.map((o, oi) => (
          <div key={oi} className="flex items-center gap-2">
            <input type="radio" name="bank-ans" checked={form.correct_index === oi} onChange={() => setForm((f) => ({ ...f, correct_index: oi }))} aria-label={t("সঠিক উত্তর", "Correct answer")} />
            <input className={inputCls} placeholder={`${t("অপশন", "Option")} ${oi + 1}`} value={o} onChange={(e) => setOpt(oi, e.target.value)} />
          </div>
        ))}
        <div className="flex items-center gap-2">
          <label className="text-sm text-slate-500">{t("নম্বর", "Marks")}</label>
          <input className={`${inputCls} w-20`} type="number" min={1} value={form.marks} onChange={(e) => setForm((f) => ({ ...f, marks: Math.max(1, Number(e.target.value) || 1) }))} />
        </div>
        <p className="text-xs text-slate-500">{t("সঠিক উত্তরের পাশের গোল চিহ্নটি বেছে নিন। এই উত্তর শুধু শিক্ষক দেখতে পান।", "Select the circle next to the correct answer. Only staff can see it.")}</p>
        <div className="flex gap-2">
          <button className={btnPrimary}>{editingId ? t("আপডেট করুন", "Update") : t("ব্যাংকে যোগ করুন", "Add to bank")}</button>
          {editingId && <button type="button" className={btnGhost} onClick={() => { setForm(blankItem()); setEditingId(null); }}>{t("বাতিল", "Cancel")}</button>}
        </div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
      </form></Card>

      <Card>
        <div className="space-y-2">
          <select className={inputCls} value={activeSubject} onChange={(e) => setSubjectFilter(e.target.value)} aria-label={t("বিষয় দিয়ে ফিল্টার", "Filter by subject")}>
            <option value="">{t("সব বিষয়", "All subjects")}</option>
            {subjects.map(([s, n]) => <option key={s} value={s}>{s} ({bnNum(n, lang)})</option>)}
          </select>
          <input className={inputCls} placeholder={t("খুঁজুন (বিষয়/ক্যাটাগরি/প্রশ্ন)", "Search (subject/category/question)")} value={filter} onChange={(e) => setFilter(e.target.value)} />
          <p className="text-xs text-slate-500">{activeSubject ? <>{t("বিষয়:", "Subject:")} <b>{activeSubject}</b> — </> : null}{bnNum(items.length, lang)} {t("টি প্রশ্ন দেখানো হচ্ছে", "questions shown")}</p>
        </div>
        <div className="mt-3 space-y-2">
          {items.length ? items.map((b) => (
            <div key={b.id} className="border rounded-xl p-3">
              <div className="flex justify-between items-start gap-2">
                <div><b>{b.question_text}</b>
                  <p className="text-xs text-slate-500 mt-1">{b.subject}{b.category ? ` · ${b.category}` : ""} · {b.marks} {t("নম্বর", "marks")}</p>
                  <p className="text-xs mt-1">{b.options.map((o, i) => <span key={i} className={i === b.correct_index ? "text-emerald-700 font-semibold" : "text-slate-500"}>{["ক", "খ", "গ", "ঘ"][i]}. {o}{i < b.options.length - 1 ? "  ·  " : ""}</span>)}</p>
                </div>
                <span className="flex gap-2 shrink-0">
                  <button className={btnGhost} onClick={() => edit(b)}>{t("সম্পাদনা", "Edit")}</button>
                  <button className="text-red-600 text-sm border border-red-200 px-3 py-2 rounded-lg" onClick={() => remove(b.id)}>{t("মুছুন", "Delete")}</button>
                </span>
              </div>
              <Badge tone="green">{t("সঠিক:", "Correct:")} {["ক", "খ", "গ", "ঘ"][b.correct_index]}</Badge>
            </div>
          )) : <Empty text={t("প্রশ্ন ব্যাংক খালি। উপরে প্রশ্ন যোগ করুন।", "Question bank is empty. Add a question above.")} />}
        </div>
      </Card>
    </div>
  );
}
