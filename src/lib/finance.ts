// Phase C part 4 — Accounts & Finance helpers.
// Pure (never throw) + best-effort Supabase helpers (return null/false on
// any failure so callers can use the demo fallback). No payment gateway:
// all payments/expenses are manual records of money received/spent by hand.
import { supabase, isConfigured } from "./supabase";
import type { DB, Expense, FeeReminder, Payment, Student } from "./demo";

export type PaymentStatus = "paid" | "partial" | "unpaid" | "overdue";
export type PayMethod = "cash" | "bKash" | "Nagad" | "bank";

const EXPENSES_KEY = "ccms_expenses_v1";
const DAY = 24 * 60 * 60 * 1000;

// ---- Per-student fee ---------------------------------------------------------
// A student's course fee = sum of fee_structures for their course, else the
// course's discounted_fee ?? fee. (Fixes the old hardcoded 6000 bug.)
export function studentCourse(db: DB, student: Student) {
  // Batch membership lives in student_enrollments (students.batch_id is a
  // legacy column and is empty for live students) — derive it from
  // enrollments first, falling back to the legacy column.
  const en = db.enrollments?.find((e) => e.student_id === student.id && e.status === "active");
  const batch = db.batches.find((b) => b.id === (en?.batch_id || student.batch_id));
  const courseId = batch?.course_id || en?.course_id;
  return { batch, course: db.courses.find((c) => c.id === courseId) };
}

export function courseFee(db: DB, courseId?: string): number {
  if (!courseId) return 0;
  const rows = db.fees.filter((f) => f.course_id === courseId);
  if (rows.length) return rows.reduce((s, f) => s + Number(f.amount || 0), 0);
  const c = db.courses.find((x) => x.id === courseId);
  return c ? Number(c.discounted_fee ?? c.fee ?? 0) : 0;
}

export function studentTotalFee(db: DB, student: Student): { totalFee: number; courseFee: number; admissionFee: number } {
  const { course } = studentCourse(db, student);
  const cf = courseFee(db, course?.id);
  const admissionFee = Number(course?.admission_fee ?? 0);
  return { totalFee: cf + admissionFee, courseFee: cf, admissionFee };
}

export function paidForStudent(db: DB, studentId: string): number {
  return db.payments.filter((p) => p.student_id === studentId).reduce((s, p) => s + Number(p.amount || 0), 0);
}

export function lastPaymentDate(db: DB, studentId: string): string | undefined {
  const ps = db.payments.filter((p) => p.student_id === studentId).sort((a, b) => b.date.localeCompare(a.date));
  return ps[0]?.date;
}

// Overdue heuristic (documented, no gateway data exists to do better):
// a partial/unpaid student is "overdue" when they enrolled more than 30 days
// ago without paying in full — or, if they paid something, when their last
// payment was more than 30 days ago. Paid-in-full students are never overdue.
export function studentStatus(db: DB, student: Student): PaymentStatus {
  const { totalFee } = studentTotalFee(db, student);
  const paid = paidForStudent(db, student.id);
  if (paid >= totalFee && totalFee > 0) return "paid";
  if (paid > 0 && totalFee <= 0) return "paid";
  const base: PaymentStatus = paid > 0 ? "partial" : "unpaid";
  const now = Date.now();
  const en = db.enrollments?.find((e) => e.student_id === student.id && e.status === "active");
  const enrolledAt = en?.enrolled_at ? new Date(en.enrolled_at).getTime() : NaN;
  const lastPay = lastPaymentDate(db, student.id);
  const lastPayAt = lastPay ? new Date(lastPay).getTime() : NaN;
  const stale = (t: number) => Number.isFinite(t) && now - t > 30 * DAY;
  if (stale(lastPayAt) || (paid === 0 && stale(enrolledAt))) return "overdue";
  return base;
}

export function activeStudents(db: DB): Student[] {
  return db.students.filter((s) => s.status === "active");
}

// ---- Summary -----------------------------------------------------------------
export interface FinanceSummary {
  totalStudents: number; paidStudents: number; unpaidStudents: number; partialStudents: number;
  expected: number; collected: number; outstanding: number;
  completionPct: number; duePct: number;
  monthlyRevenue: { month: string; amount: number }[];
  yearlyRevenue: { year: string; amount: number }[];
}

export function financeSummary(db: DB): FinanceSummary {
  const students = activeStudents(db);
  let expected = 0, paidStudents = 0, unpaidStudents = 0, partialStudents = 0;
  for (const s of students) {
    const { totalFee } = studentTotalFee(db, s);
    expected += totalFee;
    const st = studentStatus(db, s);
    if (st === "paid") paidStudents++;
    else if (st === "partial" || st === "overdue") {
      // Overdue students are partial/unpaid by payment state; count them by
      // what they actually paid so the three buckets always add up.
      if (paidForStudent(db, s.id) > 0) partialStudents++;
      else unpaidStudents++;
    } else unpaidStudents++;
  }
  const collected = db.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const outstanding = Math.max(0, expected - collected);
  const monthly = new Map<string, number>();
  const yearly = new Map<string, number>();
  for (const p of db.payments) {
    const m = (p.date || "").slice(0, 7);
    const y = (p.date || "").slice(0, 4);
    if (m) monthly.set(m, (monthly.get(m) ?? 0) + Number(p.amount || 0));
    if (y) yearly.set(y, (yearly.get(y) ?? 0) + Number(p.amount || 0));
  }
  return {
    totalStudents: students.length, paidStudents, unpaidStudents, partialStudents,
    expected, collected, outstanding,
    completionPct: expected > 0 ? Math.round((collected / expected) * 100) : 0,
    duePct: expected > 0 ? Math.round((outstanding / expected) * 100) : 0,
    monthlyRevenue: [...monthly.entries()].map(([month, amount]) => ({ month, amount })).sort((a, b) => a.month.localeCompare(b.month)),
    yearlyRevenue: [...yearly.entries()].map(([year, amount]) => ({ year, amount })).sort((a, b) => a.year.localeCompare(b.year)),
  };
}

// ---- Ledger / due list ---------------------------------------------------------
export interface StudentLedger {
  student: Student;
  course?: DB["courses"][number];
  batch?: DB["batches"][number];
  totalFee: number; admissionFee: number; paid: number; remaining: number;
  status: PaymentStatus; payments: Payment[];
}

export function studentLedger(db: DB, studentId: string | Student): StudentLedger | null {
  // Accepts a Student object as well as an id: a roll-number student in
  // live mode is often a SYNTHESIZED identity (their row is not readable
  // as anon), so a lookup by id would return null and hide their fees.
  const student = typeof studentId === "string" ? db.students.find((s) => s.id === studentId) : studentId;
  if (!student) return null;
  const { course, batch } = studentCourse(db, student);
  const { totalFee, admissionFee } = studentTotalFee(db, student);
  const paid = paidForStudent(db, student.id);
  const payments = db.payments.filter((p) => p.student_id === student.id).sort((a, b) => b.date.localeCompare(a.date));
  return { student, course, batch, totalFee, admissionFee, paid, remaining: Math.max(0, totalFee - paid), status: studentStatus(db, student), payments };
}

export interface DueEntry extends StudentLedger { lastPaymentDate?: string }

export function dueList(db: DB): DueEntry[] {
  return activeStudents(db)
    .map((s) => studentLedger(db, s.id))
    .filter((l): l is StudentLedger => !!l && l.remaining > 0)
    .map((l) => ({ ...l, lastPaymentDate: lastPaymentDate(db, l.student.id) }))
    .sort((a, b) => b.remaining - a.remaining);
}

// ---- Income reports ------------------------------------------------------------
export function monthlyIncome(db: DB, year: number): { month: string; amount: number }[] {
  const out: { month: string; amount: number }[] = [];
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, "0")}`;
    const amount = db.payments
      .filter((p) => (p.date || "").startsWith(key))
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    out.push({ month: key, amount });
  }
  return out;
}

export function yearlyIncome(db: DB): { year: string; amount: number }[] {
  return financeSummary(db).yearlyRevenue;
}

export function incomeVsExpense(db: DB, expenses: Expense[] = db.expenses ?? []): { income: number; expense: number; profit: number } {
  const income = db.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const expense = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  return { income, expense, profit: income - expense };
}

// ---- Expenses: Supabase + localStorage fallback ----------------------------------
// Expense categories for the dedicated ব্যয় হিসাব page (and the old
// Accounts form). Slugs are stored in the DB; labels render in Bengali.
export const EXPENSE_CATEGORIES: { value: string; bn: string; en: string }[] = [
  { value: "printing", bn: "ছাপা ও পোস্টার", en: "Printing & Posters" },
  { value: "publicity", bn: "প্রচারণা", en: "Publicity & Promotion" },
  { value: "hospitality", bn: "আপ্যায়ন", en: "Hospitality & Entertainment" },
  { value: "teacher_payment", bn: "শিক্ষক পেমেন্ট", en: "Teacher Payments" },
  { value: "rent", bn: "অফিস ভাড়া", en: "Office Rent" },
  { value: "salary", bn: "বেতন ও সম্মানী", en: "Salaries" },
  { value: "utility", bn: "বিদ্যুৎ / পানি / গ্যাস", en: "Utilities" },
  { value: "transport", bn: "যাতায়াত", en: "Transport" },
  { value: "office", bn: "অফিস সামগ্রী", en: "Office Supplies" },
  { value: "exam", bn: "পরীক্ষা ও প্রশ্নপত্র", en: "Exams" },
  { value: "maintenance", bn: "মেরামত", en: "Maintenance" },
  { value: "general", bn: "সাধারণ", en: "General" },
  { value: "other", bn: "অন্যান্য", en: "Other" },
];
export function expenseCategoryLabel(value: string, lang: string): string {
  const c = EXPENSE_CATEGORIES.find((x) => x.value === value);
  if (!c) return value;
  return lang === "bn" ? c.bn : c.en;
}

export async function loadExpenses(): Promise<Expense[]> {
  const local = (): Expense[] => {
    try {
      const raw = localStorage.getItem(EXPENSES_KEY);
      return raw ? (JSON.parse(raw) as Expense[]) : [];
    } catch { return []; }
  };
  if (isConfigured && supabase) {
    try {
      const { data, error } = await supabase.from("expenses").select("*").order("expense_date", { ascending: false }).limit(500);
      if (!error && data?.length) {
        return data.map((e: any) => ({
          id: e.id, title: e.title, category: e.category || "general",
          amount: Number(e.amount || 0), date: (e.expense_date || "").slice(0, 10),
          method: e.method || "cash", note: e.note || undefined, receipt_no: e.receipt_no || undefined,
          voucher_url: e.voucher_url || undefined, paid_to: e.paid_to || undefined,
          teacher_id: e.teacher_id || undefined,
          created_by: e.created_by || undefined, created_by_name: e.created_by_name || undefined,
        }));
      }
      if (!error && data) return []; // table exists but is empty — trust it
    } catch { /* fall through to local */ }
  }
  return local();
}

export function saveExpensesLocal(expenses: Expense[]) {
  try { localStorage.setItem(EXPENSES_KEY, JSON.stringify(expenses)); } catch { /* ignore */ }
}

// ---- Admin profile name -----------------------------------------------------
// The name shown as "who entered this expense" must come from THAT
// account's profile — the full_name on the admin's row in public.admins
// (set on the Admins page), not from the login's auth display name. Fall
// back to the auth display name, then the email, so a row is never blank.
// RLS lets an admin read only their own admins row, which is all this
// needs (super_admin can read every row).
export async function fetchMyAdminProfileName(session: { user?: { id?: string; email?: string; user_metadata?: any } } | null): Promise<string> {
  const user = session?.user;
  if (!user) return "";
  if (isConfigured && supabase && user.id) {
    try {
      const { data } = await supabase.from("admins").select("full_name").eq("user_id", user.id).maybeSingle();
      if (data?.full_name?.trim()) return data.full_name.trim();
    } catch { /* fall through to the auth fallbacks */ }
  }
  return user.user_metadata?.full_name || user.email || "";
}

export async function saveExpenseToSupabase(expense: Expense): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const payload: any = {
      title: expense.title, category: expense.category || "general",
      amount: expense.amount, expense_date: expense.date, method: expense.method || "cash",
      note: expense.note || null, receipt_no: expense.receipt_no || null,
      voucher_url: expense.voucher_url || null, paid_to: expense.paid_to || null,
      teacher_id: expense.teacher_id || null,
    };
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let res;
    if (expense.id && UUID_RE.test(expense.id)) {
      // Update: never overwrite who originally entered the expense.
      res = await supabase.from("expenses").update(payload).eq("id", expense.id).select("id").single();
    } else {
      // Insert: record who entered it (id + display name) — shown on the
      // row and used by the monthly per-admin summary.
      res = await supabase.from("expenses").insert({ ...payload, created_by: expense.created_by || null, created_by_name: expense.created_by_name || null }).select("id").single();
    }
    if (res.error || !res.data) return null;
    return res.data.id as string;
  } catch { return null; }
}

export async function deleteExpenseFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("expenses").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

// ---- Payments: Supabase ----------------------------------------------------------
// Receipt numbers must be unique (UNIQUE on payments.receipt_no). The old
// code generated "RCP-" + (payments.length + 1), which collides as soon as
// rows were seeded or deleted: live there are 7 rows numbered RCP-0007…
// RCP-0013, so length+1 produced RCP-0008 — already taken — and EVERY
// payment save failed with "রসিদ দেওয়া হয়নি". Derive the next number
// from the highest RCP-#### already in use instead.
export function nextReceiptNo(payments: { receipt_no?: string }[]): string {
  let max = 0;
  for (const p of payments) {
    const m = /^RCP-(\d+)$/.exec(p.receipt_no || "");
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return "RCP-" + String(max + 1).padStart(4, "0");
}

// Inserts into public.payments (003 + 012 columns). If the 012 columns are
// not yet applied in the live DB, retries with the 003-only payload so the
// record is still saved. Returns the Supabase id or null (never throws);
// the caller always keeps the demo copy via mutate().
export async function savePaymentToSupabase(p: Payment): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  const base: any = {
    student_id: p.student_id, amount: p.amount, method: p.method,
    receipt_no: p.receipt_no, note: p.note || null, paid_at: p.date,
  };
  const full: any = {
    ...base,
    transaction_id: p.transaction_id || null,
    installment_no: p.installment_no ?? 1,
    total_installments: p.total_installments ?? 1,
    status: p.status ?? "paid",
  };
  try {
    // Demo ids ("s1", "p1", ...) are not UUIDs, so a demo student_id cannot
    // be inserted into the uuid FK column — that fails and the caller falls
    // back to the demo record, which is the correct behaviour.
    const res = await supabase.from("payments").insert(full).select("id").single();
    if (!res.error && res.data) return res.data.id as string;
    const retry = await supabase.from("payments").insert(base).select("id").single();
    if (!retry.error && retry.data) return retry.data.id as string;
    return null;
  } catch { return null; }
}

export async function deletePaymentFromSupabase(id: string): Promise<boolean> {
  if (!isConfigured || !supabase) return false;
  try {
    const { error } = await supabase.from("payments").delete().eq("id", id);
    return !error;
  } catch { return false; }
}

// ---- Due-fee reminders -----------------------------------------------------
// Bangladeshi mobile 01XXXXXXXXX -> wa.me international format 8801XXXXXXXXX.
export function toWaNumber(mobile: string): string | null {
  const d = (mobile || "").replace(/\D/g, "");
  if (/^01[3-9][0-9]{8}$/.test(d)) return "880" + d.slice(1);
  if (/^8801[3-9][0-9]{8}$/.test(d)) return d;
  return null;
}

// The reminder text sent to the guardian (Bengali). Amounts use plain
// digits so they survive SMS/WhatsApp on any phone.
export function reminderMessage(studentName: string, courseName: string, due: number): string {
  return `আসসালামু আলাইকুম, কনটেস্ট কোচিং থেকে জানানো যাচ্ছে যে আপনার সন্তান ${studentName}${courseName ? ` (${courseName})` : ""}-এর কোর্স ফি বাবদ ৳${due.toLocaleString("en-US")} বাকি আছে। অনুগ্রহ করে শীঘ্রই পরিশোধ করুন। যোগাযোগ: 01717138281, 01723237904 — কনটেস্ট কোচিং, বিনোদপুর বাজার, রাজশাহী।`;
}

export function whatsappLink(mobile: string, message: string): string | null {
  const wa = toWaNumber(mobile);
  return wa ? `https://wa.me/${wa}?text=${encodeURIComponent(message)}` : null;
}

export function smsLink(mobile: string, message: string): string | null {
  const d = (mobile || "").replace(/\D/g, "");
  const num = /^01[3-9][0-9]{8}$/.test(d) ? "+880" + d.slice(1) : /^8801[3-9][0-9]{8}$/.test(d) ? "+" + d : null;
  return num ? `sms:${num}?body=${encodeURIComponent(message)}` : null;
}

// Reminder log (fee_reminders table, staff only). Best-effort: returns the
// new row id, or null in demo mode / on failure — the caller still opens
// the message link, since the reminder itself was sent from here.
export async function fetchFeeReminders(): Promise<FeeReminder[]> {
  if (!isConfigured || !supabase) return [];
  try {
    const { data, error } = await supabase.from("fee_reminders").select("*").order("sent_at", { ascending: false }).limit(500);
    if (error || !data) return [];
    return data.map((r: any) => ({ id: r.id, student_id: r.student_id, channel: r.channel, message: r.message, due_amount: Number(r.due_amount || 0), sent_at: r.sent_at, sent_by: r.sent_by || undefined }));
  } catch { return []; }
}

export async function logFeeReminder(studentId: string, channel: "whatsapp" | "sms", message: string, dueAmount: number): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const { data, error } = await supabase.from("fee_reminders").insert({
      student_id: studentId, channel, message, due_amount: dueAmount,
      sent_by: session?.user.id || null,
    }).select("id").single();
    if (error || !data) return null;
    return data.id as string;
  } catch { return null; }
}
