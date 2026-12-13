import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import {
  getDB, loadFromSupabase, mutate, uid, teacherSalarySummary, logActivity, isUuid,
  saveTeacherToSupabase, deleteTeacherFromSupabase,
  saveTeacherClassRecordToSupabase, deleteTeacherClassRecordFromSupabase,
  saveTeacherPaymentToSupabase, deleteTeacherPaymentFromSupabase,
  uploadCourseThumbnail,
  type DB,
} from "../lib/store";
import { isConfigured } from "../lib/supabase";
import { bdt, bnNum, todayISO, type Teacher, type TeacherClassRecord, type TeacherPayment, type Expense } from "../lib/demo";
import { saveExpenseToSupabase, deleteExpenseFromSupabase, fetchMyAdminProfileName } from "../lib/finance";
import { Card, Empty, Badge, inputCls, btnPrimary, btnGhost } from "../components/ui";
import { isAdminRole } from "../components/Layout";

type Status = "active" | "on_leave" | "resigned";
type PayMethod = "cash" | "bKash" | "Nagad" | "bank";

const emptyTeacher = (): Omit<Teacher, "id"> => ({
  full_name: "", subject: "", specialization: "", qualification: "",
  phone: "", email: "", address: "", joining_date: "", employment_status: "active",
  assigned_course_ids: [], assigned_batch_ids: [], bio: "", photo_url: "",
});

function statusTone(s?: string): "green" | "amber" | "red" | "slate" {
  return s === "active" ? "green" : s === "on_leave" ? "amber" : s === "resigned" ? "red" : "slate";
}
function statusLabel(s: string | undefined, t: (bn: string, en: string) => string) {
  return s === "active" ? t("সক্রিয়", "Active") : s === "on_leave" ? t("ছুটিতে", "On leave") : s === "resigned" ? t("পদত্যাগ করেছেন", "Resigned") : t("সক্রিয়", "Active");
}
function methodLabel(m: string, t: (bn: string, en: string) => string) {
  return m === "cash" ? t("নগদ", "Cash") : m === "bank" ? t("ব্যাংক", "Bank") : m;
}
function exportCSV(rows: { teacher: string; period: string; classes: number; earned: number; paid: number; due: number }[], filename: string) {
  const header = ["Teacher", "Month/Year", "Classes", "Earned", "Paid", "Due"];
  const esc = (v: string | number) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const lines = [header.map(esc).join(","), ...rows.map((r) => [r.teacher, r.period, r.classes, r.earned, r.paid, r.due].map(esc).join(","))];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
const round2 = (n: number) => Math.round(n * 100) / 100;

export default function Teachers() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | Status>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<Teacher, "id">>(emptyTeacher());
  const [editId, setEditId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoNote, setPhotoNote] = useState("");

  async function onPhotoUpload(file: File) {
    setPhotoUploading(true);
    setPhotoNote("");
    const { url, error } = await uploadCourseThumbnail(file, "teacher-photos");
    setPhotoUploading(false);
    if (url) {
      setForm((p) => ({ ...p, photo_url: url }));
      setPhotoNote(t("ছবি আপলোড হয়েছে।", "Photo uploaded."));
    } else {
      setPhotoNote(error
        ? t(`ছবি আপলোড হয়নি: ${error}`, `Photo upload failed: ${error}`)
        : t("ছবি আপলোড হয়নি — আবার চেষ্টা করুন।", "Photo upload failed — please try again."));
    }
  }
  // Detail-view state
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [crDate, setCrDate] = useState(todayISO());
  const [crBatch, setCrBatch] = useState("");
  const [crSubject, setCrSubject] = useState("");
  const [crDuration, setCrDuration] = useState(60);
  const [crRate, setCrRate] = useState(0);
  const [crNote, setCrNote] = useState("");
  const [crCount, setCrCount] = useState(1);
  const [crEditId, setCrEditId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payDate, setPayDate] = useState(todayISO());
  const [payMethod, setPayMethod] = useState<PayMethod>("cash");
  const [payNote, setPayNote] = useState("");

  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  useEffect(() => { setNote(""); }, [selectedId]);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = isAdminRole(roles);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return db.teachers.filter((x) => {
      if (statusFilter !== "all" && (x.employment_status || "active") !== statusFilter) return false;
      if (!needle) return true;
      return [x.full_name, x.subject, x.specialization || "", x.phone || "", x.email || ""].some((v) => v.toLowerCase().includes(needle));
    });
  }, [db.teachers, q, statusFilter]);

  const selected = selectedId ? db.teachers.find((x) => x.id === selectedId) || null : null;
  const allTime = selected ? teacherSalarySummary(db, selected.id) : null;
  const monthly = selected && month ? teacherSalarySummary(db, selected.id, month) : null;
  const yearlyRows = useMemo(() => {
    if (!selected) return [];
    return Array.from({ length: 12 }, (_, i) => {
      const m = String(i + 1).padStart(2, "0");
      const s = teacherSalarySummary(db, selected.id, m, year);
      return { month: `${year}-${m}`, ...s };
    });
  }, [db, selected, year]);
  const teacherRecords = selected ? db.teacherClassRecords.filter((r) => r.teacher_id === selected.id).sort((a, b) => b.class_date.localeCompare(a.class_date)) : [];
  const teacherPayments = selected ? db.teacherPayments.filter((p) => p.teacher_id === selected.id).sort((a, b) => b.paid_at.localeCompare(a.paid_at)) : [];
  const crAmount = round2((crDuration / 60) * crRate);
  const batchName = (id?: string) => db.batches.find((b) => b.id === id)?.name || db.batches.find((b) => b.id === id)?.code || "—";
  const courseName = (id?: string) => { const c = db.courses.find((x) => x.id === id); return c ? (lang === "bn" ? c.title_bn : c.title_en) : "—"; };
  const refresh = () => setDb({ ...getDB() });
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  function startAdd() { setForm(emptyTeacher()); setEditId(null); setShowForm(true); }
  function startEdit(x: Teacher) {
    setForm({ full_name: x.full_name, subject: x.subject, specialization: x.specialization || "", qualification: x.qualification || "", phone: x.phone || "", email: x.email || "", address: x.address || "", joining_date: x.joining_date || "", employment_status: x.employment_status || "active", assigned_course_ids: x.assigned_course_ids || [], assigned_batch_ids: x.assigned_batch_ids || [], bio: x.bio || "", photo_url: x.photo_url || "" });
    setEditId(x.id); setShowForm(true);
  }

  async function submitTeacher(e: FormEvent) {
    e.preventDefault();
    if (!form.full_name.trim()) return;
    setSaving(true); setNote("");
    const base: Teacher = { ...form, id: editId || uid(), full_name: form.full_name.trim() };
    const realId = await saveTeacherToSupabase(base);
    if (!realId && isConfigured) {
      // Live mode: a failed save must not silently become a local/demo
      // teacher. Show the error and keep the form open to retry.
      setNote(t("Supabase-এ সংরক্ষণ হয়নি — শিক্ষক সংরক্ষিত হয়নি, আবার চেষ্টা করুন।", "Could not save to Supabase — the teacher was not saved, please try again."));
      setSaving(false);
      return;
    }
    if (realId) void logActivity(editId ? "update" : "create", "teacher", realId, { name: base.full_name });
    const finalId = realId || base.id;
    mutate((d) => {
      if (editId) {
        const x = d.teachers.find((y) => y.id === editId);
        if (x) {
          Object.assign(x, base, { id: finalId });
          if (finalId !== editId) {
            d.teacherClassRecords.forEach((r) => { if (r.teacher_id === editId) r.teacher_id = finalId; });
            d.teacherPayments.forEach((p) => { if (p.teacher_id === editId) p.teacher_id = finalId; });
          }
        }
      } else {
        d.teachers.push({ ...base, id: finalId });
      }
    });
    refresh(); setSaving(false);
    if (!realId) setNote(t("Supabase সংযুক্ত নয় — ডেমো মোডে স্থানীয়ভাবে সংরক্ষিত হয়েছে।", "Supabase not connected — saved locally in demo mode."));
    else setNote(t(editId ? "শিক্ষক আপডেট হয়েছে ✓" : "শিক্ষক যোগ করা হয়েছে ✓", editId ? "Teacher updated ✓" : "Teacher added ✓"));
    setForm(emptyTeacher()); setEditId(null); setShowForm(false);
  }

  async function removeTeacher(id: string) {
    if (!confirm(t("এই শিক্ষককে মুছবেন?", "Delete this teacher?"))) return;
    if (isConfigured && isUuid(id)) {
      const ok = await deleteTeacherFromSupabase(id);
      if (!ok) {
        setNote(t("Supabase থেকে শিক্ষক মুছা যায়নি — আবার চেষ্টা করুন।", "Could not delete the teacher from Supabase — please try again."));
        return;
      }
    } else {
      await deleteTeacherFromSupabase(id);
    }
    void logActivity("delete", "teacher", id, {});
    mutate((d) => {
      d.teachers = d.teachers.filter((x) => x.id !== id);
      d.teacherClassRecords = d.teacherClassRecords.filter((r) => r.teacher_id !== id);
      d.teacherPayments = d.teacherPayments.filter((p) => p.teacher_id !== id);
    });
    if (selectedId === id) setSelectedId(null);
    refresh();
  }

  function startEditRecord(r: TeacherClassRecord) {
    setCrEditId(r.id); setCrDate(r.class_date); setCrBatch(r.batch_id || ""); setCrSubject(r.subject);
    setCrDuration(r.duration_min); setCrRate(r.rate_per_class); setCrNote(r.note || ""); setCrCount(1);
  }
  async function submitRecord(e: FormEvent) {
    e.preventDefault();
    if (!selected || !crSubject.trim() || crDuration <= 0) return;
    setSaving(true);
    const batch = db.batches.find((b) => b.id === crBatch);
    // Editing updates the one record; a new entry can record several
    // identical classes at once (QA: 4 classes meant submitting the same
    // form four times).
    const count = crEditId ? 1 : Math.max(1, Math.min(30, Math.floor(crCount) || 1));
    let saved = 0;
    for (let i = 0; i < count; i++) {
      const rec: TeacherClassRecord = {
        id: crEditId || uid(), teacher_id: selected.id, batch_id: crBatch || undefined,
        course_id: batch?.course_id, subject: crSubject.trim(), class_date: crDate,
        duration_min: crDuration, rate_per_class: crRate, amount: crAmount, note: crNote || undefined,
      };
      const realId = await saveTeacherClassRecordToSupabase(rec);
      if (!realId && isConfigured) {
        setNote(t("Supabase-এ সংরক্ষণ হয়নি — ক্লাস রেকর্ড সংরক্ষিত হয়নি, আবার চেষ্টা করুন।", "Could not save to Supabase — the class record was not saved, please try again."));
        setSaving(false);
        return;
      }
      if (realId) void logActivity(crEditId ? "update" : "create", "teacher_class_record", realId, { teacher_id: selected.id, subject: rec.subject });
      const finalId = realId || rec.id;
      mutate((d) => {
        if (crEditId) { const x = d.teacherClassRecords.find((y) => y.id === crEditId); if (x) Object.assign(x, rec, { id: finalId }); }
        else d.teacherClassRecords.push({ ...rec, id: finalId });
      });
      saved++;
    }
    refresh(); setSaving(false);
    if (!isConfigured) setNote(t("Supabase সংযুক্ত নয় — ডেমো মোডে স্থানীয়ভাবে সংরক্ষিত হয়েছে।", "Supabase not connected — saved locally in demo mode."));
    else if (saved > 1) setNote(t(`${saved}টি ক্লাস রেকর্ড সংরক্ষিত হয়েছে ✓`, `${saved} class records saved ✓`));
    setCrEditId(null); setCrSubject(""); setCrDuration(60); setCrRate(0); setCrNote(""); setCrBatch(""); setCrCount(1);
  }
  async function removeRecord(id: string) {
    if (!confirm(t("এই ক্লাস রেকর্ডটি মুছবেন?", "Delete this class record?"))) return;
    if (isConfigured && isUuid(id)) {
      const ok = await deleteTeacherClassRecordFromSupabase(id);
      if (!ok) {
        setNote(t("Supabase থেকে ক্লাস রেকর্ড মুছা যায়নি — আবার চেষ্টা করুন।", "Could not delete the class record from Supabase — please try again."));
        return;
      }
    } else {
      await deleteTeacherClassRecordFromSupabase(id);
    }
    void logActivity("delete", "teacher_class_record", id, {});
    mutate((d) => { d.teacherClassRecords = d.teacherClassRecords.filter((r) => r.id !== id); });
    refresh();
  }

  async function submitPayment(e: FormEvent) {
    e.preventDefault();
    if (!selected || payAmount <= 0) return;
    setSaving(true);
    const pay: TeacherPayment = {
      id: uid(), teacher_id: selected.id, amount: payAmount, paid_at: payDate,
      method: payMethod, note: payNote || undefined,
      receipt_no: "RCP-T-" + Date.now().toString().slice(-6),
    };
    const realId = await saveTeacherPaymentToSupabase(pay);
    if (!realId && isConfigured) {
      setNote(t("Supabase-এ সংরক্ষণ হয়নি — পেমেন্ট সংরক্ষিত হয়নি, আবার চেষ্টা করুন।", "Could not save to Supabase — the payment was not saved, please try again."));
      setSaving(false);
      return;
    }
    if (realId) void logActivity("create", "teacher_payment", realId, { teacher_id: selected.id, amount: pay.amount });
    const finalId = realId || pay.id;
    mutate((d) => { d.teacherPayments.push({ ...pay, id: finalId }); });
    // A teacher salary payment IS a cash expense: mirror it into the
    // expense accounts (category শিক্ষক পেমেন্ট, linked to this teacher) so
    // Finance মোট ব্যয় / লাভ and the ব্যয় হিসাব list agree with the salary
    // system. QA found the payment invisible in profit before this.
    const expense: Expense = {
      id: uid(), title: `${t("শিক্ষক পেমেন্ট", "Teacher payment")} — ${selected.full_name}`,
      category: "teacher_payment", amount: pay.amount, date: pay.paid_at, method: pay.method,
      note: pay.note, receipt_no: pay.receipt_no, paid_to: selected.full_name, teacher_id: selected.id,
      // The mirrored expense counts under the admin who recorded the
      // teacher payment, like an expense entered on the Expenses page —
      // under their admin profile name.
      created_by: session?.user.id,
      created_by_name: (await fetchMyAdminProfileName(session)) || undefined,
    };
    const expId = await saveExpenseToSupabase(expense);
    if (expId) {
      mutate((d) => { d.expenses.unshift({ ...expense, id: expId }); });
    } else if (isConfigured) {
      setNote(t("পেমেন্ট সংরক্ষিত হয়েছে, কিন্তু ব্যয় হিসাবে যোগ করা যায়নি — ব্যয় হিসাব পাতায় দেখে নিন।", "Payment saved, but it could not be added to the expense accounts — please check the Expenses page."));
    }
    refresh(); setSaving(false);
    if (!realId) setNote(t("Supabase সংযুক্ত নয় — ডেমো মোডে স্থানীয়ভাবে সংরক্ষিত হয়েছে।", "Supabase not connected — saved locally in demo mode."));
    setPayAmount(0); setPayNote("");
  }
  async function removePayment(id: string) {
    if (!confirm(t("এই পেমেন্টটি মুছবেন?", "Delete this payment?"))) return;
    if (isConfigured && isUuid(id)) {
      const ok = await deleteTeacherPaymentFromSupabase(id);
      if (!ok) {
        setNote(t("Supabase থেকে পেমেন্ট মুছা যায়নি — আবার চেষ্টা করুন।", "Could not delete the payment from Supabase — please try again."));
        return;
      }
    } else {
      await deleteTeacherPaymentFromSupabase(id);
    }
    void logActivity("delete", "teacher_payment", id, {});
    // Also remove the mirrored expense row (same receipt number), so the
    // books stay consistent after a payment is deleted.
    const mirrored = db.expenses.filter((e) => e.category === "teacher_payment" && e.receipt_no && e.receipt_no === db.teacherPayments.find((p) => p.id === id)?.receipt_no);
    for (const e of mirrored) {
      if (isConfigured && isUuid(e.id)) await deleteExpenseFromSupabase(e.id);
    }
    mutate((d) => {
      d.teacherPayments = d.teacherPayments.filter((p) => p.id !== id);
      if (mirrored.length) d.expenses = d.expenses.filter((e) => !mirrored.some((m) => m.id === e.id));
    });
    refresh();
  }

  function doExportCSV() {
    if (!selected) return;
    const rows = yearlyRows.map((r) => ({ teacher: selected.full_name, period: r.month, classes: r.classCount, earned: r.totalEarned, paid: r.totalPaid, due: r.due }));
    if (monthly && month) rows.unshift({ teacher: selected.full_name, period: month, classes: monthly.classCount, earned: monthly.totalEarned, paid: monthly.totalPaid, due: monthly.due });
    exportCSV(rows, `teacher-salary-${selected.full_name.replace(/\s+/g, "-")}-${year}.csv`);
  }

  const avatar = (x: Teacher, size = "w-10 h-10") => x.photo_url
    ? <img src={x.photo_url} alt={x.full_name} loading="lazy" decoding="async" className={`${size} rounded-full object-cover`} />
    : <div className={`${size} rounded-full bg-royal/10 text-royal grid place-items-center font-bold`}>{x.full_name?.[0] || "?"}</div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy">{t("শিক্ষক", "Teachers")}</h1>
        {staff && !selected && <button className={btnPrimary} onClick={startAdd}>{t("নতুন শিক্ষক যোগ করুন", "Add teacher")}</button>}
        {selected && <button className={btnGhost} onClick={() => setSelectedId(null)}>← {t("সব শিক্ষক", "All teachers")}</button>}
      </div>
      {note && <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{note}</p>}

      {!selected && (
        <>
          <div className="flex flex-wrap gap-3">
            <input className={inputCls + " max-w-sm"} placeholder={t("খুঁজুন — নাম / বিষয় / ফোন", "Search — name / subject / phone")} value={q} onChange={(e) => setQ(e.target.value)} />
            <select className={inputCls + " max-w-[220px]"} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | Status)}>
              <option value="all">{t("সব অবস্থা", "All statuses")}</option>
              <option value="active">{t("সক্রিয়", "Active")}</option>
              <option value="on_leave">{t("ছুটিতে", "On leave")}</option>
              <option value="resigned">{t("পদত্যাগ করেছেন", "Resigned")}</option>
            </select>
          </div>

          {staff && showForm && (
            <Card>
              <h2 className="font-bold mb-3">{editId ? t("শিক্ষক সম্পাদনা", "Edit teacher") : t("নতুন শিক্ষক যোগ করুন", "Add teacher")}</h2>
              <form onSubmit={submitTeacher} className="grid sm:grid-cols-2 gap-3">
                <input className={inputCls} placeholder={t("নাম *", "Name *")} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
                <input className={inputCls} placeholder={t("বিষয়", "Subject")} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
                <input className={inputCls} placeholder={t("বিশেষায়ণ", "Specialization")} value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} />
                <input className={inputCls} placeholder={t("যোগ্যতা", "Qualification")} value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} />
                <input className={inputCls} placeholder={t("ফোন", "Phone")} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                <input className={inputCls} placeholder={t("ইমেইল", "Email")} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                <input className={inputCls} placeholder={t("ঠিকানা", "Address")} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                <label className="text-sm text-slate-500 flex flex-col gap-1">{t("যোগদানের তারিখ", "Joining date")}
                  <input className={inputCls} type="date" value={form.joining_date} onChange={(e) => setForm({ ...form, joining_date: e.target.value })} />
                </label>
                <select className={inputCls} value={form.employment_status} onChange={(e) => setForm({ ...form, employment_status: e.target.value as Status })}>
                  <option value="active">{t("সক্রিয়", "Active")}</option>
                  <option value="on_leave">{t("ছুটিতে", "On leave")}</option>
                  <option value="resigned">{t("পদত্যাগ করেছেন", "Resigned")}</option>
                </select>
                <div className="sm:col-span-2">
                  <label className="text-sm font-medium">{t("ছবি", "Photo")}</label>
                  <label className="mt-1 flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-medium text-navy cursor-pointer hover:bg-slate-100">
                    {photoUploading ? t("আপলোড হচ্ছে…", "Uploading…") : t("ডিভাইস থেকে ছবি আপলোড করুন", "Upload a photo from your device")}
                    <input type="file" accept="image/*" className="hidden" disabled={photoUploading} onChange={(e) => { const f = e.target.files?.[0]; if (f) void onPhotoUpload(f); e.target.value = ""; }} />
                  </label>
                  {form.photo_url && <img src={form.photo_url} alt="" loading="lazy" decoding="async" className="mt-2 w-14 h-14 rounded-full object-cover bg-slate-100" />}
                  {photoNote && <p className="text-xs text-slate-500 mt-1">{photoNote}</p>}
                </div>
                <div className="sm:col-span-2">
                  <p className="text-sm font-semibold mb-1">{t("নির্ধারিত কোর্স", "Assigned courses")}</p>
                  <div className="flex flex-wrap gap-3">
                    {db.courses.length ? db.courses.map((c) => (
                      <label key={c.id} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={(form.assigned_course_ids || []).includes(c.id)} onChange={() => setForm({ ...form, assigned_course_ids: toggle(form.assigned_course_ids || [], c.id) })} />{lang === "bn" ? c.title_bn : c.title_en}</label>
                    )) : <span className="text-sm text-slate-400">{t("কোনো কোর্স নেই।", "No courses.")}</span>}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-sm font-semibold mb-1">{t("নির্ধারিত ব্যাচ", "Assigned batches")}</p>
                  <div className="flex flex-wrap gap-3">
                    {db.batches.length ? db.batches.map((b) => (
                      <label key={b.id} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={(form.assigned_batch_ids || []).includes(b.id)} onChange={() => setForm({ ...form, assigned_batch_ids: toggle(form.assigned_batch_ids || [], b.id) })} />{b.name} ({b.code})</label>
                    )) : <span className="text-sm text-slate-400">{t("কোনো ব্যাচ নেই।", "No batches.")}</span>}
                  </div>
                </div>
                <textarea className={inputCls + " sm:col-span-2"} placeholder={t("পরিচিতি", "Bio")} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} rows={3} />
                <div className="sm:col-span-2 flex gap-2">
                  <button className={btnPrimary} disabled={saving}>{saving ? t("সংরক্ষণ হচ্ছে...", "Saving...") : editId ? t("সংরক্ষণ", "Save") : t("যোগ করুন", "Add")}</button>
                  <button type="button" className={btnGhost} onClick={() => { setShowForm(false); setEditId(null); }}>{t("বাতিল", "Cancel")}</button>
                </div>
              </form>
            </Card>
          )}

          <Card>
            {filtered.length ? filtered.map((x) => {
              const s = teacherSalarySummary(db, x.id);
              return (
                <div key={x.id} className="flex flex-wrap justify-between gap-3 py-3 border-b last:border-0 cursor-pointer hover:bg-slate-50 rounded-lg px-1" onClick={() => setSelectedId(x.id)}>
                  <div className="flex items-center gap-3">
                    {avatar(x)}
                    <div>
                      <b>{x.full_name}</b>{" "}
                      <Badge tone={statusTone(x.employment_status)}>{statusLabel(x.employment_status, t)}</Badge>
                      <p className="text-sm text-slate-500">{x.subject}{x.specialization ? ` · ${x.specialization}` : ""} · {x.phone || ""}</p>
                      {x.qualification || x.joining_date ? <p className="text-xs text-slate-400">{x.qualification || ""}{x.qualification && x.joining_date ? " · " : ""}{x.joining_date ? `${t("যোগদান", "Joined")}: ${x.joining_date}` : ""}</p> : null}
                      <p className="text-xs text-slate-400">{x.email || ""}</p>
                      <p className="text-xs text-slate-500 mt-1">
                        {t("আয়", "Earned")}: {bdt(s.totalEarned, lang)} · {t("পরিশোধিত", "Paid")}: {bdt(s.totalPaid, lang)} · {t("বাকি", "Due")}: {bdt(s.due, lang)} · {t("ক্লাস", "Classes")}: {bnNum(s.classCount, lang)}
                      </p>
                    </div>
                  </div>
                  {staff && (
                    <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                      <button className={btnGhost} onClick={() => startEdit(x)}>{t("সম্পাদনা", "Edit")}</button>
                      <button className={btnGhost} onClick={() => removeTeacher(x.id)}>{t("মুছুন", "Delete")}</button>
                    </div>
                  )}
                </div>
              );
            }) : <Empty text={t("কোনো শিক্ষক নেই।", "No teachers.")} />}
          </Card>
        </>
      )}

      {selected && allTime && (
        <div className="space-y-5">
          <Card>
            <div className="flex flex-wrap gap-4 items-start justify-between">
              <div className="flex gap-4">
                {avatar(selected, "w-16 h-16")}
                <div>
                  <h2 className="text-xl font-bold">{selected.full_name}</h2>
                  <p className="text-sm text-slate-500">{selected.subject}{selected.specialization ? ` · ${selected.specialization}` : ""}</p>
                  <Badge tone={statusTone(selected.employment_status)}>{statusLabel(selected.employment_status, t)}</Badge>
                  <p className="text-sm text-slate-500 mt-2">{selected.phone || ""}{selected.email ? ` · ${selected.email}` : ""}</p>
                  {selected.address && <p className="text-sm text-slate-500">{selected.address}</p>}
                  <p className="text-sm text-slate-500">{selected.qualification ? `${t("যোগ্যতা", "Qualification")}: ${selected.qualification} · ` : ""}{selected.joining_date ? `${t("যোগদান", "Joined")}: ${selected.joining_date}` : ""}</p>
                  {selected.bio && <p className="text-sm text-slate-600 mt-1">{selected.bio}</p>}
                </div>
              </div>
              {staff && (
                <div className="flex gap-2">
                  <button className={btnGhost} onClick={() => { startEdit(selected); setSelectedId(null); }}>{t("সম্পাদনা", "Edit")}</button>
                  <button className={btnGhost} onClick={() => removeTeacher(selected.id)}>{t("মুছুন", "Delete")}</button>
                </div>
              )}
            </div>
            <div className="mt-4 grid sm:grid-cols-2 gap-3 text-sm">
              <div><b>{t("নির্ধারিত কোর্স", "Assigned courses")}:</b> {(selected.assigned_course_ids || []).length ? (selected.assigned_course_ids || []).map(courseName).join(", ") : "—"}</div>
              <div><b>{t("নির্ধারিত ব্যাচ", "Assigned batches")}:</b> {(selected.assigned_batch_ids || []).length ? (selected.assigned_batch_ids || []).map(batchName).join(", ") : "—"}</div>
            </div>
          </Card>

          <Card>
            <div className="flex flex-wrap justify-between items-center gap-3 mb-3">
              <h2 className="font-bold">{t("বেতন বিবরণী", "Salary statement")}</h2>
              <button className="bg-emerald text-white px-4 py-2 rounded-lg text-sm font-semibold hover:opacity-90" onClick={doExportCSV}>↓ {t("CSV এক্সপোর্ট", "Export CSV")}</button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-center">
              <div className="bg-slate-50 rounded-lg p-3"><p className="text-xs text-slate-500">{t("মোট আয়", "Total earned")}</p><b>{bdt(allTime.totalEarned, lang)}</b></div>
              <div className="bg-slate-50 rounded-lg p-3"><p className="text-xs text-slate-500">{t("মোট পরিশোধিত", "Total paid")}</p><b>{bdt(allTime.totalPaid, lang)}</b></div>
              <div className="bg-slate-50 rounded-lg p-3"><p className="text-xs text-slate-500">{t("বাকি", "Due")}</p><b>{bdt(allTime.due, lang)}</b></div>
              <div className="bg-slate-50 rounded-lg p-3"><p className="text-xs text-slate-500">{t("ক্লাস", "Classes")}</p><b>{bnNum(allTime.classCount, lang)}</b></div>
              <div className="bg-slate-50 rounded-lg p-3"><p className="text-xs text-slate-500">{t("মোট মিনিট", "Total minutes")}</p><b>{bnNum(allTime.totalMinutes, lang)}</b></div>
            </div>
            <div className="mt-4 flex flex-wrap gap-3 items-end">
              <label className="text-sm text-slate-500 flex flex-col gap-1">{t("মাসিক রিপোর্ট (YYYY-MM)", "Monthly report (YYYY-MM)")}
                <input className={inputCls} type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
              </label>
              <label className="text-sm text-slate-500 flex flex-col gap-1">{t("বছর", "Year")}
                <input className={inputCls} type="number" value={year} onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())} />
              </label>
            </div>
            {monthly && (
              <p className="mt-3 text-sm">
                {t("মাস", "Month")} {month}: {t("আয়", "Earned")} <b>{bdt(monthly.totalEarned, lang)}</b> · {t("পরিশোধিত", "Paid")} <b>{bdt(monthly.totalPaid, lang)}</b> · {t("বাকি", "Due")} <b>{bdt(monthly.due, lang)}</b> · {t("ক্লাস", "Classes")} <b>{bnNum(monthly.classCount, lang)}</b> · {t("মিনিট", "Minutes")} <b>{bnNum(monthly.totalMinutes, lang)}</b>
              </p>
            )}
            <h3 className="font-semibold mt-4 mb-2">{t("বার্ষিক রিপোর্ট", "Yearly report")} — {bnNum(year, lang)}</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[520px]">
                <thead><tr className="text-left border-b"><th className="py-2">{t("মাস", "Month")}</th><th>{t("ক্লাস", "Classes")}</th><th>{t("আয়", "Earned")}</th><th>{t("পরিশোধিত", "Paid")}</th><th>{t("বাকি", "Due")}</th></tr></thead>
                <tbody>
                  {yearlyRows.map((r) => (
                    <tr key={r.month} className="border-b last:border-0"><td className="py-2">{r.month}</td><td>{bnNum(r.classCount, lang)}</td><td>{bdt(r.totalEarned, lang)}</td><td>{bdt(r.totalPaid, lang)}</td><td>{bdt(r.due, lang)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <h2 className="font-bold mb-3">{t("ক্লাস রেকর্ড", "Class records")}</h2>
            {staff && (
              <form onSubmit={submitRecord} className="grid sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-4">
                <input className={inputCls} type="date" value={crDate} onChange={(e) => setCrDate(e.target.value)} required />
                <select className={inputCls} value={crBatch} onChange={(e) => setCrBatch(e.target.value)}>
                  <option value="">{t("ব্যাচ", "Batch")}</option>
                  {db.batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
                </select>
                <input className={inputCls} placeholder={t("বিষয়", "Subject")} value={crSubject} onChange={(e) => setCrSubject(e.target.value)} required />
                <input className={inputCls} type="number" min={1} placeholder={t("সময় (মিনিট)", "Duration (min)")} value={crDuration} onChange={(e) => setCrDuration(Number(e.target.value) || 0)} required />
                <input className={inputCls} type="number" min={0} step="0.01" placeholder={t("প্রতি ক্লাস হার (৳)", "Rate per class (৳)")} value={crRate} onChange={(e) => setCrRate(Number(e.target.value) || 0)} required />
                <input className={inputCls} type="number" min={1} max={30} placeholder={t("ক্লাস সংখ্যা", "No. of classes")} value={crCount} onChange={(e) => setCrCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} disabled={!!crEditId} />
                <input className={inputCls} placeholder={t("নোট", "Note")} value={crNote} onChange={(e) => setCrNote(e.target.value)} />
                <div className="sm:col-span-3 lg:col-span-6 flex items-center gap-3">
                  <span className="text-sm text-slate-500">{t("পরিমাণ", "Amount")}: <b>{bdt(crAmount, lang)}</b> ({t("স্বয়ংক্রিয়", "auto")}){crCount > 1 && !crEditId ? <> · {t("মোট", "Total")}: <b>{bdt(crAmount * crCount, lang)}</b> ({bnNum(crCount, lang)} {t("ক্লাস", "classes")})</> : null}</span>
                  <button className={btnPrimary} disabled={saving}>{crEditId ? t("আপডেট", "Update") : t("যোগ করুন", "Add")}</button>
                  {crEditId && <button type="button" className={btnGhost} onClick={() => { setCrEditId(null); setCrSubject(""); setCrDuration(60); setCrRate(0); setCrNote(""); setCrCount(1); }}>{t("বাতিল", "Cancel")}</button>}
                </div>
              </form>
            )}
            {teacherRecords.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[640px]">
                  <thead><tr className="text-left border-b"><th className="py-2">{t("তারিখ", "Date")}</th><th>{t("ব্যাচ", "Batch")}</th><th>{t("বিষয়", "Subject")}</th><th>{t("সময়", "Duration")}</th><th>{t("হার", "Rate")}</th><th>{t("পরিমাণ", "Amount")}</th>{staff && <th></th>}</tr></thead>
                  <tbody>
                    {teacherRecords.map((r) => (
                      <tr key={r.id} className="border-b last:border-0">
                        <td className="py-2">{r.class_date}</td><td>{batchName(r.batch_id)}</td><td>{r.subject}</td>
                        <td>{bnNum(r.duration_min, lang)} {t("মিনিট", "min")}</td><td>{bdt(r.rate_per_class, lang)}</td><td>{bdt(r.amount, lang)}</td>
                        {staff && <td className="text-right"><button className="text-royal text-xs mr-2" onClick={() => startEditRecord(r)}>{t("সম্পাদনা", "Edit")}</button><button className="text-red-600 text-xs" onClick={() => removeRecord(r.id)}>{t("মুছুন", "Delete")}</button></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty text={t("কোনো ক্লাস রেকর্ড নেই।", "No class records.")} />}
          </Card>

          <Card>
            <h2 className="font-bold mb-3">{t("পেমেন্ট ইতিহাস", "Payment history")}</h2>
            {staff && (
              <form onSubmit={submitPayment} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2 mb-4">
                <input className={inputCls} type="number" min={1} step="0.01" placeholder={t("পরিমাণ (৳)", "Amount (৳)")} value={payAmount || ""} onChange={(e) => setPayAmount(Number(e.target.value) || 0)} required />
                <input className={inputCls} type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required />
                <select className={inputCls} value={payMethod} onChange={(e) => setPayMethod(e.target.value as PayMethod)}>
                  <option value="cash">{t("নগদ", "Cash")}</option><option value="bKash">bKash</option><option value="Nagad">Nagad</option><option value="bank">{t("ব্যাংক", "Bank")}</option>
                </select>
                <input className={inputCls} placeholder={t("নোট", "Note")} value={payNote} onChange={(e) => setPayNote(e.target.value)} />
                <button className={btnPrimary} disabled={saving}>{t("পেমেন্ট যোগ করুন", "Add payment")}</button>
              </form>
            )}
            {teacherPayments.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[560px]">
                  <thead><tr className="text-left border-b"><th className="py-2">{t("তারিখ", "Date")}</th><th>{t("পরিমাণ", "Amount")}</th><th>{t("মাধ্যম", "Method")}</th><th>{t("রসিদ", "Receipt")}</th><th>{t("নোট", "Note")}</th>{staff && <th></th>}</tr></thead>
                  <tbody>
                    {teacherPayments.map((p) => (
                      <tr key={p.id} className="border-b last:border-0">
                        <td className="py-2">{p.paid_at}</td><td>{bdt(p.amount, lang)}</td><td>{methodLabel(p.method, t)}</td><td>{p.receipt_no || "—"}</td><td>{p.note || "—"}</td>
                        {staff && <td className="text-right"><button className="text-red-600 text-xs" onClick={() => removePayment(p.id)}>{t("মুছুন", "Delete")}</button></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty text={t("কোনো পেমেন্ট নেই।", "No payments.")} />}
          </Card>
        </div>
      )}
    </div>
  );
}
