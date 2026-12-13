// Data layer: Supabase when configured, demo (localStorage) otherwise.
// Writes try Supabase first, then fall back to demo so the app always works.
import { supabase, isConfigured } from "./supabase";
import { reportLiveError, clearLiveError } from "./liveStatus";
import type { Session } from "@supabase/supabase-js";
import { loadDemo, saveDemo, resetDemo, type DB, type Teacher, type TeacherClassRecord, type TeacherPayment, type Course, type CourseCustomField, type ClassRoutine, type Quiz, type QuestionBankItem, type Student, type Notice } from "./demo";
export { resetDemo };

export type { DB };
let cache: DB | null = null;
export function getDB(): DB { if (!cache) cache = loadDemo(); return cache; }
export function setDB(d: DB) { cache = d; saveDemo(d); }
export function mutate(fn: (d: DB) => void) { const d = getDB(); fn(d); setDB(d); }
// Drop BOTH the in-memory cache and the localStorage copy, so the next
// getDB() re-seeds from the pristine demo seed. Used on login/logout in
// live mode: the cache may hold the previous user's live rows, and a new
// session must never start on top of them (a student must never see a
// cached admin data set).
export function resetLocalDB() { cache = null; resetDemo(); }

// ---- Asia/Dhaka time formatting --------------------------------------------
// Quiz/course times are stored in UTC (timestamptz). Rendering them with
// .slice(11, 16) showed the UTC time (04:00) instead of Dhaka time
// (10:00). Every displayed time must go through these helpers.
const DHAKA_TZ = "Asia/Dhaka";
export function formatDhakaTime(iso?: string | null, locale = "bn-BD"): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString(locale, { timeZone: DHAKA_TZ, hour: "2-digit", minute: "2-digit" });
}
export function formatDhakaDateTime(iso?: string | null, locale = "bn-BD"): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(locale, { timeZone: DHAKA_TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

// ---- Room label -------------------------------------------------------------
// The room value may already carry the "রুম"/"Room" prefix (the routine
// form placeholder suggests "রুম ২০১"), so render the prefix once,
// never twice ("রুম রুম ১").
export function roomLabel(room: string | null | undefined, label: string): string {
  if (!room) return "";
  const v = room.trim();
  if (!v) return "";
  // NOTE: \b does not work after Bengali letters (they are not \w), so
  // test for the prefix followed by a space or end-of-string instead.
  if (/^রুম(\s|$)/.test(v) || /^room(\s|$)/i.test(v)) return v;
  return `${label} ${v}`;
}

// ---- Student identity helpers ----------------------------------------------
// The student login ID is the registration/roll number; the internal
// STU-... code is only a fallback (Khalid, the first real student, has no
// registration_no yet, so his STU number IS his login ID).
export function displayStudentId(s: Pick<Student, "student_id" | "registration_no">): string {
  return (s.registration_no || "").trim() || s.student_id;
}

// Batch membership lives in student_enrollments (students.batch_id is a
// legacy single-batch column and is empty for live students). Always
// derive it from enrollments first, falling back to the legacy column.
export function studentBatchIds(db: DB, studentId: string): string[] {
  const ids = new Set<string>();
  (db.enrollments || []).forEach((e) => { if (e.student_id === studentId && e.status === "active") ids.add(e.batch_id); });
  const s = db.students.find((x) => x.id === studentId);
  if (s?.batch_id) ids.add(s.batch_id);
  return [...ids];
}
export function studentBatchId(db: DB, s: Student): string {
  const en = (db.enrollments || []).find((e) => e.student_id === s.id && e.status === "active");
  return en?.batch_id || s.batch_id || "";
}

// Best-effort Supabase reads for the core tables (001 schema). Any failure -> demo.
export async function loadFromSupabase(): Promise<DB | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const [courses, teachers, students, admissions, batches] = await Promise.all([
      supabase.from("courses").select("*").eq("is_published", true),
      supabase.from("teachers").select("*"),
      supabase.from("students").select("*").limit(200),
      supabase.from("admissions").select("*").order("created_at", { ascending: false }).limit(200),
      supabase.from("batches").select("*"),
    ]);
    if (courses.error && teachers.error && students.error) {
      // Every core read failed (e.g. Supabase unreachable / RLS outage).
      // Report it so the UI shows a clear error instead of silently
      // keeping demo data. Anon readers (students, logged-out visitors)
      // can still read courses/teachers, so this does NOT fire for them
      // when only the staff-only tables are unreadable — those tables are
      // simply not readable by design for anon.
      reportLiveError("লাইভ ডেটা লোড হয়নি — ইন্টারনেট / Supabase সংযোগ দেখুন। দেখানো তথ্য পুরনো বা ডেমো হতে পারে।");
      return null;
    }
    const d = getDB();
    // A successful query REPLACES the local array even when it returns zero
    // rows: an empty live table means "no data", not "show demo data".
    // Demo seed data is kept ONLY when the query errors (table missing,
    // no access, network failure), so a live table can never show demo
    // rows as if they were real.
    if (!courses.error && courses.data) d.courses = courses.data.map((c: any) => ({ id: c.id, slug: c.slug, title_bn: c.title_bn, title_en: c.title_en, category: c.category, description: c.description || undefined, thumbnail_url: c.thumbnail_url || undefined, duration: c.duration || undefined, fee: Number(c.fee), discounted_fee: c.discounted_fee ? Number(c.discounted_fee) : undefined, total_classes: c.total_classes, total_exams: c.total_exams, lecture_sheets: c.lecture_sheets != null ? Number(c.lecture_sheets) : undefined, mode: c.mode, is_published: c.is_published, code: c.code || undefined, banner_image_url: c.banner_image_url || undefined, admission_fee: c.admission_fee != null ? Number(c.admission_fee) : undefined, start_date: c.start_date || undefined, end_date: c.end_date || undefined, teacher_id: c.teacher_id || undefined, status: c.status || undefined, features: Array.isArray(c.features) ? c.features : undefined, syllabus: c.syllabus || undefined }));
    if (!teachers.error && teachers.data) d.teachers = teachers.data.map((t: any) => ({ id: t.id, full_name: t.full_name, subject: t.subject || "", bio: t.bio || "", phone: t.phone || "", email: t.email || undefined, address: t.address || undefined, qualification: t.qualification || undefined, specialization: t.specialization || undefined, joining_date: t.joining_date || undefined, employment_status: t.employment_status || undefined, assigned_course_ids: Array.isArray(t.assigned_course_ids) ? t.assigned_course_ids : undefined, assigned_batch_ids: Array.isArray(t.assigned_batch_ids) ? t.assigned_batch_ids : undefined, photo_url: t.photo_url || undefined }));
    if (!students.error && students.data) d.students = students.data.map((s: any) => ({ id: s.id, student_id: s.student_id, full_name: s.full_name, mobile: s.mobile, email: s.email || "", class_level: s.class_level || "", group_name: s.group_name || "", institution: s.institution || "", address: s.address || "", status: s.status, batch_id: s.batch_id || "", admission_id: s.admission_id || "", admission_year: s.admission_year ?? undefined, registration_no: s.registration_no || "", academic_year_id: s.academic_year_id || "", father_name: s.father_name || "", mother_name: s.mother_name || "", date_of_birth: s.date_of_birth || "", gender: s.gender || "", guardian_name: s.guardian_name || "", guardian_mobile: s.guardian_mobile || "", guardian_relation: s.guardian_relation || "" }));
    if (!admissions.error && admissions.data) d.admissions = admissions.data.map((a: any) => ({ id: a.id, application_no: a.application_no, student_name: a.student_name, father_name: a.father_name || "", mother_name: a.mother_name || "", mobile: a.mobile, email: a.email || "", date_of_birth: a.date_of_birth || "", gender: a.gender || "", class_level: a.class_level || "", course_id: a.course_id || "", course_mode: a.course_mode, status: a.status, created_at: (a.created_at || "").slice(0, 10), address: a.address || "", guardian_name: a.guardian_name || "", guardian_mobile: a.guardian_mobile || "", guardian_relation: a.guardian_relation || "" }));
    if (!batches.error && batches.data) d.batches = batches.data.map((b: any) => ({ id: b.id, course_id: b.course_id, code: b.code, name: b.name, teacher_id: b.teacher_id || "", start_date: b.start_date || "", end_date: b.end_date || "", status: b.status, capacity: b.capacity }));
    // Phase D: attendance (003) — best-effort, replace on success (even 0 rows).
    const att = await supabase.from("attendance").select("*").limit(500);
    if (!att.error && att.data) d.attendance = att.data.map((a: any) => ({ id: a.id, batch_id: a.batch_id, date: (a.att_date || "").slice(0, 10), student_id: a.student_id, status: a.status }));
    // Quizzes (002) + settings, if those tables exist.
    // 016 hardening: quiz_questions no longer lets students read
    // correct_index (the old "signed-in read" policy is gone), so questions
    // are loaded per quiz WITHOUT the embedded quiz_questions join:
    //   - staff / teacher: direct quiz_questions select (table RLS still
    //     allows them) — answers included, as QuizCreate/QuizTake need them.
    //   - students: get_quiz_questions() RPC, which omits correct_index
    //     (answer is stored as -1 = unknown); scoring stays server-side
    //     via submit_quiz_attempt (010), so the client never sees the key.
    //   - if the RPC does not exist yet (016 not run on this DB), fall back
    //     to the old embedded select so quiz taking keeps working on older
    //     databases (answers remain exposed there until 016 is run).
    const q = await supabase.from("quizzes").select("*").order("quiz_date", { ascending: false }).limit(50);
    if (!q.error && q.data) {
      let staff = false;
      try {
        const { data: roleData } = await supabase.rpc("my_roles");
        if (Array.isArray(roleData)) staff = roleData.some((r: unknown) => ["super_admin", "admin", "teacher"].includes(String(r)));
      } catch { /* not staff-detectable: treat as student path */ }
      const mapStaffQ = (qq: any) => ({ q: qq.question_text, options: qq.options, answer: qq.correct_index, marks: qq.marks, image_url: qq.image_url || undefined });
      const mapRpcQ = (qq: any) => ({ q: qq.question_text, options: qq.options, answer: -1, marks: qq.marks, image_url: qq.image_url || undefined });
      const loadQuestionsLegacy = async (quizId: string) => {
        if (!supabase) return [];
        const emb = await supabase.from("quizzes").select("*, quiz_questions(*)").eq("id", quizId).single();
        if (emb.error || !emb.data) return [];
        return (emb.data.quiz_questions || []).sort((a: any, b: any) => a.order_no - b.order_no).map(mapStaffQ);
      };
      const loaded: Quiz[] = [];
      for (const x of q.data as any[]) {
        let questions: Quiz["questions"] = [];
        if (staff) {
          const qq = await supabase.from("quiz_questions").select("*").eq("quiz_id", x.id).order("order_no");
          if (!qq.error && qq.data) questions = qq.data.map(mapStaffQ);
          else questions = await loadQuestionsLegacy(x.id);
        } else {
          const rpc = await supabase.rpc("get_quiz_questions", { p_quiz_id: x.id });
          if (!rpc.error && Array.isArray(rpc.data)) questions = rpc.data.map(mapRpcQ);
          else questions = await loadQuestionsLegacy(x.id);
        }
        loaded.push({ id: x.id, title: x.title, subject: x.subject, batch_id: x.batch_id || "", date: x.quiz_date, time_limit_min: x.time_limit_min, questions, description: x.description || undefined, category: x.category || "general", start_at: x.start_at || undefined, end_at: x.end_at || undefined, attempt_limit: x.attempt_limit ?? 1, negative_mark: Number(x.negative_mark ?? 0), pass_mark: Number(x.pass_mark ?? 0), is_active: x.is_active !== false });
      }
      d.quizzes = loaded;
    }
    // Question bank (010) — best-effort; skip silently if the table/migration
    // does not exist yet. Only replace when the query succeeds.
    const qb = await supabase.from("question_bank").select("*").order("created_at", { ascending: false }).limit(500);
    if (!qb.error && qb.data) {
      d.questionBank = qb.data.map((r: any) => ({ id: r.id, subject: r.subject || "", category: r.category || "", question_text: r.question_text, options: Array.isArray(r.options) ? r.options : [], correct_index: r.correct_index ?? 0, marks: r.marks ?? 1 }));
    }
    // Academic years + enrollments (005), if those tables exist
    const [ay, en] = await Promise.all([
      supabase.from("academic_years").select("*").order("name", { ascending: false }),
      supabase.from("student_enrollments").select("*").limit(500),
    ]);
    if (!ay.error && ay.data) d.academicYears = ay.data.map((y: any) => ({ id: y.id, name: y.name, start_date: y.start_date || "", end_date: y.end_date || "", is_current: !!y.is_current }));
    if (!en.error && en.data) d.enrollments = en.data.map((e: any) => ({ id: e.id, student_id: e.student_id, batch_id: e.batch_id, course_id: e.course_id, academic_year_id: e.academic_year_id || "", enrolled_at: (e.enrolled_at || "").slice(0, 10), status: e.status || "active" }));
    // Phase C (009-012) — payments, fee structures, expenses: best-effort,
    // replace on success (even 0 rows); demo kept only on error.
    const [pays, feeS, exps] = await Promise.all([
      supabase.from("payments").select("*").order("paid_at", { ascending: false }).limit(500),
      supabase.from("fee_structures").select("*").limit(200),
      supabase.from("expenses").select("*").order("expense_date", { ascending: false }).limit(500),
    ]);
    if (!pays.error && pays.data) d.payments = pays.data.map((p: any) => ({ id: p.id, student_id: p.student_id, amount: Number(p.amount), method: p.method, date: (p.paid_at || "").slice(0, 10), receipt_no: p.receipt_no || "", note: p.note || undefined, transaction_id: p.transaction_id || undefined, installment_no: p.installment_no ?? undefined, total_installments: p.total_installments ?? undefined, status: p.status || undefined }));
    if (!feeS.error && feeS.data) d.fees = feeS.data.map((f: any) => ({ id: f.id, course_id: f.course_id, amount: Number(f.amount), label: f.label }));
    if (!exps.error && exps.data) (d as any).expenses = exps.data.map((e: any) => ({ id: e.id, title: e.title, category: e.category, amount: Number(e.amount), date: (e.expense_date || "").slice(0, 10), method: e.method || "cash", note: e.note || undefined, receipt_no: e.receipt_no || undefined, voucher_url: e.voucher_url || undefined, paid_to: e.paid_to || undefined, teacher_id: e.teacher_id || undefined, created_by: e.created_by || undefined, created_by_name: e.created_by_name || undefined }));
    const s = await supabase.from("website_settings").select("*");
    if (!s.error && s.data) {
      const m: any = {}; s.data.forEach((r: any) => (m[r.key] = r.value));
      if (m.hero) { d.settings.hero_bn = m.hero.bn || d.settings.hero_bn; d.settings.hero_en = m.hero.en || d.settings.hero_en; }
      if (m.contact) { d.settings.phone = m.contact.phone || d.settings.phone; d.settings.email = m.contact.email || d.settings.email; d.settings.address = m.contact.address || d.settings.address; }
      // Homepage display flags (Settings → থিম/হোমপেজ): the homepage
      // reads these from getDB().settings — without this the notice
      // toggle was stored but never honoured on the homepage.
      if (m.homepage) { d.settings.show_notices = m.homepage.show_notices ?? d.settings.show_notices; }
    }
    // Phase B (006-008) — best-effort; skip silently if the tables/view
    // do not exist yet (migrations not run in the live DB). Replace on
    // success (even 0 rows); demo kept only on error.
    const [tcr, tpay, ccf] = await Promise.all([
      supabase.from("teacher_class_records").select("*").order("class_date", { ascending: false }).limit(500),
      supabase.from("teacher_payments").select("*").order("paid_at", { ascending: false }).limit(500),
      supabase.from("course_custom_fields").select("*").order("sort_order", { ascending: true }).limit(500),
    ]);
    if (!tcr.error && tcr.data) d.teacherClassRecords = tcr.data.map((r: any) => ({ id: r.id, teacher_id: r.teacher_id, batch_id: r.batch_id || undefined, course_id: r.course_id || undefined, subject: r.subject || "", class_date: (r.class_date || "").slice(0, 10), duration_min: r.duration_min, rate_per_class: Number(r.rate_per_class), amount: Number(r.amount), note: r.note || undefined }));
    if (!tpay.error && tpay.data) d.teacherPayments = tpay.data.map((p: any) => ({ id: p.id, teacher_id: p.teacher_id, amount: Number(p.amount), paid_at: (p.paid_at || "").slice(0, 10), method: p.method, note: p.note || undefined, receipt_no: p.receipt_no || undefined }));
    if (!ccf.error && ccf.data) {
      d.courseCustomFields = ccf.data.map((f: any) => ({ id: f.id, course_id: f.course_id, field_name: f.field_name, field_type: f.field_type, field_value: f.field_value ?? "", sort_order: f.sort_order ?? 0 }));
      // Attach custom fields to their courses for convenience.
      d.courses.forEach((c) => { c.custom_fields = d.courseCustomFields.filter((f) => f.course_id === c.id); });
    }
    // Class routines: try the class_routines view (008) first, fall back
    // to the underlying routines table (003) with the same mapping.
    const mapRoutine = (r: any) => ({ id: r.id, course_id: r.course_id || undefined, batch_id: r.batch_id || "", teacher_id: r.teacher_id || undefined, subject: r.subject || "", day_of_week: r.day_of_week || "", start_time: (r.start_time || "").slice(0, 5), end_time: r.end_time ? (r.end_time || "").slice(0, 5) : undefined, room: r.room || undefined, class_type: r.class_type || "offline", status: r.status || "published" });
    const cr = await supabase.from("class_routines").select("*").limit(500);
    if (!cr.error && cr.data) {
      d.classRoutines = cr.data.map(mapRoutine);
    } else if (cr.error) {
      // View missing on an older DB — fall back to the routines table.
      const rt = await supabase.from("routines").select("*").limit(500);
      if (!rt.error && rt.data) d.classRoutines = rt.data.map(mapRoutine);
    }
    // Exams + results: these were never loaded here, so any page reading
    // db.exams (e.g. Reports) silently kept the demo seed — the Reports
    // exam tab showed demo exams ("সাপ্তাহিক পরীক্ষা", "মাসিক পরীক্ষা")
    // instead of the live ones. Same mapping as the Exams page.
    const [ex, rs] = await Promise.all([
      supabase.from("exams").select("*").order("exam_date", { ascending: false }),
      supabase.from("exam_results").select("*"),
    ]);
    if (!ex.error && ex.data) d.exams = ex.data.map((e: any) => ({ id: e.id, title: e.title, subject: e.subject || "", batch_id: e.batch_id || "", course_id: e.course_id || undefined, mode: (e.mode as "offline" | "online") || "offline", date: (e.exam_date || "").slice(0, 10), total_marks: Number(e.total_marks) || 100 }));
    if (!rs.error && rs.data) d.examResults = rs.data.map((r: any) => ({ id: r.id, exam_id: r.exam_id, student_id: r.student_id, marks: Number(r.marks) || 0 }));
    // Overlay, don't overwrite: another effect may have replaced the cache
    // while this long load was running (e.g. the quiz-attempts fetch on
    // Results/Leaderboard). A blind setDB(d) would silently drop its rows.
    // Only the arrays this load owns are overlaid; everything else
    // (attempts, notices, ...) keeps the current cache's values.
    const current = getDB();
    if (current !== d) {
      const owned = ["courses", "teachers", "students", "admissions", "batches", "attendance", "quizzes", "questionBank", "academicYears", "enrollments", "payments", "fees", "expenses", "settings", "teacherClassRecords", "teacherPayments", "courseCustomFields", "classRoutines", "exams", "examResults"] as const;
      const merged: any = { ...current };
      owned.forEach((k) => { merged[k] = (d as any)[k]; });
      setDB(merged);
    } else {
      setDB(d);
    }
    clearLiveError(); return getDB();
  } catch {
    reportLiveError("লাইভ ডেটা লোড হয়নি — ইন্টারনেট / Supabase সংযোগ দেখুন। দেখানো তথ্য পুরনো বা ডেমো হতে পারে।");
    return null;
  }
}

export async function submitAdmissionRPC(payload: any): Promise<string | null> {
  if (isConfigured && supabase) {
    const { data, error } = await supabase.rpc("submit_admission", { p: payload });
    if (!error && data) return data as string;
    // Server rejected it: NEVER fabricate a local application number —
    // the applicant must be told it failed, or staff would never see it.
    console.error("[submitAdmission]", error);
    return null;
  }
  const d = getDB();
  const no = "APP-2026-" + String(d.admissions.length + 1).padStart(5, "0");
  d.admissions.unshift({ id: "a" + Date.now(), application_no: no, student_name: payload.student_name, father_name: payload.father_name || "", mobile: payload.mobile, email: payload.email || "", class_level: payload.class_level || "", course_id: payload.course_id || "", course_mode: payload.course_mode || "online", status: "pending", created_at: new Date().toISOString().slice(0, 10), guardian_name: payload.guardian_name || "", guardian_mobile: payload.guardian_mobile || "", guardian_relation: payload.guardian_relation || "" });
  setDB(d); return no;
}

export async function approveAdmissionRPC(admissionId: string): Promise<boolean> {
  if (isConfigured && supabase) {
    const { error } = await supabase.rpc("approve_admission", { _admission_id: admissionId });
    if (!error) return true;
  }
  let ok = false;
  mutate((d) => {
    const a = d.admissions.find((x) => x.id === admissionId);
    if (a && a.status === "pending") {
      a.status = "approved"; ok = true;
      d.students.push({ id: "s" + Date.now(), student_id: "STU-2026-" + String(d.students.length + 1).padStart(5, "0"), full_name: a.student_name, mobile: a.mobile, email: a.email || "", class_level: a.class_level || "", status: "active", admission_id: a.id, admission_year: new Date().getFullYear(), registration_no: "REG-" + new Date().getFullYear() + "-" + String(d.students.length + 1).padStart(3, "0"), guardian_name: a.guardian_name || "", guardian_mobile: a.guardian_mobile || "", guardian_relation: a.guardian_relation || "" });
    }
  });
  return ok;
}

// ---- Batch enrollment (manual, from the batch panel / student profile) --------
// Enrolment previously only happened at admission approval, so an existing
// student could never be added or moved to another batch through the UI —
// which also made attendance and exam marks impossible for that batch.
// Supabase first, local mirror; returns an error message or null on success.
export async function enrollStudentInBatch(studentId: string, batchId: string, courseId: string, academicYearId?: string): Promise<string | null> {
  const push = (d: any) => {
    if (!d.enrollments.some((e: any) => e.student_id === studentId && e.batch_id === batchId)) {
      d.enrollments.push({ id: uid(), student_id: studentId, batch_id: batchId, course_id: courseId, academic_year_id: academicYearId, status: "active", enrolled_at: new Date().toISOString().slice(0, 10) });
    }
  };
  if (isConfigured && supabase) {
    const { data, error } = await supabase.from("student_enrollments").insert({
      student_id: studentId, batch_id: batchId, course_id: courseId,
      academic_year_id: academicYearId || null, status: "active",
    }).select("id").single();
    if (error) return error.message;
    mutate((d) => {
      push(d);
      const row = d.enrollments.find((e: any) => e.student_id === studentId && e.batch_id === batchId);
      if (row && data?.id) row.id = data.id as string;
    });
    return null;
  }
  mutate((d) => push(d));
  return null;
}

export async function removeEnrollmentFromBatch(studentId: string, batchId: string): Promise<boolean> {
  if (isConfigured && supabase) {
    const { error } = await supabase.from("student_enrollments").delete().eq("student_id", studentId).eq("batch_id", batchId);
    if (error) return false;
  }
  mutate((d) => { d.enrollments = (d.enrollments || []).filter((e: any) => !(e.student_id === studentId && e.batch_id === batchId)); });
  return true;
}

export async function saveQuizToSupabase(quiz: any): Promise<{ ok: boolean; error?: string }> {
  if (!isConfigured || !supabase) return { ok: false, error: "Supabase সংযুক্ত নয়" };
  try {
    // Full payload (010 columns). If the 010 migration has not been run yet
    // the insert fails on the unknown columns — retry with the base payload.
    const full: any = { title: quiz.title, subject: quiz.subject, batch_id: quiz.batch_id || null, quiz_date: quiz.date, time_limit_min: quiz.time_limit_min, description: quiz.description || null, category: quiz.category || "general", start_at: quiz.start_at || null, end_at: quiz.end_at || null, attempt_limit: quiz.attempt_limit ?? 1, negative_mark: quiz.negative_mark ?? 0, pass_mark: quiz.pass_mark ?? 0, is_active: quiz.is_active !== false };
    const base: any = { title: quiz.title, subject: quiz.subject, batch_id: quiz.batch_id || null, quiz_date: quiz.date, time_limit_min: quiz.time_limit_min };
    let res = await supabase.from("quizzes").insert(full).select("id").single();
    if (res.error) res = await supabase.from("quizzes").insert(base).select("id").single();
    const { data, error } = res;
    if (error || !data) return { ok: false, error: error?.message || "কুইজ সংরক্ষণ করা যায়নি" };
    const rows = quiz.questions.map((q: any, i: number) => ({ quiz_id: data.id, question_text: q.q, options: q.options, correct_index: q.answer, marks: q.marks, order_no: i + 1, image_url: q.image_url || null }));
    let r2 = await supabase.from("quiz_questions").insert(rows);
    if (r2.error && /image_url/i.test(r2.error.message || "")) {
      // Migration 028 not run yet: retry without the image column so the
      // quiz still saves (its questions just carry no image).
      const legacy = rows.map(({ image_url, ...r }: any) => r);
      r2 = await supabase.from("quiz_questions").insert(legacy);
    }
    if (r2.error) {
      // Do not leave an orphan quiz row with no questions behind.
      await supabase.from("quizzes").delete().eq("id", data.id);
      return { ok: false, error: r2.error.message || "প্রশ্ন সংরক্ষণ করা যায়নি" };
    }
    return { ok: true };
  } catch (e: any) { return { ok: false, error: e?.message || "কুইজ সংরক্ষণ করা যায়নি" }; }
}

// ---- Phase C part 2: question bank + secure scoring -------------------------
export async function saveQuestionBankItemToSupabase(item: QuestionBankItem): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = { subject: item.subject || null, category: item.category || null, question_text: item.question_text, options: item.options, correct_index: item.correct_index, marks: item.marks };
    let res;
    if (item.id && isUuid(item.id)) {
      res = await supabase.from("question_bank").update(payload).eq("id", item.id).select("id").single();
    } else {
      res = await supabase.from("question_bank").insert(payload).select("id").single();
    }
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}

export async function deleteQuestionBankItemFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("question_bank").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

export interface SecureQuizResult { score: number; total: number; correct: number; total_q: number; passed: boolean; }

/** Result of a secure submit call: the scored result, or null + the server's
 *  error message when the server refused the attempt (e.g. attempt limit,
 *  time window, not enrolled). Callers must NOT fall back to client-side
 *  scoring on an error — the server is the authority. */
export interface SecureQuizSubmit { result: SecureQuizResult | null; error?: string; }

const QUIZ_RPC_ERRORS: Record<string, string> = {
  attempt_limit_reached: "আপনি এই কুইজটি ইতিমধ্যে দিয়েছেন।",
  quiz_ended: "কুইজের সময় শেষ হয়ে গেছে।",
  quiz_not_started: "কুইজটি এখনো শুরু হয়নি।",
  not_enrolled: "এই কুইজটি আপনার ব্যাচের জন্য নয়।",
  quiz_not_active: "কুইজটি এখন সক্রিয় নয়।",
  quiz_not_published: "কুইজটি এখনো প্রকাশিত হয়নি।",
  not_authenticated: "লগইন করে আবার চেষ্টা করুন।",
};

/** Map a raw RPC error message to a clear Bengali message (falls back to a
 *  generic retry message for unknown errors). */
export function quizSubmitErrorMessage(raw?: string): string {
  if (raw) {
    for (const [key, msg] of Object.entries(QUIZ_RPC_ERRORS)) {
      if (raw.includes(key)) return msg;
    }
    if (raw.trim()) return "সার্ভারে ফলাফল জমা হয়নি (" + raw.trim() + ") — আবার চেষ্টা করুন।";
  }
  return "সার্ভারে ফলাফল জমা হয়নি — আবার চেষ্টা করুন।";
}

/** Server-side scoring via the 010 RPC. Sends selected indexes only — the
 *  client never scores from (or reveals) the answer key. Returns the scored
 *  result, or null + error when the server rejects the attempt, so the
 *  caller can show the real reason instead of falling back to local scoring. */
export async function submitQuizAttemptSecure(quizId: string, answers: number[]): Promise<SecureQuizSubmit> {
  if (!isConfigured || !supabase) return { result: null, error: "Supabase সংযুক্ত নয়" };
  try {
    const { data, error } = await supabase.rpc("submit_quiz_attempt", { p_quiz_id: quizId, p_answers: answers });
    if (error || !data) return { result: null, error: error?.message || "সার্ভার থেকে সাড়া পাওয়া যায়নি" };
    const r: any = data;
    return { result: { score: Number(r.score ?? 0), total: Number(r.total ?? 0), correct: Number(r.correct ?? 0), total_q: Number(r.total_q ?? 0), passed: !!r.passed } };
  } catch (e: any) { return { result: null, error: e?.message || "সার্ভারে ফলাফল জমা হয়নি" }; }
}

/** App-side eligibility mirror of the server rules in 010. Staff always ok.
 *  A student must be active + enrolled in the quiz batch (via enrollments or
 *  the student record), the quiz must be active and inside its time window,
 *  and attempts used must be below attempt_limit. When a roll-number student
 *  session is passed, it identifies the student directly (no Supabase
 *  session is needed for it). */
export function quizEligibility(db: DB, quiz: Quiz, session: Session | null, roles: string[], studentSession?: StudentSession | null): { ok: boolean; reason: string } {
  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));
  if (staff) return { ok: true, reason: "" };
  if (!session && !studentSession) return { ok: false, reason: "এই কুইজ দিতে লগইন করুন।" };
  if (quiz.is_active === false) return { ok: false, reason: "কুইজটি এখন সক্রিয় নয়।" };
  const now = new Date();
  if (quiz.start_at && now < new Date(quiz.start_at)) return { ok: false, reason: "কুইজটি এখনো শুরু হয়নি।" };
  if (quiz.end_at && now > new Date(quiz.end_at)) return { ok: false, reason: "কুইজের সময় শেষ হয়ে গেছে।" };
  const student = findStudentByIdentity(db, session, studentSession);
  if (!student || student.status !== "active") return { ok: false, reason: "আপনার ভর্তি তথ্য পাওয়া যায়নি — এই কুইজটি আপনার জন্য নয়।" };
  if (quiz.batch_id) {
    const enrolled = db.enrollments.some((e) => e.student_id === student.id && e.batch_id === quiz.batch_id && e.status === "active")
      || (student.batch_id === quiz.batch_id);
    if (!enrolled) return { ok: false, reason: "এই কুইজটি আপনার ব্যাচের জন্য নয়।" };
  }
  const limit = quiz.attempt_limit ?? 1;
  const fullName = studentSession ? student.full_name : ((session?.user.user_metadata as any)?.full_name || "").trim();
  const used = db.attempts.filter((a) => a.quiz_id === quiz.id && (a.student_id === student.id || (session && a.student_id === session.user.id) || (fullName && a.student_name === fullName))).length;
  if (used >= limit) return { ok: false, reason: `আপনি এই কুইজটি ইতিমধ্যে ${limit} বার দিয়েছেন।` };
  return { ok: true, reason: "" };
}

// ---- Quiz visibility (list / next-quiz) vs eligibility (take now) ---------
// quizEligibility() answers "can the student START this quiz right now?"
// (window open, attempts left). The quiz LIST and the next-quiz card must
// NOT use it: an upcoming quiz (e.g. Saturday 10:00, today is Wednesday)
// is not startable yet, but it must still be VISIBLE as "আসন্ন" —
// otherwise students never learn a quiz is coming. Visibility rules:
//   - staff: everything; logged-out: nothing;
//   - inactive quizzes are hidden;
//   - ended quizzes are hidden from the list (they live on Results);
//   - a quiz with batch_id set is only for that batch; batch_id NULL
//     means EVERY batch (the 2026-12-12 sample quiz is batch-less on
//     purpose — the old code treated it as matching nobody);
//   - an already-attempted quiz stays visible so the result stays reachable.
export function quizVisibleToStudent(db: DB, quiz: Quiz, session: Session | null, roles: string[], studentSession?: StudentSession | null): { ok: boolean; reason: string } {
  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));
  if (staff) return { ok: true, reason: "" };
  if (!session && !studentSession) return { ok: false, reason: "এই কুইজ দিতে লগইন করুন।" };
  if (quiz.is_active === false) return { ok: false, reason: "কুইজটি এখন সক্রিয় নয়।" };
  if (quizStatus(quiz) === "ended") return { ok: false, reason: "কুইজের সময় শেষ হয়ে গেছে।" };
  const student = findStudentByIdentity(db, session, studentSession);
  if (!student || student.status !== "active") return { ok: false, reason: "আপনার ভর্তি তথ্য পাওয়া যায়নি — এই কুইজটি আপনার জন্য নয়।" };
  if (quiz.batch_id) {
    const enrolled = db.enrollments.some((e) => e.student_id === student.id && e.batch_id === quiz.batch_id && e.status === "active")
      || (student.batch_id === quiz.batch_id);
    if (!enrolled) return { ok: false, reason: "এই কুইজটি আপনার ব্যাচের জন্য নয়।" };
  }
  return { ok: true, reason: "" };
}

export async function saveAttemptToSupabase(attempt: any, answers: number[]): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { data, error } = await supabase.from("quiz_attempts").insert({ quiz_id: attempt.quiz_id, student_id: null, score: attempt.score, total_marks: attempt.total, correct_count: attempt.correct, total_questions: attempt.total_q }).select("id").single();
    if (error || !data) return false;
    const rows = answers.map((a, i) => ({ attempt_id: data.id, question_index: i, selected_index: a }));
    await supabase.from("quiz_answers").insert(rows);
    return true;
  } catch { return false; }
}

// ---- Phase B: Supabase-first write helpers ---------------------------------
// Each returns the Supabase id (string) or boolean true on success, and
// null/false on any failure (never throws) so callers can use demo fallback.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (id: string) => UUID_RE.test(id);

// ---- Activity log (migration 015) ------------------------------------------
// Append-only log via the SECURITY DEFINER log_activity() RPC (the caller
// never supplies an actor id — it always comes from auth.uid() server
// side). Fire-and-forget: logging must NEVER break the mutation it
// records, so every failure is swallowed. Callers pass a short detail
// object (never passwords or secrets). Non-UUID ids (demo rows) are sent
// as null because the RPC's entity_id is uuid-typed.
export async function logActivity(action: string, entity: string, entityId: string | null, details?: Record<string, unknown>): Promise<void> {
  if (!isConfigured || !supabase) return;
  try {
    await supabase.rpc("log_activity", {
      p_action: action,
      p_entity: entity,
      p_entity_id: entityId && UUID_RE.test(entityId) ? entityId : null,
      p_details: details ?? {},
    });
  } catch { /* logging never breaks the mutation */ }
}

export async function saveTeacherToSupabase(teacher: Teacher): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = { full_name: teacher.full_name, subject: teacher.subject, bio: teacher.bio || null, phone: teacher.phone || null, email: teacher.email || null, address: teacher.address || null, qualification: teacher.qualification || null, specialization: teacher.specialization || null, joining_date: teacher.joining_date || null, employment_status: teacher.employment_status || "active", assigned_course_ids: teacher.assigned_course_ids || [], assigned_batch_ids: teacher.assigned_batch_ids || [], photo_url: teacher.photo_url || null };
    let res;
    if (teacher.id && isUuid(teacher.id)) {
      res = await supabase.from("teachers").update(payload).eq("id", teacher.id).select("id").single();
    } else {
      res = await supabase.from("teachers").insert(payload).select("id").single();
    }
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}

export async function deleteTeacherFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("teachers").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

// Delete a student row. The database cascades it: student_enrollments,
// batch_students, attendance, exam_results, payments and
// assignment_submissions rows for this student are deleted too (their
// foreign keys are ON DELETE CASCADE); quiz_attempts keep their rows with
// student_id set to NULL. Staff-only via the "staff manage" RLS policy.
export async function deleteStudentFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("students").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

export async function saveTeacherClassRecordToSupabase(rec: TeacherClassRecord): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = { teacher_id: rec.teacher_id, batch_id: rec.batch_id || null, course_id: rec.course_id || null, subject: rec.subject, class_date: rec.class_date, duration_min: rec.duration_min, rate_per_class: rec.rate_per_class, amount: rec.amount, note: rec.note || null };
    let res;
    if (rec.id && isUuid(rec.id)) {
      res = await supabase.from("teacher_class_records").update(payload).eq("id", rec.id).select("id").single();
    } else {
      res = await supabase.from("teacher_class_records").insert(payload).select("id").single();
    }
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}

export async function deleteTeacherClassRecordFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("teacher_class_records").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

export async function saveTeacherPaymentToSupabase(pay: TeacherPayment): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = { teacher_id: pay.teacher_id, amount: pay.amount, paid_at: pay.paid_at, method: pay.method, note: pay.note || null };
    if (pay.receipt_no) payload.receipt_no = pay.receipt_no;
    let res;
    if (pay.id && isUuid(pay.id)) {
      res = await supabase.from("teacher_payments").update(payload).eq("id", pay.id).select("id").single();
    } else {
      res = await supabase.from("teacher_payments").insert(payload).select("id").single();
    }
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}

export async function deleteTeacherPaymentFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("teacher_payments").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

export async function saveCourseToSupabase(course: Course): Promise<{ id: string | null; error: string | null }> {
  if (!isConfigured || !supabase) return { id: null, error: "Supabase সংযুক্ত নয়" };
  try {
    const payload: any = { slug: course.slug, title_bn: course.title_bn, title_en: course.title_en, category: course.category, description: course.description || null, thumbnail_url: course.thumbnail_url || null, duration: course.duration || null, fee: course.fee, discounted_fee: course.discounted_fee ?? null, total_classes: course.total_classes, total_exams: course.total_exams, ...(course.lecture_sheets != null ? { lecture_sheets: course.lecture_sheets } : {}), mode: course.mode, is_published: course.is_published, code: course.code || null, banner_image_url: course.banner_image_url || null, admission_fee: course.admission_fee ?? 0, start_date: course.start_date || null, end_date: course.end_date || null, teacher_id: course.teacher_id && isUuid(course.teacher_id) ? course.teacher_id : null, status: course.status || "active", features: course.features || [], syllabus: course.syllabus || null };
    let res;
    if (course.id && isUuid(course.id)) {
      res = await supabase.from("courses").update(payload).eq("id", course.id).select("id").single();
    } else {
      res = await supabase.from("courses").insert(payload).select("id").single();
    }
    if (res.error || !res.data) {
      console.error("[saveCourse]", res.error);
      return { id: null, error: res.error?.message || "অজানা ত্রুটি" };
    }
    return { id: res.data.id as string, error: null };
  } catch (e: any) {
    console.error("[saveCourse]", e);
    return { id: null, error: e?.message || "অজানা ত্রুটি" };
  }
}

/** Upload a course thumbnail/banner image to the public 'course-materials'
 *  Storage bucket; returns a public URL or null when the bucket does not
 *  exist / upload fails. Never throws. */
export async function uploadCourseThumbnail(file: File, folder = "course-thumbnails"): Promise<{ url: string | null; bucketMissing: boolean; error?: string | null }> {
  if (!isConfigured || !supabase) return { url: null, bucketMissing: false, error: null };
  try {
    const id = typeof crypto !== "undefined" && (crypto as any).randomUUID ? (crypto as any).randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const path = `${folder}/${id}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    const { error } = await supabase.storage.from("course-materials").upload(path, file);
    if (error) return { url: null, bucketMissing: /bucket|not found|404/i.test(error.message), error: error.message };
    const { data } = supabase.storage.from("course-materials").getPublicUrl(path);
    return { url: data.publicUrl, bucketMissing: false, error: null };
  } catch (e) { return { url: null, bucketMissing: false, error: e instanceof Error ? e.message : String(e) }; }
}

export async function deleteCourseFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("courses").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

export async function saveCourseCustomFieldToSupabase(f: CourseCustomField): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = { course_id: f.course_id, field_name: f.field_name, field_type: f.field_type, field_value: f.field_value ?? "", sort_order: f.sort_order ?? 0 };
    let res;
    if (f.id && isUuid(f.id)) {
      res = await supabase.from("course_custom_fields").update(payload).eq("id", f.id).select("id").single();
    } else {
      res = await supabase.from("course_custom_fields").insert(payload).select("id").single();
    }
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}

export async function deleteCourseCustomFieldFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("course_custom_fields").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

export async function saveClassRoutineToSupabase(r: ClassRoutine): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    // Write to public.routines — the underlying table of the class_routines view.
    const payload: any = { batch_id: r.batch_id || null, course_id: r.course_id || null, day_of_week: r.day_of_week, start_time: r.start_time, end_time: r.end_time || null, room: r.room || null, class_type: r.class_type || "offline", status: r.status || "published", teacher_id: r.teacher_id || null, subject: r.subject };
    let res;
    if (r.id && isUuid(r.id)) {
      res = await supabase.from("routines").update(payload).eq("id", r.id).select("id").single();
    } else {
      res = await supabase.from("routines").insert(payload).select("id").single();
    }
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}

export async function deleteClassRoutineFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("routines").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

// ---- Phase B: pure helpers ---------------------------------------------------
export function teacherSalarySummary(db: DB, teacherId: string, month?: string, year?: number) {
  // month: "YYYY-MM" (e.g. "2026-12") or "MM" (e.g. "12", combined with year);
  // year alone filters that whole year; neither means all-time.
  let prefix = "";
  if (month && /^\d{4}-\d{2}$/.test(month)) prefix = month;
  else if (month && /^\d{1,2}$/.test(month)) prefix = `${year ?? new Date().getFullYear()}-${month.padStart(2, "0")}`;
  else if (year != null) prefix = `${year}-`;
  const inScope = (d: string) => !prefix || d.startsWith(prefix);
  const records = db.teacherClassRecords.filter((r) => r.teacher_id === teacherId && inScope(r.class_date));
  const payments = db.teacherPayments.filter((p) => p.teacher_id === teacherId && inScope(p.paid_at));
  const totalEarned = records.reduce((s, r) => s + Number(r.amount || 0), 0);
  const totalPaid = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  return {
    totalEarned,
    totalPaid,
    due: totalEarned - totalPaid,
    classCount: records.length,
    totalMinutes: records.reduce((s, r) => s + Number(r.duration_min || 0), 0),
  };
}

const toMinutes = (t: string) => {
  const [h, m] = (t || "00:00").split(":").map((x) => Number(x) || 0);
  return h * 60 + m;
};
const endMinutes = (r: ClassRoutine) => (r.end_time ? toMinutes(r.end_time) : toMinutes(r.start_time) + 60);

export function routineConflicts(routines: ClassRoutine[], candidate: ClassRoutine, excludeId?: string): string[] {
  const msgs: string[] = [];
  const cStart = toMinutes(candidate.start_time);
  const cEnd = endMinutes(candidate);
  for (const r of routines) {
    if (r.id === excludeId || r.id === candidate.id) continue;
    if (r.day_of_week !== candidate.day_of_week) continue;
    if (r.status === "cancelled" || candidate.status === "cancelled") continue;
    const oStart = toMinutes(r.start_time);
    const oEnd = endMinutes(r);
    const overlaps = cStart < oEnd && oStart < cEnd;
    if (!overlaps) continue;
    if (candidate.teacher_id && r.teacher_id && candidate.teacher_id === r.teacher_id) {
      msgs.push(`Teacher conflict: this teacher already has "${r.subject}" on ${r.day_of_week} ${r.start_time}–${r.end_time || ""} (overlaps ${candidate.start_time}–${candidate.end_time || ""}).`);
    }
    if (candidate.room && r.room && candidate.room.trim().toLowerCase() === r.room.trim().toLowerCase()) {
      msgs.push(`Room conflict: room "${candidate.room}" is already booked for "${r.subject}" on ${r.day_of_week} ${r.start_time}–${r.end_time || ""} (overlaps ${candidate.start_time}–${candidate.end_time || ""}).`);
    }
  }
  return msgs;
}

export function leaderboard(db: DB, batchId = "", date = "", quizId = "") {
  // Only aggregate attempts whose quiz still exists. Old daily-quiz-era
  // attempt rows point at quizzes that no longer exist (and the demo seed
  // has attempts for demo quizzes q1/q2); counting them inflates the
  // "all quizzes" total with students who never took a live quiz. The
  // rows are NOT deleted — they are simply excluded from the ranking.
  const liveQuizIds = new Set(db.quizzes.map((q) => q.id));
  const list = db.attempts.filter((a) => liveQuizIds.has(a.quiz_id) && (!batchId || a.batch_id === batchId) && (!date || a.date === date) && (!quizId || a.quiz_id === quizId));
  const byStudent = new Map<string, { name: string; score: number; correct: number; total: number; count: number; batch_id: string }>();
  for (const a of list) {
    const cur = byStudent.get(a.student_id) || { name: a.student_name, score: 0, correct: 0, total: 0, count: 0, batch_id: a.batch_id };
    cur.score += a.score; cur.correct += a.correct; cur.total += a.total; cur.count += 1; byStudent.set(a.student_id, cur);
  }
  return [...byStudent.entries()].map(([id, v]) => ({ student_id: id, ...v })).sort((x, y) => y.score - x.score || y.correct - x.correct);
}
export function uid() { return "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// ---- Contest Quiz scheduling (NOT daily) ------------------------------------
// Quizzes are held 1-2 times a week on specific dates. A quiz's window is
// its start_at/end_at (migration 010); when no window is set, the quiz
// date (quiz_date) is the day it runs.
//   live     — now is inside the window (or today, when no window is set)
//   upcoming — the window starts in the future (or the date is after today)
//   ended    — the window has passed (or the date is before today)
export function quizStatus(q: Quiz, now = new Date()): "live" | "upcoming" | "ended" {
  if (q.start_at || q.end_at) {
    if (q.start_at && now < new Date(q.start_at)) return "upcoming";
    if (q.end_at && now > new Date(q.end_at)) return "ended";
    return "live";
  }
  const today = now.toISOString().slice(0, 10);
  if (q.date > today) return "upcoming";
  if (q.date < today) return "ended";
  return "live";
}

/** When a quiz's window starts (start_at, otherwise the quiz date). */
export function quizStartsAt(q: Quiz): number {
  if (q.start_at) return new Date(q.start_at).getTime();
  return new Date(`${q.date}T00:00:00`).getTime();
}

/** The next scheduled Contest Quiz: the soonest quiz whose window has not
 *  ended yet (inactive quizzes are skipped). For students, pass the
 *  eligibility inputs so only quizzes they can actually take are returned. */
export function nextScheduledQuiz(
  db: DB,
  session: Session | null = null,
  roles: string[] = [],
  studentSession?: StudentSession | null
): Quiz | null {
  const now = Date.now();
  const list = db.quizzes
    .filter((q) => q.is_active !== false)
    .filter((q) => {
      if (q.end_at) return new Date(q.end_at).getTime() >= now;
      return new Date(`${q.date}T23:59:59`).getTime() >= now;
    })
    .filter((q) => {
      // Public / staff view: no eligibility filter. A logged-in student
      // only sees a next quiz that is VISIBLE to them (live or upcoming,
      // right batch) — NOT only quizzes they can start this second
      // (quizEligibility would hide every upcoming quiz).
      if (!session && !studentSession) return true;
      if (roles.some((r) => ["super_admin", "admin", "teacher"].includes(r))) return true;
      return quizVisibleToStudent(db, q, session, roles, studentSession).ok;
    })
    .sort((a, b) => quizStartsAt(a) - quizStartsAt(b));
  return list[0] || null;
}

// ---- Student login (roll number + password, migration 021) -----------------
// Students have NO Supabase Auth account (the app never uses a service_role
// key, so it cannot create auth users). A student logs in with the
// registration/roll number received when their admission is approved plus a
// password whose bcrypt hash lives on the students row (password_hash).
// The password is only ever checked inside SECURITY DEFINER RPCs — the app
// never reads password_hash. A student session is stored in localStorage
// (no Supabase session) and grants NO staff permissions anywhere.

export interface StudentSession {
  id: string; // students row id
  student_id: string; // e.g. STU-2026-00001
  full_name: string;
  registration_no: string; // roll number, e.g. REG-2026-001
  batch_id: string;
  logged_in_at: string;
  // Roll sessions expire 24h after login (production hardening): a
  // stolen/forgotten session on a shared device stops working on its own.
  expires_at: string;
}

const STUDENT_KEY = "ccms_student_session_v1";
export const STUDENT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export function loadStudentSession(): StudentSession | null {
  try {
    const raw = localStorage.getItem(STUDENT_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StudentSession;
    if (!s || !s.id || !s.registration_no) return null;
    // Sessions saved before expires_at existed get one grace period from
    // now (they were created by a verified login at most hours ago);
    // sessions past their expiry are dropped and force a fresh login.
    if (!s.expires_at) {
      s.expires_at = new Date(Date.now() + STUDENT_SESSION_TTL_MS).toISOString();
      try { localStorage.setItem(STUDENT_KEY, JSON.stringify(s)); } catch { /* ignore */ }
    }
    if (new Date(s.expires_at).getTime() <= Date.now()) {
      try { localStorage.removeItem(STUDENT_KEY); } catch { /* ignore */ }
      return null;
    }
    return s;
  } catch { return null; }
}

/** Revalidate a roll session against the server (migration 025
 *  validate_student_session): true = the student still exists and is
 *  active; false = the session must end. Returns null when the check
 *  itself could not run (RPC missing / offline) — callers treat that as
 *  "unknown", NOT as a reason to log the student out. */
export async function validateStudentSession(studentId: string): Promise<boolean | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase.rpc("validate_student_session", { p_student_id: studentId });
    if (error) return null;
    return data === true;
  } catch { return null; }
}

// ---- Student self-service data (migration 026) ---------------------------
// Roll-number students read Supabase as ANON, and anon has no SELECT on
// students / student_enrollments / fee_structures / payments / exams /
// exam_results / attendance (018), while routines is authenticated-only
// (008), so the student dashboard/profile computed fees, batches, results,
// attendance and routines from the local DB —
// which is empty for an anon roll session — and showed ৳০ / "কোনো কোর্সে
// ভর্তি নেই" for a student the admin view shows enrolled with মোট ফি
// ৳৬,০০০. get_my_student_data / get_my_quiz_attempts /
// get_my_academic_data are SECURITY DEFINER
// RPCs that return ONLY the requested student's own data. These fetchers
// return null whenever the RPC is unavailable (026 not run yet / offline /
// student not found): callers must show a loading/error state in that case
// and NEVER silently render ৳০ or "no enrolment" from an empty local DB,
// and never fall back to demo data for a real student.

export interface MyEnrollment {
  batch_id: string; batch_code: string; batch_name: string;
  course_id: string; course_title_bn: string; course_title_en: string;
  status: string; enrolled_at: string; course_fee: number; admission_fee: number;
}

export interface MyPayment {
  receipt_no: string; amount: number; method: string; paid_at: string; status: string;
}

export interface MyStudentData {
  student: { id: string; full_name: string; student_id: string; registration_no: string; status: string };
  enrollments: MyEnrollment[];
  total_fee: number; total_paid: number; total_due: number;
  payments: MyPayment[];
}

export interface MyQuizAttempt {
  quiz_id: string; quiz_title: string; score: number; total_marks: number;
  correct_count: number; total_questions: number; submitted_at: string;
}

export interface MyExamResult {
  result_id: string; exam_id: string; exam_title: string; exam_subject: string;
  exam_date: string; total_marks: number; course_title_bn: string; course_title_en: string;
  marks: number;
}

export interface MyAttendanceRow {
  id: string; batch_id: string; batch_code: string; batch_name: string;
  att_date: string; status: "present" | "absent" | "late";
}

export interface MyAttendanceSummary { total: number; present: number; absent: number; late: number; }

export interface MyRoutine {
  routine_id: string; batch_id: string; batch_code: string; batch_name: string;
  course_id: string; course_title_bn: string; course_title_en: string;
  day_of_week: string; start_time: string; end_time: string; subject: string;
  teacher_name: string; room: string; class_type: string;
}

export interface MyAcademicData {
  exam_results: MyExamResult[];
  attendance: MyAttendanceRow[];
  attendance_summary: MyAttendanceSummary;
  routines: MyRoutine[];
}

export async function fetchMyStudentData(studentId: string): Promise<MyStudentData | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase.rpc("get_my_student_data", { p_student_id: studentId });
    if (error || !data) return null;
    const r: any = data;
    if (!r || r.ok !== true) return null;
    return {
      student: {
        id: String(r.student?.id || studentId),
        full_name: String(r.student?.full_name || ""),
        student_id: String(r.student?.student_id || ""),
        registration_no: String(r.student?.registration_no || ""),
        status: String(r.student?.status || "active"),
      },
      enrollments: Array.isArray(r.enrollments) ? r.enrollments.map((e: any) => ({
        batch_id: String(e.batch_id || ""), batch_code: String(e.batch_code || ""), batch_name: String(e.batch_name || ""),
        course_id: String(e.course_id || ""), course_title_bn: String(e.course_title_bn || ""), course_title_en: String(e.course_title_en || ""),
        status: String(e.status || "active"), enrolled_at: String(e.enrolled_at || ""),
        course_fee: Number(e.course_fee ?? 0), admission_fee: Number(e.admission_fee ?? 0),
      })) : [],
      total_fee: Number(r.total_fee ?? 0),
      total_paid: Number(r.total_paid ?? 0),
      total_due: Number(r.total_due ?? 0),
      payments: Array.isArray(r.payments) ? r.payments.map((p: any) => ({
        receipt_no: String(p.receipt_no || ""), amount: Number(p.amount ?? 0),
        method: String(p.method || "cash"), paid_at: String(p.paid_at || ""),
        status: String(p.status || "paid"),
      })) : [],
    };
  } catch { return null; }
}

export async function fetchMyQuizAttempts(studentId: string): Promise<MyQuizAttempt[] | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase.rpc("get_my_quiz_attempts", { p_student_id: studentId });
    if (error || !data) return null;
    const r: any = data;
    if (!r || r.ok !== true || !Array.isArray(r.attempts)) return null;
    return r.attempts.map((a: any) => ({
      quiz_id: String(a.quiz_id || ""), quiz_title: String(a.quiz_title || ""),
      score: Number(a.score ?? 0), total_marks: Number(a.total_marks ?? 0),
      correct_count: Number(a.correct_count ?? 0), total_questions: Number(a.total_questions ?? 0),
      submitted_at: String(a.submitted_at || ""),
    }));
  } catch { return null; }
}

/** Student's own exam results, attendance and class routines (migration 026
 *  §3). Same anon-read root cause as the fee RPCs: exams / exam_results /
 *  attendance are not anon-readable (018) and routines is authenticated-only
 *  (008), so the dashboard "recent results", the profile attendance/results
 *  sections and the routine page were empty for a roll student. Returns null
 *  when the RPC is unavailable — callers must show a loading/error state,
 *  never silently render "no results" / "no classes", and never fall back
 *  to demo data for a real student. */
export async function fetchMyAcademicData(studentId: string): Promise<MyAcademicData | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase.rpc("get_my_academic_data", { p_student_id: studentId });
    if (error || !data) return null;
    const r: any = data;
    if (!r || r.ok !== true) return null;
    const summary = r.attendance_summary || {};
    return {
      exam_results: Array.isArray(r.exam_results) ? r.exam_results.map((x: any) => ({
        result_id: String(x.result_id || ""), exam_id: String(x.exam_id || ""),
        exam_title: String(x.exam_title || ""), exam_subject: String(x.exam_subject || ""),
        exam_date: String(x.exam_date || "").slice(0, 10), total_marks: Number(x.total_marks ?? 0),
        course_title_bn: String(x.course_title_bn || ""), course_title_en: String(x.course_title_en || ""),
        marks: Number(x.marks ?? 0),
      })) : [],
      attendance: Array.isArray(r.attendance) ? r.attendance.map((a: any) => ({
        id: String(a.id || ""), batch_id: String(a.batch_id || ""),
        batch_code: String(a.batch_code || ""), batch_name: String(a.batch_name || ""),
        att_date: String(a.att_date || "").slice(0, 10),
        status: (a.status === "absent" || a.status === "late" ? a.status : "present") as "present" | "absent" | "late",
      })) : [],
      attendance_summary: {
        total: Number(summary.total ?? 0), present: Number(summary.present ?? 0),
        absent: Number(summary.absent ?? 0), late: Number(summary.late ?? 0),
      },
      routines: Array.isArray(r.routines) ? r.routines.map((x: any) => ({
        routine_id: String(x.routine_id || ""), batch_id: String(x.batch_id || ""),
        batch_code: String(x.batch_code || ""), batch_name: String(x.batch_name || ""),
        course_id: String(x.course_id || ""),
        course_title_bn: String(x.course_title_bn || ""), course_title_en: String(x.course_title_en || ""),
        day_of_week: String(x.day_of_week || ""),
        start_time: String(x.start_time || "").slice(0, 5), end_time: String(x.end_time || "").slice(0, 5),
        subject: String(x.subject || ""), teacher_name: String(x.teacher_name || ""),
        room: String(x.room || ""), class_type: String(x.class_type || "offline"),
      })) : [],
    };
  } catch { return null; }
}

/** Public homepage "এক নজরে" stats (migration 027). A logged-out visitor
 *  reads Supabase as ANON and cannot read teachers / students / exams /
 *  batches, so the homepage stats used to show the built-in demo seed
 *  (০ শিক্ষক, ৫ শিক্ষার্থী, ৩ ব্যাচ, ২ পরীক্ষা) instead of the real live
 *  counts. get_public_stats() returns COUNTS ONLY — no names, no personal
 *  data — so the public page never needs anon SELECT on those tables.
 *  Returns null when the RPC is unavailable (027 not run yet / offline);
 *  callers must then show only figures that have a live source and hide
 *  the rest — never demo-seed numbers as if they were real. */
export interface PublicStats {
  teachers: number; students: number; batches: number; exams: number; courses: number;
}

export async function fetchPublicStats(): Promise<PublicStats | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase.rpc("get_public_stats");
    if (error || !data) return null;
    const r: any = data;
    if (!r || r.ok !== true) return null;
    return {
      teachers: Number(r.teachers ?? 0),
      students: Number(r.students ?? 0),
      batches: Number(r.batches ?? 0),
      exams: Number(r.exams ?? 0),
      courses: Number(r.courses ?? 0),
    };
  } catch { return null; }
}

/** Published quizzes for the PUBLIC homepage "পরবর্তী কন্টেস্ট কুইজ" card,
 *  read directly from Supabase (anon policy from 023 allows published
 *  quizzes only). The card must never be computed from db.quizzes: before
 *  loadFromSupabase finishes, db holds the demo seed, whose physics quiz
 *  (q1, date = today, no window) always renders as "live" — on 2026-12-11
 *  the homepage showed that demo quiz as চলমান. This helper returns only
 *  live published rows (minimal fields: the card needs title / date /
 *  window only); null on any failure, so callers show "no upcoming quiz"
 *  instead of a demo quiz. */
export async function fetchPublicQuizzes(): Promise<Quiz[] | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase
      .from("quizzes")
      .select("id,title,subject,quiz_date,start_at,end_at,is_active")
      .eq("is_published", true)
      .order("quiz_date", { ascending: true })
      .limit(50);
    if (error || !data) return null;
    return data.map((x: any) => ({
      id: String(x.id), title: String(x.title || ""), subject: String(x.subject || ""),
      batch_id: "", date: String(x.quiz_date || "").slice(0, 10), time_limit_min: 0,
      questions: [], is_active: x.is_active !== false,
      start_at: x.start_at || undefined, end_at: x.end_at || undefined,
    }));
  } catch { return null; }
}

// Published notices for the logged-out homepage (migration 033 lets anon
// read published, in-date notices). Returns null when the read fails so
// the homepage simply hides the section instead of showing demo text.
export async function fetchPublicNotices(): Promise<Notice[] | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase
      .from("notices")
      .select("id,title,body,publish_date,pinned,attachment_url,attachment_name")
      .eq("is_published", true)
      .order("pinned", { ascending: false })
      .order("publish_date", { ascending: false })
      .limit(5);
    if (error || !data) return null;
    return data.map((x: any) => ({
      id: String(x.id), title: String(x.title || ""), body: String(x.body || ""),
      date: String(x.publish_date || "").slice(0, 10),
      pinned: x.pinned === true,
      attachment_url: x.attachment_url || undefined,
      attachment_name: x.attachment_name || undefined,
    }));
  } catch { return null; }
}

export function saveStudentSession(s: StudentSession | null) {
  try {
    if (s) localStorage.setItem(STUDENT_KEY, JSON.stringify(s));
    else localStorage.removeItem(STUDENT_KEY);
  } catch { /* ignore */ }
}

/** Temporary password handed to a student once (on approval / reset).
 *  Always a 6-digit number (first digit never 0) — easy to type on a phone.
 *  The student is told to change it after the first login. */
export function generateTempPassword(): string {
  return String(100000 + Math.floor(Math.random() * 900000));
}

export interface StudentLoginResult { ok: boolean; student?: StudentSession; error?: string; }

const STUDENT_LOGIN_ERRORS: Record<string, string> = {
  not_found: "এই রোল নম্বরের কোনো শিক্ষার্থী পাওয়া যায়নি।",
  inactive: "আপনার ভর্তি এখন সক্রিয় নয় — অফিসে যোগাযোগ করুন।",
  no_password: "আপনার পাসওয়ার্ড এখনো সেট করা হয়নি — অফিসে যোগাযোগ করুন।",
  wrong_password: "রোল নম্বর বা পাসওয়ার্ড ভুল হয়েছে।",
};

/** Roll-number login. Supabase mode calls the 021 student_login RPC
 *  (server-side bcrypt check); demo mode checks the seeded demo password
 *  ("123456" for every demo student — demo only, never a real password). */
export async function studentLogin(roll: string, password: string): Promise<StudentLoginResult> {
  const cleanRoll = roll.trim();
  if (!cleanRoll || !password) return { ok: false, error: "রোল নম্বর ও পাসওয়ার্ড দিন।" };
  if (isConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc("student_login", { p_roll: cleanRoll, p_password: password });
      if (error) return { ok: false, error: "লগইন করা যায়নি (" + error.message + ") — হয়তো ডাটাবেজে 021 মাইগ্রেশন এখনো চালানো হয়নি।" };
      const r: any = data;
      if (!r || !r.ok) return { ok: false, error: STUDENT_LOGIN_ERRORS[String(r?.error || "wrong_password")] || "রোল নম্বর বা পাসওয়ার্ড ভুল হয়েছে।" };
      return {
        ok: true,
        student: {
          id: String(r.student_id), student_id: String(r.student_code || r.student_id),
          full_name: String(r.full_name || ""), registration_no: String(r.registration_no || cleanRoll),
          batch_id: String(r.batch_id || ""), logged_in_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + STUDENT_SESSION_TTL_MS).toISOString(),
        },
      };
    } catch (e: any) { return { ok: false, error: e?.message || "লগইন করা যায়নি।" }; }
  }
  // Demo mode (no Supabase): match roll against the local demo students.
  const d = getDB();
  const needle = cleanRoll.toUpperCase();
  const s = d.students.find((x) => (x.registration_no || "").toUpperCase() === needle || (x.student_id || "").toUpperCase() === needle);
  if (!s) return { ok: false, error: STUDENT_LOGIN_ERRORS.not_found };
  if (s.status !== "active") return { ok: false, error: STUDENT_LOGIN_ERRORS.inactive };
  if (password !== (s.demo_password ?? "123456")) return { ok: false, error: STUDENT_LOGIN_ERRORS.wrong_password };
  return {
    ok: true,
    student: {
      id: s.id, student_id: s.student_id, full_name: s.full_name,
      registration_no: s.registration_no || s.student_id,
      batch_id: s.batch_id || "", logged_in_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + STUDENT_SESSION_TTL_MS).toISOString(),
    },
  };
}

/** Student changes their own password (old password is the authorisation).
 *  Supabase mode uses the 021 RPC; demo mode checks/updates demo_password. */
export async function studentChangePassword(studentId: string, oldPw: string, newPw: string): Promise<{ ok: boolean; error?: string }> {
  if (!newPw || newPw.length < 6) return { ok: false, error: "নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।" };
  if (isConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc("student_change_password", { p_student_id: studentId, p_old: oldPw, p_new: newPw });
      if (error) return { ok: false, error: "পাসওয়ার্ড বদলানো যায়নি (" + error.message + ")।" };
      const r: any = data;
      if (!r || !r.ok) {
        return { ok: false, error: r?.error === "wrong_password" ? "পুরনো পাসওয়ার্ড ভুল হয়েছে।" : r?.error === "no_password" ? "আপনার পাসওয়ার্ড এখনো সেট করা হয়নি — অফিসে যোগাযোগ করুন।" : "পাসওয়ার্ড বদলানো যায়নি।" };
      }
      return { ok: true };
    } catch (e: any) { return { ok: false, error: e?.message || "পাসওয়ার্ড বদলানো যায়নি।" }; }
  }
  let ok = false;
  mutate((d) => {
    const s = d.students.find((x) => x.id === studentId);
    if (s && (s.demo_password ?? "123456") === oldPw) { s.demo_password = newPw; ok = true; }
  });
  return ok ? { ok: true } : { ok: false, error: "পুরনো পাসওয়ার্ড ভুল হয়েছে।" };
}

/** Staff sets/resets a student's password (approval flow + reset flow).
 *  Supabase mode calls the 021 RPC (it refuses non-staff callers itself);
 *  demo mode stores it as the demo student's demo_password. Never throws. */
export async function setStudentPassword(studentId: string, password: string): Promise<boolean> {
  if (!password || password.length < 6) return false;
  if (isConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc("set_student_password", { p_student_id: studentId, p_password: password });
      if (error) return false;
      return data === true;
    } catch { return false; }
  }
  let ok = false;
  mutate((d) => {
    const s = d.students.find((x) => x.id === studentId);
    if (s) { s.demo_password = password; ok = true; }
  });
  return ok;
}

/** Server-side scoring for roll-number logins (migration 021). The 010 RPC
 *  needs auth.uid(), which a student session does not have — this RPC scores
 *  the same way but identifies the student by id. Returns the scored result,
 *  or null + the server's error message when the server refuses the attempt
 *  (the caller must show that reason, never fall back to local scoring in
 *  Supabase mode). */
export async function submitQuizAttemptSecureForStudent(quizId: string, studentId: string, answers: number[]): Promise<SecureQuizSubmit> {
  if (!isConfigured || !supabase) return { result: null, error: "Supabase সংযুক্ত নয়" };
  try {
    const { data, error } = await supabase.rpc("submit_quiz_attempt_student", { p_quiz_id: quizId, p_student_id: studentId, p_answers: answers });
    if (error || !data) return { result: null, error: error?.message || "সার্ভার থেকে সাড়া পাওয়া যায়নি" };
    const r: any = data;
    return { result: { score: Number(r.score ?? 0), total: Number(r.total ?? 0), correct: Number(r.correct ?? 0), total_q: Number(r.total_q ?? 0), passed: !!r.passed } };
  } catch (e: any) { return { result: null, error: e?.message || "সার্ভারে ফলাফল জমা হয়নি" }; }
}

/** Resolve "me as a student" from whichever login is active. A roll-number
 *  student session wins (exact student id); otherwise fall back to the
 *  Supabase-auth matching used before (login email, then full name, then the
 *  admission application by email/mobile).
 *
 *  IMPORTANT (roll-number sessions): the session was verified server-side at
 *  login (021 student_login checks status='active' and resolves the batch),
 *  but the app reads Supabase as anon, so the students / enrollments tables
 *  are not readable and the student's row is missing from the local DB.
 *  When no DB row matches a valid student session, synthesize the identity
 *  from the verified session so eligibility, quiz submit and own-data views
 *  work. Server RPCs still enforce enrolment, time window and attempt
 *  limits at submit time — this changes no server-side check. */
export function findStudentByIdentity(db: DB, session: Session | null, studentSession?: StudentSession | null): Student | undefined {
  if (studentSession) {
    // A verified roll-number session is authoritative by its student id
    // (UUID). NEVER fall back to matching by roll/student_id against the
    // local DB: when the client reads as anon, the students table is not
    // readable, so the local list is demo/cached data — and the demo seed
    // reuses STU-2026-00001, the same code as the first real student
    // (Khalid). Matching by code returned the WRONG (demo) student and
    // his fees/routine/results. If no row matches the exact id, synthesize
    // the identity from the verified session instead.
    const byId = db.students.find((s) => s.id === studentSession.id);
    if (byId) return byId;
    return {
      id: studentSession.id, student_id: studentSession.student_id,
      full_name: studentSession.full_name, mobile: "", email: "",
      status: "active", batch_id: studentSession.batch_id || "",
      registration_no: studentSession.registration_no,
    };
  }
  if (!session) return undefined;
  const em = (session.user.email || "").toLowerCase();
  const fullName = ((session.user.user_metadata as any)?.full_name || "").trim();
  if (em) {
    const byEmail = db.students.find((s) => s.email?.toLowerCase() === em);
    if (byEmail) return byEmail;
    const adm = db.admissions.find((a) => a.email?.toLowerCase() === em);
    if (adm) {
      const byAdm = db.students.find((s) => s.admission_id === adm.id || s.mobile === adm.mobile);
      if (byAdm) return byAdm;
    }
  }
  if (fullName) {
    const byName = db.students.find((s) => s.full_name === fullName);
    if (byName) return byName;
  }
  return undefined;
}
