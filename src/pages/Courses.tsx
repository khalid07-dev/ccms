import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import {
  getDB, loadFromSupabase, mutate, uid, type DB,
  saveCourseToSupabase, deleteCourseFromSupabase,
  saveCourseCustomFieldToSupabase, deleteCourseCustomFieldFromSupabase,
} from "../lib/store";
import { bdt, bnNum, type Course, type CourseCustomField } from "../lib/demo";
import { Card, Badge, Empty, inputCls, btnPrimary, btnGhost } from "../components/ui";
import { isAdminRole } from "../components/Layout";

// DB migration 001 has description / thumbnail_url / duration columns on
// courses, but the shared Course type and store.ts mapping do not carry
// them yet (out of scope for this file). Keep them on the local course
// object so they persist in the demo localStorage fallback; Supabase
// writes of these three fields are dropped by saveCourseToSupabase until
// store.ts is updated.
type CourseX = Course & { description?: string; thumbnail_url?: string; duration?: string };
const cx = (c: Course): CourseX => c as CourseX;

const CAT_OPTIONS = ["SSC", "HSC", "Admission", "Medical Admission"];
const CF_TYPES: CourseCustomField["field_type"][] = ["text", "number", "date", "boolean", "textarea"];

interface CourseForm {
  name: string; titleEn: string; code: string; category: string; description: string;
  thumbnailUrl: string; bannerUrl: string; duration: string;
  fee: string; discountedFee: string; admissionFee: string;
  startDate: string; endDate: string; teacherId: string; mode: string;
  totalClasses: string; totalExams: string; status: "active" | "inactive";
  isPublished: boolean; features: string; syllabus: string;
}
const emptyForm: CourseForm = {
  name: "", titleEn: "", code: "", category: "SSC", description: "",
  thumbnailUrl: "", bannerUrl: "", duration: "",
  fee: "", discountedFee: "", admissionFee: "",
  startDate: "", endDate: "", teacherId: "", mode: "both",
  totalClasses: "", totalExams: "", status: "active",
  isPublished: true, features: "", syllabus: "",
};

function formFromCourse(c: Course): CourseForm {
  const x = cx(c);
  return {
    name: c.title_bn, titleEn: c.title_en, code: c.code ?? "", category: c.category,
    description: x.description ?? "", thumbnailUrl: x.thumbnail_url ?? "",
    bannerUrl: c.banner_image_url ?? "", duration: x.duration ?? "",
    fee: String(c.fee), discountedFee: c.discounted_fee != null ? String(c.discounted_fee) : "",
    admissionFee: c.admission_fee != null ? String(c.admission_fee) : "",
    startDate: c.start_date ?? "", endDate: c.end_date ?? "",
    teacherId: c.teacher_id ?? "", mode: c.mode || "both",
    totalClasses: String(c.total_classes), totalExams: String(c.total_exams),
    status: c.status ?? "active", isPublished: c.is_published,
    features: (c.features ?? []).join(", "), syllabus: c.syllabus ?? "",
  };
}

export default function Courses() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [tab, setTab] = useState<"courses" | "batches">("courses");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CourseForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  // Batch form (demo-only, unchanged behaviour)
  const [bName, setBName] = useState(""); const [bCode, setBCode] = useState(""); const [bCourse, setBCourse] = useState("");
  // Custom-field form (per selected course)
  const [cfName, setCfName] = useState(""); const [cfType, setCfType] = useState<CourseCustomField["field_type"]>("text");
  const [cfValue, setCfValue] = useState(""); const [cfEditingId, setCfEditingId] = useState<string | null>(null);
  const [cfSaving, setCfSaving] = useState(false);

  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোڈ হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = isAdminRole(roles);

  const refresh = () => setDb({ ...getDB() });
  const setF = <K extends keyof CourseForm>(k: K, v: CourseForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const teacherName = (id?: string) => (id ? db.teachers.find((x) => x.id === id)?.full_name : undefined);
  const batchesOf = (courseId: string) => db.batches.filter((b) => b.course_id === courseId);
  function customFieldsOf(courseId: string): CourseCustomField[] {
    const fromDb = db.courseCustomFields.filter((f) => f.course_id === courseId);
    const ids = new Set(fromDb.map((f) => f.id));
    const extra = (db.courses.find((c) => c.id === courseId)?.custom_fields ?? []).filter((f) => !ids.has(f.id));
    return [...fromDb, ...extra].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }
  const fmtCfValue = (f: CourseCustomField) =>
    f.field_type === "boolean" ? (f.field_value === "true" ? t("হ্যাঁ", "Yes") : t("না", "No")) : f.field_value;

  const categories = useMemo(() => {
    const s = new Set<string>(CAT_OPTIONS);
    db.courses.forEach((c) => c.category && s.add(c.category));
    return [...s];
  }, [db.courses]);

  const filtered = db.courses.filter((c) => {
    if (catFilter !== "all" && c.category !== catFilter) return false;
    if (statusFilter !== "all" && (c.status ?? "active") !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${c.title_bn} ${c.title_en} ${c.code ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  function startAdd() { setEditingId(null); setForm(emptyForm); setShowForm(true); setNote(""); }
  function startEdit(c: Course) { setEditingId(c.id); setForm(formFromCourse(c)); setShowForm(true); setNote(""); setDetailId(null); window.scrollTo({ top: 0, behavior: "smooth" }); }

  async function saveCourse(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true); setNote("");
    const oldId = editingId;
    const existing = oldId ? db.courses.find((c) => c.id === oldId) : undefined;
    const slug = existing?.slug ?? form.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now();
    const course: CourseX = {
      id: oldId ?? uid(), slug,
      title_bn: form.name.trim(), title_en: form.titleEn.trim() || form.name.trim(),
      category: form.category.trim() || "SSC",
      code: form.code.trim() || undefined,
      description: form.description.trim() || undefined,
      thumbnail_url: form.thumbnailUrl.trim() || undefined,
      banner_image_url: form.bannerUrl.trim() || undefined,
      duration: form.duration.trim() || undefined,
      fee: Number(form.fee) || 0,
      discounted_fee: form.discountedFee === "" ? undefined : Number(form.discountedFee) || 0,
      admission_fee: form.admissionFee === "" ? undefined : Number(form.admissionFee) || 0,
      start_date: form.startDate || undefined, end_date: form.endDate || undefined,
      teacher_id: form.teacherId || undefined, mode: form.mode,
      total_classes: Number(form.totalClasses) || 0, total_exams: Number(form.totalExams) || 0,
      status: form.status, is_published: form.isPublished,
      features: form.features.split(",").map((s) => s.trim()).filter(Boolean),
      syllabus: form.syllabus.trim() || undefined,
      sample: existing?.sample,
      custom_fields: existing?.custom_fields,
    };
    // Supabase first; on null fall back to a local demo id.
    const realId = await saveCourseToSupabase(course);
    let finalId = course.id;
    if (realId) {
      finalId = realId;
      if (oldId && realId !== oldId) {
        // A demo/local id was replaced by the real Supabase id: re-point
        // batches and custom fields so later edits update, not re-insert.
        mutate((d) => {
          d.batches.forEach((b) => { if (b.course_id === oldId) b.course_id = realId; });
          d.courseCustomFields.forEach((f) => { if (f.course_id === oldId) f.course_id = realId; });
        });
      }
    } else {
      setNote(t("Supabase-এ সংরক্ষণ হয়নি — স্থানীয়ভাবে (ডেমো) সংরক্ষিত হয়েছে।", "Could not save to Supabase — saved locally (demo) instead."));
    }
    course.id = finalId;
    mutate((d) => {
      const i = d.courses.findIndex((c) => c.id === finalId || (oldId && c.id === oldId));
      if (i >= 0) d.courses[i] = { ...d.courses[i], ...course };
      else d.courses.push(course);
      // Keep the course's own custom_fields copy in sync.
      const c = d.courses.find((x) => x.id === finalId);
      if (c) c.custom_fields = d.courseCustomFields.filter((f) => f.course_id === finalId);
    });
    refresh(); setSaving(false); setShowForm(false); setEditingId(null); setForm(emptyForm);
  }

  async function delCourse(id: string) {
    if (!window.confirm(t("এই কোর্সটি মুছে ফেলতে চান?", "Delete this course?"))) return;
    await deleteCourseFromSupabase(id);
    mutate((d) => {
      d.courses = d.courses.filter((c) => c.id !== id);
      d.courseCustomFields = d.courseCustomFields.filter((f) => f.course_id !== id);
    });
    if (detailId === id) setDetailId(null);
    refresh();
  }

  function addBatch(e: FormEvent) { e.preventDefault(); if (!bCourse) return; mutate((d) => { d.batches.push({ id: uid(), course_id: bCourse, code: bCode || "B-" + Date.now(), name: bName, status: "upcoming", capacity: 40 }); }); refresh(); setBName(""); setBCode(""); }

  // ---- Custom fields ----
  function resetCfForm() { setCfName(""); setCfType("text"); setCfValue(""); setCfEditingId(null); }
  function startEditCf(f: CourseCustomField) { setCfName(f.field_name); setCfType(f.field_type); setCfValue(f.field_value); setCfEditingId(f.id); }
  async function saveCustomField(e: FormEvent, courseId: string) {
    e.preventDefault();
    if (!cfName.trim()) return;
    setCfSaving(true);
    const field: CourseCustomField = {
      id: cfEditingId ?? uid(), course_id: courseId,
      field_name: cfName.trim(), field_type: cfType,
      field_value: cfType === "boolean" ? (cfValue === "true" ? "true" : "false") : cfValue,
      sort_order: cfEditingId ? (customFieldsOf(courseId).find((f) => f.id === cfEditingId)?.sort_order ?? 0) : customFieldsOf(courseId).length,
    };
    const realId = await saveCourseCustomFieldToSupabase(field);
    if (!realId) setNote(t("Supabase-এ সংরক্ষণ হয়নি — কাস্টম ফিল্ডটি স্থানীয়ভাবে (ডেমো) সংরক্ষিত হয়েছে।", "Could not save to Supabase — custom field saved locally (demo) instead."));
    else field.id = realId;
    mutate((d) => {
      const i = d.courseCustomFields.findIndex((f) => f.id === field.id || (cfEditingId && f.id === cfEditingId));
      if (i >= 0) d.courseCustomFields[i] = field; else d.courseCustomFields.push(field);
      const c = d.courses.find((x) => x.id === courseId);
      if (c) c.custom_fields = d.courseCustomFields.filter((f) => f.course_id === courseId);
    });
    refresh(); setCfSaving(false); resetCfForm();
  }
  async function delCustomField(f: CourseCustomField) {
    if (!window.confirm(t("এই ফিল্ডটি মুছে ফেলতে চান?", "Delete this field?"))) return;
    await deleteCourseCustomFieldFromSupabase(f.id);
    mutate((d) => {
      d.courseCustomFields = d.courseCustomFields.filter((x) => x.id !== f.id);
      const c = d.courses.find((x) => x.id === f.course_id);
      if (c) c.custom_fields = d.courseCustomFields.filter((x) => x.course_id === f.course_id);
    });
    if (cfEditingId === f.id) resetCfForm();
    refresh();
  }

  const detail = detailId ? db.courses.find((c) => c.id === detailId) : undefined;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("কোর্স ও ব্যাচ", "Courses & Batches")}</h1>
      <div className="flex gap-2">
        <button onClick={() => { setTab("courses"); setDetailId(null); }} className={`px-4 py-2 rounded-full text-sm ${tab === "courses" ? "bg-navy text-white" : "bg-white border"}`}>{t("কোর্স", "Courses")}</button>
        <button onClick={() => setTab("batches")} className={`px-4 py-2 rounded-full text-sm ${tab === "batches" ? "bg-navy text-white" : "bg-white border"}`}>{t("ব্যাচ", "Batches")}</button>
      </div>
      {note && <p className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">{note}</p>}

      {tab === "courses" ? (
        detail ? (
          <CourseDetail
            c={detail} t={t} lang={lang} staff={staff}
            teacher={teacherName(detail.teacher_id)}
            batches={batchesOf(detail.id)}
            customFields={customFieldsOf(detail.id)}
            fmtCfValue={fmtCfValue}
            onBack={() => setDetailId(null)}
            onEdit={() => startEdit(detail)}
            onDelete={() => delCourse(detail.id)}
            cfForm={{ cfName, cfType, cfValue, cfEditingId, cfSaving, setCfName, setCfType, setCfValue, resetCfForm, startEditCf, saveCustomField, delCustomField }}
          />
        ) : (
          <>
            <div className="flex flex-col sm:flex-row gap-2">
              <input className={inputCls} placeholder={t("নাম বা কোড দিয়ে খুঁজুন…", "Search by name or code…")} value={search} onChange={(e) => setSearch(e.target.value)} />
              <select className={inputCls + " sm:max-w-[200px]"} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="all">{t("সব ক্যাটাগরি", "All categories")}</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select className={inputCls + " sm:max-w-[180px]"} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}>
                <option value="all">{t("সব স্ট্যাটাস", "All statuses")}</option>
                <option value="active">{t("সক্রিয়", "Active")}</option>
                <option value="inactive">{t("নিষ্ক্রিয়", "Inactive")}</option>
              </select>
              {staff && <button className={btnPrimary + " whitespace-nowrap"} onClick={startAdd}>{t("+ নতুন কোর্স", "+ New course")}</button>}
            </div>

            <div className={`grid gap-4 ${showForm && staff ? "lg:grid-cols-5" : ""}`}>
              <div className={showForm && staff ? "lg:col-span-3 space-y-4" : "space-y-4"}>
                {filtered.length === 0 && <Card><Empty text={t("কোনো কোর্স পাওয়া যায়নি।", "No courses found.")} /></Card>}
                {filtered.map((c) => {
                  const x = cx(c);
                  const thumb = x.thumbnail_url || c.banner_image_url;
                  const teacher = teacherName(c.teacher_id);
                  const bc = batchesOf(c.id).length;
                  const cfs = customFieldsOf(c.id);
                  return (
                    <Card key={c.id}>
                      <div className="flex flex-col sm:flex-row gap-4">
                        {thumb && <img src={thumb} alt="" className="w-full sm:w-32 h-24 object-cover rounded-lg shrink-0" />}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <button className="font-bold text-left hover:underline" onClick={() => setDetailId(c.id)}>{lang === "bn" ? c.title_bn : c.title_en}</button>
                            {c.sample && <span className="text-xs bg-amber-100 text-amber-800 font-semibold px-2 py-0.5 rounded">{t("নমুনা কোর্স", "SAMPLE")}</span>}
                            <Badge tone={(c.status ?? "active") === "active" ? "green" : "slate"}>{(c.status ?? "active") === "active" ? t("সক্রিয়", "Active") : t("নিষ্ক্রিয়", "Inactive")}</Badge>
                            {!c.is_published && <Badge tone="amber">{t("অপ্রকাশিত", "Unpublished")}</Badge>}
                          </div>
                          <p className="text-sm text-slate-500 mt-1">
                            {c.code && <span>{c.code} · </span>}{c.category} · {c.mode === "online" ? t("অনলাইন", "Online") : c.mode === "offline" ? t("অফলাইন", "Offline") : t("অনলাইন + অফলাইন", "Online + Offline")}
                            {x.duration && <span> · {x.duration}</span>}
                          </p>
                          <p className="text-sm mt-1">
                            {c.discounted_fee != null && c.discounted_fee < c.fee ? (
                              <><span className="font-semibold text-emerald-700">{bdt(c.discounted_fee, lang)}</span> <span className="text-slate-400 line-through">{bdt(c.fee, lang)}</span></>
                            ) : (
                              <span className="font-semibold">{bdt(c.fee, lang)}</span>
                            )}
                            {c.admission_fee != null && <span className="text-slate-500"> · {t("ভর্তি ফি", "Admission fee")} {bdt(c.admission_fee, lang)}</span>}
                          </p>
                          <p className="text-sm text-slate-500">
                            {bnNum(c.total_classes, lang)} {t("ক্লাস", "classes")} · {bnNum(c.total_exams, lang)} {t("পরীক্ষা", "exams")} · {bnNum(bc, lang)} {t("ব্যাচ", "batches")}
                            {teacher && <span> · {t("শিক্ষক", "Teacher")}: {teacher}</span>}
                          </p>
                          {(c.start_date || c.end_date) && (
                            <p className="text-sm text-slate-500">{c.start_date ?? "—"} {t("থেকে", "to")} {c.end_date ?? "—"}</p>
                          )}
                          {cfs.length > 0 && (
                            <p className="text-sm text-slate-600 mt-1">
                              {cfs.map((f) => <span key={f.id} className="inline-block bg-slate-100 rounded px-2 py-0.5 mr-1 mb-1">{f.field_name}: {fmtCfValue(f)}</span>)}
                            </p>
                          )}
                        </div>
                        <div className="flex sm:flex-col gap-2 shrink-0">
                          <button className={btnGhost + " text-sm"} onClick={() => setDetailId(c.id)}>{t("বিস্তারিত", "Details")}</button>
                          {staff && <button className={btnGhost + " text-sm"} onClick={() => startEdit(c)}>{t("সম্পাদনা", "Edit")}</button>}
                          {staff && <button className={btnGhost + " text-sm text-red-600"} onClick={() => delCourse(c.id)}>{t("মুছুন", "Delete")}</button>}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>

              {showForm && staff && (
                <Card className="lg:col-span-2 h-fit lg:sticky lg:top-4">
                  <h2 className="font-bold mb-3">{editingId ? t("কোর্স সম্পাদনা", "Edit course") : t("নতুন কোর্স", "New course")}</h2>
                  <form onSubmit={saveCourse} className="space-y-3">
                    <div><label className="text-sm font-medium">{t("কোর্সের নাম *", "Course name *")}</label><input className={inputCls} value={form.name} onChange={(e) => setF("name", e.target.value)} required /></div>
                    <div><label className="text-sm font-medium">{t("ইংরেজি নাম (ঐচ্ছিক)", "English title (optional)")}</label><input className={inputCls} value={form.titleEn} onChange={(e) => setF("titleEn", e.target.value)} /></div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className="text-sm font-medium">{t("কোড", "Code")}</label><input className={inputCls} value={form.code} onChange={(e) => setF("code", e.target.value)} placeholder="SSC-26" /></div>
                      <div><label className="text-sm font-medium">{t("ক্যাটাগরি", "Category")}</label><input className={inputCls} list="course-cats" value={form.category} onChange={(e) => setF("category", e.target.value)} /><datalist id="course-cats">{CAT_OPTIONS.map((c) => <option key={c} value={c} />)}</datalist></div>
                    </div>
                    <div><label className="text-sm font-medium">{t("বিবরণ", "Description")}</label><textarea className={inputCls} rows={3} value={form.description} onChange={(e) => setF("description", e.target.value)} /></div>
                    <div><label className="text-sm font-medium">{t("থাম্বনেইল URL", "Thumbnail URL")}</label><input className={inputCls} type="url" value={form.thumbnailUrl} onChange={(e) => setF("thumbnailUrl", e.target.value)} placeholder="https://…" /></div>
                    <div><label className="text-sm font-medium">{t("ব্যানার ছবির URL", "Banner image URL")}</label><input className={inputCls} type="url" value={form.bannerUrl} onChange={(e) => setF("bannerUrl", e.target.value)} placeholder="https://…" /></div>
                    <div><label className="text-sm font-medium">{t("মেয়াদ", "Duration")}</label><input className={inputCls} value={form.duration} onChange={(e) => setF("duration", e.target.value)} placeholder={t("যেমন: ৬ মাস", "e.g. 6 months")} /></div>
                    <div className="grid grid-cols-3 gap-2">
                      <div><label className="text-sm font-medium">{t("ফি (টাকা) *", "Fee (BDT) *")}</label><input className={inputCls} type="number" min={0} value={form.fee} onChange={(e) => setF("fee", e.target.value)} required /></div>
                      <div><label className="text-sm font-medium">{t("ছাড়কৃত ফি", "Discounted fee")}</label><input className={inputCls} type="number" min={0} value={form.discountedFee} onChange={(e) => setF("discountedFee", e.target.value)} /></div>
                      <div><label className="text-sm font-medium">{t("ভর্তি ফি", "Admission fee")}</label><input className={inputCls} type="number" min={0} value={form.admissionFee} onChange={(e) => setF("admissionFee", e.target.value)} /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className="text-sm font-medium">{t("শুরুর তারিখ", "Start date")}</label><input className={inputCls} type="date" value={form.startDate} onChange={(e) => setF("startDate", e.target.value)} /></div>
                      <div><label className="text-sm font-medium">{t("শেষের তারিখ", "End date")}</label><input className={inputCls} type="date" value={form.endDate} onChange={(e) => setF("endDate", e.target.value)} /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className="text-sm font-medium">{t("শিক্ষক", "Teacher")}</label><select className={inputCls} value={form.teacherId} onChange={(e) => setF("teacherId", e.target.value)}><option value="">{t("— কোনো শিক্ষক নয় —", "— None —")}</option>{db.teachers.map((x) => <option key={x.id} value={x.id}>{x.full_name} ({x.subject})</option>)}</select></div>
                      <div><label className="text-sm font-medium">{t("মোড", "Mode")}</label><select className={inputCls} value={form.mode} onChange={(e) => setF("mode", e.target.value)}><option value="online">{t("অনলাইন", "Online")}</option><option value="offline">{t("অফলাইন", "Offline")}</option><option value="both">{t("দুটোই", "Both")}</option></select></div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div><label className="text-sm font-medium">{t("মোট ক্লাস", "Total classes")}</label><input className={inputCls} type="number" min={0} value={form.totalClasses} onChange={(e) => setF("totalClasses", e.target.value)} /></div>
                      <div><label className="text-sm font-medium">{t("মোট পরীক্ষা", "Total exams")}</label><input className={inputCls} type="number" min={0} value={form.totalExams} onChange={(e) => setF("totalExams", e.target.value)} /></div>
                      <div><label className="text-sm font-medium">{t("স্ট্যাটাস", "Status")}</label><select className={inputCls} value={form.status} onChange={(e) => setF("status", e.target.value as "active" | "inactive")}><option value="active">{t("সক্রিয়", "Active")}</option><option value="inactive">{t("নিষ্ক্রিয়", "Inactive")}</option></select></div>
                    </div>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isPublished} onChange={(e) => setF("isPublished", e.target.checked)} /> {t("প্রকাশিত", "Published")}</label>
                    <div><label className="text-sm font-medium">{t("বৈশিষ্ট্য (কমা দিয়ে আলাদা করুন)", "Features (comma-separated)")}</label><input className={inputCls} value={form.features} onChange={(e) => setF("features", e.target.value)} placeholder={t("যেমন: লাইভ ক্লাস, মডেল টেস্ট", "e.g. Live classes, Model tests")} /></div>
                    <div><label className="text-sm font-medium">{t("সিলেবাস", "Syllabus")}</label><textarea className={inputCls} rows={4} value={form.syllabus} onChange={(e) => setF("syllabus", e.target.value)} /></div>
                    <div className="flex gap-2">
                      <button className={btnPrimary} disabled={saving}>{saving ? t("সংরক্ষণ হচ্ছে…", "Saving…") : editingId ? t("আপডেট করুন", "Update") : t("যোগ করুন", "Add")}</button>
                      <button type="button" className={btnGhost} onClick={() => { setShowForm(false); setEditingId(null); setForm(emptyForm); }}>{t("বাতিল", "Cancel")}</button>
                    </div>
                  </form>
                </Card>
              )}
            </div>
          </>
        )
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          <Card>{db.batches.map((b) => { const c = db.courses.find((x) => x.id === b.course_id); const n = db.students.filter((s) => s.batch_id === b.id).length; return (
            <div key={b.id} className="flex justify-between gap-2 py-3 border-b last:border-0"><div><b>{b.name}</b> <span className="text-slate-400">· {b.code}</span><p className="text-sm text-slate-500">{c ? (lang === "bn" ? c.title_bn : c.title_en) : ""} · {bnNum(n, lang)}/{bnNum(b.capacity, lang)} {t("শিক্ষার্থী", "students")}</p></div><Badge tone={b.status === "running" ? "green" : "amber"}>{b.status}</Badge></div>); })}</Card>
          {staff && <Card><h2 className="font-bold mb-3">{t("নতুন ব্যাচ", "New batch")}</h2><form onSubmit={addBatch} className="space-y-3"><select className={inputCls} value={bCourse} onChange={(e) => setBCourse(e.target.value)}><option value="">{t("কোর্স বেছে নিন", "Choose a course")}</option>{db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}</select><input className={inputCls} placeholder={t("ব্যাচের নাম *", "Batch name *")} value={bName} onChange={(e) => setBName(e.target.value)} required /><input className={inputCls} placeholder={t("কোড (যেমন SSC-26-B)", "Code")} value={bCode} onChange={(e) => setBCode(e.target.value)} /><button className={btnPrimary}>{t("যোগ করুন", "Add")}</button></form></Card>}
        </div>
      )}
      {tab === "batches" && db.batches.length === 0 && <Empty text={t("কোনো ব্যাচ নেই।", "No batches.")} />}
    </div>
  );
}

interface CfFormProps {
  cfName: string; cfType: CourseCustomField["field_type"]; cfValue: string;
  cfEditingId: string | null; cfSaving: boolean;
  setCfName: (v: string) => void; setCfType: (v: CourseCustomField["field_type"]) => void;
  setCfValue: (v: string) => void; resetCfForm: () => void;
  startEditCf: (f: CourseCustomField) => void;
  saveCustomField: (e: FormEvent, courseId: string) => void;
  delCustomField: (f: CourseCustomField) => void;
}

function CustomFieldForm({ courseId, cf, t }: { courseId: string; cf: CfFormProps; t: (bn: string, en: string) => string }) {
  return (
    <form onSubmit={(e) => cf.saveCustomField(e, courseId)} className="space-y-3">
      <div className="grid sm:grid-cols-2 gap-2">
        <div><label className="text-sm font-medium">{t("ফিল্ডের নাম *", "Field name *")}</label><input className={inputCls} value={cf.cfName} onChange={(e) => cf.setCfName(e.target.value)} required placeholder={t("যেমন: ক্লাস রুম", "e.g. Classroom")} /></div>
        <div><label className="text-sm font-medium">{t("ধরন", "Type")}</label><select className={inputCls} value={cf.cfType} onChange={(e) => { cf.setCfType(e.target.value as CourseCustomField["field_type"]); cf.setCfValue(""); }}>{CF_TYPES.map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
      </div>
      <div>
        <label className="text-sm font-medium">{t("মান", "Value")}</label>
        {cf.cfType === "boolean" ? (
          <label className="flex items-center gap-2 text-sm py-2"><input type="checkbox" checked={cf.cfValue === "true"} onChange={(e) => cf.setCfValue(e.target.checked ? "true" : "false")} /> {t("হ্যাঁ", "Yes")}</label>
        ) : cf.cfType === "date" ? (
          <input className={inputCls} type="date" value={cf.cfValue} onChange={(e) => cf.setCfValue(e.target.value)} />
        ) : cf.cfType === "number" ? (
          <input className={inputCls} type="number" value={cf.cfValue} onChange={(e) => cf.setCfValue(e.target.value)} />
        ) : cf.cfType === "textarea" ? (
          <textarea className={inputCls} rows={3} value={cf.cfValue} onChange={(e) => cf.setCfValue(e.target.value)} />
        ) : (
          <input className={inputCls} value={cf.cfValue} onChange={(e) => cf.setCfValue(e.target.value)} />
        )}
      </div>
      <div className="flex gap-2">
        <button className={btnPrimary} disabled={cf.cfSaving}>{cf.cfSaving ? t("সংরক্ষণ হচ্ছে…", "Saving…") : cf.cfEditingId ? t("আপডেট করুন", "Update") : t("ফিল্ড যোগ করুন", "Add field")}</button>
        {cf.cfEditingId && <button type="button" className={btnGhost} onClick={cf.resetCfForm}>{t("বাতিল", "Cancel")}</button>}
      </div>
    </form>
  );
}

function CourseDetail(props: {
  c: Course; t: (bn: string, en: string) => string; lang: "bn" | "en"; staff: boolean;
  teacher?: string; batches: import("../lib/demo").Batch[]; customFields: CourseCustomField[];
  fmtCfValue: (f: CourseCustomField) => string;
  onBack: () => void; onEdit: () => void; onDelete: () => void;
  cfForm: CfFormProps;
}) {
  const { c, t, lang, staff, teacher, batches, customFields, fmtCfValue, onBack, onEdit, onDelete, cfForm } = props;
  const x = cx(c);
  const rows: [string, string][] = [
    [t("কোড", "Code"), c.code ?? "—"],
    [t("ক্যাটাগরি", "Category"), c.category],
    [t("স্ট্যাটাস", "Status"), (c.status ?? "active") === "active" ? t("সক্রিয়", "Active") : t("নিষ্ক্রিয়", "Inactive")],
    [t("প্রকাশিত", "Published"), c.is_published ? t("হ্যাঁ", "Yes") : t("না", "No")],
    [t("মোড", "Mode"), c.mode],
    [t("মেয়াদ", "Duration"), x.duration ?? "—"],
    [t("ফি", "Fee"), bdt(c.fee, lang)],
    [t("ছাড়কৃত ফি", "Discounted fee"), c.discounted_fee != null ? bdt(c.discounted_fee, lang) : "—"],
    [t("ভর্তি ফি", "Admission fee"), c.admission_fee != null ? bdt(c.admission_fee, lang) : "—"],
    [t("শুরুর তারিখ", "Start date"), c.start_date ?? "—"],
    [t("শেষের তারিখ", "End date"), c.end_date ?? "—"],
    [t("শিক্ষক", "Teacher"), teacher ?? "—"],
    [t("মোট ক্লাস", "Total classes"), bnNum(c.total_classes, lang)],
    [t("মোট পরীক্ষা", "Total exams"), bnNum(c.total_exams, lang)],
    [t("ব্যাচ সংখ্যা", "Batches"), bnNum(batches.length, lang)],
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button className={btnGhost} onClick={onBack}>← {t("ফিরে যান", "Back")}</button>
        {staff && <button className={btnGhost} onClick={onEdit}>{t("সম্পাদনা", "Edit")}</button>}
        {staff && <button className={btnGhost + " text-red-600"} onClick={onDelete}>{t("মুছুন", "Delete")}</button>}
      </div>
      <Card>
        {c.banner_image_url && <img src={c.banner_image_url} alt="" className="w-full h-48 object-cover rounded-xl mb-4" />}
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-bold">{lang === "bn" ? c.title_bn : c.title_en}</h2>
          {c.sample && <span className="text-xs bg-amber-100 text-amber-800 font-semibold px-2 py-0.5 rounded">{t("নমুনা কোর্স", "SAMPLE")}</span>}
          <Badge tone={(c.status ?? "active") === "active" ? "green" : "slate"}>{(c.status ?? "active") === "active" ? t("সক্রিয়", "Active") : t("নিষ্ক্রিয়", "Inactive")}</Badge>
        </div>
        {lang === "bn" && c.title_en !== c.title_bn && <p className="text-sm text-slate-500">{c.title_en}</p>}
        {x.description && <p className="text-slate-600 mt-2 whitespace-pre-wrap">{x.description}</p>}
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-sm">
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k} className="border-t"><td className="py-2 pr-4 font-medium text-slate-500 whitespace-nowrap">{k}</td><td className="py-2">{v}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {c.features && c.features.length > 0 && (
          <div className="mt-4"><h3 className="font-bold mb-2">{t("বৈশিষ্ট্য", "Features")}</h3><ul className="list-disc list-inside text-sm text-slate-600 space-y-1">{c.features.map((f, i) => <li key={i}>{f}</li>)}</ul></div>
        )}
        {c.syllabus && (
          <div className="mt-4"><h3 className="font-bold mb-2">{t("সিলেবাস", "Syllabus")}</h3><p className="text-sm text-slate-600 whitespace-pre-wrap">{c.syllabus}</p></div>
        )}
      </Card>

      <Card>
        <h3 className="font-bold mb-3">{t("অতিরিক্ত তথ্য (কাস্টম ফিল্ড)", "Extra info (custom fields)")}</h3>
        {customFields.length === 0 ? (
          <Empty text={t("কোনো কাস্টম ফিল্ড নেই।", "No custom fields.")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-2">{t("ফিল্ড", "Field")}</th><th className="py-2 pr-2">{t("ধরন", "Type")}</th><th className="py-2 pr-2">{t("মান", "Value")}</th>{staff && <th className="py-2"></th>}</tr></thead>
              <tbody>
                {customFields.map((f) => (
                  <tr key={f.id} className="border-t">
                    <td className="py-2 pr-2 font-medium">{f.field_name}</td>
                    <td className="py-2 pr-2 text-slate-500">{f.field_type}</td>
                    <td className="py-2 pr-2">{fmtCfValue(f)}</td>
                    {staff && (
                      <td className="py-2 text-right whitespace-nowrap">
                        <button className="text-sm text-royal hover:underline mr-3" onClick={() => cfForm.startEditCf(f)}>{t("সম্পাদনা", "Edit")}</button>
                        <button className="text-sm text-red-600 hover:underline" onClick={() => cfForm.delCustomField(f)}>{t("মুছুন", "Delete")}</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {staff && <div className="mt-4 border-t pt-4"><CustomFieldForm courseId={c.id} cf={cfForm} t={t} /></div>}
      </Card>

      <Card>
        <h3 className="font-bold mb-3">{t("ব্যাচসমূহ", "Batches")}</h3>
        {batches.length === 0 ? (
          <Empty text={t("এই কোর্সের কোনো ব্যাচ নেই।", "No batches for this course.")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-2">{t("নাম", "Name")}</th><th className="py-2 pr-2">{t("কোড", "Code")}</th><th className="py-2 pr-2">{t("স্ট্যাটাস", "Status")}</th><th className="py-2 pr-2">{t("শুরু", "Starts")}</th><th className="py-2 pr-2">{t("আসন", "Seats")}</th></tr></thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id} className="border-t">
                    <td className="py-2 pr-2 font-medium">{b.name}</td>
                    <td className="py-2 pr-2">{b.code}</td>
                    <td className="py-2 pr-2"><Badge tone={b.status === "running" ? "green" : "amber"}>{b.status}</Badge></td>
                    <td className="py-2 pr-2">{b.start_date ?? "—"}</td>
                    <td className="py-2 pr-2">{bnNum(b.capacity, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
