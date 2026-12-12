import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, approveAdmissionRPC, mutate, uid, generateTempPassword, setStudentPassword, type DB } from "../lib/store";
import { courseFee } from "../lib/finance";
import { bdt } from "../lib/demo";
import { supabase, isConfigured } from "../lib/supabase";
import { Card, Badge, Empty, btnPrimary, btnGhost, inputCls } from "../components/ui";
import { Navigate, Link } from "react-router-dom";
import { isAdminRole } from "../components/Layout";

// Phase D: batch assignment on approval, Supabase-first reject, search +
// course filter. The new student id after approval comes from the RPC's
// student row (queried by admission_id) in Supabase, or from the demo
// fallback in getDB() — approveAdmissionRPC itself returns only boolean.

// Enroll the new student in the chosen batch (Supabase). Returns the real
// error message when the server insert fails, or null on success / when
// Supabase is not configured. Never throws, and never pretends success.
// NOTE: public.students has no batch_id column in Supabase (001/005) — the
// batch link lives in student_enrollments only, so there is no students
// update here (the old one always failed server-side and was swallowed).
async function assignBatchSupabase(studentId: string, admissionId: string, batchId: string, courseId: string, academicYearId?: string): Promise<string | null> {
  if (!isConfigured || !supabase) return null;
  const { error } = await supabase.from("student_enrollments").insert({
    student_id: studentId, batch_id: batchId, course_id: courseId,
    academic_year_id: academicYearId || null, status: "active",
  });
  return error ? error.message : null;
}

export default function Admissions() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [assignBatch, setAssignBatch] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState("");
  const [approvedStudentId, setApprovedStudentId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  // Shown ONCE right after an approval: the new student's roll number +
  // temporary login password. Never written to a file or log — the admin
  // copies it and gives it to the student (who should change it on first login).
  const [loginInfo, setLoginInfo] = useState<{ name: string; roll: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!isAdminRole(roles)) return <Navigate to="/dashboard" replace />;

  const refresh = () => setDb({ ...getDB() });
  const courseName = (id?: string) => {
    const c = db.courses.find((x) => x.id === id);
    return c ? (lang === "bn" ? c.title_bn : c.title_en) : "—";
  };
  const batchesOfCourse = (courseId?: string) =>
    courseId ? db.batches.filter((b) => b.course_id === courseId) : [];
  // Batch a student ended up in: enrollment first, then students.batch_id.
  const studentBatch = (studentId?: string, admissionId?: string) => {
    const sid = studentId
      || db.students.find((s) => admissionId && s.admission_id === admissionId)?.id;
    if (!sid) return undefined;
    const en = db.enrollments.find((e) => e.student_id === sid && e.status === "active");
    const batchId = en?.batch_id || db.students.find((s) => s.id === sid)?.batch_id;
    return batchId ? db.batches.find((b) => b.id === batchId) : undefined;
  };

  const list = db.admissions.filter((a) => {
    if (filter !== "all" && a.status !== filter) return false;
    if (courseFilter !== "all" && a.course_id !== courseFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!`${a.student_name} ${a.mobile} ${a.application_no}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });
  const counts = {
    all: db.admissions.length,
    pending: db.admissions.filter((a) => a.status === "pending").length,
    approved: db.admissions.filter((a) => a.status === "approved").length,
    rejected: db.admissions.filter((a) => a.status === "rejected").length,
  };

  async function approve(a: (typeof db.admissions)[number]) {
    const batches = batchesOfCourse(a.course_id);
    const batchId = assignBatch[a.id] || "";
    if (batches.length > 0 && !batchId) {
      setNote(t("অনুমোদনের আগে একটি ব্যাচ বেছে নিন।", "Choose a batch before approving."));
      return;
    }
    setBusyId(a.id); setNote(""); setConfirm(""); setLoginInfo(null); setCopied(false); setApprovedStudentId(null);
    const ok = await approveAdmissionRPC(a.id);
    if (!ok) {
      setNote(t("অনুমোদন করা যায়নি — আবেদনটি আর অপেক্ষমাণ নেই বা সংযোগে সমস্যা হয়েছে।", "Could not approve — the application is no longer pending or the connection failed."));
      setBusyId(null); refresh(); return;
    }
    // Find the student the RPC (or demo fallback) just created.
    let newStudent = null as null | { id: string; student_id: string; registration_no?: string };
    if (isConfigured && supabase) {
      try {
        const { data } = await supabase.from("students").select("id, student_id, registration_no").eq("admission_id", a.id).single();
        if (data) newStudent = { id: data.id as string, student_id: data.student_id as string, registration_no: (data as any).registration_no as string | undefined };
      } catch { /* fall through to the local copy */ }
    }
    if (!newStudent) {
      const local = getDB().students.find((s) => s.admission_id === a.id);
      if (local) newStudent = { id: local.id, student_id: local.student_id, registration_no: local.registration_no };
    }
    // Student login credentials: the student can only log in AFTER approval,
    // with this roll number + a temporary password set here (migration 021).
    if (newStudent) {
      const tempPw = generateTempPassword();
      const pwOk = await setStudentPassword(newStudent.id, tempPw);
      if (pwOk) {
        setLoginInfo({ name: a.student_name, roll: newStudent.registration_no || newStudent.student_id, password: tempPw });
      } else {
        setNote(t("ভর্তি অনুমোদিত হয়েছে, কিন্তু লগইন পাসওয়ার্ড সেট করা যায়নি — ডাটাবেজে 021 মাইগ্রেশন চালানো হয়েছে কি না দেখুন, অথবা শিক্ষার্থীর প্রোফাইল থেকে পাসওয়ার্ড সেট করুন।", "Approved, but the login password could not be set — check that migration 021 has been run in the database, or set the password from the student's profile."));
      }
    }
    // Reload so the approved status + new student arrive from Supabase.
    await loadFromSupabase();
    let batchErr: string | null = null;
    if (newStudent && batchId) {
      const year = db.academicYears.find((y) => y.is_current)?.id
        || getDB().academicYears.find((y) => y.is_current)?.id;
      batchErr = await assignBatchSupabase(newStudent.id, a.id, batchId, a.course_id || "", year);
      // Demo/local mirror of the same assignment (best-effort, never throws).
      mutate((d) => {
        const s = d.students.find((x) => x.id === newStudent!.id || x.admission_id === a.id);
        if (s) {
          s.batch_id = batchId;
          if (!d.enrollments.some((e) => e.student_id === s.id && e.batch_id === batchId)) {
            d.enrollments.push({
              id: uid(), student_id: s.id, batch_id: batchId,
              course_id: a.course_id || "", academic_year_id: year, status: "active",
              enrolled_at: new Date().toISOString().slice(0, 10),
            });
          }
        }
        const adm = d.admissions.find((x) => x.id === a.id);
        if (adm) adm.status = "approved";
      });
    } else {
      // No batch chosen (course has no batches): still mark approved locally
      // if the Supabase reload did not already bring it in.
      mutate((d) => { const adm = d.admissions.find((x) => x.id === a.id); if (adm) adm.status = "approved"; });
    }
    refresh();
    const batch = batchId ? db.batches.find((b) => b.id === batchId) || getDB().batches.find((b) => b.id === batchId) : undefined;
    if (batchErr) {
      // Approval itself succeeded, but the batch assignment did NOT reach
      // the server — say so plainly instead of announcing the batch.
      setNote(t("ভর্তি অনুমোদিত হয়েছে, কিন্তু ব্যাচে ভর্তি সার্ভারে সংরক্ষণ হয়নি", "Approved, but the batch enrollment was not saved to the server") + ": " + batchErr);
    }
    if (!newStudent) {
      // The approval RPC said yes, but no student row could be found —
      // do not print a confirm with a blank student ID.
      setNote(t("ভর্তি অনুমোদিত হয়েছে, কিন্তু নতুন শিক্ষার্থীর তথ্য পাওয়া যায়নি — পাতাটি রিফ্রেশ করে শিক্ষার্থী তালিকায় দেখুন।", "Approved, but the new student record could not be found — refresh the page and check the student list."));
    } else {
      setApprovedStudentId(newStudent.id);
      setConfirm(
        t(
          `অনুমোদিত হয়েছে ✓ ${a.student_name} — নতুন শিক্ষার্থী আইডি: ${newStudent.student_id}${batch && !batchErr ? ` · ব্যাচ: ${batch.name} (${batch.code})` : ""}`,
          `Approved ✓ ${a.student_name} — new student ID: ${newStudent.student_id}${batch && !batchErr ? ` · Batch: ${batch.name} (${batch.code})` : ""}`,
        ),
      );
    }
    setBusyId(null);
  }

  async function reject(id: string) {
    if (!window.confirm(t("এই আবেদনটি বাতিল করতে চান?", "Reject this application?"))) return;
    setBusyId(id); setNote(""); setConfirm("");
    // Supabase first — not just demo.
    if (isConfigured && supabase) {
      try {
        const { error } = await supabase.from("admissions").update({ status: "rejected" }).eq("id", id);
        if (error) setNote(t("Supabase-এ বাতিল করা যায়নি — স্থানীয়ভাবে (ডেমো) বাতিল করা হয়েছে।", "Could not reject in Supabase — rejected locally (demo) instead."));
      } catch {
        setNote(t("Supabase-এ বাতিল করা যায়নি — স্থানীয়ভাবে (ডেমো) বাতিল করা হয়েছে।", "Could not reject in Supabase — rejected locally (demo) instead."));
      }
    }
    mutate((d) => { const a = d.admissions.find((x) => x.id === id); if (a) a.status = "rejected"; });
    refresh(); setBusyId(null);
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("ভর্তি তালিকা", "Admissions")}</h1>
      {confirm && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-3 py-2">
          <p className="text-sm">{confirm}</p>
          {approvedStudentId && (
            <p className="text-sm mt-2">
              <Link to={`/fees?student=${approvedStudentId}`} className="inline-block bg-emerald-700 text-white px-4 py-1.5 rounded-lg font-semibold">{t("ফি জমা করুন →", "Record first payment →")}</Link>
              <span className="ml-2 text-emerald-800">{t("ভর্তির ফি এখুনি জমা নিন — রসিদ সঙ্গে সঙ্গে প্রিন্ট করা যাবে।", "Take the admission fee now — the receipt can be printed right away.")}</span>
            </p>
          )}
        </div>
      )}
      {loginInfo && (
        <div className="bg-sky-50 border border-sky-300 rounded-xl px-4 py-3">
          <p className="font-bold text-navy">{t("এই শিক্ষার্থীর লগইন তথ্য — একবারই দেখানো হচ্ছে", "This student's login details — shown only once")}</p>
          <p className="text-sm mt-2">{t("নাম:", "Name:")} <b>{loginInfo.name}</b></p>
          <p className="text-sm">{t("রোল নম্বর:", "Roll number:")} <b className="text-lg tracking-wide">{loginInfo.roll}</b></p>
          <p className="text-sm">{t("অস্থায়ী পাসওয়ার্ড:", "Temporary password:")} <b className="text-lg tracking-widest">{loginInfo.password}</b></p>
          <p className="text-sm text-slate-600 mt-1">{t("শিক্ষার্থীকে এই তথ্য জানিয়ে দিন; প্রথম লগইনে পাসওয়ার্ড বদলে নিতে বলুন।", "Share these details with the student, and ask them to change the password after the first login.")}</p>
          <button
            onClick={() => { navigator.clipboard?.writeText(`${t("রোল নম্বর", "Roll number")}: ${loginInfo.roll}\n${t("পাসওয়ার্ড", "Password")}: ${loginInfo.password}`); setCopied(true); }}
            className="mt-2 bg-navy text-white px-4 py-1.5 rounded-lg text-sm font-semibold"
          >{copied ? t("কপি হয়েছে ✓", "Copied ✓") : t("কপি করুন", "Copy")}</button>
          <button onClick={() => setLoginInfo(null)} className="mt-2 ml-2 border px-4 py-1.5 rounded-lg text-sm">{t("লুকান", "Hide")}</button>
        </div>
      )}
      {note && <p className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">{note}</p>}
      <div className="flex gap-2 flex-wrap items-center">
        {["all", "pending", "approved", "rejected"].map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 rounded-full text-sm ${filter === f ? "bg-navy text-white" : "bg-white border"}`}>
            {f === "all" ? `${t("সব", "All")} (${counts.all})` : f === "pending" ? `${t("অপেক্ষমাণ", "Pending")} (${counts.pending})` : f === "approved" ? `${t("অনুমোদিত", "Approved")} (${counts.approved})` : `${t("বাতিল", "Rejected")} (${counts.rejected})`}
          </button>
        ))}
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input className={inputCls} placeholder={t("নাম, মোবাইল বা আবেদন নম্বর দিয়ে খুঁজুন…", "Search by name, mobile or application no…")} value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className={inputCls + " sm:max-w-[240px]"} value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)}>
          <option value="all">{t("সব কোর্স", "All courses")}</option>
          {db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}
        </select>
      </div>
      <Card>
        {list.length ? list.map((a) => {
          const batches = batchesOfCourse(a.course_id);
          const assigned = a.status === "approved" ? studentBatch(undefined, a.id) : undefined;
          const student = a.status === "approved" ? db.students.find((s) => s.admission_id === a.id) : undefined;
          // What the family will actually pay: course fee + admission fee.
          const cf = courseFee(db, a.course_id);
          const af = Number(db.courses.find((x) => x.id === a.course_id)?.admission_fee ?? 0);
          return (
            <div key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-3 border-b last:border-0">
              <div className="min-w-0">
                <p className="font-semibold">{a.student_name} <span className="text-slate-400 font-normal">· {a.application_no}</span></p>
                <p className="text-sm text-slate-500">{a.mobile}{a.email ? ` · ${a.email}` : ""} · {a.class_level ?? "—"} · {a.course_mode ?? "—"}</p>
                {a.guardian_name || a.guardian_mobile ? (
                  <p className="text-sm text-slate-500">{t("অভিভাবক:", "Guardian:")} {a.guardian_name || "—"}{a.guardian_relation ? ` (${a.guardian_relation})` : ""}{a.guardian_mobile ? ` · ${a.guardian_mobile}` : ""}</p>
                ) : null}
                {a.father_name || a.mother_name || a.date_of_birth ? (
                  <p className="text-sm text-slate-500">{a.father_name ? `${t("বাবা:", "Father:")} ${a.father_name}` : ""}{a.mother_name ? ` · ${t("মা:", "Mother:")} ${a.mother_name}` : ""}{a.date_of_birth ? ` · ${t("জন্মতারিখ:", "Date of birth:")} ${a.date_of_birth}` : ""}</p>
                ) : null}
                <p className="text-sm text-slate-500">
                  {t("আবেদনের তারিখ", "Applied")}: {a.created_at} · {t("কোর্স", "Course")}: {courseName(a.course_id)}
                  {a.course_id ? <span> · {t("মোট ফি", "Total fee")}: {bdt(cf + af, lang)}{af > 0 ? ` (${t("কোর্স", "Course")} ${bdt(cf, lang)} + ${t("ভর্তি", "Admission")} ${bdt(af, lang)})` : ""}</span> : null}
                  {assigned && <span> · {t("ব্যাচ", "Batch")}: {assigned.name} ({assigned.code})</span>}
                  {student && <span> · {t("শিক্ষার্থী আইডি", "Student ID")}: {student.student_id}</span>}
                </p>
                {a.status === "pending" && batches.length > 0 && (
                  <div className="mt-2">
                    <label className="text-sm font-medium">{t("ব্যাচ বরাদ্দ *", "Assign batch *")} </label>
                    <select className={inputCls + " sm:max-w-[280px] mt-1"} value={assignBatch[a.id] || ""} onChange={(e) => setAssignBatch((m) => ({ ...m, [a.id]: e.target.value }))}>
                      <option value="">{t("ব্যাচ বেছে নিন", "Choose a batch")}</option>
                      {batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code}) — {b.status}</option>)}
                    </select>
                  </div>
                )}
                {a.status === "pending" && batches.length === 0 && (
                  <p className="text-sm text-amber-700 mt-1">{t("এই কোর্সের কোনো ব্যাচ নেই — অনুমোদনের পর ব্যাচ বরাদ্দ দেওয়া যাবে না।", "This course has no batches yet — no batch can be assigned on approval.")}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={a.status === "approved" ? "green" : a.status === "rejected" ? "red" : "amber"}>{a.status === "approved" ? t("অনুমোদিত", "Approved") : a.status === "rejected" ? t("বাতিল", "Rejected") : t("অপেক্ষমাণ", "Pending")}</Badge>
                {a.status === "pending" && (
                  <>
                    <button onClick={() => approve(a)} disabled={busyId === a.id} className={btnPrimary}>{busyId === a.id ? t("হচ্ছে…", "Working…") : t("অনুমোদন", "Approve")}</button>
                    <button onClick={() => reject(a.id)} disabled={busyId === a.id} className={btnGhost}>{t("বাতিল", "Reject")}</button>
                  </>
                )}
              </div>
            </div>
          );
        }) : <Empty text={t("কোনো আবেদন নেই।", "No applications.")} />}
      </Card>
      <p className="text-xs text-slate-500">{t("অনুমোদন করলে শিক্ষার্থীর রেকর্ড তৈরি হয় এবং বেছে নেওয়া ব্যাচে ভর্তি হয়।", "Approving creates the student record and enrols them in the chosen batch.")}</p>
    </div>
  );
}
