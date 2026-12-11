import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, resetDemo, type DB } from "../lib/store";
import { supabase, isConfigured } from "../lib/supabase";
import { uploadCMSImage } from "../lib/cms";
import { Card, inputCls, btnPrimary, btnGhost } from "../components/ui";
import { canPerm } from "../lib/permissions";

// System Settings — super_admin only (an admin needs the can_settings
// permission; everyone else is sent back to the dashboard). Values are
// persisted per key to the system_settings table (016) as one row per key,
// and hero/contact keys are ALSO kept in website_settings as before, so the
// public homepage keeps reading them. Local demo fallback via db.settings.
// No real coaching details are hardcoded here — defaults come from the
// current demo/local settings or an empty form.

interface GradeRow { grade: string; min: number; gpa: number; }
const DEFAULT_GRADES: GradeRow[] = [
  { grade: "A+", min: 80, gpa: 5.0 },
  { grade: "A", min: 70, gpa: 4.0 },
  { grade: "A-", min: 60, gpa: 3.5 },
  { grade: "B", min: 50, gpa: 3.0 },
  { grade: "C", min: 40, gpa: 2.0 },
  { grade: "D", min: 33, gpa: 1.0 },
  { grade: "F", min: 0, gpa: 0.0 },
];

interface SysForm {
  name: string; logo_url: string; favicon_url: string; phone: string; email: string; address: string;
  session_name: string; current_academic_year_id: string; student_id_prefix: string; student_id_include_year: boolean; admission_open: boolean;
  currency: string; admission_fee_default: string; installment_allowed: boolean;
  grades: GradeRow[];
  notif_in_app: boolean; payment_reminder_days: string; exam_reminder: boolean;
  hero_bn: string; hero_en: string; show_courses: boolean; show_teachers: boolean; show_notices: boolean; show_quiz: boolean; footer_text: string;
}

function defaultsFrom(db: DB): SysForm {
  const s = db.settings;
  const year = new Date().getFullYear();
  return {
    name: "", logo_url: "", favicon_url: "", phone: s.phone, email: s.email, address: s.address,
    session_name: `${year}-${String(year + 1).slice(2)}`, current_academic_year_id: db.academicYears.find((y) => y.is_current)?.id ?? "",
    student_id_prefix: "STU", student_id_include_year: true, admission_open: true,
    currency: "BDT", admission_fee_default: "", installment_allowed: true,
    grades: DEFAULT_GRADES.map((g) => ({ ...g })),
    notif_in_app: true, payment_reminder_days: "3", exam_reminder: true,
    hero_bn: s.hero_bn, hero_en: s.hero_en,
    show_courses: true, show_teachers: true, show_notices: true, show_quiz: true, footer_text: "",
  };
}

const CURRENCIES = ["BDT", "USD", "INR", "EUR"];

export default function Settings() {
  const { session, roles, loading, perms } = useAuth();
  const { t } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [form, setForm] = useState<SysForm>(() => defaultsFrom(getDB()));
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [faviconUploading, setFaviconUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState("");

  async function onImageUpload(file: File, field: "logo_url" | "favicon_url") {
    const setBusy = field === "logo_url" ? setLogoUploading : setFaviconUploading;
    setBusy(true);
    setUploadNote("");
    const { url, error } = await uploadCMSImage(file);
    setBusy(false);
    if (url) {
      set(field, url);
      setUploadNote(t("ছবি আপলোড হয়েছে।", "Image uploaded."));
    } else {
      setUploadNote(error
        ? t(`ছবি আপলোড হয়নি: ${error}`, `Image upload failed: ${error}`)
        : t("ছবি আপলোড হয়নি — আবার চেষ্টা করুন।", "Image upload failed — please try again."));
    }
  }

  // Load academic years (for the current-year select) + saved settings:
  // system_settings first, then website_settings hero/contact as before.
  useEffect(() => {
    loadFromSupabase().then((d) => { if (d) { setDb({ ...d }); setForm((f) => ({ ...f, current_academic_year_id: f.current_academic_year_id || d.academicYears.find((y) => y.is_current)?.id || "" })); } });
    if (!isConfigured || !supabase) return;
    (async () => {
      const { data, error } = await supabase.from("system_settings").select("key, value");
      if (!error && data?.length) {
        const m: Record<string, any> = {};
        data.forEach((r: any) => { m[r.key] = r.value || {}; });
        setForm((f) => ({
          ...f,
          ...(m.identity ? { name: m.identity.name ?? f.name, logo_url: m.identity.logo_url ?? f.logo_url, favicon_url: m.identity.favicon_url ?? f.favicon_url, phone: m.identity.phone ?? f.phone, email: m.identity.email ?? f.email, address: m.identity.address ?? f.address } : {}),
          ...(m.academic ? { session_name: m.academic.session_name ?? f.session_name, current_academic_year_id: m.academic.current_academic_year_id ?? f.current_academic_year_id, student_id_prefix: m.academic.student_id_prefix ?? f.student_id_prefix, student_id_include_year: m.academic.student_id_include_year ?? f.student_id_include_year, admission_open: m.academic.admission_open ?? f.admission_open } : {}),
          ...(m.payment ? { currency: m.payment.currency ?? f.currency, admission_fee_default: m.payment.admission_fee_default != null ? String(m.payment.admission_fee_default) : f.admission_fee_default, installment_allowed: m.payment.installment_allowed ?? f.installment_allowed } : {}),
          ...(m.grading && Array.isArray(m.grading.scale) ? { grades: m.grading.scale.map((g: any) => ({ grade: String(g.grade ?? ""), min: Number(g.min ?? 0), gpa: Number(g.gpa ?? 0) })) } : {}),
          ...(m.notifications ? { notif_in_app: m.notifications.in_app_enabled ?? f.notif_in_app, payment_reminder_days: m.notifications.payment_reminder_days != null ? String(m.notifications.payment_reminder_days) : f.payment_reminder_days, exam_reminder: m.notifications.exam_reminder ?? f.exam_reminder } : {}),
          ...(m.homepage ? { hero_bn: m.homepage.hero_bn ?? f.hero_bn, hero_en: m.homepage.hero_en ?? f.hero_en, show_courses: m.homepage.show_courses ?? f.show_courses, show_teachers: m.homepage.show_teachers ?? f.show_teachers, show_notices: m.homepage.show_notices ?? f.show_notices, show_quiz: m.homepage.show_quiz ?? f.show_quiz, footer_text: m.homepage.footer_text ?? f.footer_text } : {}),
        }));
      }
      // website_settings stays the source of truth for hero/contact.
      const ws = await supabase.from("website_settings").select("*");
      if (!ws.error && ws.data?.length) {
        const m: any = {}; ws.data.forEach((r: any) => (m[r.key] = r.value));
        setForm((f) => ({
          ...f,
          ...(m.hero ? { hero_bn: m.hero.bn || f.hero_bn, hero_en: m.hero.en || f.hero_en } : {}),
          ...(m.contact ? { phone: m.contact.phone || f.phone, email: m.contact.email || f.email, address: m.contact.address || f.address } : {}),
        }));
      }
    })();
  }, []);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  // Super_admin always passes (canPerm); an admin needs can_settings.
  if (!canPerm(perms, "can_settings", roles)) return <Navigate to="/dashboard" replace />;

  const set = <K extends keyof SysForm>(k: K, v: SysForm[K]) => setForm((p) => ({ ...p, [k]: v }));
  const setGrade = (i: number, k: "min" | "gpa", v: number) =>
    setForm((p) => ({ ...p, grades: p.grades.map((g, j) => (j === i ? { ...g, [k]: v } : g)) }));

  async function save() {
    setSaving(true); setMsg("");
    // Local demo fallback (hero/contact, as before).
    mutate((d) => { d.settings = { hero_bn: form.hero_bn, hero_en: form.hero_en, phone: form.phone, email: form.email, address: form.address }; });
    if (isConfigured && supabase) {
      const rows: { key: string; value: Record<string, unknown> }[] = [
        { key: "identity", value: { name: form.name, logo_url: form.logo_url, favicon_url: form.favicon_url, phone: form.phone, email: form.email, address: form.address } },
        { key: "academic", value: { session_name: form.session_name, current_academic_year_id: form.current_academic_year_id || null, student_id_prefix: form.student_id_prefix, student_id_include_year: form.student_id_include_year, admission_open: form.admission_open } },
        { key: "payment", value: { currency: form.currency, admission_fee_default: form.admission_fee_default === "" ? null : Number(form.admission_fee_default) || 0, installment_allowed: form.installment_allowed } },
        { key: "grading", value: { scale: form.grades } },
        { key: "notifications", value: { in_app_enabled: form.notif_in_app, payment_reminder_days: Number(form.payment_reminder_days) || 0, exam_reminder: form.exam_reminder } },
        { key: "homepage", value: { hero_bn: form.hero_bn, hero_en: form.hero_en, show_courses: form.show_courses, show_teachers: form.show_teachers, show_notices: form.show_notices, show_quiz: form.show_quiz, footer_text: form.footer_text } },
      ];
      let firstError: string | null = null;
      for (const r of rows) {
        const { error } = await supabase.from("system_settings").upsert(r);
        if (error && !firstError) firstError = error.message;
      }
      // Hero/contact also in website_settings, as before.
      const { error: heroErr } = await supabase.from("website_settings").upsert({ key: "hero", value: { bn: form.hero_bn, en: form.hero_en } });
      if (heroErr && !firstError) firstError = heroErr.message;
      const { error: contactErr } = await supabase.from("website_settings").upsert({ key: "contact", value: { phone: form.phone, email: form.email, address: form.address } });
      if (contactErr && !firstError) firstError = contactErr.message;
      if (firstError) {
        setSaving(false);
        return setMsg(t("Supabase-এ সংরক্ষণ হয়নি", "Could not save to Supabase") + ": " + firstError);
      }
    }
    setSaving(false);
    setMsg(t("সংরক্ষণ হয়েছে।", "Saved."));
  }

  const Toggle = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
    <label className="flex items-center justify-between gap-3 text-sm py-1">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-royal" />
    </label>
  );

  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-2xl font-bold text-navy">{t("সিস্টেম সেটিংস", "System Settings")}</h1>
      <p className="text-sm text-slate-500">{t("কোচিংয়ের পরিচয়, শিক্ষাবর্ষ, পেমেন্ট, গ্রেডিং, নোটিফিকেশন ও হোমপেজ — সব সেটিংস এখান থেকে বদলান। শুধু সুপার অ্যাডমিন এই পাতা দেখতে পারেন।", "Coaching identity, academic session, payments, grading, notifications and homepage — change them all here. Only a super admin can see this page.")}</p>

      <Card><h2 className="font-bold mb-3">{t("কোচিংয়ের পরিচয়", "Coaching identity")}</h2>
        <div className="space-y-3">
          <label className="text-sm font-medium">{t("কোচিংয়ের নাম", "Coaching name")}</label>
          <input className={inputCls} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder={t("যেমন: কনটেস্ট কোচিং", "e.g. Contest Coaching")} />
          <label className="text-sm font-medium">{t("লোগো", "Logo")}</label>
          <div>
            <label className="mt-1 flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-medium text-navy cursor-pointer hover:bg-slate-100">
              {logoUploading ? t("আপলোড হচ্ছে…", "Uploading…") : t("ডিভাইস থেকে লোগো আপলোড করুন", "Upload a logo from your device")}
              <input type="file" accept="image/*" className="hidden" disabled={logoUploading} onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImageUpload(f, "logo_url"); e.target.value = ""; }} />
            </label>
            {form.logo_url && <img src={form.logo_url} alt="" loading="lazy" decoding="async" className="mt-2 h-14 w-auto max-w-full object-contain rounded-lg bg-slate-100 px-2" />}
          </div>
          <label className="text-sm font-medium">{t("ফেভিকন", "Favicon")}</label>
          <div>
            <label className="mt-1 flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-medium text-navy cursor-pointer hover:bg-slate-100">
              {faviconUploading ? t("আপলোড হচ্ছে…", "Uploading…") : t("ডিভাইস থেকে ফেভিকন আপলোড করুন", "Upload a favicon from your device")}
              <input type="file" accept="image/*" className="hidden" disabled={faviconUploading} onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImageUpload(f, "favicon_url"); e.target.value = ""; }} />
            </label>
            {form.favicon_url && <img src={form.favicon_url} alt="" loading="lazy" decoding="async" className="mt-2 h-8 w-8 object-contain rounded bg-slate-100" />}
            {uploadNote && <p className="text-xs text-slate-500 mt-2">{uploadNote}</p>}
          </div>
          <label className="text-sm font-medium">{t("ফোন", "Phone")}</label>
          <input className={inputCls} value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          <label className="text-sm font-medium">{t("ইমেইল", "Email")}</label>
          <input className={inputCls} value={form.email} onChange={(e) => set("email", e.target.value)} />
          <label className="text-sm font-medium">{t("ঠিকানা", "Address")}</label>
          <input className={inputCls} value={form.address} onChange={(e) => set("address", e.target.value)} />
        </div>
      </Card>

      <Card><h2 className="font-bold mb-3">{t("শিক্ষাবর্ষ", "Academic")}</h2>
        <div className="space-y-3">
          <label className="text-sm font-medium">{t("শিক্ষাবর্ষ / সেশন (নাম)", "Academic session / year name")}</label>
          <input className={inputCls} value={form.session_name} onChange={(e) => set("session_name", e.target.value)} placeholder="2026-27" />
          <label className="text-sm font-medium">{t("বর্তমান শিক্ষাবর্ষ", "Current academic year")}</label>
          <select className={inputCls} value={form.current_academic_year_id} onChange={(e) => set("current_academic_year_id", e.target.value)}>
            <option value="">{t("— নির্বাচন করুন —", "— Select —")}</option>
            {db.academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
          </select>
          <label className="text-sm font-medium">{t("শিক্ষার্থী আইডির প্রিফিক্স", "Student ID prefix")}</label>
          <input className={inputCls} value={form.student_id_prefix} onChange={(e) => set("student_id_prefix", e.target.value)} placeholder="STU" />
          <Toggle label={t("শিক্ষার্থী আইডিতে বছর যোগ করুন", "Include year in student ID")} checked={form.student_id_include_year} onChange={(v) => set("student_id_include_year", v)} />
          <Toggle label={t("ভর্তি চালু আছে", "Admissions open")} checked={form.admission_open} onChange={(v) => set("admission_open", v)} />
        </div>
      </Card>

      <Card><h2 className="font-bold mb-3">{t("পেমেন্ট", "Payment")}</h2>
        <div className="space-y-3">
          <label className="text-sm font-medium">{t("মুদ্রা", "Currency")}</label>
          <select className={inputCls} value={form.currency} onChange={(e) => set("currency", e.target.value)}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <label className="text-sm font-medium">{t("ভর্তি ফি (ডিফল্ট)", "Admission fee (default)")}</label>
          <input className={inputCls} type="number" min={0} value={form.admission_fee_default} onChange={(e) => set("admission_fee_default", e.target.value)} placeholder="0" />
          <Toggle label={t("কিস্তিতে ফি দেওয়া যাবে", "Installments allowed")} checked={form.installment_allowed} onChange={(v) => set("installment_allowed", v)} />
        </div>
      </Card>

      <Card><h2 className="font-bold mb-3">{t("গ্রেডিং স্কেল", "Grading scale")}</h2>
        <p className="text-sm text-slate-500 mb-3">{t("প্রতি গ্রেডের সর্বনিম্ন নম্বর ও GPA বদলান। F মানে সর্বনিম্ন গ্রেডের নিচে।", "Edit each grade's minimum marks and GPA. F means below the lowest grade.")}</p>
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-2 text-sm font-medium text-slate-500">
            <span>{t("গ্রেড", "Grade")}</span><span>{t("সর্বনিম্ন নম্বর", "Min marks")}</span><span>GPA</span>
          </div>
          {form.grades.map((g, i) => (
            <div key={g.grade} className="grid grid-cols-3 gap-2 items-center">
              <b>{g.grade}</b>
              <input className={inputCls} type="number" min={0} max={100} value={g.min} onChange={(e) => setGrade(i, "min", Number(e.target.value) || 0)} />
              <input className={inputCls} type="number" min={0} max={5} step={0.1} value={g.gpa} onChange={(e) => setGrade(i, "gpa", Number(e.target.value) || 0)} />
            </div>
          ))}
        </div>
      </Card>

      <Card><h2 className="font-bold mb-3">{t("নোটিফিকেশন", "Notifications")}</h2>
        <div className="space-y-3">
          <Toggle label={t("অ্যাপের ভেতরে নোটিফিকেশন চালু", "In-app notifications on")} checked={form.notif_in_app} onChange={(v) => set("notif_in_app", v)} />
          <label className="text-sm font-medium">{t("ফি বাকির রিমাইন্ডার — নির্ধারিত তারিখের কত দিন আগে", "Payment reminder — days before due date")}</label>
          <input className={inputCls} type="number" min={0} value={form.payment_reminder_days} onChange={(e) => set("payment_reminder_days", e.target.value)} />
          <Toggle label={t("পরীক্ষার রিমাইন্ডার চালু", "Exam reminder on")} checked={form.exam_reminder} onChange={(v) => set("exam_reminder", v)} />
        </div>
      </Card>

      <Card><h2 className="font-bold mb-3">{t("থিম / হোমপেজ", "Theme / Homepage")}</h2>
        <div className="space-y-3">
          <label className="text-sm font-medium">{t("হোমপেজের শিরোনাম (বাংলা)", "Homepage headline (Bengali)")}</label>
          <input className={inputCls} value={form.hero_bn} onChange={(e) => set("hero_bn", e.target.value)} />
          <label className="text-sm font-medium">{t("হোমপেজের শিরোনাম (English)", "Homepage headline (English)")}</label>
          <input className={inputCls} value={form.hero_en} onChange={(e) => set("hero_en", e.target.value)} />
          <Toggle label={t("হোমপেজে কোর্স দেখান", "Show courses on homepage")} checked={form.show_courses} onChange={(v) => set("show_courses", v)} />
          <Toggle label={t("হোমপেজে শিক্ষক দেখান", "Show teachers on homepage")} checked={form.show_teachers} onChange={(v) => set("show_teachers", v)} />
          <Toggle label={t("হোমপেজে নোটিশ দেখান", "Show notices on homepage")} checked={form.show_notices} onChange={(v) => set("show_notices", v)} />
          <Toggle label={t("হোমপেজে কুইজ দেখান", "Show quiz on homepage")} checked={form.show_quiz} onChange={(v) => set("show_quiz", v)} />
          <label className="text-sm font-medium">{t("ফুটার লেখা", "Footer text")}</label>
          <input className={inputCls} value={form.footer_text} onChange={(e) => set("footer_text", e.target.value)} />
        </div>
      </Card>

      {msg && <p className="text-sm text-emerald">{msg}</p>}
      <button onClick={() => void save()} disabled={saving} className={btnPrimary}>{saving ? t("সংরক্ষণ হচ্ছে...", "Saving...") : t("সংরক্ষণ করুন", "Save")}</button>

      <Card><h2 className="font-bold mb-2">{t("ডেমো ডেটা", "Demo data")}</h2>
        <p className="text-sm text-slate-500 mb-3">{t("Supabase সেটআপ না থাকলে এই ডেমো ডেটা দেখা যায়। রিসেট করলে নমুনা ডেটা আবার ফিরে আসবে।", "Demo data is shown until Supabase is set up. Reset restores the sample data.")}</p>
        <button className={btnGhost} onClick={() => { resetDemo(); window.location.reload(); }}>{t("ডেমো ডেটা রিসেট করুন", "Reset demo data")}</button>
      </Card>
      <p className="text-xs text-slate-500">{t("কোচিংয়ের আসল নাম, ফোন ও ঠিকানা এখানে বসান — কোডে কোনো আসল তথ্য লেখা নেই।", "Put your real coaching name, phone and address here — no real details are hardcoded.")}</p>
    </div>
  );
}
