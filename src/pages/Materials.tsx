import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { supabase, isConfigured } from "../lib/supabase";
import { getDB, loadFromSupabase, mutate, uid, type DB } from "../lib/store";
import { Card, Empty, inputCls, btnPrimary, btnGhost, Badge } from "../components/ui";

const BUCKET = "course-materials";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (id: string) => UUID_RE.test(id);
const isHttp = (u?: string) => !!u && /^https?:\/\//i.test(u);

export type MatType = "pdf" | "video" | "note" | "link" | "other";
export interface LMSMaterial { id: string; title: string; subject: string; type: MatType; file_url?: string; course_id?: string; source: "course" | "legacy"; created_at: string }

const TYPE_LABELS: Record<MatType, { bn: string; en: string }> = {
  pdf: { bn: "PDF নোট", en: "PDF note" }, video: { bn: "ভিডিও লেসন", en: "Video lesson" },
  note: { bn: "নোট", en: "Note" }, link: { bn: "লিংক", en: "Link" }, other: { bn: "অন্যান্য", en: "Other" },
};
const typeLabel = (t: MatType, lang: "bn" | "en") => TYPE_LABELS[t]?.[lang] ?? t;

/** Upload to the course-materials bucket; returns a public URL or null when
 *  the bucket does not exist / upload fails. Never throws. */
export async function uploadCourseFile(file: File): Promise<{ url: string | null; bucketMissing: boolean }> {
  if (!isConfigured || !supabase) return { url: null, bucketMissing: false };
  try {
    const path = `${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file);
    if (error) return { url: null, bucketMissing: /bucket|not found|404/i.test(error.message) };
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return { url: data.publicUrl, bucketMissing: false };
  } catch { return { url: null, bucketMissing: false }; }
}

async function saveCourseMaterialToSupabase(m: LMSMaterial): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = { course_id: m.course_id && isUuid(m.course_id) ? m.course_id : null, title: m.title, subject: m.subject || "", type: m.type, file_url: m.file_url || null };
    let res;
    if (m.id && isUuid(m.id)) res = await supabase.from("course_materials").update(payload).eq("id", m.id).select("id").single();
    else res = await supabase.from("course_materials").insert(payload).select("id").single();
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}
async function saveLegacyMaterialToSupabase(m: LMSMaterial): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = { title: m.title, subject: m.subject || "", type: typeLabel(m.type, "bn"), file_url: m.file_url || null };
    let res;
    if (m.id && isUuid(m.id)) res = await supabase.from("materials").update(payload).eq("id", m.id).select("id").single();
    else res = await supabase.from("materials").insert(payload).select("id").single();
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}
async function deleteMaterialFromSupabase(m: LMSMaterial): Promise<boolean> {
  if (!isConfigured || !supabase || !isUuid(m.id)) return false;
  try { const { error } = await supabase.from(m.source === "course" ? "course_materials" : "materials").delete().eq("id", m.id); return !error; } catch { return false; }
}

export default function Materials() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [items, setItems] = useState<LMSMaterial[]>(getDB().materials.map((m) => ({ id: m.id, title: m.title, subject: m.subject, type: (m.type === "ভিডিও" || m.type === "video" ? "video" : m.type === "প্রশ্নপত্র" ? "other" : "pdf") as MatType, file_url: m.url, source: "legacy" as const, created_at: m.created_at })));
  const [msg, setMsg] = useState("");
  const [bucketNote, setBucketNote] = useState("");
  const [title, setTitle] = useState(""); const [subject, setSubject] = useState("");
  const [type, setType] = useState<MatType>("pdf"); const [courseId, setCourseId] = useState("");
  const [fileUrl, setFileUrl] = useState(""); const [editingId, setEditingId] = useState("");
  const [editingSource, setEditingSource] = useState<"course" | "legacy">("course");
  const [filterCourse, setFilterCourse] = useState("all"); const [filterType, setFilterType] = useState("all");
  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));

  useEffect(() => {
    loadFromSupabase().then((d) => d && setDb({ ...d }));
    (async () => {
      if (!isConfigured || !supabase) return;
      try {
        const [cm, lg] = await Promise.all([
          supabase.from("course_materials").select("*").order("created_at", { ascending: false }),
          supabase.from("materials").select("*").order("created_at", { ascending: false }),
        ]);
        const merged: LMSMaterial[] = [];
        if (!cm.error && cm.data) cm.data.forEach((r: any) => merged.push({ id: r.id, title: r.title, subject: r.subject || "", type: (r.type || "pdf") as MatType, file_url: r.file_url || undefined, course_id: r.course_id || undefined, source: "course", created_at: (r.created_at || "").slice(0, 10) }));
        if (!lg.error && lg.data) lg.data.forEach((r: any) => merged.push({ id: r.id, title: r.title, subject: r.subject || "", type: (r.type === "ভিডিও" || r.type === "video" ? "video" : r.type === "প্রশ্নপত্র" ? "other" : "pdf") as MatType, file_url: r.file_url || undefined, source: "legacy", created_at: (r.created_at || "").slice(0, 10) }));
        if (merged.length) setItems(merged);
      } catch { /* demo fallback */ }
    })();
  }, []);
  // Keep the legacy demo list in sync (legacy rows only).
  useEffect(() => { mutate((d) => { d.materials = items.filter((m) => m.source === "legacy").map((m) => ({ id: m.id, title: m.title, subject: m.subject, type: typeLabel(m.type, "bn"), url: m.file_url, created_at: m.created_at })); }); }, [items]);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;

  const email = (session.user.email || "").toLowerCase();
  const fullName = ((session.user.user_metadata as any)?.full_name || "").trim();
  const me = db.students.find((s) => (s.email && s.email.toLowerCase() === email) || (fullName && s.full_name === fullName));
  const myCourseIds = useMemo(() => {
    if (!me) return new Set<string>();
    const ids = new Set<string>();
    db.enrollments.filter((e) => e.student_id === me.id && e.status === "active").forEach((e) => ids.add(e.course_id));
    const myBatches = new Set(db.enrollments.filter((e) => e.student_id === me.id).map((e) => e.batch_id));
    if (me.batch_id) myBatches.add(me.batch_id);
    db.batches.filter((b) => myBatches.has(b.id)).forEach((b) => ids.add(b.course_id));
    return ids;
  }, [db, me]);

  // Students see ONLY materials for courses they are enrolled in. Legacy
  // materials have no course link, so they are staff-only in the app.
  const visible = items.filter((m) => {
    if (staff) return true;
    if (m.source === "legacy" || !m.course_id) return false;
    return myCourseIds.has(m.course_id);
  }).filter((m) => (filterCourse === "all" || m.course_id === filterCourse) && (filterType === "all" || m.type === filterType));

  function startEdit(m: LMSMaterial) {
    setEditingId(m.id); setEditingSource(m.source); setTitle(m.title); setSubject(m.subject);
    setType(m.type); setCourseId(m.course_id || ""); setFileUrl(m.file_url || "");
  }
  function resetForm() { setEditingId(""); setTitle(""); setSubject(""); setType("pdf"); setCourseId(""); setFileUrl(""); setBucketNote(""); }
  async function onFileChosen(f: File | undefined) {
    if (!f) return;
    const { url, bucketMissing } = await uploadCourseFile(f);
    if (url) { setFileUrl(url); setBucketNote(""); }
    else setBucketNote(bucketMissing
      ? t("স্টোরেজ বাকেট 'course-materials' এখনো তৈরি হয়নি — নিচে ফাইলের লিংক (URL) দিন।", "Storage bucket 'course-materials' is not created yet — paste the file link (URL) below instead.")
      : t("আপলোড হয়নি — নিচে ফাইলের লিংক (URL) দিন।", "Upload failed — paste the file link (URL) below instead."));
  }
  async function saveMaterial(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const source: "course" | "legacy" = courseId ? "course" : "legacy";
    const rec: LMSMaterial = { id: editingId || uid(), title: title.trim(), subject: subject.trim(), type, file_url: fileUrl.trim() || undefined, course_id: courseId || undefined, source: editingId ? editingSource : source, created_at: new Date().toISOString().slice(0, 10) };
    const sbId = rec.source === "course" ? await saveCourseMaterialToSupabase(rec) : await saveLegacyMaterialToSupabase(rec);
    const finalId = sbId || rec.id;
    setItems((prev) => {
      const exists = prev.some((x) => x.id === editingId || x.id === sbId);
      if (!exists) return [{ ...rec, id: finalId }, ...prev];
      return prev.map((x) => (x.id === editingId || x.id === sbId ? { ...rec, id: finalId } : x));
    });
    setMsg(sbId ? t("ম্যাটেরিয়াল Supabase-এ সংরক্ষিত হয়েছে।", "Material saved to Supabase.") : t("Supabase-এ সংরক্ষণ হয়নি — ডেমো মোডে সংরক্ষিত হয়েছে।", "Supabase save failed — saved in demo mode."));
    resetForm();
  }
  async function delMaterial(m: LMSMaterial) {
    if (!window.confirm(t("এই ম্যাটেরিয়াল মুছে ফেলবেন?", "Delete this material?"))) return;
    await deleteMaterialFromSupabase(m);
    setItems((p) => p.filter((x) => x.id !== m.id));
  }
  const courseName = (id?: string) => db.courses.find((c) => c.id === id)?.[lang === "bn" ? "title_bn" : "title_en"] || "";

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("স্টাডি ম্যাটেরিয়াল", "Study materials")}</h1>
      {msg && <p className="text-sm bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg px-3 py-2">{msg}</p>}
      {!staff && me && <p className="text-sm text-slate-500">{t("আপনার ভর্তি হওয়া কোর্সের ম্যাটেরিয়ালই শুধু দেখাচ্ছে।", "Showing only materials for the courses you are enrolled in.")}</p>}
      {!staff && !me && <Card><Empty text={t("আপনার ভর্তি তথ্য পাওয়া যায়নি — ম্যাটেরিয়াল দেখতে আপনার অ্যাকাউন্টের ইমেইল/নামের সঙ্গে মিল থাকতে হবে।", "Your enrollment record was not found — your account email/name must match a student record to see materials.")} /></Card>}

      <div className="flex flex-wrap gap-2">
        <select className={inputCls} style={{ maxWidth: 240 }} value={filterCourse} onChange={(e) => setFilterCourse(e.target.value)}>
          <option value="all">{t("সব কোর্স", "All courses")}</option>
          {db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}
        </select>
        <select className={inputCls} style={{ maxWidth: 180 }} value={filterType} onChange={(e) => setFilterType(e.target.value)}>
          <option value="all">{t("সব ধরন", "All types")}</option>
          {(Object.keys(TYPE_LABELS) as MatType[]).map((k) => <option key={k} value={k}>{typeLabel(k, lang)}</option>)}
        </select>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          {visible.length ? visible.map((m) => (
            <div key={m.id} className="py-3 border-b last:border-0">
              <div className="flex justify-between gap-2"><b>{m.title}</b><Badge tone={m.type === "video" ? "blue" : m.type === "pdf" ? "green" : "slate"}>{typeLabel(m.type, lang)}</Badge></div>
              <p className="text-sm text-slate-500">{m.subject}{m.course_id ? ` · ${courseName(m.course_id)}` : ""} · {m.created_at}</p>
              {m.file_url && isHttp(m.file_url) && (
                m.type === "video" && /youtube\.com|youtu\.be|vimeo\.com/i.test(m.file_url)
                  ? <iframe title={m.title} src={m.file_url.replace("watch?v=", "embed/").replace("youtu.be/", "www.youtube.com/embed/")} className="w-full aspect-video mt-2 rounded-lg" allowFullScreen />
                  : <a href={m.file_url} target="_blank" rel="noreferrer" className="text-sm text-royal underline">{m.type === "pdf" ? t("PDF খুলুন", "Open PDF") : t("লিংক খুলুন", "Open link")}</a>
              )}
              {m.file_url && !isHttp(m.file_url) && <p className="text-sm text-slate-500 break-all">{m.file_url}</p>}
              {staff && <span className="flex gap-1 mt-2"><button onClick={() => startEdit(m)} className="text-xs border rounded px-2 py-1">{t("সম্পাদনা", "Edit")}</button><button onClick={() => delMaterial(m)} className="text-xs border rounded px-2 py-1 text-red-600">{t("মুছুন", "Delete")}</button></span>}
            </div>
          )) : <Empty text={t("কোনো ম্যাটেরিয়াল নেই।", "No materials.")} />}
        </Card>
        {staff && <Card><h2 className="font-bold mb-3">{editingId ? t("ম্যাটেরিয়াল সম্পাদনা", "Edit material") : t("নতুন ম্যাটেরিয়াল", "New material")}</h2>
          <form className="space-y-3" onSubmit={saveMaterial}>
            <input className={inputCls} placeholder={t("শিরোনাম *", "Title *")} value={title} onChange={(e) => setTitle(e.target.value)} required />
            <input className={inputCls} placeholder={t("বিষয়", "Subject")} value={subject} onChange={(e) => setSubject(e.target.value)} />
            <select className={inputCls} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">{t("কোর্স বেছে নিন (না দিলে সাধারণ ম্যাটেরিয়াল)", "Choose a course (leave blank for a general material)")}</option>
              {db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}
            </select>
            <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as MatType)}>
              {(Object.keys(TYPE_LABELS) as MatType[]).map((k) => <option key={k} value={k}>{typeLabel(k, lang)}</option>)}
            </select>
            <label className="block text-sm text-slate-500">{t("ফাইল আপলোড (বাকেট থাকলে)", "Upload a file (if the bucket exists)")}
              <input className={inputCls} type="file" onChange={(e) => onFileChosen(e.target.files?.[0])} />
            </label>
            {bucketNote && <p className="text-xs bg-amber-50 text-amber-800 border border-amber-200 rounded-lg px-3 py-2">{bucketNote}</p>}
            <input className={inputCls} placeholder={t("ফাইলের লিংক (URL) — আপলোড না হলে এখানে দিন", "File link (URL) — paste here if upload is unavailable")} value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} />
            <div className="flex gap-2"><button className={btnPrimary}>{editingId ? t("সংরক্ষণ করুন", "Save") : t("যোগ করুন", "Add")}</button>{editingId && <button type="button" onClick={resetForm} className={btnGhost}>{t("বাতিল", "Cancel")}</button>}</div>
            <p className="text-xs text-slate-400">{t("নোট: 'course-materials' স্টোরেজ বাকেট Supabase ড্যাশবোর্ডে তৈরি করতে হবে (পাবলিক রিড)। বাকেট না থাকলে শুধু লিংক ব্যবহার করা যাবে।", "Note: the 'course-materials' storage bucket must be created in the Supabase dashboard (public read). Without it, only links can be used.")}</p>
          </form></Card>}
      </div>
    </div>
  );
}
