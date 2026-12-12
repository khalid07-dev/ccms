import { useEffect, useMemo, useState } from "react";
import { Navigate, useParams, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { isStaffRole } from "../components/Layout";
import { getDB, loadFromSupabase, generateTempPassword, setStudentPassword, studentChangePassword, findStudentByIdentity, displayStudentId, fetchMyStudentData, fetchMyQuizAttempts, fetchMyAcademicData, deleteStudentFromSupabase, enrollStudentInBatch, logActivity, type DB, type MyStudentData, type MyQuizAttempt, type MyAcademicData } from "../lib/store";
import { studentLedger } from "../lib/finance";
import { supabase, isConfigured } from "../lib/supabase";
import { bdt, bnNum, type Student, type Batch, type Course, type Payment, type AttendanceRec } from "../lib/demo";
import { Card, Badge, Empty, inputCls, btnPrimary } from "../components/ui";

const PAGE_SIZE = 10;
type SortKey = "student_id" | "full_name" | "mobile" | "course" | "batch" | "admission_year" | "status";

function courseOf(db: DB, s: Student) {
  // Batch membership lives in student_enrollments (students.batch_id is a
  // legacy column and is empty for live students) — derive it from
  // enrollments first, falling back to the legacy column. The old code
  // read only s.batch_id, so the batch column showed "—" for everyone
  // (finding F) even though the Batches page (enrollments) was right.
  const en = db.enrollments?.find((e) => e.student_id === s.id && e.status === "active");
  const batch = db.batches.find((b) => b.id === (en?.batch_id || s.batch_id));
  const courseId = batch?.course_id || en?.course_id;
  return { batch, course: db.courses.find((c) => c.id === courseId) };
}

function exportCSV(rows: { student_id: string; full_name: string; mobile: string; course: string; batch: string; admission_year: string; registration_no: string; status: string }[], filename: string) {
  const header = ["Student ID", "Name", "Mobile", "Course", "Batch", "Admission Year", "Registration No", "Status"];
  const esc = (v: string) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const lines = [header.map(esc).join(","), ...rows.map((r) => [r.student_id, r.full_name, r.mobile, r.course, r.batch, r.admission_year, r.registration_no, r.status].map(esc).join(","))];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export default function Students() {
  const { session, roles, loading, student, isStudentSession } = useAuth();
  const { t, lang } = useLang();
  const { id } = useParams();
  const navigate = useNavigate();
  const [db, setDb] = useState<DB>(getDB());
  const [q, setQ] = useState("");
  const [year, setYear] = useState("all");
  const [batchId, setBatchId] = useState("all");
  const [courseId, setCourseId] = useState("all");
  const [status, setStatus] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("full_name");
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [page, setPage] = useState(1);
  // Password reset (staff): shown ONCE, never logged or saved.
  const [pwInfo, setPwInfo] = useState<{ name: string; roll: string; password: string } | null>(null);
  const [pwCopied, setPwCopied] = useState(false);
  const [pwNote, setPwNote] = useState("");
  // Delete student (staff only, from the detail view).
  const [delBusy, setDelBusy] = useState(false);
  const [delArmed, setDelArmed] = useState(false);
  const [delNote, setDelNote] = useState("");
  // Enrol in another batch (staff only, from the profile).
  const [enrollBatchId, setEnrollBatchId] = useState("");
  const [enrollNote, setEnrollNote] = useState("");
  // Password change (student's own profile).
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwBusy, setPwBusy] = useState(false);
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  useEffect(() => { setPage(1); }, [q, year, batchId, courseId, status]);

  async function resetPassword(s: Student) {
    const temp = generateTempPassword();
    const ok = await setStudentPassword(s.id, temp);
    setPwCopied(false); setPwNote("");
    if (ok) setPwInfo({ name: s.full_name, roll: s.registration_no || s.student_id, password: temp });
    else setPwNote(t("পাসওয়ার্ড সেট করা যায়নি — ডাটাবেজে 021 মাইগ্রেশন চালানো হয়েছে কি না দেখুন।", "Could not set the password — check that migration 021 has been run in the database."));
  }

  // Delete a student permanently (staff only). The database cascades it:
  // enrolments, fees/payments, attendance and exam results go with the
  // student; quiz attempts stay but lose the name. Cannot be undone.
  // Two-step in-app confirm: the native window.confirm() dialog is
  // suppressed in some browsers/automation, so the first click arms the
  // button and only the second click deletes.
  async function removeStudent(s: Student) {
    setDelArmed(false);
    setDelBusy(true); setDelNote("");
    if (isConfigured) {
      const ok = await deleteStudentFromSupabase(s.id);
      setDelBusy(false);
      if (!ok) {
        setDelNote(t("শিক্ষার্থী মুছা যায়নি — আবার চেষ্টা করুন।", "Could not delete the student — please try again."));
        return;
      }
      void logActivity("delete", "student", s.id, { name: s.full_name });
    } else {
      // Demo mode (no Supabase): remove the student and their rows locally.
      setDelBusy(false);
      setDb((d) => ({
        ...d,
        students: d.students.filter((x) => x.id !== s.id),
        enrollments: (d.enrollments || []).filter((x) => x.student_id !== s.id),
        attendance: d.attendance.filter((x) => x.student_id !== s.id),
        examResults: d.examResults.filter((x) => x.student_id !== s.id),
        payments: d.payments.filter((x) => x.student_id !== s.id),
        attempts: d.attempts.filter((x) => x.student_id !== s.id),
      }));
    }
    navigate("/students", { replace: true });
    loadFromSupabase().then((d) => d && setDb({ ...d }));
  }

  async function changeMyPassword(studentId: string) {
    setPwMsg(null);
    if (newPw !== confirmPw) return setPwMsg({ ok: false, text: t("নতুন পাসওয়ার্ড দুইবার একই হয়নি।", "The new passwords do not match.") });
    if (newPw.length < 6) return setPwMsg({ ok: false, text: t("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।", "The new password must be at least 6 characters.") });
    setPwBusy(true);
    const r = await studentChangePassword(studentId, oldPw, newPw);
    setPwBusy(false);
    if (r.ok) {
      setPwMsg({ ok: true, text: t("পাসওয়ার্ড বদলে গেছে।", "Password changed.") });
      setOldPw(""); setNewPw(""); setConfirmPw("");
    } else {
      setPwMsg({ ok: false, text: r.error || t("পাসওয়ার্ড বদলানো যায়নি।", "Could not change the password.") });
    }
  }

  // ---- Student self-scoping (RBAC) -----------------------------------------
  // A student-only user (roll-number login, or the legacy student role with
  // no staff role) may see ONLY their own profile — never the full list.
  // A roll-number session identifies the student directly; otherwise match
  // by login email, then via the admission application.
  const studentOnly = isStudentSession || (roles.includes("student") && !isStaffRole(roles));
  const ownStudent = useMemo(() => {
    if (!studentOnly) return undefined;
    return findStudentByIdentity(db, session, student);
  }, [studentOnly, db, session, student]);

  // Roll-number student's own data from migration 026 (server-side: anon
  // cannot read enrolments / fee_structures / payments / quiz_attempts).
  // While loading, or when the RPC fails, the profile must NOT show ৳০ /
  // "কোর্স নির্ধারিত হয়নি" from the empty local DB — it shows a loading /
  // error state with a retry button instead.
  const [myData, setMyData] = useState<MyStudentData | null>(null);
  const [myDataState, setMyDataState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [myAttempts, setMyAttempts] = useState<MyQuizAttempt[] | null>(null);
  // Roll-number student's own exam results / attendance / routines from
  // migration 026 §3 (get_my_academic_data). Same rule as myData: while
  // loading or failed, the profile must show a loading/error state with a
  // retry button — never an empty "no records" from the local DB.
  const [myAcademic, setMyAcademic] = useState<MyAcademicData | null>(null);
  const [myAcademicState, setMyAcademicState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [selfRetry, setSelfRetry] = useState(0);
  useEffect(() => {
    if (!studentOnly || !student || !isConfigured || !supabase) { setMyDataState("idle"); setMyAcademicState("idle"); return; }
    let cancelled = false;
    setMyDataState("loading");
    setMyAcademicState("loading");
    (async () => {
      const [d, a, ac] = await Promise.all([fetchMyStudentData(student.id), fetchMyQuizAttempts(student.id), fetchMyAcademicData(student.id)]);
      if (cancelled) return;
      if (d) { setMyData(d); setMyDataState("ready"); } else { setMyData(null); setMyDataState("error"); }
      setMyAttempts(a);
      if (ac) { setMyAcademic(ac); setMyAcademicState("ready"); } else { setMyAcademic(null); setMyAcademicState("error"); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentOnly, student?.id, selfRetry]);

  const years = useMemo(() => {
    const set = new Set<string>();
    (db.academicYears || []).forEach((y) => set.add(y.name));
    db.students.forEach((s) => { if (s.admission_year) set.add(String(s.admission_year)); });
    return [...set].sort((a, b) => Number(b) - Number(a));
  }, [db]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = db.students
      .filter((s) => {
        if (needle && ![s.full_name, s.student_id, s.registration_no || "", s.mobile].some((v) => v.toLowerCase().includes(needle))) return false;
        if (year !== "all") {
          const ay = (db.academicYears || []).find((y) => y.name === year);
          const ok = s.admission_year === Number(year) || (ay && s.academic_year_id === ay.id);
          if (!ok) return false;
        }
        if (batchId !== "all" && s.batch_id !== batchId && !(db.enrollments || []).some((e) => e.student_id === s.id && e.batch_id === batchId)) return false;
        if (courseId !== "all") {
          const { course } = courseOf(db, s);
          if (course?.id !== courseId) return false;
        }
        if (status !== "all" && s.status !== status) return false;
        return true;
      })
      .map((s) => ({ s, ...courseOf(db, s) }));
    const val = (r: { s: Student; batch?: { name: string }; course?: { title_bn: string; title_en: string } }, k: SortKey): string | number => {
      switch (k) {
        case "student_id": return displayStudentId(r.s);
        case "full_name": return r.s.full_name;
        case "mobile": return r.s.mobile;
        case "course": return lang === "bn" ? r.course?.title_bn || "" : r.course?.title_en || "";
        case "batch": return r.batch?.name || "";
        case "admission_year": return r.s.admission_year ?? 0;
        case "status": return r.s.status;
      }
    };
    rows.sort((a, b) => {
      const va = val(a, sortKey); const vb = val(b, sortKey);
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), lang === "bn" ? "bn" : "en");
      return cmp * sortDir;
    });
    return rows;
  }, [db, q, year, batchId, courseId, status, sortKey, sortDir, lang]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const curPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);

  function toggleSort(k: SortKey) {
    if (sortKey === k) setSortDir((d) => (d === 1 ? -1 : 1));
    else { setSortKey(k); setSortDir(1); }
  }
  function doExport() {
    exportCSV(filtered.map(({ s, batch, course }) => ({
      student_id: s.student_id, full_name: s.full_name, mobile: s.mobile,
      course: lang === "bn" ? course?.title_bn || "" : course?.title_en || "",
      batch: batch?.name || "", admission_year: s.admission_year ? String(s.admission_year) : "",
      registration_no: s.registration_no || "", status: s.status,
    })), "students.csv");
  }

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;

  // Student-only: no list at all. Show only their own profile, or a notice
  // when no student record is linked to their account yet.
  if (studentOnly && !ownStudent) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold text-navy">{t("আমার প্রোফাইল", "My profile")}</h1>
        <Card>
          <p className="text-sm text-slate-600">{t("apnar student profile ekhono link kora hoyni — admin er sathe jogajog korun", "Your student profile is not linked yet — please contact an admin.")}</p>
        </Card>
      </div>
    );
  }

  // ---- Profile detail -------------------------------------------------------
  // Student-only users always see their own record, even if the URL names
  // another student id. Staff see the id from the URL.
  if (id || studentOnly) {
    const s = studentOnly ? ownStudent : db.students.find((x) => x.id === id);
    if (!s) return <p>{t("শিক্ষার্থী পাওয়া যায়নি।", "Student not found.")}</p>;
    // Roll-number student: course/batch/fees/payments/quiz attempts come
    // from the 026 RPC (anon cannot read those tables); staff keep the
    // local path. While the RPC is loading or has failed, the cards below
    // show a loading/error state — never ৳০ / "কোর্স নির্ধারিত হয়নি"
    // from the empty local DB.
    const selfReady = studentOnly && myDataState === "ready" && !!myData;
    const selfState: "local" | "loading" | "ready" | "error" = !studentOnly || !isConfigured ? "local" : myDataState === "idle" ? "loading" : myDataState;
    // Roll-number student: exam results / attendance / routines come from
    // the 026 §3 RPC (anon cannot read those tables); staff and
    // legacy-auth students keep the local path.
    const academicReady = studentOnly && myAcademicState === "ready" && !!myAcademic;
    const academicState: "local" | "loading" | "ready" | "error" = !studentOnly || !isConfigured ? "local" : myAcademicState === "idle" ? "loading" : myAcademicState;
    const rpcPrimary = selfReady ? myData!.enrollments[0] : undefined;
    const { batch, course }: { batch?: Batch; course?: Course } = selfReady
      ? {
          batch: db.batches.find((b) => b.id === rpcPrimary?.batch_id)
            ?? (rpcPrimary ? { id: rpcPrimary.batch_id, course_id: rpcPrimary.course_id, code: rpcPrimary.batch_code, name: rpcPrimary.batch_name, status: "active", capacity: 0 } : undefined),
          course: db.courses.find((c) => c.id === rpcPrimary?.course_id)
            ?? (rpcPrimary ? { id: rpcPrimary.course_id, slug: "", title_bn: rpcPrimary.course_title_bn, title_en: rpcPrimary.course_title_en, category: "", fee: rpcPrimary.course_fee, total_classes: 0, total_exams: 0, mode: "both", is_published: true } : undefined),
        }
      : courseOf(db, s);
    const admission = db.admissions.find((a) => a.id === s.admission_id) || db.admissions.find((a) => a.mobile === s.mobile);
    const myPayments: Payment[] = selfReady
      ? myData!.payments.map((p) => ({ id: `pay-${p.receipt_no}`, student_id: s.id, amount: p.amount, method: p.method as Payment["method"], date: p.paid_at.slice(0, 10), receipt_no: p.receipt_no, status: p.status as Payment["status"] }))
      : db.payments.filter((p) => p.student_id === s.id);
    const paid = myPayments.reduce((a, p) => a + p.amount, 0);
    // Total fee = course fee + admission fee (studentLedger, the same
    // figure the Fees page, print pages and reminders use). The old code
    // here summed only the fee structures, so it understated the total
    // by the admission fee (e.g. ৳১,০০০ instead of ৳৬,০০০) and showed
    // the due as ৳০ after the first payment.
    const feeDue = selfReady
      ? myData!.total_fee
      : (studentLedger(db, s.id)?.totalFee ?? (course ? (course.discounted_fee ?? course.fee) : 0));
    const att: AttendanceRec[] = academicReady
      ? myAcademic!.attendance.map((a) => ({ id: a.id, batch_id: a.batch_id, date: a.att_date, student_id: s.id, status: a.status }))
      : db.attendance.filter((a) => a.student_id === s.id);
    const present = att.filter((a) => a.status !== "absent").length;
    const attPct = att.length ? Math.round((present / att.length) * 100) : 0;
    // Unified display rows for exam results: RPC rows carry the exam
    // title / total / course name themselves (anon cannot read exams);
    // the local path resolves them from db.exams as before.
    const resultRows: { key: string; label: string; courseName: string }[] = academicReady
      ? myAcademic!.exam_results.map((x) => ({
          key: x.result_id,
          label: `${x.exam_title} — ${x.marks}/${x.total_marks}`,
          courseName: (lang === "bn" ? x.course_title_bn : x.course_title_en) || t("কোর্স নির্ধারিত হয়নি", "No course assigned"),
        }))
      : (() => {
          const courseOf = (examId: string) => {
            const e = db.exams.find((x) => x.id === examId);
            if (!e) return t("কোর্স নির্ধারিত হয়নি", "No course assigned");
            if (e.course_id) { const c = db.courses.find((x) => x.id === e.course_id); if (c) return lang === "bn" ? c.title_bn : c.title_en; }
            const b = db.batches.find((x) => x.id === e.batch_id);
            const c = b ? db.courses.find((x) => x.id === b.course_id) : undefined;
            return c ? (lang === "bn" ? c.title_bn : c.title_en) : t("কোর্স নির্ধারিত হয়নি", "No course assigned");
          };
          return db.examResults.filter((r) => r.student_id === s.id).map((r) => {
            const e = db.exams.find((x) => x.id === r.exam_id);
            return { key: r.id, label: `${e?.title || ""} — ${r.marks}/${e?.total_marks ?? ""}`, courseName: courseOf(r.exam_id) };
          });
        })();
    const attempts = selfReady && myAttempts
      ? myAttempts.map((a) => ({ id: `qa-${a.quiz_id}-${a.submitted_at}`, quiz_id: a.quiz_id, student_id: s.id, student_name: s.full_name, batch_id: "", date: a.submitted_at.slice(0, 10), score: a.score, total: a.total_marks, correct: a.correct_count, total_q: a.total_questions }))
      : db.attempts.filter((a) => a.student_id === s.id);
    // Staff: enrol this student in another batch (the batch panel in Courses
    // offers the same from the batch side).
    async function enrollInBatch() {
      if (!enrollBatchId || !s) return;
      const b = db.batches.find((x) => x.id === enrollBatchId);
      if (!b) return;
      const year = db.academicYears.find((y) => y.is_current)?.id;
      const err = await enrollStudentInBatch(s.id, b.id, b.course_id, year);
      if (err) { setEnrollNote(t("ব্যাচে ভর্তি করা যায়নি — ", "Could not enrol — ") + err); return; }
      setDb({ ...getDB() });
      setEnrollNote(t("ভর্তি হয়েছে ✓ ", "Enrolled ✓ ") + `${b.name} (${b.code})`);
      setEnrollBatchId("");
    }
    const yearName = (db.academicYears || []).find((y) => y.id === s.academic_year_id)?.name;
    return (
      <div className="space-y-5">
        {studentOnly ? null : <Link to="/students" className="text-royal text-sm">← {t("সব শিক্ষার্থী", "All students")}</Link>}
        <Card>
          <h1 className="text-2xl font-bold text-navy">{s.full_name}</h1>
          <p className="text-slate-500 mt-1">{s.student_id}{s.registration_no ? ` · ${s.registration_no}` : ""} · {s.mobile} · {s.email || ""}</p>
          <p className="text-sm mt-2">{s.institution} · {s.class_level} · {s.group_name}</p>
          {s.father_name || s.mother_name ? <p className="text-sm mt-1">{t("বাবা:", "Father:")} {s.father_name || "—"} · {t("মা:", "Mother:")} {s.mother_name || "—"}</p> : null}
          {s.date_of_birth || s.gender ? <p className="text-sm mt-1">{s.date_of_birth ? `${t("জন্মতারিখ:", "Date of birth:")} ${s.date_of_birth}` : ""}{s.date_of_birth && s.gender ? " · " : ""}{s.gender ? `${t("লিঙ্গ:", "Gender:")} ${s.gender === "male" ? t("ছেলে", "Male") : s.gender === "female" ? t("মেয়ে", "Female") : s.gender}` : ""}</p> : null}
          {s.address ? <p className="text-sm mt-1">{t("ঠিকানা:", "Address:")} {s.address}</p> : null}
          <div className="mt-3 flex gap-2 flex-wrap">
            <Badge tone={s.status === "active" ? "green" : "slate"}>{s.status}</Badge>
            {s.admission_year ? <Badge tone="blue">{t("ভর্তি বছর", "Admission year")}: {bnNum(s.admission_year, lang)}</Badge> : null}
            {yearName ? <Badge tone="blue">{t("শিক্ষাবর্ষ", "Academic year")}: {yearName}</Badge> : null}
          </div>
          {!studentOnly && (
            <div className="mt-4 flex gap-2 flex-wrap">
              <a href={`/print/admission/${s.id}`} target="_blank" rel="noreferrer" className="bg-navy text-white px-4 py-2 rounded-lg text-sm font-semibold">🖨 {t("ভর্তি ফরম প্রিন্ট", "Print admission form")}</a>
            </div>
          )}
        </Card>
        <div className="grid md:grid-cols-2 gap-4">
          <Card>
            <h3 className="font-bold">{t("ভর্তি তথ্য", "Admission info")}</h3>
            {admission ? (
              <div className="mt-2 text-sm space-y-1">
                <p>{t("আবেদন নং:", "Application no:")} <b>{admission.application_no}</b></p>
                <p>{t("অবস্থা:", "Status:")} <b>{admission.status}</b></p>
                <p>{t("আবেদনের তারিখ:", "Applied on:")} {admission.created_at}</p>
                {admission.course_mode ? <p>{t("মাধ্যম:", "Mode:")} {admission.course_mode}</p> : null}
              </div>
            ) : <p className="text-sm text-slate-500 mt-2">{t("কোনো ভর্তি আবেদন পাওয়া যায়নি।", "No admission application found.")}</p>}
            {s.guardian_name || s.guardian_mobile ? (
              <>
                <h3 className="font-bold mt-5">{t("অভিভাবক", "Guardian")}</h3>
                <p className="text-sm mt-2">{s.guardian_name}{s.guardian_relation ? ` (${s.guardian_relation})` : ""}{s.guardian_mobile ? ` · ${s.guardian_mobile}` : ""}</p>
              </>
            ) : null}
            <h3 className="font-bold mt-5">{t("কোর্স ও ব্যাচ", "Course & batch")}</h3>
            {selfState === "loading" ? (
              <p className="text-sm text-slate-500 mt-2">{t("কোর্সের তথ্য লোড হচ্ছে…", "Loading course info…")}</p>
            ) : selfState === "error" ? (
              <>
                <p className="text-sm text-red-600 mt-2">{t("কোর্স ও ফির তথ্য লোড হয়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।", "Course and fee info could not be loaded. Check your connection and try again.")}</p>
                <button type="button" onClick={() => setSelfRetry((n) => n + 1)} className="mt-2 bg-navy text-white px-4 py-2 rounded-lg text-sm">{t("আবার চেষ্টা করুন", "Try again")}</button>
              </>
            ) : (
              <>
                <p className="text-sm mt-2">{course ? (lang === "bn" ? course.title_bn : course.title_en) : t("কোর্স নির্ধারিত হয়নি", "No course assigned")} · {batch?.name || "—"}{batch?.code ? ` (${batch.code})` : ""}</p>
                {selfReady ? myData!.enrollments.map((e) => (
                  <p key={e.batch_id} className="text-sm text-slate-500">{t("ভর্তি:", "Enrolled:")} {e.enrolled_at.slice(0, 10)} · {e.batch_name} · {e.status}</p>
                )) : (db.enrollments || []).filter((e) => e.student_id === s.id).map((e) => (
                  <p key={e.id} className="text-sm text-slate-500">{t("ভর্তি:", "Enrolled:")} {e.enrolled_at?.slice(0, 10)} · {e.status}</p>
                ))}
              </>
            )}
            {!studentOnly && isStaffRole(roles) && (
              <div className="mt-4 border-t pt-3">
                <p className="text-sm font-medium">{t("অন্য ব্যাচে ভর্তি করুন", "Enrol in another batch")}</p>
                <div className="flex gap-2 mt-2">
                  <select className={inputCls} value={enrollBatchId} onChange={(e) => setEnrollBatchId(e.target.value)}>
                    <option value="">{t("ব্যাচ বেছে নিন", "Choose a batch")}</option>
                    {db.batches.filter((b) => !(db.enrollments || []).some((e) => e.student_id === s.id && e.batch_id === b.id)).map((b) => (
                      <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                    ))}
                  </select>
                  <button type="button" className={btnPrimary} disabled={!enrollBatchId} onClick={() => void enrollInBatch()}>{t("ভর্তি করুন", "Enrol")}</button>
                </div>
                {enrollNote && <p className="text-sm mt-2 text-emerald-700">{enrollNote}</p>}
              </div>
            )}
          </Card>
          <Card>
            <h3 className="font-bold">{t("ফি", "Fees")}</h3>
            {selfState === "loading" ? (
              <p className="mt-2 text-sm text-slate-500">{t("ফির তথ্য লোড হচ্ছে…", "Loading fee info…")}</p>
            ) : selfState === "error" ? (
              <>
                <p className="mt-2 text-sm text-red-600">{t("ফির তথ্য লোড হয়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।", "Fee info could not be loaded. Check your connection and try again.")}</p>
                <button type="button" onClick={() => setSelfRetry((n) => n + 1)} className="mt-2 bg-navy text-white px-4 py-2 rounded-lg text-sm">{t("আবার চেষ্টা করুন", "Try again")}</button>
              </>
            ) : (
              <>
                <p className="mt-2 text-sm">{t("মোট ফি:", "Total fee:")} <b>{bdt(feeDue, lang)}</b> · {t("মোট পরিশোধ:", "Total paid:")} <b>{bdt(paid, lang)}</b> · {t("বাকি:", "Due:")} <b className={feeDue - paid > 0 ? "text-red-600" : "text-emerald-700"}>{bdt(Math.max(0, feeDue - paid), lang)}</b></p>
                {myPayments.length ? myPayments.map((p) => <p key={p.id} className="text-sm text-slate-500">{p.date} — {bdt(p.amount, lang)} ({p.method}) · {p.receipt_no}{!studentOnly && <a href={`/print/receipt/${p.id}`} target="_blank" rel="noreferrer" className="text-royal text-xs ml-1">🖨 {t("রসিদ", "Receipt")}</a>}</p>) : <p className="text-sm text-slate-500 mt-2">{t("কোনো পেমেন্ট নেই।", "No payments yet.")}</p>}
              </>
            )}
          </Card>
          <Card>
            <h3 className="font-bold">{t("উপস্থিতি", "Attendance")}</h3>
            {studentOnly && academicState === "loading" ? (
              <p className="mt-2 text-sm text-slate-500">{t("উপস্থিতি লোড হচ্ছে…", "Loading attendance…")}</p>
            ) : studentOnly && academicState === "error" ? (
              <>
                <p className="mt-2 text-sm text-red-600">{t("উপস্থিতি লোড হয়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।", "Attendance could not be loaded. Check your connection and try again.")}</p>
                <button type="button" onClick={() => setSelfRetry((n) => n + 1)} className="mt-2 bg-navy text-white px-4 py-2 rounded-lg text-sm">{t("আবার চেষ্টা করুন", "Try again")}</button>
              </>
            ) : (
              <>
                <p className="mt-2 text-sm">{att.length ? `${present}/${att.length} ${t("দিন উপস্থিত", "days present")} (${bnNum(attPct, lang)}%)` : t("কোনো রেকর্ড নেই।", "No records.")}</p>
                {att.length ? <div className="mt-2 h-2 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-emerald" style={{ width: `${attPct}%` }} /></div> : null}
                {att.slice(0, 10).map((a) => <p key={a.id} className="text-sm text-slate-500 mt-1">{a.date} — {a.status === "present" ? t("উপস্থিত", "Present") : a.status === "absent" ? t("অনুপস্থিত", "Absent") : t("দেরি", "Late")}</p>)}
              </>
            )}
          </Card>
          <Card>
            <h3 className="font-bold">{t("পরীক্ষার ফল", "Exam results")}</h3>
            {studentOnly && academicState === "loading" ? (
              <p className="text-sm text-slate-500 mt-2">{t("ফলাফল লোড হচ্ছে…", "Loading results…")}</p>
            ) : studentOnly && academicState === "error" ? (
              <>
                <p className="text-sm text-red-600 mt-2">{t("ফলাফল লোড হয়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।", "Results could not be loaded. Check your connection and try again.")}</p>
                <button type="button" onClick={() => setSelfRetry((n) => n + 1)} className="mt-2 bg-navy text-white px-4 py-2 rounded-lg text-sm">{t("আবার চেষ্টা করুন", "Try again")}</button>
              </>
            ) : resultRows.length ? (() => {
              const groups = new Map<string, { key: string; label: string }[]>();
              resultRows.forEach((row) => {
                const list = groups.get(row.courseName) || [];
                list.push({ key: row.key, label: row.label });
                groups.set(row.courseName, list);
              });
              return [...groups.entries()].map(([name, rows]) => (
                <div key={name} className="mt-3 first:mt-2">
                  <p className="text-xs font-bold text-royal uppercase tracking-wide">{name}</p>
                  {rows.map((row) => <p key={row.key} className="text-sm mt-1"><b>{row.label}</b></p>)}
                </div>
              ));
            })() : <p className="text-sm text-slate-500 mt-2">{t("কোনো ফল নেই।", "No results.")}</p>}
            <h3 className="font-bold mt-5">{t("কুইজ প্রচেষ্টা", "Quiz attempts")}</h3>
            {attempts.length ? attempts.map((a) => { const qz = db.quizzes.find((x) => x.id === a.quiz_id); return <p key={a.id} className="text-sm mt-1">{qz?.title || a.quiz_id} — <b>{bnNum(a.score, lang)}/{bnNum(a.total, lang)}</b> · {a.date}</p>; }) : <p className="text-sm text-slate-500 mt-2">{t("কোনো কুইজ প্রচেষ্টা নেই।", "No quiz attempts.")}</p>}
          </Card>
          {!studentOnly && (
            <Card>
              <h3 className="font-bold">{t("লগইন পাসওয়ার্ড", "Login password")}</h3>
              <p className="text-sm text-slate-500 mt-2">{t("শিক্ষার্থী রোল নম্বর দিয়ে লগইন করে। পাসওয়ার্ড ভুলে গেলে এখান থেকে নতুন অস্থায়ী পাসওয়ার্ড দিন।", "The student logs in with their roll number. If they forgot the password, set a new temporary one here.")}</p>
              <p className="text-sm mt-2">{t("রোল নম্বর:", "Roll number:")} <b>{s.registration_no || s.student_id}</b></p>
              <button onClick={() => resetPassword(s)} className="mt-3 bg-navy text-white px-4 py-2 rounded-lg text-sm font-semibold">{t("পাসওয়ার্ড সেট / রিসেট করুন", "Set / reset password")}</button>
              {pwNote && <p className="text-sm text-amber-700 mt-2">{pwNote}</p>}
              {pwInfo && (
                <div className="mt-3 bg-sky-50 border border-sky-300 rounded-xl px-3 py-2">
                  <p className="text-sm font-bold text-navy">{t("নতুন লগইন তথ্য — একবারই দেখানো হচ্ছে", "New login details — shown only once")}</p>
                  <p className="text-sm mt-1">{t("নাম:", "Name:")} <b>{pwInfo.name}</b></p>
                  <p className="text-sm">{t("রোল নম্বর:", "Roll number:")} <b>{pwInfo.roll}</b></p>
                  <p className="text-sm">{t("অস্থায়ী পাসওয়ার্ড:", "Temporary password:")} <b className="text-lg tracking-widest">{pwInfo.password}</b></p>
                  <button
                    onClick={() => { navigator.clipboard?.writeText(`${t("রোল নম্বর", "Roll number")}: ${pwInfo.roll}\n${t("পাসওয়ার্ড", "Password")}: ${pwInfo.password}`); setPwCopied(true); }}
                    className="mt-2 bg-navy text-white px-4 py-1.5 rounded-lg text-sm font-semibold"
                  >{pwCopied ? t("কপি হয়েছে ✓", "Copied ✓") : t("কপি করুন", "Copy")}</button>
                  <button onClick={() => setPwInfo(null)} className="mt-2 ml-2 border px-4 py-1.5 rounded-lg text-sm">{t("লুকান", "Hide")}</button>
                </div>
              )}
            </Card>
          )}
          {!studentOnly && (
            <Card>
              <h3 className="font-bold text-red-700">{t("শিক্ষার্থী মুছুন", "Delete student")}</h3>
              <p className="text-sm text-slate-500 mt-2">{t("ডাটাবেজ থেকে এই শিক্ষার্থীকে সম্পূর্ণ মুছে ফেলবে। তার ব্যাচ ভর্তি, ফি ও পেমেন্ট, উপস্থিতি এবং পরীক্ষার ফলও মুছে যাবে। কুইজের উত্তরগুলো থেকে যাবে, তবে নাম ছাড়া। এই কাজ ফেরানো যাবে না।", "Permanently deletes this student from the database. Their batch enrolments, fees and payments, attendance and exam results will also be deleted. Quiz attempts remain, but without a name. This cannot be undone.")}</p>
              <button onClick={() => (delArmed ? removeStudent(s) : setDelArmed(true))} disabled={delBusy} className="mt-3 bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-60">{delBusy ? t("মুছা হচ্ছে…", "Deleting…") : delArmed ? t("নিশ্চিত — মুছে ফেলুন", "Confirm — delete now") : t("শিক্ষার্থী মুছুন", "Delete student")}</button>
              {delArmed && !delBusy && <button onClick={() => setDelArmed(false)} className="mt-3 ml-2 border px-4 py-2 rounded-lg text-sm">{t("বাতিল", "Cancel")}</button>}
              {delNote && <p className="text-sm text-red-600 mt-2">{delNote}</p>}
            </Card>
          )}
          {isStudentSession && (
            <Card>
              <h3 className="font-bold">{t("পাসওয়ার্ড পরিবর্তন", "Change password")}</h3>
              <div className="mt-3 space-y-2">
                <input className={inputCls} type="password" placeholder={t("পুরনো পাসওয়ার্ড", "Old password")} value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
                <input className={inputCls} type="password" placeholder={t("নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)", "New password (at least 6 characters)")} value={newPw} onChange={(e) => setNewPw(e.target.value)} />
                <input className={inputCls} type="password" placeholder={t("নতুন পাসওয়ার্ড আবার লিখুন", "Confirm new password")} value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} />
                {pwMsg && <p className={"text-sm " + (pwMsg.ok ? "text-emerald-700" : "text-red-600")}>{pwMsg.text}</p>}
                <button onClick={() => changeMyPassword(s.id)} disabled={pwBusy} className="bg-navy text-white px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-60">{pwBusy ? t("হচ্ছে…", "Working…") : t("পাসওয়ার্ড বদলান", "Change password")}</button>
              </div>
            </Card>
          )}
        </div>
      </div>
    );
  }

  // ---- List -----------------------------------------------------------------
  const cols: { key: SortKey; label: string }[] = [
    { key: "student_id", label: t("শিক্ষার্থী আইডি", "Student ID") },
    { key: "full_name", label: t("নাম", "Name") },
    { key: "mobile", label: t("মোবাইল", "Mobile") },
    { key: "course", label: t("কোর্স", "Course") },
    { key: "batch", label: t("ব্যাচ", "Batch") },
    { key: "admission_year", label: t("ভর্তি বছর", "Admission Year") },
    { key: "status", label: t("অবস্থা", "Status") },
  ];
  const selCls = inputCls + " w-full sm:w-auto";
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy">{t("শিক্ষার্থী", "Students")}</h1>
        <button onClick={doExport} className="bg-emerald text-white px-4 py-2 rounded-lg text-sm font-semibold hover:opacity-90">↓ {t("CSV এক্সপোর্ট", "Export CSV")}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <input className={inputCls + " flex-1 min-w-[220px]"} placeholder={t("নাম / আইডি / রেজি. নং / মোবাইল দিয়ে খুঁজুন", "Search by name, ID, reg. no. or mobile")} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={selCls} value={year} onChange={(e) => setYear(e.target.value)} aria-label={t("বছর", "Year")}>
          <option value="all">{t("সব বছর", "All years")}</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select className={selCls} value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label={t("ব্যাচ", "Batch")}>
          <option value="all">{t("সব ব্যাচ", "All batches")}</option>
          {db.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select className={selCls} value={courseId} onChange={(e) => setCourseId(e.target.value)} aria-label={t("কোর্স", "Course")}>
          <option value="all">{t("সব কোর্স", "All courses")}</option>
          {db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}
        </select>
        <select className={selCls} value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t("অবস্থা", "Status")}>
          <option value="all">{t("সব অবস্থা", "All statuses")}</option>
          <option value="active">{t("সক্রিয়", "Active")}</option>
          <option value="inactive">{t("নিষ্ক্রিয়", "Inactive")}</option>
          <option value="archived">{t("আর্কাইভ", "Archived")}</option>
        </select>
      </div>
      <p className="text-sm text-slate-500">{bnNum(filtered.length, lang)} {t("জন শিক্ষার্থী পাওয়া গেছে", "students found")}</p>
      <Card className="!p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="bg-slate-50 text-left">
                {cols.map((c) => (
                  <th key={c.key} className="px-4 py-3 font-semibold text-navy whitespace-nowrap">
                    <button onClick={() => toggleSort(c.key)} className="hover:text-royal">{c.label} {sortKey === c.key ? (sortDir === 1 ? "↑" : "↓") : ""}</button>
                  </th>
                ))}
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {pageRows.map(({ s, batch, course }) => (
                <tr key={s.id} className="border-t hover:bg-slate-50">
                  <td className="px-4 py-3 whitespace-nowrap font-medium">{displayStudentId(s)}</td>
                  <td className="px-4 py-3 whitespace-nowrap"><Link to={`/students/${s.id}`} className="font-semibold text-navy hover:text-royal">{s.full_name}</Link>{displayStudentId(s) !== s.student_id ? <span className="block text-xs text-slate-400">{s.student_id}</span> : null}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{s.mobile}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{course ? (lang === "bn" ? course.title_bn : course.title_en) : "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{batch?.name || "—"}{batch?.code ? ` (${batch.code})` : ""}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{s.admission_year ? bnNum(s.admission_year, lang) : "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap"><Badge tone={s.status === "active" ? "green" : "slate"}>{s.status}</Badge></td>
                  <td className="px-4 py-3 whitespace-nowrap"><Link to={`/students/${s.id}`} className="text-royal">{t("বিস্তারিত", "Details")} →</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && <Empty text={t("কোনো শিক্ষার্থী পাওয়া যায়নি।", "No students found.")} />}
        </div>
      </Card>
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center gap-2 justify-center">
          <button disabled={curPage === 1} onClick={() => setPage(curPage - 1)} className="px-3 py-1.5 border rounded-lg text-sm disabled:opacity-40">← {t("আগে", "Prev")}</button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
            <button key={n} onClick={() => setPage(n)} className={`px-3 py-1.5 rounded-lg text-sm border ${n === curPage ? "bg-navy text-white" : ""}`}>{bnNum(n, lang)}</button>
          ))}
          <button disabled={curPage === totalPages} onClick={() => setPage(curPage + 1)} className="px-3 py-1.5 border rounded-lg text-sm disabled:opacity-40">{t("পরে", "Next")} →</button>
        </div>
      )}
    </div>
  );
}
