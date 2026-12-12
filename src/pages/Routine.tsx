import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import {
  getDB,
  loadFromSupabase,
  mutate,
  uid,
  saveClassRoutineToSupabase,
  deleteClassRoutineFromSupabase,
  routineConflicts,
  findStudentByIdentity,
  fetchMyStudentData,
  fetchMyAcademicData,
  roomLabel,
  type DB,
  type MyStudentData,
  type MyAcademicData,
} from "../lib/store";
import type { ClassRoutine } from "../lib/demo";
import { Badge, Card, Empty, inputCls, btnPrimary, btnGhost } from "../components/ui";
import { isStaffRole } from "../components/Layout";

// Canonical week order: Saturday first (Bangladesh weekend), through Friday.
const DAYS: { en: string; bn: string }[] = [
  { en: "Saturday", bn: "শনিবার" },
  { en: "Sunday", bn: "রবিবার" },
  { en: "Monday", bn: "সোমবার" },
  { en: "Tuesday", bn: "মঙ্গলবার" },
  { en: "Wednesday", bn: "বুধবার" },
  { en: "Thursday", bn: "বৃহস্পতিবার" },
  { en: "Friday", bn: "শুক্রবার" },
];
const dayIndex = (d: string) => {
  const i = DAYS.findIndex((x) => x.en === d);
  return i === -1 ? 99 : i;
};
const dayBn = (en: string) => DAYS.find((x) => x.en === en)?.bn ?? en;
const sortRoutines = (list: ClassRoutine[]) =>
  [...list].sort((a, b) => dayIndex(a.day_of_week) - dayIndex(b.day_of_week) || a.start_time.localeCompare(b.start_time));

const emptyForm = {
  courseId: "",
  batchId: "",
  teacherId: "",
  subject: "",
  day: "Saturday",
  startTime: "09:00",
  endTime: "10:00",
  room: "",
  classType: "offline" as "online" | "offline",
  status: "published" as "draft" | "published" | "cancelled",
};

export default function Routine() {
  const { session, roles, loading, student, isStudentSession } = useAuth();
  const { t } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [view, setView] = useState<"week" | "table">("week");
  const [batchFilter, setBatchFilter] = useState("");
  const [batchAutoSet, setBatchAutoSet] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadFromSupabase().then((d) => d && setDb({ ...d }));
  }, []);

  // Roll-number student's own routines from migration 026 §3
  // (get_my_academic_data): anon cannot read the routines table (008),
  // so db.classRoutines is empty for a roll session and this page showed
  // "কোনো রুটিন নেই" even when the student has classes. While loading
  // or failed, show a loading/error state with retry — never an empty
  // week. Staff and legacy-auth students keep the local path.
  const [myAcademic, setMyAcademic] = useState<MyAcademicData | null>(null);
  const [myAcademicState, setMyAcademicState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  // Roll-number student's own enrolments from migration 026 §1
  // (get_my_student_data): the batch code/name for the "আপনার ব্যাচ"
  // label and the batch filter. The academic RPC (§3) only carries
  // batches that have routines, so a student with no routines yet
  // (e.g. Khalid / 1_lab) got a raw batch UUID shown instead.
  const [myStudentData, setMyStudentData] = useState<MyStudentData | null>(null);
  const [academicRetry, setAcademicRetry] = useState(0);
  useEffect(() => {
    if (!isStudentSession || !student) { setMyAcademicState("idle"); setMyStudentData(null); return; }
    let cancelled = false;
    setMyAcademicState("loading");
    Promise.all([fetchMyStudentData(student.id), fetchMyAcademicData(student.id)]).then(([sd, ac]) => {
      if (cancelled) return;
      setMyStudentData(sd);
      if (ac) { setMyAcademic(ac); setMyAcademicState("ready"); } else { setMyAcademic(null); setMyAcademicState("error"); }
    });
    return () => { cancelled = true; };
  }, [isStudentSession, student?.id, academicRetry]);

  const staff = isStaffRole(roles);

  // Batch labels from the RPCs ("code · name", matching the staff view):
  // enrolments first (they cover batches with no routines yet), then
  // routine rows. Never a raw UUID — batchName() falls back to "—".
  const batchLabelText = (code: string, name: string) => [code, name].filter(Boolean).join(" · ");
  const rpcBatchNames = useMemo(() => {
    const m = new Map<string, string>();
    (myStudentData?.enrollments || []).forEach((e) => { if (e.batch_id) m.set(e.batch_id, batchLabelText(e.batch_code, e.batch_name)); });
    (myAcademic?.routines || []).forEach((r) => { if (!m.has(r.batch_id)) m.set(r.batch_id, batchLabelText(r.batch_code, r.batch_name)); });
    return m;
  }, [myStudentData, myAcademic]);
  const rpcCourseTitles = useMemo(() => {
    const m = new Map<string, string>();
    (myAcademic?.routines || []).forEach((r) => { if (r.course_id) m.set(r.course_id, r.course_title_bn); });
    return m;
  }, [myAcademic]);
  const rpcTeacherByRoutine = useMemo(() => {
    const m = new Map<string, string>();
    (myAcademic?.routines || []).forEach((r) => { if (r.teacher_name) m.set(r.routine_id, r.teacher_name); });
    return m;
  }, [myAcademic]);

  // Logged-in student's batch: a roll-number session identifies the student
  // directly; otherwise match db.students by email, then fall back to the
  // student's first (active preferred) enrollment; then student.batch_id.
  // No match -> "" (all batches). Staff see all batches regardless.
  // For a roll student the enrolments table is not readable, so the batch
  // comes from the RPC routines instead (a single batch auto-filters).
  const myBatchId = useMemo(() => {
    // Roll student: enrolments from 026 §1 are the source of truth —
    // they cover batches with no routines yet (routines alone gave ""
    // for Khalid / 1_lab, and the fallback student.batch_id is a UUID
    // with no local batch row to resolve it from).
    if (isStudentSession && myStudentData) {
      const ids = [...new Set((myStudentData.enrollments || []).filter((e) => e.status === "active").map((e) => e.batch_id))];
      if (ids.length === 1) return ids[0];
      if (ids.length > 1) return "";
    }
    if (isStudentSession && myAcademicState === "ready" && myAcademic) {
      const ids = [...new Set(myAcademic.routines.map((r) => r.batch_id))];
      return ids.length === 1 ? ids[0] : "";
    }
    const me = findStudentByIdentity(db, session, student);
    if (!me) return "";
    const ens = db.enrollments.filter((e) => e.student_id === me.id);
    const active = ens.find((e) => e.status === "active") || ens[0];
    return active?.batch_id || me.batch_id || "";
  }, [db, session, student, isStudentSession, myAcademicState, myAcademic, myStudentData]);

  // A roll student's own batches (for the filter dropdown): never other
  // batches — the local list showed demo batches (SSC-26-A …) that are
  // not theirs. Null while the RPC data is unknown (fallback: full list).
  const myOwnBatchIds = useMemo(() => {
    if (!isStudentSession || !myStudentData) return null;
    return [...new Set((myStudentData.enrollments || []).filter((e) => e.status === "active").map((e) => e.batch_id))];
  }, [isStudentSession, myStudentData]);

  // Default the batch filter to the student's own batch once it is known.
  // Runs only once so it never overrides a manual choice afterwards.
  useEffect(() => {
    if (myBatchId && !batchAutoSet) {
      setBatchFilter(myBatchId);
      setBatchAutoSet(true);
    }
  }, [myBatchId, batchAutoSet]);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;

  const batchName = (id: string) => {
    const fromRpc = rpcBatchNames.get(id);
    if (fromRpc) return fromRpc;
    const b = db.batches.find((x) => x.id === id);
    return b ? `${b.code} · ${b.name}` : "—";
  };
  const teacherName = (id?: string, routineId?: string) => {
    if (routineId) {
      const fromRpc = rpcTeacherByRoutine.get(routineId);
      if (fromRpc) return fromRpc;
    }
    if (!id) return "—";
    return db.teachers.find((x) => x.id === id)?.full_name ?? "—";
  };
  const courseTitle = (id?: string) => {
    if (!id) return "";
    const fromRpc = rpcCourseTitles.get(id);
    if (fromRpc) return fromRpc;
    const c = db.courses.find((x) => x.id === id);
    return c ? c.title_bn : "";
  };

  // Routines to show: a roll student gets the RPC rows (published, own
  // batches only) mapped to the local ClassRoutine shape; everyone else
  // keeps the local list.
  const displayRoutines: ClassRoutine[] = useMemo(() => {
    if (isStudentSession && myAcademicState === "ready" && myAcademic) {
      return myAcademic.routines.map((r) => ({
        id: r.routine_id,
        course_id: r.course_id || undefined,
        batch_id: r.batch_id,
        teacher_id: undefined,
        subject: r.subject,
        day_of_week: r.day_of_week,
        start_time: r.start_time,
        end_time: r.end_time || undefined,
        room: r.room || undefined,
        class_type: (r.class_type === "online" ? "online" : "offline") as "online" | "offline",
        status: "published" as const,
      }));
    }
    return db.classRoutines;
  }, [isStudentSession, myAcademicState, myAcademic, db.classRoutines]);

  const visible = sortRoutines(
    displayRoutines.filter((r) => {
      if (batchFilter && r.batch_id !== batchFilter) return false;
      // Non-staff see published routines only; staff also see draft/cancelled.
      if (!staff && r.status !== "published") return false;
      return true;
    })
  );

  // Hide the week/table views for a roll student while the RPC is loading
  // or has failed (a loading/error card is shown instead).
  const academicViewsVisible = !isStudentSession || (myAcademicState !== "loading" && myAcademicState !== "error");

  const statusBadge = (s: ClassRoutine["status"]) =>
    s === "published" ? (
      <Badge tone="green">{t("প্রকাশিত", "Published")}</Badge>
    ) : s === "draft" ? (
      <Badge tone="amber">{t("খসড়া", "Draft")}</Badge>
    ) : (
      <Badge tone="red">{t("বাতিল", "Cancelled")}</Badge>
    );

  const timeRange = (r: ClassRoutine) => (r.end_time ? `${r.start_time}–${r.end_time}` : r.start_time);

  const refresh = async () => {
    const d = await loadFromSupabase();
    setDb({ ...(d ?? getDB()) });
  };

  // Shared save path (form submit + publish action). Returns true on save.
  // Conflicts BLOCK saving — no override.
  async function saveRoutine(candidate: ClassRoutine, idForEdit: string | null): Promise<boolean> {
    const found = routineConflicts(db.classRoutines, candidate, idForEdit || undefined);
    if (found.length) {
      setConflicts(found);
      return false;
    }
    setConflicts([]);
    setSaving(true);
    try {
      const supaId = await saveClassRoutineToSupabase(candidate);
      const finalId = supaId ?? candidate.id;
      mutate((d) => {
        if (idForEdit) {
          const x = d.classRoutines.find((y) => y.id === idForEdit);
          if (x) Object.assign(x, candidate, { id: finalId });
          else d.classRoutines.push({ ...candidate, id: finalId });
        } else {
          d.classRoutines.push({ ...candidate, id: finalId });
        }
      });
      if (!supaId) setNote(t("সার্ভারে সংরক্ষণ হয়নি — স্থানীয়ভাবে সংরক্ষণ করা হয়েছে।", "Could not save to the server — saved locally."));
      else setNote("");
      await refresh();
      return true;
    } finally {
      setSaving(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.batchId || !form.subject.trim() || !form.startTime) return;
    const candidate: ClassRoutine = {
      id: editId ?? uid(),
      course_id: form.courseId || undefined,
      batch_id: form.batchId,
      teacher_id: form.teacherId || undefined,
      subject: form.subject.trim(),
      day_of_week: form.day,
      start_time: form.startTime,
      end_time: form.endTime || undefined,
      room: form.room.trim() || undefined,
      class_type: form.classType,
      status: form.status,
    };
    const ok = await saveRoutine(candidate, editId);
    if (ok) {
      setForm(emptyForm);
      setEditId(null);
    }
  }

  function startEdit(r: ClassRoutine) {
    setEditId(r.id);
    setConflicts([]);
    setNote("");
    setForm({
      courseId: r.course_id || "",
      batchId: r.batch_id,
      teacherId: r.teacher_id || "",
      subject: r.subject,
      day: r.day_of_week,
      startTime: r.start_time,
      endTime: r.end_time || "",
      room: r.room || "",
      classType: r.class_type,
      status: r.status,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function removeRoutine(r: ClassRoutine) {
    if (!confirm(t("এই রুটিনটি মুছবেন?", "Delete this routine?"))) return;
    await deleteClassRoutineFromSupabase(r.id);
    mutate((d) => {
      d.classRoutines = d.classRoutines.filter((x) => x.id !== r.id);
    });
    await refresh();
  }

  async function publishRoutine(r: ClassRoutine) {
    await saveRoutine({ ...r, status: "published" }, r.id);
  }

  const classCard = (r: ClassRoutine) => (
    <div key={r.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 mb-2 last:mb-0">
      <div className="flex items-start justify-between gap-1">
        <b className="text-sm">{r.subject}</b>
        {staff && statusBadge(r.status)}
      </div>
      <p className="text-xs text-slate-600 mt-0.5">
        {timeRange(r)} · {batchName(r.batch_id)}
      </p>
      <p className="text-xs text-slate-500">
        {teacherName(r.teacher_id, r.id)}
        {r.room ? ` · ${roomLabel(r.room, t("রুম", "Room"))}` : ""} · {r.class_type === "online" ? t("অনলাইন", "Online") : t("অফলাইন", "Offline")}
      </p>
      {staff && (
        <div className="flex flex-wrap gap-1 mt-2">
          <button className="text-xs px-2 py-1 rounded border bg-white hover:bg-slate-100" onClick={() => startEdit(r)}>
            {t("সম্পাদনা", "Edit")}
          </button>
          {r.status === "draft" && (
            <button className="text-xs px-2 py-1 rounded border bg-emerald-50 text-emerald-700 hover:bg-emerald-100" onClick={() => publishRoutine(r)}>
              {t("প্রকাশ করুন", "Publish")}
            </button>
          )}
          <button className="text-xs px-2 py-1 rounded border bg-white text-red-600 hover:bg-red-50" onClick={() => removeRoutine(r)}>
            {t("মুছুন", "Delete")}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("ক্লাস রুটিন", "Class routine")}</h1>

      {/* Filters: batch + view toggle */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Batch filter: a roll student sees only their own batches
            (hidden entirely when they have exactly one — it is already
            auto-selected); staff see every batch as before. */}
        {(!isStudentSession || !myOwnBatchIds || myOwnBatchIds.length !== 1) && (
          <select className={inputCls + " !w-auto"} value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} aria-label={t("ব্যাচ", "Batch")}>
            <option value="">{t("সব ব্যাচ", "All batches")}</option>
            {(isStudentSession && myOwnBatchIds ? myOwnBatchIds : db.batches.map((b) => b.id)).map((bid) => (
              <option key={bid} value={bid}>
                {batchName(bid)}
              </option>
            ))}
          </select>
        )}
        {myBatchId && !staff && (
          <span className="text-xs text-slate-500">
            {t("আপনার ব্যাচ", "Your batch")}: {batchName(myBatchId)}
          </span>
        )}
        <div className="flex rounded-lg border overflow-hidden ml-auto">
          <button
            className={`px-3 py-2 text-sm ${view === "week" ? "bg-navy text-white" : "bg-white"}`}
            onClick={() => setView("week")}
          >
            {t("সাপ্তাহিক ক্যালেন্ডার", "Weekly calendar")}
          </button>
          <button
            className={`px-3 py-2 text-sm ${view === "table" ? "bg-navy text-white" : "bg-white"}`}
            onClick={() => setView("table")}
          >
            {t("তালিকা", "Table")}
          </button>
        </div>
      </div>

      {note && <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{note}</p>}

      {/* Roll student: never show an empty week/table while the RPC is
          loading or has failed — the calendar below is hidden instead. */}
      {isStudentSession && myAcademicState === "loading" && (
        <Card><p className="text-sm text-slate-500">{t("আপনার রুটিন লোড হচ্ছে…", "Loading your routine…")}</p></Card>
      )}
      {isStudentSession && myAcademicState === "error" && (
        <Card>
          <p className="text-sm text-red-600">{t("আপনার রুটিন লোড হয়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।", "Your routine could not be loaded. Check your connection and try again.")}</p>
          <button type="button" onClick={() => setAcademicRetry((n) => n + 1)} className="mt-3 bg-navy text-white px-4 py-2 rounded-lg text-sm">{t("আবার চেষ্টা করুন", "Try again")}</button>
        </Card>
      )}

      {/* Weekly calendar view */}
      {view === "week" && academicViewsVisible && (
        <div className="overflow-x-auto">
          <div className="grid grid-cols-7 gap-2 min-w-[980px]">
            {DAYS.map((d) => {
              const dayList = visible.filter((r) => r.day_of_week === d.en);
              return (
                <Card key={d.en} className="!p-3">
                  <h3 className="font-bold text-sm text-navy text-center pb-2 border-b mb-2">{d.bn}</h3>
                  {dayList.length ? (
                    dayList.map(classCard)
                  ) : (
                    <p className="text-xs text-slate-400 text-center py-4">{t("কোনো ক্লাস নেই", "No class")}</p>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Table view */}
      {view === "table" && academicViewsVisible && (
        <Card className="!p-0 overflow-x-auto">
          {visible.length ? (
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="px-4 py-3">{t("দিন", "Day")}</th>
                  <th className="px-4 py-3">{t("সময়", "Time")}</th>
                  <th className="px-4 py-3">{t("বিষয়", "Subject")}</th>
                  <th className="px-4 py-3">{t("ব্যাচ", "Batch")}</th>
                  <th className="px-4 py-3">{t("শিক্ষক", "Teacher")}</th>
                  <th className="px-4 py-3">{t("রুম", "Room")}</th>
                  <th className="px-4 py-3">{t("ধরন", "Type")}</th>
                  <th className="px-4 py-3">{t("স্ট্যাটাস", "Status")}</th>
                  {staff && <th className="px-4 py-3">{t("করণীয়", "Actions")}</th>}
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="px-4 py-3 font-medium">{dayBn(r.day_of_week)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{timeRange(r)}</td>
                    <td className="px-4 py-3">
                      <b>{r.subject}</b>
                      {r.course_id && <span className="block text-xs text-slate-400">{courseTitle(r.course_id)}</span>}
                    </td>
                    <td className="px-4 py-3">{batchName(r.batch_id)}</td>
                    <td className="px-4 py-3">{teacherName(r.teacher_id, r.id)}</td>
                    <td className="px-4 py-3">{r.room || "—"}</td>
                    <td className="px-4 py-3">{r.class_type === "online" ? t("অনলাইন", "Online") : t("অফলাইন", "Offline")}</td>
                    <td className="px-4 py-3">{statusBadge(r.status)}</td>
                    {staff && (
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex gap-1">
                          <button className="text-xs px-2 py-1 rounded border hover:bg-slate-50" onClick={() => startEdit(r)}>
                            {t("সম্পাদনা", "Edit")}
                          </button>
                          {r.status === "draft" && (
                            <button className="text-xs px-2 py-1 rounded border bg-emerald-50 text-emerald-700" onClick={() => publishRoutine(r)}>
                              {t("প্রকাশ", "Publish")}
                            </button>
                          )}
                          <button className="text-xs px-2 py-1 rounded border text-red-600" onClick={() => removeRoutine(r)}>
                            {t("মুছুন", "Delete")}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty text={t("কোনো রুটিন নেই।", "No routines.")} />
          )}
        </Card>
      )}

      {/* Staff create / edit form */}
      {staff && (
        <Card>
          <h2 className="font-bold mb-3">{editId ? t("রুটিন সম্পাদনা", "Edit routine") : t("নতুন রুটিন যোগ করুন", "Add routine")}</h2>
          {conflicts.length > 0 && (
            <div className="mb-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
              <b>{t("সংঘর্ষ পাওয়া গেছে — সংরক্ষণ করা হয়নি:", "Conflicts found — not saved:")}</b>
              <ul className="list-disc pl-5 mt-1">
                {conflicts.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          )}
          <form onSubmit={submit} className="grid md:grid-cols-2 gap-3">
            <label className="text-sm">
              {t("কোর্স", "Course")}
              <select className={inputCls + " mt-1"} value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })}>
                <option value="">{t("কোর্স নির্বাচন করুন", "Select course")}</option>
                {db.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title_bn}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {t("ব্যাচ *", "Batch *")}
              <select className={inputCls + " mt-1"} value={form.batchId} onChange={(e) => setForm({ ...form, batchId: e.target.value })} required>
                <option value="">{t("ব্যাচ নির্বাচন করুন", "Select batch")}</option>
                {db.batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {t("শিক্ষক", "Teacher")}
              <select className={inputCls + " mt-1"} value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}>
                <option value="">{t("শিক্ষক নির্বাচন করুন", "Select teacher")}</option>
                {db.teachers.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.full_name} · {x.subject}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {t("বিষয় *", "Subject *")}
              <input className={inputCls + " mt-1"} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required />
            </label>
            <label className="text-sm">
              {t("দিন", "Day")}
              <select className={inputCls + " mt-1"} value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })}>
                {DAYS.map((d) => (
                  <option key={d.en} value={d.en}>
                    {d.bn}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm">
                {t("শুরুর সময় *", "Start time *")}
                <input type="time" className={inputCls + " mt-1"} value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} required />
              </label>
              <label className="text-sm">
                {t("শেষের সময়", "End time")}
                <input type="time" className={inputCls + " mt-1"} value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
              </label>
            </div>
            <label className="text-sm">
              {t("রুম", "Room")}
              <input className={inputCls + " mt-1"} value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} placeholder={t("যেমন: রুম ২০১", "e.g. Room 201")} />
            </label>
            <label className="text-sm">
              {t("ক্লাসের ধরন", "Class type")}
              <select className={inputCls + " mt-1"} value={form.classType} onChange={(e) => setForm({ ...form, classType: e.target.value as "online" | "offline" })}>
                <option value="offline">{t("অফলাইন", "Offline")}</option>
                <option value="online">{t("অনলাইন", "Online")}</option>
              </select>
            </label>
            <label className="text-sm">
              {t("স্ট্যাটাস", "Status")}
              <select className={inputCls + " mt-1"} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as "draft" | "published" | "cancelled" })}>
                <option value="draft">{t("খসড়া", "Draft")}</option>
                <option value="published">{t("প্রকাশিত", "Published")}</option>
                <option value="cancelled">{t("বাতিল", "Cancelled")}</option>
              </select>
            </label>
            <div className="md:col-span-2 flex gap-2">
              <button className={btnPrimary} disabled={saving}>
                {saving ? t("সংরক্ষণ হচ্ছে...", "Saving...") : editId ? t("সংরক্ষণ", "Save") : t("যোগ করুন", "Add")}
              </button>
              {editId && (
                <button
                  type="button"
                  className={btnGhost}
                  onClick={() => {
                    setEditId(null);
                    setForm(emptyForm);
                    setConflicts([]);
                  }}
                >
                  {t("বাতিল", "Cancel")}
                </button>
              )}
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
