import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, approveAdmissionRPC, mutate, uid, type DB } from "../lib/store";
import { supabase, isConfigured } from "../lib/supabase";
import { Card, Badge, Empty, btnPrimary, btnGhost, inputCls } from "../components/ui";
import { Navigate } from "react-router-dom";
import { isAdminRole } from "../components/Layout";

// Phase D: batch assignment on approval, Supabase-first reject, search +
// course filter. The new student id after approval comes from the RPC's
// student row (queried by admission_id) in Supabase, or from the demo
// fallback in getDB() — approveAdmissionRPC itself returns only boolean.

// Best-effort: insert the enrollment + set the student's batch. Never throws.
// Note: public.students has no batch_id column in Supabase (001/005) — the
// batch link lives in student_enrollments, so the students update is
// expected to fail there and is silently ignored; the demo copy keeps
// batch_id locally. See the report spec for the store.ts/demo.ts patch.
async function assignBatchSupabase(studentId: string, admissionId: string, batchId: string, courseId: string, academicYearId?: string): Promise<void> {
  if (!isConfigured || !supabase) return;
  try {
    await supabase.from("student_enrollments").insert({
      student_id: studentId, batch_id: batchId, course_id: courseId,
      academic_year_id: academicYearId || null, status: "active",
    });
  } catch { /* duplicate / RLS — demo fallback below still runs */ }
  try {
    await supabase.from("students").update({ batch_id: batchId }).eq("id", studentId);
  } catch { /* no batch_id column in Supabase students table — ignore */ }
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
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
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
    setBusyId(a.id); setNote(""); setConfirm("");
    const ok = await approveAdmissionRPC(a.id);
    if (!ok) {
      setNote(t("অনুমোদন করা যায়নি — আবেদনটি আর অপেক্ষমাণ নেই বা সংযোগে সমস্যা হয়েছে।", "Could not approve — the application is no longer pending or the connection failed."));
      setBusyId(null); refresh(); return;
    }
    // Find the student the RPC (or demo fallback) just created.
    let newStudent = null as null | { id: string; student_id: string };
    if (isConfigured && supabase) {
      try {
        const { data } = await supabase.from("students").select("id, student_id").eq("admission_id", a.id).single();
        if (data) newStudent = { id: data.id as string, student_id: data.student_id as string };
      } catch { /* fall through to the local copy */ }
    }
    if (!newStudent) {
      const local = getDB().students.find((s) => s.admission_id === a.id);
      if (local) newStudent = { id: local.id, student_id: local.student_id };
    }
    // Reload so the approved status + new student arrive from Supabase.
    await loadFromSupabase();
    if (newStudent && batchId) {
      const year = db.academicYears.find((y) => y.is_current)?.id
        || getDB().academicYears.find((y) => y.is_current)?.id;
      await assignBatchSupabase(newStudent.id, a.id, batchId, a.course_id || "", year);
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
    setConfirm(
      t(
        `অনুমোদিত হয়েছে ✓ ${a.student_name} — নতুন শিক্ষার্থী আইডি: ${newStudent?.student_id ?? "—"}${batch ? ` · ব্যাচ: ${batch.name} (${batch.code})` : ""}`,
        `Approved ✓ ${a.student_name} — new student ID: ${newStudent?.student_id ?? "—"}${batch ? ` · Batch: ${batch.name} (${batch.code})` : ""}`,
      ),
    );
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
      {confirm && <p className="text-sm bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-3 py-2">{confirm}</p>}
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
          return (
            <div key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-3 border-b last:border-0">
              <div className="min-w-0">
                <p className="font-semibold">{a.student_name} <span className="text-slate-400 font-normal">· {a.application_no}</span></p>
                <p className="text-sm text-slate-500">{a.mobile}{a.email ? ` · ${a.email}` : ""} · {a.class_level ?? "—"} · {a.course_mode ?? "—"}</p>
                <p className="text-sm text-slate-500">
                  {t("আবেদনের তারিখ", "Applied")}: {a.created_at} · {t("কোর্স", "Course")}: {courseName(a.course_id)}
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
      <p className="text-xs text-slate-500">{t("অনুমোদন করলে শিক্ষার্থীর রেকর্ড তৈরি হয় (Supabase-এ approve_admission ফাংশন, না থাকলে ডেমো মোডে স্থানীয়ভাবে) এবং বেছে নেওয়া ব্যাচে ভর্তি হয়।", "Approving creates the student record (approve_admission in Supabase, or locally in demo mode) and enrols them in the chosen batch.")}</p>
    </div>
  );
}
