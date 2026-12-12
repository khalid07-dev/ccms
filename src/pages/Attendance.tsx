import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, uid, findStudentByIdentity, logActivity, type DB } from "../lib/store";
import { supabase, isConfigured } from "../lib/supabase";
import { todayISO, bnNum } from "../lib/demo";
import { Card, Empty, Badge, btnPrimary, btnGhost, inputCls } from "../components/ui";
import { isAdminRole } from "../components/Layout";
import { canPerm } from "../lib/permissions";

type AttStatus = "present" | "absent" | "late";

// Phase D: whole-batch take, Supabase-first save/load (att_date column in
// Supabase, `date` in the local demo type), per-student monthly %, monthly
// report, history, teacher-wise and student-only views.
// loadFromSupabase() does not load attendance, so this page loads it itself
// and merges Supabase rows into local state (deduped by student+date).

function pct(present: number, total: number) {
  return total === 0 ? null : Math.round((present / total) * 100);
}

export default function Attendance() {
  const { session, roles, loading, perms, student, isStudentSession } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [batchId, setBatchId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [historyDate, setHistoryDate] = useState<string | null>(null);

  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);

  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));
  const isAdmin = isAdminRole(roles);
  const isTeacherOnly = roles.includes("teacher") && !isAdmin;

  // The logged-in teacher, matched by email (teachers carry email in the
  // demo type; Supabase teachers link via profile_id — see report spec).
  const myTeacher = useMemo(() => {
    const email = (session?.user.email || "").toLowerCase();
    return email ? db.teachers.find((x) => (x.email || "").toLowerCase() === email) : undefined;
  }, [db.teachers, session?.user.email]);
  // The logged-in student: a roll-number session identifies them directly;
  // otherwise match like quizEligibility() in store.ts (email, then name).
  const myStudent = useMemo(() => findStudentByIdentity(db, session, student), [db, session, student]);

  const visibleBatches = useMemo(() => {
    if (isAdmin) return db.batches;
    if (isTeacherOnly) {
      if (!myTeacher) return [];
      return db.batches.filter((b) =>
        b.teacher_id === myTeacher.id ||
        (myTeacher.assigned_batch_ids || []).includes(b.id));
    }
    if (myStudent) {
      return db.batches.filter((b) =>
        b.id === myStudent.batch_id ||
        db.enrollments.some((e) => e.student_id === myStudent.id && e.batch_id === b.id));
    }
    return [];
  }, [db.batches, db.enrollments, isAdmin, isTeacherOnly, myTeacher, myStudent]);

  const effectiveBatchId = (batchId && visibleBatches.some((b) => b.id === batchId))
    ? batchId : (visibleBatches[0]?.id ?? "");

  // Load this batch's attendance from Supabase and merge into local state.
  useEffect(() => {
    if (!isConfigured || !supabase || !effectiveBatchId) return;
    let cancelled = false;
    supabase.from("attendance").select("id, batch_id, student_id, att_date, status")
      .eq("batch_id", effectiveBatchId).limit(1000).then(({ data, error }) => {
        if (cancelled || error || !data) return;
        const rows = data.map((r: any) => ({
          id: r.id as string, batch_id: r.batch_id as string,
          date: (r.att_date || "").slice(0, 10),
          student_id: r.student_id as string, status: r.status as AttStatus,
        }));
        mutate((d) => {
          const seen = new Set(rows.map((r) => `${r.student_id}|${r.date}`));
          // Supabase rows win over local demo rows for the same student+date.
          d.attendance = d.attendance.filter((a) =>
            !(a.batch_id === effectiveBatchId && seen.has(`${a.student_id}|${a.date}`)));
          const ids = new Set(d.attendance.map((a) => a.id));
          rows.forEach((r) => { if (!ids.has(r.id)) d.attendance.push(r); });
        });
        setDb({ ...getDB() });
      });
    return () => { cancelled = true; };
  }, [effectiveBatchId]);

  // Fresh marks whenever the batch or date changes.
  useEffect(() => { setMarks({}); }, [effectiveBatchId, date]);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;
  // Phase D perm gate (restored in integration — worker A's rewrite had
  // dropped worker D's gate): admins without can_attendance are redirected;
  // teachers (take attendance) and students (own record) keep access.
  if (!canPerm(perms, "can_attendance", roles) && !roles.includes("teacher") && !roles.includes("student") && !isStudentSession) return <Navigate to="/dashboard" replace />;

  const refresh = () => setDb({ ...getDB() });
  const batch = db.batches.find((b) => b.id === effectiveBatchId);
  const batchStudentIds = () => {
    const ids = new Set<string>();
    db.students.forEach((s) => { if (s.batch_id === effectiveBatchId) ids.add(s.id); });
    db.enrollments.forEach((e) => { if (e.batch_id === effectiveBatchId) ids.add(e.student_id); });
    return ids;
  };
  const allBatchStudents = db.students.filter((s) => batchStudentIds().has(s.id));
  // Students see only their own record.
  const students = staff ? allBatchStudents
    : myStudent ? allBatchStudents.filter((s) => s.id === myStudent.id) : [];
  const saved = db.attendance.filter((a) => a.batch_id === effectiveBatchId && a.date === date);
  const savedCount = saved.length;
  const savedPresent = saved.filter((a) => a.status === "present").length;
  const savedAbsent = saved.filter((a) => a.status === "absent").length;
  const savedLate = saved.filter((a) => a.status === "late").length;

  // Per-student stats over the selected month (present % = present / total).
  const monthStats = useMemo(() => {
    const map = new Map<string, { present: number; absent: number; late: number; total: number }>();
    allBatchStudents.forEach((s) => map.set(s.id, { present: 0, absent: 0, late: 0, total: 0 }));
    db.attendance.forEach((a) => {
      if (a.batch_id !== effectiveBatchId || !a.date.startsWith(month)) return;
      const row = map.get(a.student_id);
      if (!row) return;
      row.total += 1;
      if (a.status === "present") row.present += 1;
      else if (a.status === "absent") row.absent += 1;
      else row.late += 1;
    });
    return map;
  }, [db.attendance, allBatchStudents, effectiveBatchId, month]);

  // History: distinct dates for this batch, newest first, with counts.
  // Derived INLINE every render, not useMemo: save() mutates the shared
  // attendance array in place, so a useMemo keyed on the array reference
  // never recomputed and the history kept showing "কোনো উপস্থিতি রেকর্ড
  // নেই।" after a save even though the row was saved (A–Z QA re-test,
  // 2026-12-12). The monthly stats only looked correct because their
  // memo also depends on allBatchStudents, which is a fresh array each
  // render.
  const history = (() => {
    const byDate = new Map<string, { present: number; absent: number; late: number; total: number }>();
    db.attendance.forEach((a) => {
      if (a.batch_id !== effectiveBatchId) return;
      const row = byDate.get(a.date) || { present: 0, absent: 0, late: 0, total: 0 };
      row.total += 1;
      if (a.status === "present") row.present += 1;
      else if (a.status === "absent") row.absent += 1;
      else row.late += 1;
      byDate.set(a.date, row);
    });
    return [...byDate.entries()].sort((x, y) => (y[0] < x[0] ? -1 : 1));
  })();

  function markAll(status: AttStatus) {
    setMarks((m) => {
      const next = { ...m };
      students.forEach((s) => { next[s.id] = status; });
      return next;
    });
  }

  async function save() {
    if (!effectiveBatchId || students.length === 0) return;
    setSaving(true); setNote("");
    // Unmarked students are NOT saved at all — never silently "present".
    // Only students the teacher explicitly marked are upserted (the
    // attendance table has unique(batch_id, student_id, att_date), so an
    // upsert touches only those rows; a previously saved row for an
    // unmarked student stays exactly as it was).
    const rows = students
      .filter((s) => marks[s.id] === "present" || marks[s.id] === "absent" || marks[s.id] === "late")
      .map((s) => ({
        batch_id: effectiveBatchId, date,
        student_id: s.id, status: marks[s.id] as AttStatus,
      }));
    if (rows.length === 0) {
      setNote(t("কাউকে চিহ্নিত করা হয়নি — উপস্থিত / অনুপস্থিত / দেরি বেছে নিন, তারপর সংরক্ষণ করুন।", "Nobody is marked yet — choose present / absent / late first, then save."));
      setSaving(false);
      return;
    }
    // Local mirror of the upsert: replace only the marked students' rows
    // for this batch+date, keep every other row untouched.
    const applyLocal = (idsByStudent: Record<string, string>) => {
      mutate((d) => {
        rows.forEach((r) => {
          const j = d.attendance.findIndex((a) => a.batch_id === r.batch_id && a.date === r.date && a.student_id === r.student_id);
          const rec = { id: idsByStudent[r.student_id] || uid(), ...r };
          if (j >= 0) d.attendance[j] = rec; else d.attendance.push(rec);
        });
      });
    };
    if (isConfigured && supabase) {
      try {
        const up = await supabase.from("attendance").upsert(
          rows.map((r) => ({
            batch_id: r.batch_id, student_id: r.student_id,
            att_date: r.date, status: r.status,
            marked_by: session?.user.id || null,
          })),
          { onConflict: "batch_id,student_id,att_date" },
        ).select("id, student_id");
        if (up.error) throw up.error;
        const idsByStudent: Record<string, string> = {};
        (up.data || []).forEach((x: any) => { if (x.student_id) idsByStudent[String(x.student_id)] = String(x.id); });
        applyLocal(idsByStudent);
        void logActivity("update", "attendance", null, { batch_id: effectiveBatchId, date, marked: rows.length });
      } catch (e: any) {
        setNote(t("Supabase-এ সংরক্ষণ হয়নি — উপস্থিতি সংরক্ষিত হয়নি।", "Could not save to Supabase — attendance was not saved.") + (e?.message ? ` (${e.message})` : ""));
        setSaving(false);
        return;
      }
    } else {
      applyLocal({});
      setNote(t("Supabase সংযুক্ত নয় — ডেমো মোডে স্থানীয়ভাবে সংরক্ষিত হয়েছে।", "Supabase not connected — saved locally in demo mode."));
    }
    refresh(); setSaving(false);
  }

  const statusLabel = (st: string) =>
    st === "present" ? t("উপস্থিত", "Present") : st === "absent" ? t("অনুপস্থিত", "Absent") : t("দেরি", "Late");
  const shownDate = historyDate || date;
  const shownSaved = db.attendance.filter((a) => a.batch_id === effectiveBatchId && a.date === shownDate);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("উপস্থিতি", "Attendance")}</h1>
      {note && <p className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">{note}</p>}
      {isTeacherOnly && !myTeacher && (
        <p className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
          {t("আপনার শিক্ষক প্রোফাইল (ইমেইল) পাওয়া যায়নি — তাই কোনো ব্যাচ দেখানো হচ্ছে না।", "Your teacher profile (email) was not found, so no batches are shown.")}
        </p>
      )}
      {!staff && !myStudent && (
        <p className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
          {t("আপনার শিক্ষার্থী রেকর্ড পাওয়া যায়নি।", "Your student record was not found.")}
        </p>
      )}

      <div className="flex gap-3 flex-wrap">
        <select className="border rounded-lg px-3 py-2 bg-white" value={effectiveBatchId} onChange={(e) => setBatchId(e.target.value)}>
          {visibleBatches.length === 0 && <option value="">{t("কোনো ব্যাচ নেই", "No batches")}</option>}
          {visibleBatches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
        </select>
        <input type="date" className="border rounded-lg px-3 py-2 bg-white" value={date} onChange={(e) => setDate(e.target.value)} />
        {staff && (
          <>
            <button className={btnGhost} onClick={() => markAll("present")}>{t("সবাইকে উপস্থিত করুন", "Mark all present")}</button>
            <button className={btnGhost} onClick={() => markAll("absent")}>{t("সবাইকে অনুপস্থিত করুন", "Mark all absent")}</button>
          </>
        )}
      </div>

      <Card>
        {students.length ? students.map((s) => {
          const rec = saved.find((a) => a.student_id === s.id);
          // Unmarked = no record yet: show "not marked", NEVER "present".
          // (The old code defaulted unmarked students to present, which
          // silently counted absent students as present.)
          const val = marks[s.id] || rec?.status;
          const st = monthStats.get(s.id) || { present: 0, absent: 0, late: 0, total: 0 };
          const p = pct(st.present, st.total);
          return (
            <div key={s.id} className="flex flex-wrap justify-between items-center gap-2 py-3 border-b last:border-0">
              <span>
                <b>{s.full_name}</b> <span className="text-slate-400 text-sm">· {s.student_id}</span>
                {!val && <span className="ml-2 text-xs font-semibold text-amber-600 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">{t("চিহ্নিত নয়", "Not marked")}</span>}
                <span className="text-sm text-slate-500 block sm:inline sm:ml-2">
                  {t("এই মাসে", "This month")}: {bnNum(st.present, lang)} {t("উপস্থিত", "present")} · {bnNum(st.absent, lang)} {t("অনুপস্থিত", "absent")} · {bnNum(st.late, lang)} {t("দেরি", "late")}
                  {p !== null && <span> · <b>{bnNum(p, lang)}%</b></span>}
                </span>
              </span>
              {staff ? (
                <div className="flex gap-1">{(["present", "absent", "late"] as const).map((stt) => (
                  <button key={stt} onClick={() => setMarks((m) => ({ ...m, [s.id]: stt }))} className={`px-3 py-1 rounded-full text-xs ${val === stt ? "bg-navy text-white" : "bg-slate-100"}`}>{statusLabel(stt)}</button>
                ))}</div>
              ) : <span className="text-sm">{rec ? statusLabel(rec.status) : t("রেকর্ড নেই", "No record")}</span>}
            </div>
          );
        }) : <Empty text={t("এই ব্যাচে কোনো শিক্ষার্থী নেই।", "No students in this batch.")} />}
        {staff && students.length > 0 && (
          <button onClick={save} disabled={saving} className={`${btnPrimary} mt-4`}>
            {saving ? t("সংরক্ষণ হচ্ছে…", "Saving…") : t("উপস্থিতি সংরক্ষণ করুন", "Save attendance")}
          </button>
        )}
      </Card>
      <p className="text-sm text-slate-500">
        {t("সংরক্ষিত", "Saved")}: {bnNum(savedCount, lang)} {t("জন", "students")}
        {savedCount > 0 && <span> · {bnNum(savedPresent, lang)} {t("উপস্থিত", "present")} · {bnNum(savedAbsent, lang)} {t("অনুপস্থিত", "absent")} · {bnNum(savedLate, lang)} {t("দেরি", "late")}</span>}
        {batch?.teacher_id && <span> · {t("শিক্ষক", "Teacher")}: {db.teachers.find((x) => x.id === batch.teacher_id)?.full_name ?? "—"}</span>}
      </p>

      {/* Monthly report */}
      <Card>
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <h2 className="font-bold">{t("মাসিক রিপোর্ট", "Monthly report")}</h2>
          <input type="month" className="border rounded-lg px-3 py-2 bg-white" value={month} onChange={(e) => setMonth(e.target.value)} />
          <span className="text-sm text-slate-500">{batch?.name ?? ""} · {month}</span>
        </div>
        {allBatchStudents.length === 0 ? (
          <Empty text={t("এই ব্যাচে কোনো শিক্ষার্থী নেই।", "No students in this batch.")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-slate-500 border-b">
                <th className="py-2 pr-2">{t("শিক্ষার্থী", "Student")}</th>
                <th className="py-2 pr-2">{t("মোট দিন", "Days")}</th>
                <th className="py-2 pr-2">{t("উপস্থিত", "Present")}</th>
                <th className="py-2 pr-2">{t("অনুপস্থিত", "Absent")}</th>
                <th className="py-2 pr-2">{t("দেরি", "Late")}</th>
                <th className="py-2 pr-2">{t("উপস্থিতি %", "Present %")}</th>
              </tr></thead>
              <tbody>
                {allBatchStudents.map((s) => {
                  const st = monthStats.get(s.id) || { present: 0, absent: 0, late: 0, total: 0 };
                  const p = pct(st.present, st.total);
                  const show = staff || (myStudent && myStudent.id === s.id);
                  if (!show) return null;
                  return (
                    <tr key={s.id} className="border-t">
                      <td className="py-2 pr-2 font-medium">{s.full_name} <span className="text-slate-400 font-normal">· {s.student_id}</span></td>
                      <td className="py-2 pr-2">{bnNum(st.total, lang)}</td>
                      <td className="py-2 pr-2">{bnNum(st.present, lang)}</td>
                      <td className="py-2 pr-2">{bnNum(st.absent, lang)}</td>
                      <td className="py-2 pr-2">{bnNum(st.late, lang)}</td>
                      <td className="py-2 pr-2">
                        {p === null ? "—" : <><b>{bnNum(p, lang)}%</b> <Badge tone={p >= 80 ? "green" : p >= 60 ? "amber" : "red"}>{p >= 80 ? t("ভালো", "Good") : p >= 60 ? t("মাঝারি", "Average") : t("কম", "Low")}</Badge></>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* History */}
      <Card>
        <h2 className="font-bold mb-3">{t("ইতিহাস", "History")} {batch ? `— ${batch.name}` : ""}</h2>
        {history.length === 0 ? (
          <Empty text={t("এই ব্যাচের কোনো উপস্থিতি রেকর্ড নেই।", "No attendance records for this batch.")} />
        ) : (
          <div className="space-y-1">
            {history.map(([d, c]) => (
              <button key={d} onClick={() => { setHistoryDate(d); setDate(d); }} className={`w-full text-left flex flex-wrap justify-between gap-2 py-2 px-2 rounded-lg border-b last:border-0 ${shownDate === d ? "bg-slate-50" : ""}`}>
                <span className="font-medium">{d}</span>
                <span className="text-sm text-slate-500">
                  {bnNum(c.total, lang)} {t("জন", "students")} · {bnNum(c.present, lang)} {t("উপস্থিত", "present")} · {bnNum(c.absent, lang)} {t("অনুপস্থিত", "absent")} · {bnNum(c.late, lang)} {t("দেরি", "late")}
                </span>
              </button>
            ))}
          </div>
        )}
        {historyDate && shownSaved.length > 0 && (
          <div className="mt-3 border-t pt-3">
            <p className="text-sm font-semibold mb-2">{shownDate} — {t("বিস্তারিত", "Details")}</p>
            {shownSaved.map((a) => {
              const s = db.students.find((x) => x.id === a.student_id);
              if (!s) return null;
              if (!staff && myStudent?.id !== s.id) return null;
              return (
                <p key={a.id} className="text-sm py-1 flex justify-between gap-2">
                  <span>{s.full_name} <span className="text-slate-400">· {s.student_id}</span></span>
                  <span>{statusLabel(a.status)}</span>
                </p>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
