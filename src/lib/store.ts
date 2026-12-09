// Data layer: Supabase when configured, demo (localStorage) otherwise.
// Writes try Supabase first, then fall back to demo so the app always works.
import { supabase, isConfigured } from "./supabase";
import { loadDemo, saveDemo, resetDemo, type DB } from "./demo";
export { resetDemo };

export type { DB };
let cache: DB | null = null;
export function getDB(): DB { if (!cache) cache = loadDemo(); return cache; }
export function setDB(d: DB) { cache = d; saveDemo(d); }
export function mutate(fn: (d: DB) => void) { const d = getDB(); fn(d); setDB(d); }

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
    if (courses.error && teachers.error && students.error) return null;
    const d = getDB();
    if (courses.data?.length) d.courses = courses.data.map((c: any) => ({ id: c.id, slug: c.slug, title_bn: c.title_bn, title_en: c.title_en, category: c.category, fee: Number(c.fee), discounted_fee: c.discounted_fee ? Number(c.discounted_fee) : undefined, total_classes: c.total_classes, total_exams: c.total_exams, mode: c.mode, is_published: c.is_published }));
    if (teachers.data?.length) d.teachers = teachers.data.map((t: any) => ({ id: t.id, full_name: t.full_name, subject: t.subject || "", bio: t.bio || "", phone: "" }));
    if (students.data?.length) d.students = students.data.map((s: any) => ({ id: s.id, student_id: s.student_id, full_name: s.full_name, mobile: s.mobile, email: s.email || "", class_level: s.class_level || "", group_name: s.group_name || "", institution: s.institution || "", status: s.status, batch_id: s.batch_id || "", admission_id: s.admission_id || "", admission_year: s.admission_year ?? undefined, registration_no: s.registration_no || "", academic_year_id: s.academic_year_id || "" }));
    if (admissions.data?.length) d.admissions = admissions.data.map((a: any) => ({ id: a.id, application_no: a.application_no, student_name: a.student_name, father_name: a.father_name || "", mobile: a.mobile, email: a.email || "", class_level: a.class_level || "", course_id: a.course_id || "", course_mode: a.course_mode, status: a.status, created_at: (a.created_at || "").slice(0, 10) }));
    if (batches.data?.length) d.batches = batches.data.map((b: any) => ({ id: b.id, course_id: b.course_id, code: b.code, name: b.name, teacher_id: b.teacher_id || "", start_date: b.start_date || "", status: b.status, capacity: b.capacity }));
    // Quizzes (002) + settings, if those tables exist
    const q = await supabase.from("quizzes").select("*, quiz_questions(*)").order("date", { ascending: false }).limit(50);
    if (!q.error && q.data?.length) {
      d.quizzes = q.data.map((x: any) => ({ id: x.id, title: x.title, subject: x.subject, batch_id: x.batch_id || "", date: x.quiz_date, time_limit_min: x.time_limit_min, questions: (x.quiz_questions || []).sort((a: any, b: any) => a.order_no - b.order_no).map((qq: any) => ({ q: qq.question_text, options: qq.options, answer: qq.correct_index, marks: qq.marks })) }));
    }
    // Academic years + enrollments (005), if those tables exist
    const [ay, en] = await Promise.all([
      supabase.from("academic_years").select("*").order("name", { ascending: false }),
      supabase.from("student_enrollments").select("*").limit(500),
    ]);
    if (!ay.error && ay.data?.length) d.academicYears = ay.data.map((y: any) => ({ id: y.id, name: y.name, start_date: y.start_date || "", end_date: y.end_date || "", is_current: !!y.is_current }));
    if (!en.error && en.data?.length) d.enrollments = en.data.map((e: any) => ({ id: e.id, student_id: e.student_id, batch_id: e.batch_id, course_id: e.course_id, academic_year_id: e.academic_year_id || "", enrolled_at: (e.enrolled_at || "").slice(0, 10), status: e.status || "active" }));
    const s = await supabase.from("website_settings").select("*");
    if (!s.error && s.data?.length) {
      const m: any = {}; s.data.forEach((r: any) => (m[r.key] = r.value));
      if (m.hero) { d.settings.hero_bn = m.hero.bn || d.settings.hero_bn; d.settings.hero_en = m.hero.en || d.settings.hero_en; }
      if (m.contact) { d.settings.phone = m.contact.phone || d.settings.phone; d.settings.email = m.contact.email || d.settings.email; d.settings.address = m.contact.address || d.settings.address; }
    }
    setDB(d); return d;
  } catch { return null; }
}

export async function submitAdmissionRPC(payload: any): Promise<string> {
  if (isConfigured && supabase) {
    const { data, error } = await supabase.rpc("submit_admission", { p: payload });
    if (!error && data) return data as string;
  }
  const d = getDB();
  const no = "APP-2026-" + String(d.admissions.length + 1).padStart(5, "0");
  d.admissions.unshift({ id: "a" + Date.now(), application_no: no, student_name: payload.student_name, father_name: payload.father_name || "", mobile: payload.mobile, email: payload.email || "", class_level: payload.class_level || "", course_id: payload.course_id || "", course_mode: payload.course_mode || "online", status: "pending", created_at: new Date().toISOString().slice(0, 10) });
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
      d.students.push({ id: "s" + Date.now(), student_id: "STU-2026-" + String(d.students.length + 1).padStart(5, "0"), full_name: a.student_name, mobile: a.mobile, email: a.email || "", class_level: a.class_level || "", status: "active", admission_id: a.id, admission_year: new Date().getFullYear(), registration_no: "REG-" + new Date().getFullYear() + "-" + String(d.students.length + 1).padStart(3, "0") });
    }
  });
  return ok;
}

export async function saveQuizToSupabase(quiz: any): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { data, error } = await supabase.from("quizzes").insert({ title: quiz.title, subject: quiz.subject, batch_id: quiz.batch_id || null, quiz_date: quiz.date, time_limit_min: quiz.time_limit_min }).select("id").single();
    if (error || !data) return false;
    const rows = quiz.questions.map((q: any, i: number) => ({ quiz_id: data.id, question_text: q.q, options: q.options, correct_index: q.answer, marks: q.marks, order_no: i + 1 }));
    const r2 = await supabase.from("quiz_questions").insert(rows);
    return !r2.error;
  } catch { return false; }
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

export function leaderboard(db: DB, batchId = "", date = "") {
  const list = db.attempts.filter((a) => (!batchId || a.batch_id === batchId) && (!date || a.date === date));
  const byStudent = new Map<string, { name: string; score: number; correct: number; total: number; count: number; batch_id: string }>();
  for (const a of list) {
    const cur = byStudent.get(a.student_id) || { name: a.student_name, score: 0, correct: 0, total: 0, count: 0, batch_id: a.batch_id };
    cur.score += a.score; cur.correct += a.correct; cur.total += a.total; cur.count += 1; byStudent.set(a.student_id, cur);
  }
  return [...byStudent.entries()].map(([id, v]) => ({ student_id: id, ...v })).sort((x, y) => y.score - x.score || y.correct - x.correct);
}
export function uid() { return "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
