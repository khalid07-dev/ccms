import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { supabase, isConfigured } from "../lib/supabase";
import { getDB, loadFromSupabase, uid, findStudentByIdentity, type DB } from "../lib/store";
import { bnNum, todayISO } from "../lib/demo";
import { Card, Empty, inputCls, btnPrimary, btnGhost, Badge } from "../components/ui";

// Assignments live in this page only (Supabase-first, localStorage fallback
// key ccms_assignments_v1). No fields were added to the shared DB type.
const LS_KEY = "ccms_assignments_v1";
const BUCKET = "course-materials";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (id: string) => UUID_RE.test(id);

export interface Assignment { id: string; course_id?: string; batch_id?: string; title: string; subject?: string; description: string; due_date?: string; total_marks: number; created_at: string }
export interface AssignmentSubmission { id: string; assignment_id: string; student_id: string; file_url?: string; text_answer?: string; submitted_at: string; marks?: number; feedback?: string }

function loadLocal(): { assignments: Assignment[]; submissions: AssignmentSubmission[] } {
  try { const raw = localStorage.getItem(LS_KEY); if (raw) { const p = JSON.parse(raw); if (Array.isArray(p.assignments) && Array.isArray(p.submissions)) return p; } } catch { /* ignore */ }
  return { assignments: [], submissions: [] };
}
function saveLocal(a: Assignment[], s: AssignmentSubmission[]) { try { localStorage.setItem(LS_KEY, JSON.stringify({ assignments: a, submissions: s })); } catch { /* ignore */ } }

async function saveAssignmentToSupabase(a: Assignment): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = { course_id: a.course_id && isUuid(a.course_id) ? a.course_id : null, batch_id: a.batch_id && isUuid(a.batch_id) ? a.batch_id : null, title: a.title, subject: a.subject || "", description: a.description || "", due_date: a.due_date || null, total_marks: a.total_marks };
    let res;
    if (a.id && isUuid(a.id)) res = await supabase.from("assignments").update(payload).eq("id", a.id).select("id").single();
    else res = await supabase.from("assignments").insert(payload).select("id").single();
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}
async function deleteAssignmentFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase || !isUuid(id)) return false;
  try { const { error } = await supabase.from("assignments").delete().eq("id", id); return !error; } catch { return false; }
}
async function saveSubmissionToSupabase(s: AssignmentSubmission): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    // One submission per student per assignment: update the existing row if any.
    const existing = await supabase.from("assignment_submissions").select("id").eq("assignment_id", s.assignment_id).eq("student_id", s.student_id).maybeSingle();
    if (!existing.error && existing.data) {
      const r = await supabase.from("assignment_submissions").update({ file_url: s.file_url || null, text_answer: s.text_answer || null, submitted_at: s.submitted_at }).eq("id", existing.data.id).select("id").single();
      return r.error || !r.data ? null : (r.data.id as string);
    }
    const payload: any = { assignment_id: s.assignment_id, student_id: s.student_id, file_url: s.file_url || null, text_answer: s.text_answer || null, submitted_at: s.submitted_at };
    const r = await supabase.from("assignment_submissions").insert(payload).select("id").single();
    return r.error || !r.data ? null : (r.data.id as string);
  } catch { return null; }
}
async function markSubmissionInSupabase(id: string, marks: number | null, feedback: string): Promise<boolean> {
  if (!isConfigured || !supabase || !isUuid(id)) return false;
  try { const { error } = await supabase.from("assignment_submissions").update({ marks, feedback: feedback || null }).eq("id", id); return !error; } catch { return false; }
}
async function uploadToBucket(file: File): Promise<{ url: string | null; bucketMissing: boolean }> {
  if (!isConfigured || !supabase) return { url: null, bucketMissing: false };
  try {
    const path = `assignments/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file);
    if (error) return { url: null, bucketMissing: /bucket|not found|404/i.test(error.message) };
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return { url: data.publicUrl, bucketMissing: false };
  } catch { return { url: null, bucketMissing: false }; }
}

export default function Assignments() {
  const { session, roles, loading, student } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [assignments, setAssignments] = useState<Assignment[]>(() => loadLocal().assignments);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>(() => loadLocal().submissions);
  const [msg, setMsg] = useState("");
  const [selId, setSelId] = useState("");
  // staff form
  const [title, setTitle] = useState(""); const [desc, setDesc] = useState(""); const [subject, setSubject] = useState("");
  const [courseId, setCourseId] = useState(""); const [batchId, setBatchId] = useState("");
  const [dueDate, setDueDate] = useState(""); const [total, setTotal] = useState("100");
  const [editingId, setEditingId] = useState("");
  // student submit form
  const [answer, setAnswer] = useState(""); const [fileUrl, setFileUrl] = useState("");
  const [uploadNote, setUploadNote] = useState("");
  // staff marking drafts: submissionId -> { marks, feedback }
  const [markDraft, setMarkDraft] = useState<Record<string, { marks: string; feedback: string }>>({});
  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));

  useEffect(() => {
    loadFromSupabase().then((d) => d && setDb({ ...d }));
    (async () => {
      if (!isConfigured || !supabase) return;
      try {
        const [a, s] = await Promise.all([
          supabase.from("assignments").select("*").order("due_date", { ascending: true }),
          supabase.from("assignment_submissions").select("*").order("submitted_at", { ascending: false }),
        ]);
        if (!a.error && a.data) setAssignments(a.data.map((r: any) => ({ id: r.id, course_id: r.course_id || undefined, batch_id: r.batch_id || undefined, title: r.title, subject: r.subject || "", description: r.description || "", due_date: r.due_date || undefined, total_marks: Number(r.total_marks) || 100, created_at: (r.created_at || "").slice(0, 10) })));
        if (!s.error && s.data) setSubmissions(s.data.map((r: any) => ({ id: r.id, assignment_id: r.assignment_id, student_id: r.student_id, file_url: r.file_url || undefined, text_answer: r.text_answer || undefined, submitted_at: (r.submitted_at || "").slice(0, 16), marks: r.marks != null ? Number(r.marks) : undefined, feedback: r.feedback || undefined })));
      } catch { /* localStorage fallback already in state */ }
    })();
  }, []);
  useEffect(() => { saveLocal(assignments, submissions); }, [assignments, submissions]);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;

  // "Me as a student": roll-number session first, then email / full name.
  const me = findStudentByIdentity(db, session, student);
  const myBatchIds = useMemo(() => {
    if (!me) return new Set<string>();
    const ids = new Set<string>();
    db.enrollments.filter((e) => e.student_id === me.id && e.status === "active").forEach((e) => ids.add(e.batch_id));
    if (me.batch_id) ids.add(me.batch_id);
    return ids;
  }, [db, me]);
  const myCourseIds = useMemo(() => {
    if (!me) return new Set<string>();
    const ids = new Set<string>();
    db.enrollments.filter((e) => e.student_id === me.id && e.status === "active").forEach((e) => ids.add(e.course_id));
    db.batches.filter((b) => myBatchIds.has(b.id)).forEach((b) => ids.add(b.course_id));
    return ids;
  }, [db, me, myBatchIds]);

  const visible = staff ? assignments : assignments.filter((a) => {
    if (!me) return false;
    const batchOk = !a.batch_id || myBatchIds.has(a.batch_id);
    const courseOk = !a.course_id || myCourseIds.has(a.course_id);
    return batchOk && courseOk;
  });
  const sel = assignments.find((a) => a.id === selId);
  const selSubs = sel ? submissions.filter((s) => s.assignment_id === sel.id) : [];
  const mySub = sel && me ? submissions.find((s) => s.assignment_id === sel.id && s.student_id === me.id) : undefined;
  const isOverdue = (a: Assignment) => !!a.due_date && a.due_date < todayISO();
  const canResubmit = sel && mySub ? !isOverdue(sel) : true;
  const courseName = (id?: string) => db.courses.find((c) => c.id === id)?.[lang === "bn" ? "title_bn" : "title_en"] || "";
  const batchName = (id?: string) => db.batches.find((b) => b.id === id)?.name || "";

  function startEdit(a: Assignment) {
    setEditingId(a.id); setTitle(a.title); setSubject(a.subject || ""); setDesc(a.description); setCourseId(a.course_id || "");
    setBatchId(a.batch_id || ""); setDueDate(a.due_date || ""); setTotal(String(a.total_marks));
  }
  function resetForm() { setEditingId(""); setTitle(""); setSubject(""); setDesc(""); setCourseId(""); setBatchId(""); setDueDate(""); setTotal("100"); }
  async function saveAssignment(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const rec: Assignment = { id: editingId || uid(), course_id: courseId || undefined, batch_id: batchId || undefined, title: title.trim(), subject: subject.trim() || undefined, description: desc.trim(), due_date: dueDate || undefined, total_marks: Number(total) || 100, created_at: new Date().toISOString().slice(0, 10) };
    const sbId = await saveAssignmentToSupabase(rec);
    const finalId = sbId || rec.id;
    setAssignments((prev) => {
      const exists = prev.some((x) => x.id === editingId || x.id === sbId);
      if (!exists) return [...prev, { ...rec, id: finalId }];
      return prev.map((x) => (x.id === editingId || x.id === sbId ? { ...rec, id: finalId } : x));
    });
    setMsg(sbId ? t("অ্যাসাইনমেন্ট Supabase-এ সংরক্ষিত হয়েছে।", "Assignment saved to Supabase.") : t("Supabase-এ সংরক্ষণ হয়নি — লোকাল মোডে সংরক্ষিত হয়েছে।", "Supabase save failed — saved locally."));
    resetForm();
  }
  async function delAssignment(id: string) {
    if (!window.confirm(t("এই অ্যাসাইনমেন্ট ও এর সব জমা মুছে ফেলবেন?", "Delete this assignment and all its submissions?"))) return;
    await deleteAssignmentFromSupabase(id);
    setAssignments((p) => p.filter((x) => x.id !== id)); setSubmissions((p) => p.filter((s) => s.assignment_id !== id));
    if (selId === id) setSelId("");
  }
  async function onFileChosen(f: File | undefined) {
    if (!f) return;
    const { url, bucketMissing } = await uploadToBucket(f);
    if (url) { setFileUrl(url); setUploadNote(""); }
    else setUploadNote(bucketMissing
      ? t("স্টোরেজ বাকেট 'course-materials' এখনো তৈরি হয়নি — নিচে ফাইলের লিংক (URL) দিন।", "Storage bucket 'course-materials' is not created yet — paste the file link (URL) below instead.")
      : t("আপলোড হয়নি — নিচে ফাইলের লিংক (URL) দিন।", "Upload failed — paste the file link (URL) below instead."));
  }
  async function submitAssignment(e: FormEvent) {
    e.preventDefault();
    if (!sel || !me) return;
    if (!canResubmit) { setMsg(t("জমার সময় শেষ হয়ে গেছে — আর জমা দেওয়া যাবে না।", "The due date has passed — you can no longer submit.")); return; }
    if (!answer.trim() && !fileUrl.trim()) { setMsg(t("উত্তর লিখুন অথবা ফাইলের লিংক দিন।", "Write an answer or provide a file link.")); return; }
    const rec: AssignmentSubmission = { id: mySub?.id || uid(), assignment_id: sel.id, student_id: me.id, file_url: fileUrl.trim() || undefined, text_answer: answer.trim() || undefined, submitted_at: new Date().toISOString().slice(0, 16), marks: mySub?.marks, feedback: mySub?.feedback };
    const sbId = await saveSubmissionToSupabase(rec);
    const finalId = sbId || rec.id;
    setSubmissions((prev) => {
      const exists = prev.some((s) => s.id === mySub?.id || s.id === sbId || (s.assignment_id === sel.id && s.student_id === me.id));
      if (!exists) return [{ ...rec, id: finalId }, ...prev];
      return prev.map((s) => (s.id === mySub?.id || s.id === sbId || (s.assignment_id === sel.id && s.student_id === me.id) ? { ...rec, id: finalId } : s));
    });
    setMsg(sbId ? t("জমা Supabase-এ সংরক্ষিত হয়েছে।", "Submission saved to Supabase.") : t("Supabase-এ সংরক্ষণ হয়নি — লোকাল মোডে জমা হয়েছে।", "Supabase save failed — submitted locally."));
    setAnswer(""); setFileUrl("");
  }
  async function saveMark(sub: AssignmentSubmission) {
    const d = markDraft[sub.id]; if (!d) return;
    const marks = d.marks === "" ? null : Math.max(0, Number(d.marks) || 0);
    const ok = await markSubmissionInSupabase(sub.id, marks, d.feedback);
    setSubmissions((prev) => prev.map((s) => (s.id === sub.id ? { ...s, marks: marks ?? undefined, feedback: d.feedback || undefined } : s)));
    setMsg(ok ? t("নম্বর সংরক্ষিত হয়েছে।", "Marks saved.") : t("Supabase-এ সংরক্ষণ হয়নি — লোকাল মোডে সংরক্ষিত হয়েছে।", "Supabase save failed — saved locally."));
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("অ্যাসাইনমেন্ট", "Assignments")}</h1>
      {msg && <p className="text-sm bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg px-3 py-2">{msg}</p>}
      {!staff && !me && <Card><Empty text={t("আপনার ভর্তি তথ্য পাওয়া যায়নি — অ্যাসাইনমেন্ট দেখতে আপনার অ্যাকাউন্টের ইমেইল/নামের সঙ্গে মিল থাকতে হবে।", "Your enrollment record was not found — your account email/name must match a student record to see assignments.")} /></Card>}

      <div className="grid md:grid-cols-2 gap-4">
        <Card><h2 className="font-bold mb-3">{t("অ্যাসাইনমেন্ট তালিকা", "Assignment list")}</h2>
          {visible.length ? visible.map((a) => { const subs = submissions.filter((s) => s.assignment_id === a.id); const mine = me ? subs.find((s) => s.student_id === me.id) : undefined; return (
            <button key={a.id} onClick={() => { setSelId(a.id); setAnswer(mine?.text_answer || ""); setFileUrl(mine?.file_url || ""); setUploadNote(""); }} className={`w-full text-left py-3 border-b last:border-0 ${selId === a.id ? "bg-slate-50" : ""}`}>
              <span className="flex justify-between gap-2"><b>{a.title}</b>{isOverdue(a) ? <Badge tone="red">{t("সময় শেষ", "Overdue")}</Badge> : a.due_date ? <Badge tone="amber">{t("শেষ তারিখ", "Due")} {a.due_date}</Badge> : null}</span>
              <p className="text-sm text-slate-500">{a.subject ? `${a.subject} · ` : ""}{courseName(a.course_id)}{a.batch_id ? ` · ${batchName(a.batch_id)}` : ""} · {t("মোট", "Total")} {bnNum(a.total_marks, lang)}{staff ? ` · ${bnNum(subs.length, lang)} ${t("জমা", "submissions")}` : mine ? ` · ${mine.marks != null ? `${t("নম্বর", "Marks")} ${bnNum(mine.marks, lang)}` : t("জমা হয়েছে", "Submitted")}` : ""}</p>
            </button>); }) : <Empty text={t("কোনো অ্যাসাইনমেন্ট নেই।", "No assignments.")} />}
        </Card>
        {staff && <Card><h2 className="font-bold mb-3">{editingId ? t("অ্যাসাইনমেন্ট সম্পাদনা", "Edit assignment") : t("নতুন অ্যাসাইনমেন্ট", "New assignment")}</h2>
          <form onSubmit={saveAssignment} className="space-y-3">
            <input className={inputCls} placeholder={t("শিরোনাম *", "Title *")} value={title} onChange={(e) => setTitle(e.target.value)} required />
            <input className={inputCls} placeholder={t("বিষয় (যেমন: পদার্থবিজ্ঞান)", "Subject (e.g. Physics)")} value={subject} onChange={(e) => setSubject(e.target.value)} />
            <textarea className={inputCls} rows={3} placeholder={t("বিবরণ / নির্দেশনা", "Description / instructions")} value={desc} onChange={(e) => setDesc(e.target.value)} />
            <select className={inputCls} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">{t("কোর্স বেছে নিন", "Choose a course")}</option>
              {db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}
            </select>
            <select className={inputCls} value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">{t("ব্যাচ বেছে নিন (সব ব্যাচ হলে ফাঁকা রাখুন)", "Choose a batch (leave blank for all batches)")}</option>
              {db.batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
            </select>
            <label className="block text-sm text-slate-500">{t("জমার শেষ তারিখ", "Due date")}<input className={inputCls} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></label>
            <input className={inputCls} type="number" min={1} placeholder={t("মোট নম্বর", "Total marks")} value={total} onChange={(e) => setTotal(e.target.value)} />
            <div className="flex gap-2"><button className={btnPrimary}>{editingId ? t("সংরক্ষণ করুন", "Save") : t("যোগ করুন", "Add")}</button>{editingId && <button type="button" onClick={resetForm} className={btnGhost}>{t("বাতিল", "Cancel")}</button>}</div>
          </form></Card>}
      </div>

      {sel && !staff && me && (
        <Card><h2 className="font-bold mb-2">{sel.title}</h2>
          <p className="text-sm text-slate-600 mb-3">{sel.description || t("কোনো বিবরণ নেই।", "No description.")}</p>
          {sel.subject && <p className="text-sm mb-3">{t("বিষয়", "Subject")}: <b>{sel.subject}</b></p>}
          <p className="text-sm mb-3">{t("মোট নম্বর", "Total marks")}: <b>{bnNum(sel.total_marks, lang)}</b> · {sel.due_date ? `${t("শেষ তারিখ", "Due date")}: ${sel.due_date} ${isOverdue(sel) ? `(${t("সময় শেষ", "Overdue")})` : ""}` : t("কোনো শেষ তারিখ নেই", "No due date")}</p>
          {mySub && <p className="text-sm mb-3">{t("আপনার জমা", "Your submission")}: {mySub.submitted_at} · {mySub.marks != null ? `${t("নম্বর", "Marks")} ${bnNum(mySub.marks, lang)}/${bnNum(sel.total_marks, lang)}` : t("এখনো নম্বর দেওয়া হয়নি", "Not marked yet")}{mySub.feedback ? ` · ${t("মন্তব্য", "Feedback")}: ${mySub.feedback}` : ""}</p>}
          {canResubmit ? (
            <form onSubmit={submitAssignment} className="space-y-3">
              <textarea className={inputCls} rows={4} placeholder={t("আপনার উত্তর লিখুন...", "Write your answer...")} value={answer} onChange={(e) => setAnswer(e.target.value)} />
              <label className="block text-sm text-slate-500">{t("ফাইল আপলোড (বাকেট থাকলে)", "Upload a file (if the bucket exists)")}
                <input className={inputCls} type="file" onChange={(e) => onFileChosen(e.target.files?.[0])} />
              </label>
              {uploadNote && <p className="text-xs bg-amber-50 text-amber-800 border border-amber-200 rounded-lg px-3 py-2">{uploadNote}</p>}
              <input className={inputCls} placeholder={t("ফাইলের লিংক (URL)", "File link (URL)")} value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} />
              <button className={btnPrimary}>{mySub ? t("আবার জমা দিন", "Resubmit") : t("জমা দিন", "Submit")}</button>
            </form>
          ) : <p className="text-sm text-red-600">{t("জমার সময় শেষ — আর জমা দেওয়া যাবে না।", "The due date has passed — you can no longer submit.")}</p>}
        </Card>
      )}

      {sel && staff && (
        <Card><h2 className="font-bold mb-3">{sel.title} — {t("জমা", "Submissions")} ({bnNum(selSubs.length, lang)})</h2>
          {selSubs.length ? selSubs.map((s) => { const stu = db.students.find((x) => x.id === s.student_id); const d = markDraft[s.id] || { marks: s.marks != null ? String(s.marks) : "", feedback: s.feedback || "" }; return (
            <div key={s.id} className="py-3 border-b last:border-0 space-y-2">
              <p className="text-sm"><b>{stu?.full_name || s.student_id}</b> <span className="text-slate-400">({stu?.student_id || ""})</span> · {s.submitted_at} {s.marks != null && <Badge tone="green">{t("নম্বর", "Marks")} {bnNum(s.marks, lang)}/{bnNum(sel.total_marks, lang)}</Badge>}</p>
              {s.text_answer && <p className="text-sm text-slate-700 whitespace-pre-wrap">{s.text_answer}</p>}
              {s.file_url && <a href={s.file_url} target="_blank" rel="noreferrer" className="text-sm text-royal underline">{t("জমা দেওয়া ফাইল খুলুন", "Open submitted file")}</a>}
              <div className="flex flex-wrap gap-2">
                <input className="w-24 border rounded-lg px-2 py-1" type="number" min={0} max={sel.total_marks} placeholder={t("নম্বর", "Marks")} value={d.marks} onChange={(e) => setMarkDraft((m) => ({ ...m, [s.id]: { ...d, marks: e.target.value } }))} />
                <input className={`${inputCls} flex-1`} style={{ minWidth: 180 }} placeholder={t("মন্তব্য / ফিডব্যাক", "Feedback")} value={d.feedback} onChange={(e) => setMarkDraft((m) => ({ ...m, [s.id]: { ...d, feedback: e.target.value } }))} />
                <button onClick={() => saveMark(s)} className={btnPrimary}>{t("সংরক্ষণ", "Save")}</button>
              </div>
            </div>); }) : <Empty text={t("এখনো কোনো জমা নেই।", "No submissions yet.")} />}
          {sel && <button onClick={() => delAssignment(sel.id)} className="text-xs border rounded px-2 py-1 text-red-600 mt-3">{t("অ্যাসাইনমেন্ট মুছুন", "Delete assignment")}</button>}
        </Card>
      )}
    </div>
  );
}
