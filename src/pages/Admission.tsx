import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { getDB, loadFromSupabase, submitAdmissionRPC, type DB } from "../lib/store";
import { useLang } from "../contexts/LangContext";
import { inputCls, btnPrimary, Card } from "../components/ui";

export default function Admission() {
  const { t, lang, setLang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [done, setDone] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ student_name: "", father_name: "", mother_name: "", mobile: "", email: "", date_of_birth: "", gender: "", institution: "", class_level: "SSC", group_name: "Science", address: "", course_id: "", course_mode: "offline", guardian_name: "", guardian_relation: "বাবা", guardian_mobile: "" });
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr("");
    if (!/^01[3-9][0-9]{8}$/.test(f.mobile)) return setErr(t("সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)।", "Enter a valid mobile number (01XXXXXXXXX)."));
    if (!f.guardian_name.trim()) return setErr(t("অভিভাবকের নাম দিন।", "Enter the guardian's name."));
    if (!/^01[3-9][0-9]{8}$/.test(f.guardian_mobile)) return setErr(t("অভিভাবকের সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX) — ফির বকেয়ার রিমাইন্ডার এই নম্বরে যাবে।", "Enter the guardian's valid mobile number (01XXXXXXXXX) — due-fee reminders will go to this number."));
    setBusy(true);
    try {
      const no = await submitAdmissionRPC({ ...f, course_id: f.course_id || null });
      if (!no) { setErr(t("আবেদন জমা দেওয়া যায়নি — সার্ভারে পৌঁছায়নি। আবার চেষ্টা করুন।", "Submission failed — it did not reach the server. Please try again.")); }
      else setDone(no);
    }
    catch (e: any) { setErr(e?.message || t("জমা দেওয়া যায়নি।", "Submission failed.")); }
    setBusy(false);
  }
  return (
    <div className="min-h-screen bg-mist py-10 px-4">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <Link to="/" className="flex items-center gap-2 font-bold text-navy text-lg"><img src="/images/logo.webp" alt="Contest Coaching" className="h-10 w-auto" /> {t("কনটেস্ট কোচিং", "Contest Coaching")}</Link>
          <button onClick={() => setLang(lang === "bn" ? "en" : "bn")} className="px-3 py-1 rounded-full border bg-white text-xs">{lang === "bn" ? "English" : "বাংলা"}</button>
        </div>
        <Card>
          <h1 className="text-2xl font-bold text-navy">{t("ভর্তি ফরম", "Admission form")}</h1>
          <p className="text-sm text-slate-500 mt-1">{t("ফরমটি পূরণ করুন। আমাদের টিম যোগাযোগ করবে।", "Fill in the form. Our team will contact you.")}</p>
          {done ? (
            <div className="mt-6 text-center py-6">
              <CheckCircle2 className="mx-auto text-emerald" size={48} />
              <p className="font-bold mt-3">{t("আবেদন জমা হয়েছে!", "Application submitted!")}</p>
              <p className="mt-2">{t("আপনার আবেদন নম্বর:", "Your application number:")} <b>{done}</b></p>
              <p className="text-sm text-slate-500 mt-1">{t("এই নম্বরটি সংরক্ষণ করুন।", "Please save this number.")}</p>
              <Link to="/" className="inline-block mt-5 bg-navy text-white px-5 py-2 rounded-lg">{t("হোমে ফিরুন", "Back to home")}</Link>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-6 grid sm:grid-cols-2 gap-4">
              <input className={inputCls} placeholder={t("শিক্ষার্থীর নাম *", "Student name *")} value={f.student_name} onChange={(e) => set("student_name", e.target.value)} required />
              <input className={inputCls} placeholder={t("মোবাইল * (01XXXXXXXXX)", "Mobile *")} value={f.mobile} onChange={(e) => set("mobile", e.target.value)} required />
              <input className={inputCls} placeholder={t("বাবার নাম", "Father's name")} value={f.father_name} onChange={(e) => set("father_name", e.target.value)} />
              <input className={inputCls} placeholder={t("মায়ের নাম", "Mother's name")} value={f.mother_name} onChange={(e) => set("mother_name", e.target.value)} />
              <input className={inputCls} placeholder={t("অভিভাবকের নাম *", "Guardian's name *")} value={f.guardian_name} onChange={(e) => set("guardian_name", e.target.value)} required />
              <select className={inputCls} value={f.guardian_relation} onChange={(e) => set("guardian_relation", e.target.value)} aria-label={t("অভিভাবকের সম্পর্ক", "Guardian's relation")}>
                <option value="বাবা">{t("বাবা", "Father")}</option>
                <option value="মা">{t("মা", "Mother")}</option>
                <option value="অভিভাবক">{t("অভিভাবক", "Guardian")}</option>
                <option value="ভাই">{t("ভাই", "Brother")}</option>
                <option value="বোন">{t("বোন", "Sister")}</option>
                <option value="অন্যান্য">{t("অন্যান্য", "Other")}</option>
              </select>
              <input className={inputCls} placeholder={t("অভিভাবকের মোবাইল * (01XXXXXXXXX)", "Guardian's mobile * (01XXXXXXXXX)")} value={f.guardian_mobile} onChange={(e) => set("guardian_mobile", e.target.value)} required />
              <p className="sm:col-span-2 text-xs text-slate-500">{t("ফির বকেয়া থাকলে রিমাইন্ডার মেসেজ অভিভাবকের এই মোবাইলে যাবে।", "If fees remain due, reminder messages will go to this guardian mobile.")}</p>
              <input className={inputCls} type="email" placeholder={t("ইমেইল", "Email")} value={f.email} onChange={(e) => set("email", e.target.value)} />
              <input className={inputCls} type="date" value={f.date_of_birth} onChange={(e) => set("date_of_birth", e.target.value)} />
              <select className={inputCls} value={f.gender} onChange={(e) => set("gender", e.target.value)} aria-label={t("লিঙ্গ", "Gender")}>
                <option value="">{t("লিঙ্গ", "Gender")}</option>
                <option value="male">{t("ছেলে", "Male")}</option>
                <option value="female">{t("মেয়ে", "Female")}</option>
              </select>
              <select className={inputCls} value={f.class_level} onChange={(e) => set("class_level", e.target.value)}>{["SSC", "HSC", "Admission"].map((c) => <option key={c}>{c}</option>)}</select>
              <select className={inputCls} value={f.group_name} onChange={(e) => set("group_name", e.target.value)}>{["Science", "Arts", "Commerce"].map((c) => <option key={c}>{c}</option>)}</select>
              <select className={inputCls} value={f.course_id} onChange={(e) => set("course_id", e.target.value)}>
                <option value="">{t("কোর্স বেছে নিন", "Choose a course")}</option>
                {db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}
              </select>
              <select className={inputCls} value={f.course_mode} onChange={(e) => set("course_mode", e.target.value)}><option value="online">{t("অনলাইন", "Online")}</option><option value="offline">{t("অফলাইন", "Offline")}</option></select>
              <input className={inputCls} placeholder={t("প্রতিষ্ঠান", "Institution")} value={f.institution} onChange={(e) => set("institution", e.target.value)} />
              <input className={inputCls} placeholder={t("ঠিকানা", "Address")} value={f.address} onChange={(e) => set("address", e.target.value)} />
              {err && <p className="sm:col-span-2 text-sm text-red-600">{err}</p>}
              <button disabled={busy} className={`${btnPrimary} sm:col-span-2`}>{busy ? t("জমা হচ্ছে...", "Submitting...") : t("আবেদন জমা দিন", "Submit application")}</button>
            </form>
          )}
        </Card>
      </motion.div>
    </div>
  );
}
