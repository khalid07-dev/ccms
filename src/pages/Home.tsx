import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, Phone, Mail, MapPin, BookOpen, Users, Trophy, ChevronDown, ChevronLeft, ChevronRight, Video, FileText, Home as HomeIcon, ClipboardCheck, MessageSquareText, Globe, MessagesSquare, GraduationCap, Facebook, Linkedin, MessageCircle, ExternalLink } from "lucide-react";
import { getDB } from "../lib/store";
import { loadCMSContents, loadTestimonials, type WebsiteContent, type Testimonial } from "../lib/cms";

type Lang = "bn" | "en";

const SLIDES = ["/images/slider-1.webp", "/images/slider-2.webp", "/images/slider-3.webp", "/images/slider-4.webp"];

// Services exactly as published on contestcoaching.com (no descriptions there).
const SERVICES: [string, string, any][] = [
  ["বিশেষজ্ঞ শিক্ষক", "Expert Teachers", Users],
  ["আদর্শ আবাসন", "Ideal Home", HomeIcon],
  ["পরীক্ষার প্রস্তুতি", "Exam Preparation", ClipboardCheck],
  ["অটো এসএমএস রেজাল্ট", "Auto SMS Result", MessageSquareText],
  ["অনলাইন পোর্টাল সেবা", "Online Portal Services", Globe],
  ["প্র্যাকটিস বই", "Practise Books", BookOpen],
  ["পাবলিক প্রশ্নোত্তর সেবা", "Public Q&A Service", MessagesSquare],
  ["বিশ্ববিদ্যালয় ভর্তি", "University Admission", GraduationCap],
];

// "At a Glance" stats exactly as published on contestcoaching.com.
const STATS: [string, string, string, string][] = [
  ["২০+", "20+", "বিশেষজ্ঞ শিক্ষক", "Expert Teachers"],
  ["৬+", "6+", "কোর্স", "Courses"],
  ["১০৮+", "108+", "ক্লাস", "Classes"],
  ["২১৫+", "215+", "পরীক্ষা", "Exams"],
  ["৯২+", "92+", "লেকচার", "Lectures"],
  ["৭+", "7+", "প্র্যাকটিস বই", "Practise Books"],
];

// NOTE: these are SAMPLE courses. The live Contest site published no course
// names or fees (its course list showed a network error), so the owner must
// replace them with the real Contest courses. They are labelled as samples.
const courses = [
  { bn: "এসএসসি সায়েন্স ফুল কোর্স", en: "SSC Science Full Course", cat: "SSC", classes: 90, exams: 30, fee: 6000, old: 8000, mode: "Online + Offline" },
  { bn: "এইচএসসি সায়েন্স ফুল কোর্স", en: "HSC Science Full Course", cat: "HSC", classes: 120, exams: 40, fee: 9000, old: 12000, mode: "Online + Offline" },
  { bn: "মেডিকেল ভর্তি প্রস্তুতি", en: "Medical Admission Prep", cat: "Admission", classes: 100, exams: 50, fee: 7500, old: 10000, mode: "Online" },
  { bn: "ইঞ্জিনিয়ারিং ভর্তি প্রস্তুতি", en: "Engineering Admission Prep", cat: "Admission", classes: 110, exams: 45, fee: 8000, old: 11000, mode: "Offline" },
];
const faqs = [
  { q: ["ভর্তি হতে কী কী লাগবে?", "What do I need to enroll?"], a: ["অনলাইন ভর্তি ফরম পূরণ করুন, তারপর আমাদের টিম আপনার সাথে যোগাযোগ করবে।", "Fill in the admission form. Our team will contact you to confirm."] },
  { q: ["অনলাইন ও অফলাইন কী আলাদা?", "Online vs offline?"], a: ["দুই ক্ষেত্রেই একই সিলেবাস ও পরীক্ষা। শুধু ক্লাসের মাধ্যম আলাদা।", "Same syllabus and exams. Only the class format differs."] },
  { q: ["কিস্তিতে ফি দেওয়া যায়?", "Can I pay in installments?"], a: ["হ্যাঁ, কোর্স অনুযায়ী কিস্তির সুবিধা আছে।", "Yes, installments are available on most courses."] },
];
const bdt = (n: number, l: Lang) => "৳" + (l === "bn" ? n.toLocaleString("bn-BD") : n.toLocaleString("en-US"));
const MAP_URL = "https://www.google.com/maps?q=Binodpur+Bazar+Jame+Mosjid,+Rajshahi";

export default function Home() {
  const [lang, setLang] = useState<Lang>("bn");
  const [open, setOpen] = useState(false);
  const [faq, setFaq] = useState<number | null>(0);
  const [slide, setSlide] = useState(0);
  const t = (bn: string, en: string) => (lang === "bn" ? bn : en);
  const settings = getDB().settings;
  // Hero heading is a short tagline only — never the full "Contest Coaching
  // Center" name, even if a stored website setting contains it.
  const heroBn = settings.hero_bn.replace(/কনটেস্ট কোচিং সেন্টার/g, "কনটেস্ট").replace(/Contest Coaching Center/gi, "Contest");
  const heroEn = settings.hero_en.replace(/Contest Coaching Center/gi, "Contest").replace(/কনটেস্ট কোচিং সেন্টার/g, "কনটেস্ট");
  const links = [["#courses", t("কোর্স", "Courses")], ["#services", t("সেবা", "Services")], ["#branch", t("শাখা", "Branch")], ["/quiz", t("দৈনিক কুইজ", "Daily Quiz")], ["#faq", t("জিজ্ঞাসা", "FAQ")], ["#contact", t("যোগাযোগ", "Contact")]];

  // Dynamic CMS content (migration 011). Only published rows render; when
  // there are no CMS rows at all the page looks exactly as before.
  const [cmsContents, setCmsContents] = useState<WebsiteContent[]>([]);
  const [cmsTestimonials, setCmsTestimonials] = useState<Testimonial[]>([]);
  useEffect(() => {
    loadCMSContents().then(setCmsContents);
    loadTestimonials().then(setCmsTestimonials);
  }, []);
  const published = cmsContents.filter((c) => c.is_published);
  const bySection = (s: string) => published.filter((c) => c.section === s).sort((a, b) => a.sort_order - b.sort_order);
  const heroContent = bySection("hero")[0];
  const announcements = bySection("announcement");
  const aboutContent = bySection("about")[0];
  const galleryItems = bySection("gallery");
  const cmsFaqs = bySection("faq");
  const publishedTestimonials = cmsTestimonials.filter((x) => x.is_published);
  // A published hero row overrides the headline, subtext and banner image;
  // otherwise the built-in slider and settings headline stay as before.
  const slides = heroContent?.image_url ? [heroContent.image_url] : SLIDES;
  const heroTitle = heroContent ? heroContent.title : t(heroBn, heroEn);
  const heroSub = heroContent?.body
    ? heroContent.body
    : t("বিশ্ববিদ্যালয় ভর্তি প্রস্তুতির জন্য বিশেষায়িত শিক্ষা, ব্যাপক পরীক্ষা সিরিজ ও ব্যক্তিগত কৌশল — Dream big, win your campus.", "University admission preparation with specialized instruction, an extensive testing series and individualized strategies — Dream big, win your campus.");
  // Published CMS FAQ rows replace the built-in FAQ; otherwise it is unchanged.
  const faqItems = cmsFaqs.length
    ? cmsFaqs.map((f) => ({ q: [f.title, f.title], a: [f.body ?? "", f.body ?? ""] }))
    : faqs;

  useEffect(() => {
    const id = setInterval(() => setSlide((s) => (s + 1) % slides.length), 5000);
    return () => clearInterval(id);
  }, [slides.length]);

  return (
    <div>
      {/* CMS announcement bar — only when published announcement rows exist */}
      {announcements.length > 0 && (
        <div className="bg-amber-400 text-navy text-sm">
          <div className="max-w-6xl mx-auto px-4 py-2 flex flex-wrap gap-x-6 gap-y-1">
            {announcements.map((a) => (
              <span key={a.id}><b>{a.title}</b>{a.body ? ` — ${a.body}` : ""}</span>
            ))}
          </div>
        </div>
      )}
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <a href="#" className="flex items-center gap-2 font-bold text-navy text-lg">
            <img src="/images/logo.webp" alt="Contest Coaching" className="h-10 w-auto" />
            <span className="hidden sm:inline">{t("কনটেস্ট কোচিং", "Contest Coaching")}</span>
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

      {/* Hero slider — banners from contestcoaching.com.
          Banner image stays fully visible: only a small bottom strip gradient
          behind the caption; heading + text + buttons sit at the bottom. */}
      <section className="relative bg-navy overflow-hidden">
        <div className="relative aspect-[16/9] md:aspect-[21/9] max-h-[560px] w-full">
          <AnimatePresence mode="wait">
            <motion.img key={slide} src={slides[slide]} alt={t("কনটেস্ট কোচিং ব্যানার", "Contest Coaching banner")} className="absolute inset-0 w-full h-full object-cover" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.7 }} />
          </AnimatePresence>
          <div className="absolute inset-x-0 bottom-0 h-[62%] md:h-[55%] bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none" />
          <div className="absolute inset-x-0 bottom-0">
            <div className="max-w-6xl mx-auto px-4 pb-10 md:pb-16 text-white">
              <motion.div key={"cap" + slide} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
                <h1 className="text-2xl md:text-5xl font-bold leading-tight drop-shadow-md">{heroTitle}</h1>
                <p className="mt-2 md:mt-3 text-sm md:text-base text-slate-100 max-w-xl leading-relaxed drop-shadow">{heroSub}</p>
                <div className="mt-4 md:mt-6 flex gap-2 md:gap-3 flex-wrap">
                  <a href="/admission" className="bg-emerald text-white px-4 py-2 md:px-6 md:py-3 rounded-lg font-semibold text-sm md:text-base hover:opacity-90 transition shadow">{t("ভর্তি হোন", "Enroll now")}</a>
                  <a href="/quiz" className="bg-white text-navy px-4 py-2 md:px-6 md:py-3 rounded-lg font-semibold text-sm md:text-base hover:opacity-90 transition shadow">{t("দৈনিক কুইজ", "Daily quiz")}</a>
                  <a href="#courses" className="border-2 border-white/80 text-white bg-black/25 px-4 py-2 md:px-6 md:py-3 rounded-lg font-semibold text-sm md:text-base hover:bg-black/40 transition">{t("কোর্স দেখুন", "Browse courses")}</a>
                </div>
              </motion.div>
            </div>
          </div>
          <button aria-label="Previous banner" onClick={() => setSlide((slide - 1 + slides.length) % slides.length)} className="absolute left-3 top-1/2 -translate-y-1/2 bg-black/40 text-white p-2 rounded-full hover:bg-black/60"><ChevronLeft size={20} /></button>
          <button aria-label="Next banner" onClick={() => setSlide((slide + 1) % slides.length)} className="absolute right-3 top-1/2 -translate-y-1/2 bg-black/40 text-white p-2 rounded-full hover:bg-black/60"><ChevronRight size={20} /></button>
          <div className="absolute bottom-3 right-4 flex gap-2">
            {slides.map((_, i) => (
              <button key={i} aria-label={`Banner ${i + 1}`} onClick={() => setSlide(i)} className={`h-2 rounded-full transition-all ${i === slide ? "w-6 bg-white" : "w-2 bg-white/50"}`} />
            ))}
          </div>
        </div>
      </section>

      {/* At a Glance — stats from contestcoaching.com */}
      <section className="py-14 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="text-2xl md:text-3xl font-bold text-navy text-center">{t("এক নজরে", "At a Glance")}</h2>
          <div className="mt-8 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {STATS.map(([nb, ne, lb, le]) => (
              <motion.div key={le} whileHover={{ y: -4 }} className="rounded-2xl bg-mist p-5 text-center">
                <div className="text-3xl font-bold text-royal">{t(nb, ne)}</div>
                <div className="text-sm text-slate-600 mt-1">{t(lb, le)}</div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CMS About section — only when a published 'about' row exists */}
      {aboutContent && (
        <section className="py-14 bg-mist">
          <div className="max-w-6xl mx-auto px-4">
            <h2 className="text-2xl md:text-3xl font-bold text-navy">{aboutContent.title}</h2>
            {aboutContent.body && <p className="mt-4 text-slate-600 leading-relaxed max-w-3xl whitespace-pre-line">{aboutContent.body}</p>}
            {aboutContent.image_url && <img src={aboutContent.image_url} alt={aboutContent.title} className="mt-6 rounded-2xl shadow-sm w-full max-w-3xl object-cover" />}
            {aboutContent.link_url && <a href={aboutContent.link_url} target="_blank" rel="noreferrer" className="mt-4 inline-block text-royal underline underline-offset-2 text-sm">{t("আরও জানুন", "Learn more")}</a>}
          </div>
        </section>
      )}

      {/* Services — 8 services from contestcoaching.com */}
      <section id="services" className="py-20 bg-mist">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="text-3xl font-bold text-navy">{t("আমাদের সেবা", "Our Services")}</h2>
          <p className="mt-3 text-slate-600 max-w-2xl">{t("ভর্তি প্রস্তুতির প্রতিটি ধাপে কনটেস্ট কোচিং পাশে আছে।", "Contest Coaching supports every step of your admission preparation.")}</p>
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-6">
            {SERVICES.map(([bn, en, Icon]) => (
              <motion.div key={en} whileHover={{ y: -4 }} className="bg-white rounded-xl p-5 shadow-sm text-center">
                <div className="mx-auto w-12 h-12 rounded-full bg-royal/10 text-royal grid place-items-center"><Icon size={22} /></div>
                <div className="mt-3 font-semibold text-navy">{t(bn, en)}</div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Courses — SAMPLE entries; real Contest courses must be supplied by the owner */}
      <section id="courses" className="py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex flex-col md:flex-row md:items-start gap-6">
            <div>
              <h2 className="text-3xl font-bold text-navy">Dream big, win your campus</h2>
              <p className="mt-3 text-slate-600 max-w-2xl">{t("বিশ্ববিদ্যালয় ভর্তি প্রস্তুতি — বিশেষায়িত শিক্ষা, ব্যাপক পরীক্ষা সিরিজ ও ব্যক্তিগত কৌশল। নিচের কোর্সগুলো নমুনা; আসল কোর্সের নাম ও ফি মালিককে বসাতে হবে।", "University admission preparation — specialized instruction, an extensive testing series and individualized strategies. The courses below are samples; the owner must replace them with the real Contest course names and fees.")}</p>
            </div>
            <img src="/images/course-hero.svg" alt={t("কোর্স", "Courses")} className="hidden md:block h-28 w-auto ml-auto shrink-0" />
          </div>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {courses.map((c) => (
              <div key={c.en} className="bg-white rounded-xl overflow-hidden shadow-sm border flex flex-col">
                <div className="h-28 bg-gradient-to-br from-royal to-navy flex items-end justify-between p-3">
                  <span className="text-xs bg-white/20 text-white px-2 py-1 rounded">{c.cat}</span>
                  <span className="text-xs bg-amber-400 text-navy font-semibold px-2 py-1 rounded">{t("নমুনা কোর্স", "SAMPLE")}</span>
                </div>
                <div className="p-4 flex flex-col gap-2 flex-1">
                  <h3 className="font-semibold text-navy">{t(c.bn, c.en)}</h3>
                  <p className="text-sm text-slate-500 flex items-center gap-1"><Video size={14} /> {c.classes} {t("ক্লাস", "classes")}</p>
                  <p className="text-sm text-slate-500 flex items-center gap-1"><FileText size={14} /> {c.exams} {t("পরীক্ষা", "exams")}</p>
                  <p className="text-xs text-slate-400">{c.mode}</p>
                  <div className="mt-auto pt-3 flex items-baseline gap-2">
                    <span className="text-xl font-bold text-emerald">{bdt(c.fee, lang)}</span>
                    <span className="text-sm line-through text-slate-400">{bdt(c.old, lang)}</span>
                  </div>
                  <a href="/admission" className="mt-2 bg-navy text-white py-2 rounded-lg text-sm text-center">{t("ভর্তি হোন", "Enroll now")}</a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Teachers — live site names none; do not present invented teachers */}
      <section id="teachers" className="py-20 bg-mist">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="text-3xl font-bold text-navy">{t("আমাদের শিক্ষক", "Our Teachers")}</h2>
          <div className="mt-8 bg-white rounded-2xl p-8 shadow-sm flex flex-col md:flex-row items-start md:items-center gap-6">
            <div className="w-16 h-16 rounded-full bg-royal/10 text-royal grid place-items-center shrink-0"><Users size={28} /></div>
            <div>
              <p className="text-lg font-semibold text-navy">{t("২০+ বিশেষজ্ঞ শিক্ষক", "20+ Expert Teachers")}</p>
              <p className="mt-2 text-slate-600">{t("কনটেস্ট কোচিং-এর শিক্ষক তালিকা এখনো যুক্ত হয়নি। মালিক অ্যাডমিন প্যানেলের শিক্ষক অংশ থেকে আসল শিক্ষকদের নাম ও বিষয় যোগ করবেন।", "The Contest Coaching teacher list has not been added yet. The owner will add the real teachers' names and subjects from the Teachers section of the admin panel.")}</p>
            </div>
            <a href="/login" className="md:ml-auto bg-navy text-white px-5 py-2.5 rounded-lg text-sm whitespace-nowrap">{t("অ্যাডমিন লগইন", "Admin login")}</a>
          </div>
          <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            {[[Trophy, "২১৫+", "215+", "পরীক্ষা", "Exams"], [BookOpen, "৯২+", "92+", "লেকচার", "Lectures"], [FileText, "৭+", "7+", "প্র্যাকটিস বই", "Practise Books"], [Users, "১০৮+", "108+", "ক্লাস", "Classes"]].map(([I, nb, ne, lb, le]: any) => (
              <div key={le} className="bg-white rounded-xl p-4 shadow-sm">
                <I className="text-emerald mx-auto mb-2" />
                <div className="text-2xl font-bold text-navy">{t(nb, ne)}</div>
                <div className="text-sm text-slate-500">{t(lb, le)}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CMS Testimonials — only when published testimonials exist */}
      {publishedTestimonials.length > 0 && (
        <section className="py-20 bg-white">
          <div className="max-w-6xl mx-auto px-4">
            <h2 className="text-3xl font-bold text-navy">{t("শিক্ষার্থীদের মতামত", "What our students say")}</h2>
            <div className="mt-8 grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {publishedTestimonials.map((x) => (
                <div key={x.id} className="bg-mist rounded-xl p-5">
                  <div className="text-amber-500">{"★".repeat(x.rating)}{"☆".repeat(5 - x.rating)}</div>
                  <p className="mt-2 text-slate-700 leading-relaxed">{x.review_text}</p>
                  <div className="mt-4 flex items-center gap-3">
                    {x.photo_url && <img src={x.photo_url} alt={x.student_name} className="w-10 h-10 rounded-full object-cover" />}
                    <div>
                      <div className="font-semibold text-navy">{x.student_name}</div>
                      {x.course && <div className="text-xs text-slate-500">{x.course}</div>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* CMS Gallery — only when published gallery rows exist */}
      {galleryItems.length > 0 && (
        <section className="py-20 bg-mist">
          <div className="max-w-6xl mx-auto px-4">
            <h2 className="text-3xl font-bold text-navy">{t("গ্যালারি", "Gallery")}</h2>
            <div className="mt-8 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {galleryItems.map((g) => (
                <figure key={g.id} className="bg-white rounded-xl overflow-hidden shadow-sm">
                  {g.image_url && <img src={g.image_url} alt={g.title} className="w-full h-44 object-cover" />}
                  <figcaption className="p-3 text-sm font-medium text-navy">{g.title}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Main branch */}
      <section id="branch" className="py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 grid md:grid-cols-2 gap-10 items-center">
          <motion.img src="/images/branch-hero.webp" alt={t("কনটেস্ট কোচিং শাখা", "Contest Coaching branch")} className="rounded-2xl shadow-sm w-full object-cover" initial={{ opacity: 0, x: -24 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }} />
          <div>
            <h2 className="text-3xl font-bold text-navy">{t("আমাদের শাখা", "Our Branch")}</h2>
            <h3 className="mt-4 text-xl font-semibold">{t("ইউনিভার্সিটি শাখা (প্রধান)", "University Branch (Main)")}</h3>
            <p className="mt-3 text-slate-600 leading-relaxed flex gap-2"><MapPin size={18} className="shrink-0 mt-0.5 text-royal" />{t("বিনোদপুর বাজার, বিনোদপুর বাজার মসজিদ সংলগ্ন, রাজশাহী বিশ্ববিদ্যালয়, বাংলাদেশ। মসজিদের পেছনের বিল্ডিং এ আমাদের শাখা।", "Binodpur Bazar, Adjacent to the Binodpur Bazar Mosque, Rajshahi University, Bangladesh. Our branch is in the building behind the mosque.")}</p>
            <p className="mt-3 text-sm text-slate-500">{t("বর্তমানে এটিই একমাত্র শাখা।", "This is currently the only branch.")}</p>
            <div className="mt-6 flex gap-3 flex-wrap">
              <a href={MAP_URL} target="_blank" rel="noreferrer" className="bg-navy text-white px-5 py-2.5 rounded-lg text-sm inline-flex items-center gap-2">{t("ম্যাপে দেখুন", "View on map")} <ExternalLink size={15} /></a>
              <a href="tel:01717138281" className="border border-slate-300 px-5 py-2.5 rounded-lg text-sm inline-flex items-center gap-2"><Phone size={15} /> 01717138281</a>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="py-20 bg-mist">
        <div className="max-w-3xl mx-auto px-4">
          <h2 className="text-3xl font-bold text-navy mb-8">{t("সাধারণ জিজ্ঞাসা", "Frequently asked questions")}</h2>
          {faqItems.map((f, i) => (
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
            <img src="/images/footer-logo.webp" alt="Contest Coaching" className="h-12 w-auto" />
            <p className="mt-3 text-sm">{t("মানসম্মত শিক্ষা, সবার জন্য।", "Quality education for everyone.")}</p>
            <div className="mt-4 flex gap-3">
              <a href="https://wa.me/8801717138281" target="_blank" rel="noreferrer" aria-label="WhatsApp" className="w-9 h-9 rounded-full bg-white/10 grid place-items-center hover:bg-white/20"><MessageCircle size={17} /></a>
              <a href="https://www.facebook.com/contestcoaching" target="_blank" rel="noreferrer" aria-label="Facebook" className="w-9 h-9 rounded-full bg-white/10 grid place-items-center hover:bg-white/20"><Facebook size={17} /></a>
              <a href="https://www.linkedin.com/company/contest-coaching" target="_blank" rel="noreferrer" aria-label="LinkedIn" className="w-9 h-9 rounded-full bg-white/10 grid place-items-center hover:bg-white/20"><Linkedin size={17} /></a>
            </div>
          </div>
          <div className="space-y-2 text-sm">
            <p className="flex gap-2"><Phone size={16} /> 01717138281</p>
            <p className="flex gap-2"><Phone size={16} /> 01723237904</p>
            <p className="flex gap-2"><Mail size={16} /> contest.coaching@gmail.com</p>
            <p className="flex gap-2"><MapPin size={16} /> {settings.address}</p>
          </div>
          <div className="text-sm space-y-2">
            <p><a href={MAP_URL} target="_blank" rel="noreferrer" className="underline underline-offset-2">{t("ম্যাপে শাখা দেখুন", "View branch on map")}</a></p>
            <p><a href="/quiz" className="underline underline-offset-2">{t("দৈনিক কুইজ", "Daily quiz")}</a></p>
            <p><a href="/admission" className="underline underline-offset-2">{t("ভর্তি ফরম", "Admission form")}</a></p>
            <p className="text-xs md:text-right pt-4">©Copyright reserved to Contest Coaching Center 2026</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
