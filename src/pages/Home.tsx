import { useState } from "react";
import { GraduationCap, Menu, X, Phone, Mail, MapPin, BookOpen, Users, Trophy, ChevronDown, Video, FileText } from "lucide-react";

type Lang = "bn" | "en";
// NOTE: Phase 1 uses sample content. From Phase 2 this comes from Supabase.
const courses = [
  { bn: "এসএসসি সায়েন্স ফুল কোর্স", en: "SSC Science Full Course", cat: "SSC", classes: 90, exams: 30, fee: 6000, old: 8000, mode: "Online + Offline" },
  { bn: "এইচএসসি সায়েন্স ফুল কোর্স", en: "HSC Science Full Course", cat: "HSC", classes: 120, exams: 40, fee: 9000, old: 12000, mode: "Online + Offline" },
  { bn: "মেডিকেল ভর্তি প্রস্তুতি", en: "Medical Admission Prep", cat: "Admission", classes: 100, exams: 50, fee: 7500, old: 10000, mode: "Online" },
  { bn: "ইঞ্জিনিয়ারিং ভর্তি প্রস্তুতি", en: "Engineering Admission Prep", cat: "Admission", classes: 110, exams: 45, fee: 8000, old: 11000, mode: "Offline" },
];
const teachers = [
  { n: "মাহমুদ হাসান", e: "Mahmud Hasan", s: "Physics", sb: "পদার্থবিজ্ঞান" },
  { n: "ফারজানা আক্তার", e: "Farzana Akter", s: "Chemistry", sb: "রসায়ন" },
  { n: "রাকিবুল ইসলাম", e: "Rakibul Islam", s: "Math", sb: "গণিত" },
  { n: "সাবিনা ইয়াসমিন", e: "Sabina Yasmin", s: "Biology", sb: "জীববিজ্ঞান" },
];
const faqs = [
  { q: ["ভর্তি হতে কী কী লাগবে?", "What do I need to enroll?"], a: ["অনলাইন ভর্তি ফরম পূরণ করুন, তারপর আমাদের টিম আপনার সাথে যোগাযোগ করবে।", "Fill in the admission form. Our team will contact you to confirm."] },
  { q: ["অনলাইন ও অফলাইন কী আলাদা?", "Online vs offline?"], a: ["দুই ক্ষেত্রেই একই সিলেবাস ও পরীক্ষা। শুধু ক্লাসের মাধ্যম আলাদা।", "Same syllabus and exams. Only the class format differs."] },
  { q: ["কিস্তিতে ফি দেওয়া যায়?", "Can I pay in installments?"], a: ["হ্যাঁ, কোর্স অনুযায়ী কিস্তির সুবিধা আছে।", "Yes, installments are available on most courses."] },
];
const bdt = (n: number, l: Lang) => "৳" + (l === "bn" ? n.toLocaleString("bn-BD") : n.toLocaleString("en-US"));

export default function Home() {
  const [lang, setLang] = useState<Lang>("bn");
  const [open, setOpen] = useState(false);
  const [faq, setFaq] = useState<number | null>(0);
  const t = (bn: string, en: string) => (lang === "bn" ? bn : en);
  const links = [["#courses", t("কোর্স", "Courses")], ["#teachers", t("শিক্ষক", "Teachers")], ["#faq", t("জিজ্ঞাসা", "FAQ")], ["#contact", t("যোগাযোগ", "Contact")]];

  return (
    <div>
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <a href="#" className="flex items-center gap-2 font-bold text-navy text-lg">
            <GraduationCap className="text-emerald" /> {t("দিশারী একাডেমি", "Dishari Academy")}
          </a>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {links.map(([h, l]) => <a key={h} href={h} className="hover:text-royal">{l}</a>)}
            <button onClick={() => setLang(lang === "bn" ? "en" : "bn")} className="px-3 py-1 rounded-full border border-slate-300 text-xs">{lang === "bn" ? "English" : "বাংলা"}</button>
            <a href="/login" className="bg-navy text-white px-4 py-2 rounded-lg">{t("লগইন", "Login")}</a>
          </nav>
          <button className="md:hidden" aria-label="Menu" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
        </div>
        {open && (
          <div className="md:hidden px-4 pb-4 flex flex-col gap-3 bg-white">
            {links.map(([h, l]) => <a key={h} href={h} onClick={() => setOpen(false)}>{l}</a>)}
            <a href="/login" className="font-medium">{t("লগইন", "Login")}</a>
            <button onClick={() => setLang(lang === "bn" ? "en" : "bn")} className="text-left text-royal">{lang === "bn" ? "Switch to English" : "বাংলায় দেখুন"}</button>
          </div>
        )}
      </header>

      <section className="bg-navy text-white">
        <div className="max-w-6xl mx-auto px-4 py-20 md:py-28 grid md:grid-cols-2 gap-12 items-center">
          <div>
            <h1 className="text-4xl md:text-5xl font-bold leading-tight">{t("ভালো ফলাফলের পথে, পাশে আছি প্রতিদিন", "Every class, every exam, one step closer to your result")}</h1>
            <p className="mt-5 text-slate-300 max-w-md leading-relaxed">{t("এসএসসি, এইচএসসি ও ভর্তি প্রস্তুতির জন্য অভিজ্ঞ শিক্ষক, নিয়মিত পরীক্ষা ও সম্পূর্ণ স্টাডি ম্যাটেরিয়াল — অনলাইনে ও অফলাইনে।", "Experienced teachers, regular exams and full study material for SSC, HSC and admission prep, online and offline.")}</p>
            <div className="mt-8 flex gap-3 flex-wrap">
              <a href="#courses" className="bg-emerald px-6 py-3 rounded-lg font-semibold">{t("কোর্স দেখুন", "Browse courses")}</a>
              <a href="#contact" className="border border-white/40 px-6 py-3 rounded-lg">{t("যোগাযোগ করুন", "Talk to us")}</a>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[[Users, "৫,০০০+", "5,000+", "শিক্ষার্থী", "Students"], [Trophy, "৯২%", "92%", "সফলতার হার", "Success rate"], [BookOpen, "৫০+", "50+", "কোর্স", "Courses"], [GraduationCap, "৩০+", "30+", "শিক্ষক", "Teachers"]].map(([I, nb, ne, lb, le]: any) => (
              <div key={le} className="rounded-2xl bg-white/10 p-5">
                <I className="text-emerald mb-3" />
                <div className="text-3xl font-bold">{t(nb, ne)}</div>
                <div className="text-sm text-slate-300">{t(lb, le)}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="courses" className="py-20 bg-mist">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="text-3xl font-bold text-navy">{t("জনপ্রিয় কোর্স", "Popular courses")}</h2>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {courses.map((c) => (
              <div key={c.en} className="bg-white rounded-xl overflow-hidden shadow-sm flex flex-col">
                <div className="h-28 bg-gradient-to-br from-royal to-navy flex items-end p-3"><span className="text-xs bg-white/20 text-white px-2 py-1 rounded">{c.cat}</span></div>
                <div className="p-4 flex flex-col gap-2 flex-1">
                  <h3 className="font-semibold text-navy">{t(c.bn, c.en)}</h3>
                  <p className="text-sm text-slate-500 flex items-center gap-1"><Video size={14} /> {c.classes} {t("ক্লাস", "classes")}</p>
                  <p className="text-sm text-slate-500 flex items-center gap-1"><FileText size={14} /> {c.exams} {t("পরীক্ষা", "exams")}</p>
                  <p className="text-xs text-slate-400">{c.mode}</p>
                  <div className="mt-auto pt-3 flex items-baseline gap-2">
                    <span className="text-xl font-bold text-emerald">{bdt(c.fee, lang)}</span>
                    <span className="text-sm line-through text-slate-400">{bdt(c.old, lang)}</span>
                  </div>
                  <button className="mt-2 bg-navy text-white py-2 rounded-lg text-sm">{t("ভর্তি হোন", "Enroll now")}</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="teachers" className="py-20">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="text-3xl font-bold text-navy">{t("আমাদের শিক্ষক", "Our teachers")}</h2>
          <div className="mt-10 grid grid-cols-2 md:grid-cols-4 gap-6">
            {teachers.map((x) => (
              <div key={x.e} className="text-center">
                <div className="mx-auto w-24 h-24 rounded-full bg-royal/10 text-royal grid place-items-center text-3xl font-bold">{x.e[0]}</div>
                <div className="mt-3 font-semibold">{t(x.n, x.e)}</div>
                <div className="text-sm text-slate-500">{t(x.sb, x.s)}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="py-20 bg-mist">
        <div className="max-w-3xl mx-auto px-4">
          <h2 className="text-3xl font-bold text-navy mb-8">{t("সাধারণ জিজ্ঞাসা", "Frequently asked questions")}</h2>
          {faqs.map((f, i) => (
            <div key={i} className="bg-white rounded-lg mb-3">
              <button className="w-full flex justify-between items-center p-4 text-left font-medium" onClick={() => setFaq(faq === i ? null : i)}>
                {t(f.q[0], f.q[1])} <ChevronDown className={faq === i ? "rotate-180" : ""} size={18} />
              </button>
              {faq === i && <p className="px-4 pb-4 text-slate-600">{t(f.a[0], f.a[1])}</p>}
            </div>
          ))}
        </div>
      </section>

      <footer id="contact" className="bg-navy text-slate-300 py-14">
        <div className="max-w-6xl mx-auto px-4 grid md:grid-cols-3 gap-8">
          <div>
            <div className="text-white font-bold text-lg flex items-center gap-2"><GraduationCap className="text-emerald" /> {t("দিশারী একাডেমি", "Dishari Academy")}</div>
            <p className="mt-3 text-sm">{t("মানসম্মত শিক্ষা, সবার জন্য।", "Quality education for everyone.")}</p>
          </div>
          <div className="space-y-2 text-sm">
            <p className="flex gap-2"><Phone size={16} /> +880 1XXX-XXXXXX</p>
            <p className="flex gap-2"><Mail size={16} /> info@example.com</p>
            <p className="flex gap-2"><MapPin size={16} /> {t("ঢাকা, বাংলাদেশ", "Dhaka, Bangladesh")}</p>
          </div>
          <p className="text-xs md:text-right">© 2026 {t("দিশারী একাডেমি", "Dishari Academy")}</p>
        </div>
      </footer>
    </div>
  );
}
