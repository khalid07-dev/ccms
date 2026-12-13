// Demo / sample data. Used when Supabase is not configured, and as fallback.
// All Bengali-first; English where the original Phase 1/2 used it.
export type Lang = "bn" | "en";
export const bnNum = (n: number | string, l: Lang = "bn") =>
  typeof n === "number" ? n.toLocaleString(l === "bn" ? "bn-BD" : "en-US") : n;
export const bdt = (n: number, l: Lang = "bn") => "৳" + bnNum(n, l);
export const todayISO = () => new Date().toISOString().slice(0, 10);

export interface Course { id: string; slug: string; title_bn: string; title_en: string; category: string; description?: string; thumbnail_url?: string; duration?: string; fee: number; discounted_fee?: number; total_classes: number; total_exams: number; lecture_sheets?: number; mode: string; is_published: boolean; sample?: boolean; code?: string; banner_image_url?: string; admission_fee?: number; start_date?: string; end_date?: string; teacher_id?: string; status?: "active" | "inactive"; features?: string[]; syllabus?: string; custom_fields?: CourseCustomField[]; }
export interface Batch { id: string; course_id: string; code: string; name: string; teacher_id?: string; start_date?: string; end_date?: string; status: string; capacity: number; }
export interface Student { id: string; student_id: string; full_name: string; mobile: string; email?: string; class_level?: string; group_name?: string; institution?: string; address?: string; status: string; batch_id?: string; admission_id?: string; admission_year?: number; registration_no?: string; academic_year_id?: string; demo_password?: string; father_name?: string; mother_name?: string; date_of_birth?: string; gender?: string; guardian_name?: string; guardian_mobile?: string; guardian_relation?: string; }
export interface AcademicYear { id: string; name: string; start_date?: string; end_date?: string; is_current: boolean; }
export interface StudentEnrollment { id: string; student_id: string; batch_id: string; course_id: string; academic_year_id?: string; enrolled_at?: string; status: string; }
export interface Teacher { id: string; full_name: string; subject: string; bio?: string; phone?: string; email?: string; address?: string; qualification?: string; specialization?: string; joining_date?: string; employment_status?: "active" | "on_leave" | "resigned"; assigned_course_ids?: string[]; assigned_batch_ids?: string[]; photo_url?: string; }
export interface TeacherClassRecord { id: string; teacher_id: string; batch_id?: string; course_id?: string; subject: string; class_date: string; duration_min: number; rate_per_class: number; amount: number; note?: string; }
export interface TeacherPayment { id: string; teacher_id: string; amount: number; paid_at: string; method: "cash" | "bKash" | "Nagad" | "bank"; note?: string; receipt_no?: string; }
export interface CourseCustomField { id: string; course_id: string; field_name: string; field_type: "text" | "number" | "date" | "boolean" | "textarea"; field_value: string; sort_order?: number; }
export interface ClassRoutine { id: string; course_id?: string; batch_id: string; teacher_id?: string; subject: string; day_of_week: string; start_time: string; end_time?: string; room?: string; class_type: "online" | "offline"; status: "draft" | "published" | "cancelled"; }
export interface Admission { id: string; application_no: string; student_name: string; father_name?: string; mother_name?: string; mobile: string; email?: string; date_of_birth?: string; gender?: string; class_level?: string; course_id?: string; course_mode?: string; status: "pending" | "approved" | "rejected"; created_at: string; address?: string; guardian_name?: string; guardian_mobile?: string; guardian_relation?: string; }
export interface RoutineItem { day: string; time: string; subject: string; batch: string; teacher: string; }
export interface AttendanceRec { id: string; batch_id: string; date: string; student_id: string; status: "present" | "absent" | "late"; }
export interface Exam { id: string; title: string; subject: string; batch_id: string; date: string; total_marks: number; course_id?: string; mode?: "offline" | "online"; }
export interface ExamResult { id: string; exam_id: string; student_id: string; marks: number; }
export interface FeeStructure { id: string; course_id: string; amount: number; label: string; }
export interface Payment { id: string; student_id: string; amount: number; method: "cash" | "bKash" | "Nagad" | "bank"; date: string; receipt_no: string; note?: string; transaction_id?: string; installment_no?: number; total_installments?: number; status?: "paid" | "partial" | "unpaid" | "overdue"; }
export interface FeeReminder { id: string; student_id: string; channel: "whatsapp" | "sms"; message: string; due_amount: number; sent_at: string; sent_by?: string; }
export interface Expense { id: string; title: string; category: string; amount: number; date: string; method: string; note?: string; receipt_no?: string; voucher_url?: string; paid_to?: string; teacher_id?: string; created_by?: string; created_by_name?: string; }
export interface Material { id: string; title: string; subject: string; type: string; url?: string; created_at: string; }
export interface Notice { id: string; title: string; body: string; date: string; pinned?: boolean; attachment_url?: string; attachment_name?: string; }
export interface QuizQ { q: string; options: string[]; answer: number; marks: number; image_url?: string; }
export interface Quiz { id: string; title: string; subject: string; batch_id: string; date: string; time_limit_min: number; questions: QuizQ[]; description?: string; category?: string; start_at?: string; end_at?: string; attempt_limit?: number; negative_mark?: number; pass_mark?: number; is_active?: boolean; }
export interface QuestionBankItem { id: string; subject: string; category: string; question_text: string; options: string[]; correct_index: number; marks: number; }
export interface QuizAttempt { id: string; quiz_id: string; student_id: string; student_name: string; batch_id: string; date: string; score: number; total: number; correct: number; total_q: number; }

export interface DB {
  courses: Course[]; batches: Batch[]; students: Student[]; teachers: Teacher[];
  admissions: Admission[]; routines: RoutineItem[]; attendance: AttendanceRec[];
  exams: Exam[]; examResults: ExamResult[]; fees: FeeStructure[]; payments: Payment[]; expenses: Expense[];
  feeReminders: FeeReminder[];
  materials: Material[]; notices: Notice[]; quizzes: Quiz[]; attempts: QuizAttempt[];
  questionBank: QuestionBankItem[];
  academicYears: AcademicYear[]; enrollments: StudentEnrollment[];
  teacherClassRecords: TeacherClassRecord[]; teacherPayments: TeacherPayment[];
  classRoutines: ClassRoutine[]; courseCustomFields: CourseCustomField[];
  settings: { hero_bn: string; hero_en: string; phone: string; email: string; address: string; show_notices?: boolean };
}

export const seedDB = (): DB => ({
  courses: [
    { id: "c1", slug: "ssc-science", title_bn: "এসএসসি সায়েন্স ফুল কোর্স", title_en: "SSC Science Full Course", category: "SSC", description: "এসএসসি বিজ্ঞান বিভাগের সম্পূর্ণ প্রস্তুতি — নিয়মিত ক্লাস, মডেল টেস্ট ও লেকচার শীট।", fee: 8000, discounted_fee: 6000, total_classes: 90, total_exams: 30, mode: "both", is_published: true, sample: true },
    { id: "c2", slug: "hsc-science", title_bn: "এইচএসসি সায়েন্স ফুল কোর্স", title_en: "HSC Science Full Course", category: "HSC", description: "এইচএসসি বিজ্ঞান বিভাগের পূর্ণাঙ্গ কোর্স — অধ্যায়ভিত্তিক ক্লাস, পরীক্ষা ও ব্যক্তিগত গাইডলাইন।", fee: 12000, discounted_fee: 9000, total_classes: 120, total_exams: 40, mode: "both", is_published: true, sample: true },
    { id: "c3", slug: "medical-admission", title_bn: "মেডিকেল ভর্তি প্রস্তুতি", title_en: "Medical Admission Prep", category: "Admission", description: "মেডিকেল ভর্তি পরীক্ষার বিশেষ প্রস্তুতি — প্রশ্ন বিশ্লেষণ, মডেল টেস্ট ও এক্সপার্ট গাইডলাইন।", fee: 10000, discounted_fee: 7500, total_classes: 100, total_exams: 50, mode: "online", is_published: true, sample: true },
  ],
  batches: [
    { id: "b1", course_id: "c1", code: "SSC-26-A", name: "এসএসসি ব্যাচ এ", start_date: "2026-01-05", status: "running", capacity: 40 },
    { id: "b2", course_id: "c2", code: "HSC-26-A", name: "এইচএসসি ব্যাচ এ", start_date: "2026-01-05", status: "running", capacity: 40 },
    { id: "b3", course_id: "c3", code: "MED-26-A", name: "মেডিকেল ব্যাচ এ", start_date: "2026-02-01", status: "upcoming", capacity: 35 },
  ],
  students: [
    { id: "s1", student_id: "STU-2026-00001", full_name: "আরিফ হোসেন", mobile: "01711111111", demo_password: "123456", email: "arif@example.com", class_level: "SSC", group_name: "Science", institution: "রাজশাহী স্কুল", status: "active", batch_id: "b1", admission_id: "a3", admission_year: 2026, registration_no: "REG-2026-001", academic_year_id: "y2026" },
    { id: "s2", student_id: "STU-2026-00002", full_name: "তানিয়া আক্তার", mobile: "01722222222", demo_password: "123456", class_level: "SSC", group_name: "Science", institution: "রাজশাহী স্কুল", status: "active", batch_id: "b1", admission_year: 2026, registration_no: "REG-2026-002", academic_year_id: "y2026" },
    { id: "s3", student_id: "STU-2026-00003", full_name: "সাকিব রহমান", mobile: "01733333333", demo_password: "123456", class_level: "HSC", group_name: "Science", institution: "রাজশাহী কলেজ", status: "active", batch_id: "b2", admission_year: 2026, registration_no: "REG-2026-003", academic_year_id: "y2026" },
    { id: "s4", student_id: "STU-2026-00004", full_name: "নুসরাত জাহান", mobile: "01744444444", demo_password: "123456", class_level: "HSC", group_name: "Science", institution: "রাজশাহী কলেজ", status: "active", batch_id: "b2", admission_year: 2026, registration_no: "REG-2026-004", academic_year_id: "y2026" },
    { id: "s5", student_id: "STU-2026-00005", full_name: "রিফাত হাসান", mobile: "01755555555", demo_password: "123456", class_level: "Admission", group_name: "Medical", institution: "রাজশাহী কলেজ", status: "active", batch_id: "b3", admission_year: 2026, registration_no: "REG-2026-005", academic_year_id: "y2026" },
  ],
  academicYears: [
    { id: "y2025", name: "2025", start_date: "2025-01-01", end_date: "2025-12-31", is_current: false },
    { id: "y2026", name: "2026", start_date: "2026-01-01", end_date: "2026-12-31", is_current: true },
  ],
  enrollments: [
    { id: "en1", student_id: "s1", batch_id: "b1", course_id: "c1", academic_year_id: "y2026", enrolled_at: "2026-01-05", status: "active" },
    { id: "en2", student_id: "s2", batch_id: "b1", course_id: "c1", academic_year_id: "y2026", enrolled_at: "2026-01-05", status: "active" },
    { id: "en3", student_id: "s3", batch_id: "b2", course_id: "c2", academic_year_id: "y2026", enrolled_at: "2026-01-05", status: "active" },
    { id: "en4", student_id: "s4", batch_id: "b2", course_id: "c2", academic_year_id: "y2026", enrolled_at: "2026-01-05", status: "active" },
    { id: "en5", student_id: "s5", batch_id: "b3", course_id: "c3", academic_year_id: "y2026", enrolled_at: "2026-02-01", status: "active" },
  ],
  teachers: [],
  admissions: [
    { id: "a1", application_no: "APP-2026-00001", student_name: "মেহেদি হাসান", father_name: "আবদুল করিম", mobile: "01766666666", class_level: "SSC", course_id: "c1", course_mode: "offline", status: "pending", created_at: "2026-12-08" },
    { id: "a2", application_no: "APP-2026-00002", student_name: "সুমাইয়া খাতুন", father_name: "মো. আলম", mobile: "01777777777", class_level: "HSC", course_id: "c2", course_mode: "online", status: "pending", created_at: "2026-12-09" },
    { id: "a3", application_no: "APP-2026-00003", student_name: "আরিফ হোসেন", mobile: "01711111111", class_level: "SSC", course_id: "c1", course_mode: "offline", status: "approved", created_at: "2026-12-01" },
  ],
  routines: [
    { day: "শনিবার", time: "সকাল ৯:০০", subject: "পদার্থবিজ্ঞান", batch: "SSC-26-A", teacher: "—" },
    { day: "শনিবার", time: "সকাল ১১:০০", subject: "রসায়ন", batch: "SSC-26-A", teacher: "—" },
    { day: "রবিবার", time: "সকাল ৯:০০", subject: "গণিত", batch: "HSC-26-A", teacher: "—" },
    { day: "রবিবার", time: "দুপুর ২:০০", subject: "জীববিজ্ঞান", batch: "MED-26-A", teacher: "—" },
    { day: "মঙ্গলবার", time: "সকাল ৯:০০", subject: "পদার্থবিজ্ঞান", batch: "HSC-26-A", teacher: "—" },
    { day: "বৃহস্পতিবার", time: "সকাল ১১:০০", subject: "রসায়ন", batch: "HSC-26-A", teacher: "—" },
  ],
  teacherClassRecords: [],
  teacherPayments: [],
  courseCustomFields: [],
  // Seeded from the 6 demo RoutineItems above (same subjects/batches/times).
  classRoutines: [
    { id: "cr1", batch_id: "b1", subject: "পদার্থবিজ্ঞান", day_of_week: "Saturday", start_time: "09:00", end_time: "10:00", class_type: "offline", status: "published" },
    { id: "cr2", batch_id: "b1", subject: "রসায়ন", day_of_week: "Saturday", start_time: "11:00", end_time: "12:00", class_type: "offline", status: "published" },
    { id: "cr3", batch_id: "b2", subject: "গণিত", day_of_week: "Sunday", start_time: "09:00", end_time: "10:00", class_type: "offline", status: "published" },
    { id: "cr4", batch_id: "b3", subject: "জীববিজ্ঞান", day_of_week: "Sunday", start_time: "14:00", end_time: "15:00", class_type: "offline", status: "published" },
    { id: "cr5", batch_id: "b2", subject: "পদার্থবিজ্ঞান", day_of_week: "Tuesday", start_time: "09:00", end_time: "10:00", class_type: "offline", status: "published" },
    { id: "cr6", batch_id: "b2", subject: "রসায়ন", day_of_week: "Thursday", start_time: "11:00", end_time: "12:00", class_type: "offline", status: "published" },
  ],
  attendance: [
    { id: "at1", batch_id: "b1", date: "2026-12-08", student_id: "s1", status: "present" },
    { id: "at2", batch_id: "b1", date: "2026-12-08", student_id: "s2", status: "present" },
    { id: "at3", batch_id: "b2", date: "2026-12-08", student_id: "s3", status: "late" },
    { id: "at4", batch_id: "b2", date: "2026-12-08", student_id: "s4", status: "absent" },
  ],
  exams: [
    { id: "e1", title: "সাপ্তাহিক পরীক্ষা — পদার্থবিজ্ঞান", subject: "পদার্থবিজ্ঞান", batch_id: "b1", course_id: "c1", mode: "offline", date: "2026-12-06", total_marks: 50 },
    { id: "e2", title: "মাসিক পরীক্ষা — রসায়ন", subject: "রসায়ন", batch_id: "b2", course_id: "c2", mode: "offline", date: "2026-12-05", total_marks: 100 },
  ],
  examResults: [
    { id: "er1", exam_id: "e1", student_id: "s1", marks: 44 },
    { id: "er2", exam_id: "e1", student_id: "s2", marks: 38 },
    { id: "er3", exam_id: "e2", student_id: "s3", marks: 82 },
    { id: "er4", exam_id: "e2", student_id: "s4", marks: 76 },
  ],
  fees: [
    { id: "f1", course_id: "c1", amount: 6000, label: "এসএসসি ফুল কোর্স ফি" },
    { id: "f2", course_id: "c2", amount: 9000, label: "এইচএসসি ফুল কোর্স ফি" },
    { id: "f3", course_id: "c3", amount: 7500, label: "মেডিকেল প্রস্তুতি ফি" },
  ],
  payments: [
    { id: "p1", student_id: "s1", amount: 3000, method: "bKash", date: "2026-12-02", receipt_no: "RCP-0001", note: "১ম কিস্তি" },    { id: "p2", student_id: "s1", amount: 3000, method: "cash", date: "2026-12-07", receipt_no: "RCP-0002", note: "২য় কিস্তি" },
    { id: "p3", student_id: "s3", amount: 4500, method: "Nagad", date: "2026-12-03", receipt_no: "RCP-0003", note: "১ম কিস্তি" },
  ],
  expenses: [],
  feeReminders: [],
  materials: [
    { id: "m1", title: "পদার্থবিজ্ঞান — অধ্যায় ১ নোট", subject: "পদার্থবিজ্ঞান", type: "PDF নোট", created_at: "2026-12-05" },
    { id: "m2", title: "রসায়ন — গুরুত্বপূর্ণ সূত্র", subject: "রসায়ন", type: "PDF নোট", created_at: "2026-12-06" },
    { id: "m3", title: "গণিত — মডেল প্রশ্ন", subject: "গণিত", type: "প্রশ্নপত্র", created_at: "2026-12-07" },
  ],
  notices: [],
  quizzes: [
    {
      id: "q1", title: "কন্টেস্ট কুইজ — পদার্থবিজ্ঞান", subject: "পদার্থবিজ্ঞান", batch_id: "b1", date: todayISO(), time_limit_min: 10,
      questions: [
        { q: "আলোর বেগ কত?", options: ["৩×১০⁸ মি/সে", "৩×১০⁶ মি/সে", "১৫০০ মি/সে", "৩৪০ মি/সে"], answer: 0, marks: 1 },
        { q: "নিউটনের দ্বিতীয় সূত্র কোনটি?", options: ["F = ma", "E = mc²", "V = IR", "P = VI"], answer: 0, marks: 1 },
        { q: "তাপমাত্রার এসআই একক কী?", options: ["সেলসিয়াস", "ফারেনহাইট", "কেলভিন", "জুল"], answer: 2, marks: 1 },
        { q: "কোনটি ভেক্টর রাশি?", options: ["দ্রুতি", "বেগ", "দূরত্ব", "সময়"], answer: 1, marks: 1 },
        { q: "ওহমের সূত্র কোনটি?", options: ["V = IR", "F = ma", "W = Fs", "Q = mcΔT"], answer: 0, marks: 1 },
      ],
    },
    {
      id: "q2", title: "কন্টেস্ট কুইজ — রসায়ন", subject: "রসায়ন", batch_id: "b2", date: todayISO(), time_limit_min: 10,
      questions: [
        { q: "পানির রাসায়নিক সংকেত কী?", options: ["CO₂", "H₂O", "O₂", "NaCl"], answer: 1, marks: 1 },
        { q: "পর্যায় সারণির প্রথম মৌল কোনটি?", options: ["হিলিয়াম", "অক্সিজেন", "হাইড্রোজেন", "কার্বন"], answer: 2, marks: 1 },
        { q: "NaCl-এর সাধারণ নাম কী?", options: ["চুন", "খাবার লবণ", "সোডা", "ভিনেগার"], answer: 1, marks: 1 },
        { q: "pH ৭ মানে কী?", options: ["অম্লীয়", "ক্ষারীয়", "প্রশম", "শক্তিশালী অম্ল"], answer: 2, marks: 1 },
      ],
    },
  ],
  attempts: [
    { id: "qa1", quiz_id: "q1", student_id: "s1", student_name: "আরিফ হোসেন", batch_id: "b1", date: todayISO(), score: 4, total: 5, correct: 4, total_q: 5 },
    { id: "qa2", quiz_id: "q1", student_id: "s2", student_name: "তানিয়া আক্তার", batch_id: "b1", date: todayISO(), score: 5, total: 5, correct: 5, total_q: 5 },
    { id: "qa3", quiz_id: "q1", student_id: "s3", student_name: "সাকিব রহমান", batch_id: "b2", date: todayISO(), score: 3, total: 5, correct: 3, total_q: 5 },
  ],
  // Question bank starts empty on purpose: no invented sample questions.
  questionBank: [],
  settings: {
    hero_bn: "কনটেস্ট — বিশ্ববিদ্যালয় ভর্তি কোচিং",
    hero_en: "Contest — University Admission Coaching",
    phone: "01717138281", email: "contest.coaching@gmail.com", address: "বিনোদপুর বাজার, রাজশাহী বিশ্ববিদ্যালয়, রাজশাহী — মসজিদের পেছনের বিল্ডিং এ আমাদের শাখা।",
    show_notices: true,
  },
});

const KEY = "ccms_demo_v1";
export function loadDemo(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as DB;
      if (d && d.courses && d.quizzes) {
        // Backfill fields added by later phases so an old cached copy stays valid.
        const fresh = seedDB();
        (Object.keys(fresh) as (keyof DB)[]).forEach((k) => { if ((d as any)[k] === undefined) (d as any)[k] = (fresh as any)[k]; });
        return d;
      }
    }
  } catch { /* ignore */ }
  const d = seedDB(); try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ }
  return d;
}
export function saveDemo(d: DB) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ } }
export function resetDemo() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
