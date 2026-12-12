import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import {
  getDB, loadFromSupabase, mutate, uid, type DB, logActivity,
  saveCourseToSupabase, deleteCourseFromSupabase, uploadCourseThumbnail,
  saveCourseCustomFieldToSupabase, deleteCourseCustomFieldFromSupabase,
  enrollStudentInBatch, removeEnrollmentFromBatch,
} from "../lib/store";
import { bdt, bnNum, type Batch, type Course, type CourseCustomField } from "../lib/demo";
import { supabase, isConfigured } from "../lib/supabase";
import { Card, Badge, Empty, inputCls, btnPrimary, btnGhost } from "../components/ui";
import { ResponsivePicture } from "../components/ResponsivePicture";
import { isAdminRole } from "../components/Layout";

// DB migration 001 has description / thumbnail_url / duration columns on
// courses, but the shared Course type and store.ts mapping do not carry
// them yet (out of scope for this file). Keep them on the local course
// object so they persist in the demo localStorage fallback; Supabase
// writes of these three fields are dropped by saveCourseToSupabase until
// store.ts is updated.
type CourseX = Course & { description?: string; thumbnail_url?: string; duration?: string };
const cx = (c: Course): CourseX => c as CourseX;

// Batch type in demo.ts has no end_date yet (see report spec) — carry it
// locally so the Supabase end_date column still round-trips.
type BatchX = Batch & { end_date?: string };
const CAT_OPTIONS = ["SSC", "HSC", "Admission", "Medical Admission"];
const bx = (b: Batch): BatchX => b as BatchX;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (id: string) => UUID_RE.test(id);

// Supabase-first batch write (same pattern as saveCourseToSupabase in
// store.ts): update when the id is a real UUID, else insert. Returns the
// Supabase id or null on any failure (never throws).
async function saveBatchToSupabase(b: BatchX): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = {
      course_id: b.course_id, code: b.code, name: b.name,
      teacher_id: b.teacher_id && isUuid(b.teacher_id) ? b.teacher_id : null,
      start_date: b.start_date || null, end_date: b.end_date || null,
      capacity: b.capacity, status: b.status,
    };
    let res;
    if (b.id && isUuid(b.id)) {
      res = await supabase.from("batches").update(payload).eq("id", b.id).select("id").single();
    } else {
      res = await supabase.from("batches").insert(payload).select("id").single();
    }
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}
async function deleteBatchFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("batches").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

interface BatchForm {
  name: string; code: string; courseId: string; teacherId: string;
  startDate: string; endDate: string; capacity: string;
  status: "upcoming" | "running" | "completed";
}
const emptyBatchForm: BatchForm = {
  name: "", code: "", courseId: "", teacherId: "",
  startDate: "", endDate: "", capacity: "40", status: "upcoming",
};
const CF_TYPES: CourseCustomField["field_type"][] = ["text", "number", "date", "boolean", "textarea"];

interface CourseForm {
  name: string; titleEn: string; code: string; category: string; description: string;
  thumbnailUrl: string; duration: string;
  fee: string; discountedFee: string; admissionFee: string;
  startDate: string; endDate: string; teacherId: string; mode: string;
  totalClasses: string; totalExams: string; lectureSheets: string; status: "active" | "inactive";
  isPublished: boolean; features: string; syllabus: string;
}
const emptyForm: CourseForm = {
  name: "", titleEn: "", code: "", category: "SSC", description: "",
  thumbnailUrl: "", duration: "",
  fee: "", discountedFee: "", admissionFee: "",
  startDate: "", endDate: "", teacherId: "", mode: "both",
  totalClasses: "", totalExams: "", lectureSheets: "", status: "active",
  isPublished: true, features: "", syllabus: "",
};

function formFromCourse(c: Course): CourseForm {
  const x = cx(c);
  return {
    name: c.title_bn, titleEn: c.title_en, code: c.code ?? "", category: c.category,
    description: x.description ?? "", thumbnailUrl: x.thumbnail_url ?? "",
    duration: x.duration ?? "",
    fee: String(c.fee), discountedFee: c.discounted_fee != null ? String(c.discounted_fee) : "",
    admissionFee: c.admission_fee != null ? String(c.admission_fee) : "",
    startDate: c.start_date ?? "", endDate: c.end_date ?? "",
    teacherId: c.teacher_id ?? "", mode: c.mode || "both",
    totalClasses: String(c.total_classes), totalExams: String(c.total_exams),
    lectureSheets: c.lecture_sheets != null ? String(c.lecture_sheets) : "",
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
  // Device image upload (thumbnail) via Supabase Storage.
  const [thumbUploading, setThumbUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState("");
  // Batch form (Phase D: full create/edit/delete, Supabase-first)
  const [bForm, setBForm] = useState<BatchForm>(emptyBatchForm);
  const [bEditingId, setBEditingId] = useState<string | null>(null);
  const [bSelectedId, setBSelectedId] = useState<string | null>(null);
  const [bSaving, setBSaving] = useState(false);
  const [bSearch, setBSearch] = useState("");
  const [bCourseFilter, setBCourseFilter] = useState("all");
  const [bStatusFilter, setBStatusFilter] = useState("all");
  // Manual batch enrollment (QA: the UI offered no way to enrol an existing
  // student into a batch — only admission approval did).
  const [enrollStudentId, setEnrollStudentId] = useState("");
  const [enrollNote, setEnrollNote] = useState("");
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [unEnrollArm, setUnEnrollArm] = useState<string | null>(null);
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

  function startAdd() { setEditingId(null); setForm(emptyForm); setShowForm(true); setNote(""); setUploadNote(""); }
  function startEdit(c: Course) { setEditingId(c.id); setForm(formFromCourse(c)); setShowForm(true); setNote(""); setUploadNote(""); setDetailId(null); window.scrollTo({ top: 0, behavior: "smooth" }); }

  /** Upload a thumbnail image from the device to Storage and put its
   *  public URL into the form. Never throws; on failure the real reason
   *  is shown in the note. */
  async function uploadImage(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setThumbUploading(true); setUploadNote("");
    const { url, bucketMissing, error } = await uploadCourseThumbnail(f, "course-thumbnails");
    setThumbUploading(false);
    if (url) {
      setF("thumbnailUrl", url);
      setUploadNote(t("ছবি আপলোড হয়েছে।", "Image uploaded."));
    } else if (error) {
      setUploadNote(t(`ছবি আপলোড হয়নি: ${error}`, `Image upload failed: ${error}`));
    } else {
      setUploadNote(bucketMissing
        ? t("স্টোরেজ বাকেট পাওয়া যায়নি — আবার চেষ্টা করুন।", "Storage bucket not found — please try again.")
        : t("আপলোড ব্যর্থ হয়েছে — আবার চেষ্টা করুন।", "Upload failed — please try again."));
    }
  }

  async function saveCourse(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true); setNote("");
    if (form.discountedFee !== "" && Number(form.discountedFee) > Number(form.fee)) {
      setNote(t("ছাড়কৃত ফি মূল ফি-র চেয়ে বেশি হতে পারবে না।", "Discounted fee cannot be more than the fee."));
      setSaving(false);
      return;
    }
    const oldId = editingId;
    const existing = oldId ? db.courses.find((c) => c.id === oldId) : undefined;
    // Re-use the slug only when editing a real Supabase course (UUID id).
    // A demo/local course keeps a slug that already exists live, so a
    // fresh unique slug is needed for its insert, or Supabase rejects it.
    const slug = existing?.slug && oldId && isUuid(oldId)
      ? existing.slug
      : form.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now();
    const course: CourseX = {
      id: oldId ?? uid(), slug,
      title_bn: form.name.trim(), title_en: form.titleEn.trim() || form.name.trim(),
      category: form.category.trim() || "SSC",
      code: form.code.trim() || undefined,
      description: form.description.trim() || undefined,
      thumbnail_url: form.thumbnailUrl.trim() || undefined,
      banner_image_url: existing?.banner_image_url ?? undefined,
      duration: form.duration.trim() || undefined,
      fee: Number(form.fee) || 0,
      discounted_fee: form.discountedFee === "" ? undefined : Number(form.discountedFee) || 0,
      admission_fee: form.admissionFee === "" ? undefined : Number(form.admissionFee) || 0,
      start_date: form.startDate || undefined, end_date: form.endDate || undefined,
      teacher_id: form.teacherId || undefined, mode: form.mode,
      total_classes: Number(form.totalClasses) || 0, total_exams: Number(form.totalExams) || 0,
      lecture_sheets: form.lectureSheets === "" ? undefined : Number(form.lectureSheets) || 0,
      status: form.status, is_published: form.isPublished,
      features: form.features.split(",").map((s) => s.trim()).filter(Boolean),
      syllabus: form.syllabus.trim() || undefined,
      sample: existing?.sample,
      custom_fields: existing?.custom_fields,
    };
    // Supabase first; on failure fall back to a local demo id, but
    // show the REAL Supabase error so the cause is visible.
    const { id: realId, error: sbError } = await saveCourseToSupabase(course);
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
      void logActivity(oldId ? "update" : "create", "course", finalId, { title: course.title_bn });
    } else if (isConfigured) {
      // Live mode: a failed save must NOT silently become a local/demo
      // course (it would show on the homepage while missing from
      // Supabase). Show the error and keep the form open to retry.
      setNote(t(`Supabase-এ সংরক্ষণ হয়নি${sbError ? `: ${sbError}` : ""} — কোর্সটি সংরক্ষিত হয়নি, আবার চেষ্টা করুন।`, `Could not save to Supabase${sbError ? `: ${sbError}` : ""} — the course was not saved, please try again.`));
      setSaving(false);
      return;
    } else {
      setNote(t("Supabase সংযুক্ত নয় — ডেমো মোডে স্থানীয়ভাবে সংরক্ষিত হয়েছে।", "Supabase not connected — saved locally in demo mode."));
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
    // Safer than cascade-delete: refuse while children exist. Deleting a
    // course used to remove the local row even when the Supabase delete
    // failed (batches FK is ON DELETE RESTRICT), orphaning batches,
    // enrolments, routines and exams. The course can be deleted only
    // after its batches/routines/exams/enrolments are moved or removed.
    const course = db.courses.find((c) => c.id === id);
    const nBatches = db.batches.filter((b) => b.course_id === id).length;
    const nRoutines = db.classRoutines.filter((r) => r.course_id === id).length;
    const nExams = db.exams.filter((e) => e.course_id === id).length;
    const nEnroll = db.enrollments.filter((e) => e.course_id === id).length;
    if (nBatches + nRoutines + nExams + nEnroll > 0) {
      setNote(t(
        `এই কোর্সটি মুছা যাবে না — এর ${nBatches}টি ব্যাচ, ${nRoutines}টি রুটিন, ${nExams}টি পরীক্ষা ও ${nEnroll}টি ভর্তি আছে। আগে ব্যাচ/পরীক্ষা সরান বা মুছুন, তারপর কোর্স মুছুন।`,
        `This course cannot be deleted — it still has ${nBatches} batches, ${nRoutines} routines, ${nExams} exams and ${nEnroll} enrolments. Move or delete those first, then delete the course.`,
      ));
      return;
    }
    if (!window.confirm(t("এই কোর্সটি মুছে ফেলতে চান?", "Delete this course?"))) return;
    if (isConfigured && isUuid(id)) {
      const ok = await deleteCourseFromSupabase(id);
      if (!ok) {
        setNote(t("Supabase থেকে কোর্স মুছা যায়নি — আবার চেষ্টা করুন।", "Could not delete the course from Supabase — please try again."));
        return;
      }
    } else {
      await deleteCourseFromSupabase(id);
    }
    void logActivity("delete", "course", id, { title: course?.title_bn || id });
    mutate((d) => {
      d.courses = d.courses.filter((c) => c.id !== id);
      d.courseCustomFields = d.courseCustomFields.filter((f) => f.course_id !== id);
    });
    if (detailId === id) setDetailId(null);
    refresh();
  }

  // ---- Batches (Phase D) ----
  // A student belongs to a batch via students.batch_id OR an enrollment row.
  const batchStudentIds = (batchId: string) => {
    const ids = new Set<string>();
    db.students.forEach((s) => { if (s.batch_id === batchId) ids.add(s.id); });
    db.enrollments.forEach((e) => { if (e.batch_id === batchId) ids.add(e.student_id); });
    return ids;
  };
  const batchStudents = (batchId: string) => {
    const ids = batchStudentIds(batchId);
    return db.students.filter((s) => ids.has(s.id));
  };
  const batchCount = (batchId: string) => batchStudentIds(batchId).size;
  const setBF = <K extends keyof BatchForm>(k: K, v: BatchForm[K]) => setBForm((f) => ({ ...f, [k]: v }));
  function startAddBatch() { setBEditingId(null); setBForm(emptyBatchForm); setNote(""); }
  function startEditBatch(b: Batch) {
    const x = bx(b);
    setBEditingId(b.id);
    setBForm({
      name: b.name, code: b.code, courseId: b.course_id, teacherId: b.teacher_id ?? "",
      startDate: b.start_date ?? "", endDate: x.end_date ?? "",
      capacity: String(b.capacity), status: (b.status as BatchForm["status"]) || "upcoming",
    });
    setNote(""); window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function saveBatch(e: FormEvent) {
    e.preventDefault();
    if (!bForm.courseId || !bForm.name.trim()) return;
    if (bForm.endDate && bForm.startDate && bForm.endDate < bForm.startDate) {
      setNote(t("শেষের তারিখ শুরুর তারিখের আগে হতে পারে না।", "End date cannot be before start date."));
      return;
    }
    setBSaving(true); setNote("");
    const oldId = bEditingId;
    const batch: BatchX = {
      id: oldId ?? uid(), course_id: bForm.courseId, code: bForm.code.trim() || "B-" + Date.now(),
      name: bForm.name.trim(), teacher_id: bForm.teacherId || undefined,
      start_date: bForm.startDate || undefined, end_date: bForm.endDate || undefined,
      status: bForm.status, capacity: Math.max(1, Number(bForm.capacity) || 40),
    };
    const realId = await saveBatchToSupabase(batch);
    let finalId = batch.id;
    if (realId) {
      finalId = realId;
      if (oldId && realId !== oldId) {
        // Demo id replaced by the real Supabase id: re-point students and
        // enrollments so later edits update, not re-insert.
        mutate((d) => {
          d.students.forEach((s) => { if (s.batch_id === oldId) s.batch_id = realId; });
          d.enrollments.forEach((en) => { if (en.batch_id === oldId) en.batch_id = realId; });
        });
      }
      void logActivity(oldId ? "update" : "create", "batch", finalId, { name: batch.name, course_id: batch.course_id });
    } else if (isConfigured) {
      // Live mode: do not silently keep a batch that Supabase rejected.
      setNote(t("Supabase-এ সংরক্ষণ হয়নি — ব্যাচটি সংরক্ষিত হয়নি, আবার চেষ্টা করুন।", "Could not save to Supabase — the batch was not saved, please try again."));
      setBSaving(false);
      return;
    } else {
      setNote(t("Supabase সংযুক্ত নয় — ডেমো মোডে স্থানীয়ভাবে সংরক্ষিত হয়েছে।", "Supabase not connected — saved locally in demo mode."));
    }
    batch.id = finalId;
    mutate((d) => {
      const i = d.batches.findIndex((x) => x.id === finalId || (oldId && x.id === oldId));
      if (i >= 0) d.batches[i] = { ...(d.batches[i] as BatchX), ...batch } as Batch;
      else d.batches.push(batch as Batch);
    });
    refresh(); setBSaving(false); setBEditingId(null); setBForm(emptyBatchForm);
  }
  async function delBatch(id: string) {
    if (!window.confirm(t("এই ব্যাচটি মুছে ফেলতে চান? এতে ব্যাচের ভর্তি/উপস্থিতি রেকর্ড প্রভাবিত হতে পারে।", "Delete this batch? Its enrollment/attendance records may be affected."))) return;
    if (isConfigured && isUuid(id)) {
      const ok = await deleteBatchFromSupabase(id);
      if (!ok) {
        setNote(t("Supabase থেকে ব্যাচ মুছা যায়নি — আবার চেষ্টা করুন।", "Could not delete the batch from Supabase — please try again."));
        return;
      }
    } else {
      await deleteBatchFromSupabase(id);
    }
    void logActivity("delete", "batch", id, {});
    mutate((d) => {
      d.batches = d.batches.filter((b) => b.id !== id);
      d.enrollments = d.enrollments.filter((en) => en.batch_id !== id);
      d.students.forEach((s) => { if (s.batch_id === id) s.batch_id = undefined; });
    });
    if (bSelectedId === id) setBSelectedId(null);
    if (bEditingId === id) { setBEditingId(null); setBForm(emptyBatchForm); }
    refresh();
  }
  const filteredBatches = db.batches.filter((b) => {
    if (bCourseFilter !== "all" && b.course_id !== bCourseFilter) return false;
    if (bStatusFilter !== "all" && b.status !== bStatusFilter) return false;
    if (bSearch.trim()) {
      const q = bSearch.trim().toLowerCase();
      if (!`${b.name} ${b.code}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });
  async function enrollIntoBatch() {
    if (!selectedBatch || !enrollStudentId) return;
    const s = db.students.find((x) => x.id === enrollStudentId);
    if (!s) return;
    setEnrollBusy(true); setEnrollNote("");
    const year = db.academicYears.find((y) => y.is_current)?.id;
    const err = await enrollStudentInBatch(s.id, selectedBatch.id, selectedBatch.course_id, year);
    setEnrollBusy(false);
    if (err) { setEnrollNote(t("ভর্তি করা যায়নি — ", "Could not enrol — ") + err); return; }
    setDb({ ...getDB() });
    setEnrollNote(t("ভর্তি হয়েছে ✓ ", "Enrolled ✓ ") + s.full_name);
    setEnrollStudentId("");
  }
  async function removeFromBatch(studentId: string) {
    if (!selectedBatch) return;
    const ok = await removeEnrollmentFromBatch(studentId, selectedBatch.id);
    if (!ok) { setEnrollNote(t("ব্যাচ থেকে সরানো যায়নি — আবার চেষ্টা করুন।", "Could not remove from batch — please try again.")); return; }
    setDb({ ...getDB() });
    setUnEnrollArm(null);
    setEnrollNote(t("ব্যাচ থেকে সরানো হয়েছে।", "Removed from batch."));
  }
  const selectedBatch = bSelectedId ? db.batches.find((b) => b.id === bSelectedId) : undefined;
  const selectedBatchStudents = selectedBatch ? batchStudents(selectedBatch.id) : [];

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
                        {thumb && <ResponsivePicture src={thumb} alt="" className="w-full sm:w-32 h-24 object-cover rounded-lg shrink-0" sizes="(max-width: 640px) 90vw, 128px" />}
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
                    <div>
                      <label className="text-sm font-medium">{t("থাম্বনেইল ছবি", "Thumbnail image")}</label>
                      <label className="mt-1 flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-medium text-navy cursor-pointer hover:bg-slate-100">
                        {thumbUploading ? t("আপলোড হচ্ছে…", "Uploading…") : t("ডিভাইস থেকে ছবি আপলোড করুন", "Upload an image from your device")}
                        <input type="file" accept="image/*" className="hidden" disabled={thumbUploading} onChange={(e) => uploadImage(e)} />
                      </label>
                      {form.thumbnailUrl && <img src={form.thumbnailUrl} alt="" loading="lazy" decoding="async" className="mt-2 aspect-video w-full object-cover object-center rounded-lg bg-slate-100" />}
                    </div>
                    {uploadNote && <p className="text-sm text-slate-500">{uploadNote}</p>}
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
                      <div><label className="text-sm font-medium">{t("প্রিন্টেড লেকচার শীট (টি)", "Printed lecture sheets")}</label><input className={inputCls} type="number" min={0} value={form.lectureSheets} onChange={(e) => setF("lectureSheets", e.target.value)} placeholder="36" /></div>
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
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <input className={inputCls} placeholder={t("ব্যাচের নাম বা কোড দিয়ে খুঁজুন…", "Search by batch name or code…")} value={bSearch} onChange={(e) => setBSearch(e.target.value)} />
            <select className={inputCls + " sm:max-w-[220px]"} value={bCourseFilter} onChange={(e) => setBCourseFilter(e.target.value)}>
              <option value="all">{t("সব কোর্স", "All courses")}</option>
              {db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}
            </select>
            <select className={inputCls + " sm:max-w-[180px]"} value={bStatusFilter} onChange={(e) => setBStatusFilter(e.target.value)}>
              <option value="all">{t("সব স্ট্যাটাস", "All statuses")}</option>
              <option value="upcoming">{t("আসন্ন", "Upcoming")}</option>
              <option value="running">{t("চলমান", "Running")}</option>
              <option value="completed">{t("সম্পন্ন", "Completed")}</option>
            </select>
            {staff && <button className={btnPrimary + " whitespace-nowrap"} onClick={startAddBatch}>{t("+ নতুন ব্যাচ", "+ New batch")}</button>}
          </div>

          <div className={`grid gap-4 ${staff ? "lg:grid-cols-5" : ""}`}>
            <div className={staff ? "lg:col-span-3 space-y-4" : "space-y-4"}>
              <Card>
                {filteredBatches.length === 0 && <Empty text={t("কোনো ব্যাচ পাওয়া যায়নি।", "No batches found.")} />}
                {filteredBatches.map((b) => {
                  const c = db.courses.find((x) => x.id === b.course_id);
                  const n = batchCount(b.id);
                  const full = n >= b.capacity;
                  return (
                    <div key={b.id} className={`flex flex-wrap justify-between gap-2 py-3 border-b last:border-0 ${bSelectedId === b.id ? "bg-slate-50 -mx-2 px-2 rounded-lg" : ""}`}>
                      <button className="text-left min-w-0 flex-1" onClick={() => setBSelectedId(bSelectedId === b.id ? null : b.id)}>
                        <b>{b.name}</b> <span className="text-slate-400">· {b.code}</span>
                        <p className="text-sm text-slate-500">
                          {c ? (lang === "bn" ? c.title_bn : c.title_en) : ""} · {bnNum(n, lang)}/{bnNum(b.capacity, lang)} {t("শিক্ষার্থী", "students")}
                          {full && <span className="text-red-600 font-medium"> · {t("পূর্ণ", "Full")}</span>}
                        </p>
                        <p className="text-sm text-slate-500">
                          {teacherName(b.teacher_id) ? `${t("শিক্ষক", "Teacher")}: ${teacherName(b.teacher_id)} · ` : ""}
                          {b.start_date ?? "—"}{bx(b).end_date ? ` ${t("থেকে", "to")} ${bx(b).end_date}` : ""}
                        </p>
                      </button>
                      <div className="flex items-start gap-2 shrink-0">
                        <Badge tone={b.status === "running" ? "green" : b.status === "completed" ? "slate" : "amber"}>
                          {b.status === "running" ? t("চলমান", "Running") : b.status === "completed" ? t("সম্পন্ন", "Completed") : t("আসন্ন", "Upcoming")}
                        </Badge>
                        {staff && <button className={btnGhost + " !px-3 !py-1 text-sm"} onClick={() => startEditBatch(b)}>{t("সম্পাদনা", "Edit")}</button>}
                        {staff && <button className={btnGhost + " !px-3 !py-1 text-sm text-red-600"} onClick={() => delBatch(b.id)}>{t("মুছুন", "Delete")}</button>}
                      </div>
                    </div>
                  );
                })}
              </Card>

              {selectedBatch && (
                <Card>
                  <div className="flex justify-between items-start gap-2">
                    <h2 className="font-bold">{selectedBatch.name} <span className="text-slate-400 font-normal">· {selectedBatch.code}</span></h2>
                    <button className={btnGhost + " !px-3 !py-1 text-sm"} onClick={() => setBSelectedId(null)}>×</button>
                  </div>
                  <p className="text-sm text-slate-500 mt-1">
                    {bnNum(selectedBatchStudents.length, lang)} {t("জন শিক্ষার্থী", "students")} · {t("আসন", "Capacity")} {bnNum(selectedBatch.capacity, lang)}
                    {selectedBatch.teacher_id && teacherName(selectedBatch.teacher_id) && <span> · {t("শিক্ষক", "Teacher")}: {teacherName(selectedBatch.teacher_id)}</span>}
                  </p>
                  {selectedBatchStudents.length === 0 ? (
                    <Empty text={t("এই ব্যাচে এখনো কোনো শিক্ষার্থী নেই।", "No students in this batch yet.")} />
                  ) : (
                    <div className="overflow-x-auto mt-3">
                      <table className="w-full text-sm">
                        <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-2">{t("নাম", "Name")}</th><th className="py-2 pr-2">{t("আইডি", "ID")}</th><th className="py-2 pr-2">{t("মোবাইল", "Mobile")}</th><th className="py-2 pr-2">{t("শ্রেণি", "Class")}</th>{staff && <th></th>}</tr></thead>
                        <tbody>
                          {selectedBatchStudents.map((s) => (
                            <tr key={s.id} className="border-t">
                              <td className="py-2 pr-2 font-medium">{s.full_name}</td>
                              <td className="py-2 pr-2">{s.student_id}</td>
                              <td className="py-2 pr-2">{s.mobile}</td>
                              <td className="py-2 pr-2">{s.class_level ?? "—"}</td>
                              {staff && <td className="py-2 pr-2 text-right">
                                {unEnrollArm === s.id
                                  ? <button className="text-red-600 text-xs" onClick={() => void removeFromBatch(s.id)}>{t("নিশ্চিত সরান", "Confirm remove")}</button>
                                  : <button className="text-red-600 text-xs" onClick={() => setUnEnrollArm(s.id)}>{t("সরান", "Remove")}</button>}
                              </td>}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {staff && (
                    <div className="mt-4 border-t pt-3">
                      <p className="text-sm font-medium">{t("শিক্ষার্থী যোগ করুন", "Add a student")}</p>
                      <div className="flex gap-2 mt-2">
                        <select className={inputCls} value={enrollStudentId} onChange={(e) => setEnrollStudentId(e.target.value)} disabled={selectedBatchStudents.length >= selectedBatch.capacity}>
                          <option value="">{t("শিক্ষার্থী বেছে নিন", "Choose a student")}</option>
                          {db.students.filter((s) => !selectedBatchStudents.some((x) => x.id === s.id)).map((s) => (
                            <option key={s.id} value={s.id}>{s.full_name} ({s.student_id})</option>
                          ))}
                        </select>
                        <button type="button" className={btnPrimary} disabled={!enrollStudentId || enrollBusy || selectedBatchStudents.length >= selectedBatch.capacity} onClick={() => void enrollIntoBatch()}>{enrollBusy ? t("হচ্ছে…", "Working…") : t("যোগ করুন", "Add")}</button>
                      </div>
                      {selectedBatchStudents.length >= selectedBatch.capacity && <p className="text-sm text-amber-700 mt-1">{t("ব্যাচ পূর্ণ — আর শিক্ষার্থী যোগ করা যাবে না।", "Batch is full — no more students can be added.")}</p>}
                      {enrollNote && <p className="text-sm mt-2 text-emerald-700">{enrollNote}</p>}
                    </div>
                  )}
                </Card>
              )}
            </div>

            {staff && (
              <Card className="lg:col-span-2 h-fit lg:sticky lg:top-4">
                <h2 className="font-bold mb-3">{bEditingId ? t("ব্যাচ সম্পাদনা", "Edit batch") : t("নতুন ব্যাচ", "New batch")}</h2>
                <form onSubmit={saveBatch} className="space-y-3">
                  <div><label className="text-sm font-medium">{t("কোর্স *", "Course *")}</label>
                    <select className={inputCls} value={bForm.courseId} onChange={(e) => setBF("courseId", e.target.value)} required>
                      <option value="">{t("কোর্স বেছে নিন", "Choose a course")}</option>
                      {db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}
                    </select></div>
                  <div><label className="text-sm font-medium">{t("ব্যাচের নাম *", "Batch name *")}</label><input className={inputCls} value={bForm.name} onChange={(e) => setBF("name", e.target.value)} required /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="text-sm font-medium">{t("কোড", "Code")}</label><input className={inputCls} value={bForm.code} onChange={(e) => setBF("code", e.target.value)} placeholder="SSC-26-B" /></div>
                    <div><label className="text-sm font-medium">{t("আসন সংখ্যা", "Capacity")}</label><input className={inputCls} type="number" min={1} value={bForm.capacity} onChange={(e) => setBF("capacity", e.target.value)} /></div>
                  </div>
                  <div><label className="text-sm font-medium">{t("শিক্ষক", "Teacher")}</label>
                    <select className={inputCls} value={bForm.teacherId} onChange={(e) => setBF("teacherId", e.target.value)}>
                      <option value="">{t("— কোনো শিক্ষক নয় —", "— None —")}</option>
                      {db.teachers.map((x) => <option key={x.id} value={x.id}>{x.full_name} ({x.subject})</option>)}
                    </select></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="text-sm font-medium">{t("শুরুর তারিখ", "Start date")}</label><input className={inputCls} type="date" value={bForm.startDate} onChange={(e) => setBF("startDate", e.target.value)} /></div>
                    <div><label className="text-sm font-medium">{t("শেষের তারিখ", "End date")}</label><input className={inputCls} type="date" value={bForm.endDate} onChange={(e) => setBF("endDate", e.target.value)} /></div>
                  </div>
                  <div><label className="text-sm font-medium">{t("স্ট্যাটাস", "Status")}</label>
                    <select className={inputCls} value={bForm.status} onChange={(e) => setBF("status", e.target.value as BatchForm["status"])}>
                      <option value="upcoming">{t("আসন্ন", "Upcoming")}</option>
                      <option value="running">{t("চলমান", "Running")}</option>
                      <option value="completed">{t("সম্পন্ন", "Completed")}</option>
                    </select></div>
                  <div className="flex gap-2">
                    <button className={btnPrimary} disabled={bSaving}>{bSaving ? t("সংরক্ষণ হচ্ছে…", "Saving…") : bEditingId ? t("আপডেট করুন", "Update") : t("যোগ করুন", "Add")}</button>
                    {bEditingId && <button type="button" className={btnGhost} onClick={() => { setBEditingId(null); setBForm(emptyBatchForm); }}>{t("বাতিল", "Cancel")}</button>}
                  </div>
                </form>
              </Card>
            )}
          </div>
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
        {c.banner_image_url && <img src={c.banner_image_url} alt="" loading="lazy" decoding="async" className="w-full h-48 object-cover rounded-xl mb-4" />}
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
