import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, Phone, Mail, MapPin, BookOpen, Users, Trophy, ChevronDown, ChevronLeft, ChevronRight, Video, FileText, Home as HomeIcon, ClipboardCheck, MessageSquareText, Globe, MessagesSquare, GraduationCap, Facebook, Linkedin, MessageCircle, ExternalLink } from "lucide-react";
import { getDB, loadFromSupabase, nextScheduledQuiz, quizStatus, formatDhakaTime, fetchPublicStats, fetchPublicQuizzes, fetchPublicNotices, type DB, type PublicStats } from "../lib/store";
import { srcSetFor } from "../lib/responsiveImages";
import { ResponsivePicture } from "../components/ResponsivePicture";
import type { Course, Quiz, Notice } from "../lib/demo";
import { bnNum } from "../lib/demo";
import { loadCMSContents, loadTestimonialsWithStatus, type WebsiteContent, type Testimonial } from "../lib/cms";

type Lang = "bn" | "en";

const SLIDES = ["/images/slider-1.webp", "/images/slider-2.webp", "/images/slider-3.webp", "/images/slider-4.webp"];

// Services exactly as published on contestcoaching.com (no descriptions there).
// 4th item: the gradient used for the service's icon tile.
const SERVICES: [string, string, any, string][] = [
  ["বিশেষজ্ঞ শিক্ষক", "Expert Teachers", Users, "from-royal to-blue-500"],
  ["আদর্শ আবাসন", "Ideal Home", HomeIcon, "from-emerald-500 to-teal-500"],
  ["পরীক্ষার প্রস্তুতি", "Exam Preparation", ClipboardCheck, "from-amber-500 to-orange-500"],
  ["অটো এসএমএস রেজাল্ট", "Auto SMS Result", MessageSquareText, "from-rose-500 to-pink-500"],
  ["অনলাইন পোর্টাল সেবা", "Online Portal Services", Globe, "from-violet-500 to-purple-500"],
  ["প্র্যাকটিস বই", "Practise Books", BookOpen, "from-cyan-500 to-sky-500"],
  ["পাবলিক প্রশ্নোত্তর সেবা", "Public Q&A Service", MessagesSquare, "from-indigo-500 to-blue-600"],
  ["বিশ্ববিদ্যালয় ভর্তি", "University Admission", GraduationCap, "from-red-500 to-rose-500"],
];

// "At a Glance" stats — LIVE counts from the get_public_stats RPC
// (migration 027), never hardcoded and never the demo seed. The old version
// counted db.teachers/students/batches/exams, which a logged-out visitor
// cannot read as anon — so the public homepage showed demo numbers
// (০ শিক্ষক, ৫ শিক্ষার্থী, ৩ ব্যাচ, ২ পরীক্ষা) instead of the real ones.
const publicStatsTiles = (s: PublicStats): [string, string, string, string][] => [
  [bnNum(s.teachers, "bn"), bnNum(s.teachers, "en"), "বিশেষজ্ঞ শিক্ষক", "Expert Teachers"],
  [bnNum(s.courses, "bn"), bnNum(s.courses, "en"), "কোর্স", "Courses"],
  [bnNum(s.students, "bn"), bnNum(s.students, "en"), "শিক্ষার্থী", "Students"],
  [bnNum(s.batches, "bn"), bnNum(s.batches, "en"), "ব্যাচ", "Batches"],
  [bnNum(s.exams, "bn"), bnNum(s.exams, "en"), "পরীক্ষা", "Exams"],
];

// Truncate a description at a WORD boundary (never mid-word) for the card
// preview; the full text is one tap away ("আরও পড়ুন") and stays on the
// card, as the owner requires. The old CSS line-clamp cut Bengali text
// mid-word ("…প্র্যাকটিস এক্সাম সার"), and the first version of this
// helper still did when the last space inside the cut was too early —
// so when there is no usable word boundary inside the cut, extend to the
// NEXT word boundary after it instead of splitting a word.
function truncateWords(text: string, max = 120): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace > 40) return cut.slice(0, lastSpace).trimEnd() + "…";
  const nextSpace = text.indexOf(" ", max);
  if (nextSpace !== -1 && nextSpace - max <= 60) return text.slice(0, nextSpace).trimEnd() + "…";
  return cut.trimEnd() + "…";
}
function CourseDescription({ text, t }: { text: string; t: (bn: string, en: string) => string }) {
  const [expanded, setExpanded] = useState(false);
  const needsCut = text.length > 120;
  if (!needsCut) return <p className="text-sm text-slate-500 leading-relaxed">{text}</p>;
  return (
    <p className="text-sm text-slate-500 leading-relaxed">
      {expanded ? text : truncateWords(text)}
      {" "}
      <button onClick={() => setExpanded(!expanded)} className="text-royal font-semibold whitespace-nowrap">
        {expanded ? t("কম দেখুন", "Show less") : t("আরও পড়ুন", "Read more")}
      </button>
    </p>
  );
}

// "সফল যারা" quote — always cut at a word boundary with a visible
// ellipsis: CSS line-clamp breaks lines between words and renders "…"
// at the clamp point, so a quote can never end mid-word with no ellipsis.
// The full quote stays one tap away ("আরও পড়ুন"), so no content is lost.
function TestimonialQuote({ text, t }: { text: string; t: (bn: string, en: string) => string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 160;
  return (
    <div>
      <p className={`mt-2 text-slate-700 leading-relaxed ${!expanded && long ? "line-clamp-4" : ""}`}>“{text}”</p>
      {long && (
        <button onClick={() => setExpanded(!expanded)} className="mt-1 text-sm text-royal font-semibold">
          {expanded ? t("কম দেখুন", "Show less") : t("আরও পড়ুন", "Read more")}
        </button>
      )}
    </div>
  );
}

const bdt = (n: number, l: Lang) => "৳" + (l === "bn" ? n.toLocaleString("bn-BD") : n.toLocaleString("en-US"));

// "সফল যারা" — SAMPLE entries only. The live Contest site published no
// successful-student names/results, so these are placeholders, clearly
// labelled নমুনা. The owner must replace them with real successful
// students (via CMS Testimonials) — never present samples as real people.
const SUCCESS_SAMPLES = [
  { name: ["রাহাত হোসেন", "Rahat Hossain"], uni: ["ঢাকা বিশ্ববিদ্যালয়", "University of Dhaka"], year: ["২০২৫ ব্যাচ", "Batch 2025"], init: "র", color: "bg-royal", photo: "/images/students/student-1.webp", division: "বিজ্ঞান", position: "৩য় স্থান", quote: ["কনটেস্টের নিয়মিত পরীক্ষা আর শিক্ষকদের গাইডলাইন ছাড়া ভর্তি পরীক্ষায় এত ভালো করা সম্ভব হতো না।", "The regular exams and teachers' guidance at Contest made my admission success possible."] },
  { name: ["তানিয়া আহমেদ", "Tania Ahmed"], uni: ["রাজশাহী বিশ্ববিদ্যালয়", "University of Rajshahi"], year: ["২০২৫ ব্যাচ", "Batch 2025"], init: "ত", color: "bg-emerald", photo: "/images/students/student-2.webp", division: "মানবিক", position: "১ম স্থান", quote: ["কন্টেস্ট কুইজ আর মডেল টেস্টে নিজের দুর্বলতা বুঝতে পেরেছি, সেখানেই বেশি সময় দিয়েছি।", "Contest quizzes and model tests showed me my weak areas, so I could focus exactly there."] },
  { name: ["সাকিব হাসান", "Sakib Hasan"], uni: ["চট্টগ্রাম বিশ্ববিদ্যালয়", "University of Chittagong"], year: ["২০২৪ ব্যাচ", "Batch 2024"], init: "স", color: "bg-amber-500", photo: "/images/students/student-3.webp", division: "বিজ্ঞান", position: "৭ম স্থান", quote: ["ক্লাসের নোট, প্র্যাকটিস বই আর পরীক্ষার সিরিজ — সবকিছু এক জায়গায় পেয়ে প্রস্তুতিটা অনেক সহজ হয়েছিল।", "Class notes, practice books and the exam series — having everything in one place made preparation much easier."] },
  { name: ["নুসরাত জাহান", "Nusrat Jahan"], uni: ["জাহাঙ্গীরনগর বিশ্ববিদ্যালয়", "Jahangirnagar University"], year: ["২০২৫ ব্যাচ", "Batch 2025"], init: "ন", color: "bg-rose-500", photo: "/images/students/student-4.webp", division: "বাণিজ্য", position: "২য় স্থান", quote: ["মডেল টেস্টের রেজাল্ট দেখে দেখে নিজের অগ্রগতি বুঝতাম, আর শিক্ষকরা প্রতিটা ভুল ধরে ধরে শুধরে দিতেন।", "Model test results showed my progress, and the teachers corrected every mistake one by one."] },
  { name: ["আরিফুল ইসলাম", "Ariful Islam"], uni: ["ঢাকা বিশ্ববিদ্যালয়", "University of Dhaka"], year: ["২০২৪ ব্যাচ", "Batch 2024"], init: "আ", color: "bg-cyan-600", photo: "/images/students/student-5.webp", division: "মানবিক", position: "১২তম স্থান", quote: ["ভর্তি পরীক্ষার চাপের মধ্যে কনটেস্টের রুটিন আর নিয়মিত ক্লাস আমাকে ট্র্যাকে রেখেছিল।", "Contest's routine and regular classes kept me on track under admission pressure."] },
  { name: ["মেহজাবিন চৌধুরী", "Mehjabin Chowdhury"], uni: ["রাজশাহী বিশ্ববিদ্যালয়", "University of Rajshahi"], year: ["২০২৫ ব্যাচ", "Batch 2025"], init: "ম", color: "bg-violet-600", photo: "/images/students/student-6.webp", division: "বিজ্ঞান", position: "৫ম স্থান", quote: ["অনলাইন ক্লাস আর অফলাইন পরীক্ষা — দুটোর সমন্বয়ে বাসা থেকেও পুরো প্রস্তুতি নিতে পেরেছি।", "Online classes plus offline exams — the combination let me prepare fully from home."] },
];
const MAP_URL = "https://www.google.com/maps?q=Binodpur+Bazar+Jame+Mosjid,+Rajshahi";
// Live Google Map embed pinned on the branch (Binodpur Bazar Jame Mosjid,
// lat 24.36768, lon 88.64416 — the coaching centre is in the building
// behind the mosque).
const MAP_EMBED_URL = "https://www.google.com/maps?q=24.36768,88.64416&z=17&output=embed";

export default function Home() {
  const [lang, setLang] = useState<Lang>("bn");
  const [open, setOpen] = useState(false);
  const [slide, setSlide] = useState(0);
  // First-paint flag for the hero: the first slide must mount at full
  // opacity (see the hero comment below) — only later slides fade in.
  const [heroReady, setHeroReady] = useState(false);
  useEffect(() => { setHeroReady(true); }, []);
  const [detailCourse, setDetailCourse] = useState<Course | null>(null);
  const t = (bn: string, en: string) => (lang === "bn" ? bn : en);
  // Division is stored in Bengali; translate it for the English view.
  const divisionLabel = (d?: string | null) =>
    d === "মানবিক" ? t("মানবিক", "Humanities")
    : d === "বিজ্ঞান" ? t("বিজ্ঞান", "Science")
    : d === "বাণিজ্য" ? t("বাণিজ্য", "Business Studies")
    : (d ?? "");
  const divisionPosition = (division?: string | null, position?: string | null) =>
    [divisionLabel(division), position].filter(Boolean).join(" • ");
  const settings = getDB().settings;
  // Dynamic courses: loaded from Supabase (Dashboard -> Courses) when
  // available, otherwise the built-in demo seed. Add a course in the
  // dashboard and it appears here; delete it there and it disappears.
  const [db, setDb] = useState<DB>(() => getDB());
  // Whether the Supabase load finished (courses read is anon-readable, so
  // once this is true the courses figure below is a live figure).
  const [dbLoaded, setDbLoaded] = useState(false);
  // Public stats from the 027 RPC (counts only). While loading, show a
  // loading placeholder — never demo-seed numbers. On RPC failure, only
  // the courses figure (live courses read) is shown and the other four
  // stats are hidden entirely.
  const [publicStats, setPublicStats] = useState<PublicStats | null>(null);
  const [statsState, setStatsState] = useState<"loading" | "ready" | "error">("loading");
  // Published quizzes read DIRECTLY from Supabase for the next-quiz card
  // (null = still loading). db.quizzes must NOT be used here: before the
  // Supabase load finishes it holds the demo seed, whose physics quiz
  // (date = today, no window) always renders as "live" — on 2026-12-11 the
  // homepage showed that demo quiz as চলমান.
  const [liveQuizzes, setLiveQuizzes] = useState<Quiz[] | null>(null);
  // Published notices for the homepage (null = still loading). Read
  // directly from Supabase like the quizzes — db.notices is staff-only
  // and never loads on the logged-out homepage.
  const [publicNotices, setPublicNotices] = useState<Notice[] | null>(null);
  useEffect(() => {
    loadFromSupabase().then((d) => { if (d) setDb({ ...d }); setDbLoaded(true); });
    fetchPublicStats().then((s) => { if (s) { setPublicStats(s); setStatsState("ready"); } else setStatsState("error"); });
    fetchPublicQuizzes().then((qs) => setLiveQuizzes(qs ?? []));
    fetchPublicNotices().then((ns) => setPublicNotices(ns ?? []));
  }, []);
  const liveCourses = db.courses.filter((c) => c.is_published !== false);
  // Next scheduled Contest Quiz (not daily — 1–2 times a week on specific
  // dates). Shown prominently so visitors know the exact date and time.
  // Computed ONLY from live published quizzes; null while they load.
  const nextQuiz = liveQuizzes ? nextScheduledQuiz({ ...db, quizzes: liveQuizzes }) : null;
  const batchesOf = (courseId: string) => db.batches.filter((b) => b.course_id === courseId);
  const modeLabel = (m: string) => (m === "both" ? "Online + Offline" : m === "online" ? "Online" : m === "offline" ? "Offline" : m);
  // The three original seed rows are samples even when they come from
  // Supabase (the seed has no sample flag there).
  const isSampleCourse = (c: { sample?: boolean; slug: string }) => !!c.sample || ["ssc-science", "hsc-science", "medical-admission"].includes(c.slug);
  const links = [["#courses", t("কোর্স", "Courses")], ["#services", t("সেবা", "Services")], ["#branch", t("শাখা", "Branch")], ["/quiz", t("কন্টেস্ট কুইজ", "Contest Quiz")], ["#contact", t("যোগাযোগ", "Contact")]];

  // Dynamic CMS content (migration 011). Only published rows render; when
  // there are no CMS rows at all the page looks exactly as before.
  const [cmsContents, setCmsContents] = useState<WebsiteContent[]>([]);
  const [cmsTestimonials, setCmsTestimonials] = useState<Testimonial[]>([]);
  // Testimonial load state: the sample fallback must ONLY appear when the
  // load SUCCEEDED and zero published testimonials exist. While loading,
  // show nothing; on failure, show an error — never samples, because
  // samples would hide the fact that real testimonials may exist but
  // could not be read (finding J).
  const [testimonialsState, setTestimonialsState] = useState<"loading" | "loaded" | "error">("loading");
  useEffect(() => {
    loadCMSContents().then(setCmsContents);
    loadTestimonialsWithStatus().then(({ rows, error }) => {
      setCmsTestimonials(rows);
      setTestimonialsState(error ? "error" : "loaded");
    });
  }, []);
  const published = cmsContents.filter((c) => c.is_published);
  const bySection = (s: string) => published.filter((c) => c.section === s).sort((a, b) => a.sort_order - b.sort_order);
  const heroContent = bySection("hero")[0];
  const announcements = bySection("announcement");
  const aboutContent = bySection("about")[0];
  const galleryItems = bySection("gallery");
  const publishedTestimonials = cmsTestimonials.filter((x) => x.is_published);
  // A published hero row overrides the banner image only — no text or
  // buttons are shown on the banner itself, per the owner's request.
  const slides = heroContent?.image_url ? [heroContent.image_url] : SLIDES;
  // Responsive hero variants (AVIF first, WebP fallback); null for a CMS
  // custom hero URL, which has no generated variants and renders as a
  // plain <img> inside the <picture> below.
  const heroAvifSrcSet = srcSetFor(slides[slide], "avif");
  const heroWebpSrcSet = srcSetFor(slides[slide], "webp");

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
      {/* Top contact bar — navy strip (site brand colour) with email +
          phones in the middle and WhatsApp / Facebook / LinkedIn on the right. */}
      <div className="bg-navy text-white">
        <div className="max-w-6xl mx-auto px-4 py-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-sm">
          <a href="mailto:contest.coaching@gmail.com" className="flex items-center gap-2 hover:opacity-90"><Mail size={16} /> contest.coaching@gmail.com</a>
          <a href="tel:01717138281" className="flex items-center gap-2 hover:opacity-90"><Phone size={16} /> 01717138281</a>
          <a href="tel:01723237904" className="flex items-center gap-2 hover:opacity-90"><Phone size={16} /> 01723237904</a>
          <div className="flex items-center gap-4 md:ml-auto">
            <a href="https://wa.me/8801717138281" target="_blank" rel="noreferrer" aria-label="WhatsApp" className="hover:opacity-80"><MessageCircle size={18} /></a>
            <a href="https://www.facebook.com/contestcoaching" target="_blank" rel="noreferrer" aria-label="Facebook" className="hover:opacity-80"><Facebook size={18} /></a>
            <a href="https://www.linkedin.com/company/contest-coaching" target="_blank" rel="noreferrer" aria-label="LinkedIn" className="hover:opacity-80"><Linkedin size={18} /></a>
          </div>
        </div>
      </div>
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
          Clean banner only: no heading, description or buttons on top of
          the image, per the owner's request.
          Sizing: the posters are 1920x720 (8:3), so the container uses
          aspect-[8/3] at every width — the old 16/9 (mobile) / 21/9
          (desktop) box with object-cover cropped ~1/3 of the poster width
          on phones, slicing the "৪২ বছর" badge in half at the top-right.
          No max-height cap either: any cap below the natural height would
          re-introduce cropping on wide screens.
          First paint: the first slide mounts at full opacity (initial
          is false until this component has mounted) and the section
          background is white, so there is no empty dark-navy rectangle
          and no washed-out mid-fade while the image loads. Slide changes
          cross-fade (no mode="wait" gap) instead of fading through navy. */}
      <section className="relative bg-white overflow-hidden">
        <div className="relative aspect-[8/3] w-full">
          <AnimatePresence>
            <motion.picture key={slide} className="absolute inset-0 w-full h-full" initial={heroReady ? { opacity: 0, scale: 1.04 } : false} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.7 }}>
              {heroAvifSrcSet && <source type="image/avif" srcSet={heroAvifSrcSet} sizes="100vw" />}
              {heroWebpSrcSet && <source type="image/webp" srcSet={heroWebpSrcSet} sizes="100vw" />}
              <img src={slides[slide]} alt={t("কনটেস্ট কোচিং ব্যানার", "Contest Coaching banner")} className="absolute inset-0 w-full h-full object-cover" fetchPriority="high" />
            </motion.picture>
          </AnimatePresence>
          <div className="absolute bottom-4 left-4 md:bottom-6 md:left-6">
            <a href="/admission" className="bg-emerald text-white px-5 py-2.5 md:px-7 md:py-3 rounded-lg font-semibold text-sm md:text-base hover:opacity-90 transition shadow-lg">{t("ভর্তি হোন", "Enroll now")}</a>
          </div>
          <button aria-label="Previous banner" onClick={() => setSlide((slide - 1 + slides.length) % slides.length)} className="absolute left-3 top-1/2 -translate-y-1/2 bg-white/90 text-navy p-2 rounded-full shadow-lg hover:bg-white"><ChevronLeft size={20} /></button>
          <button aria-label="Next banner" onClick={() => setSlide((slide + 1) % slides.length)} className="absolute right-3 top-1/2 -translate-y-1/2 bg-white/90 text-navy p-2 rounded-full shadow-lg hover:bg-white"><ChevronRight size={20} /></button>
          <div className="absolute bottom-3 right-4 flex gap-2">
            {slides.map((_, i) => (
              <button key={i} aria-label={`Banner ${i + 1}`} onClick={() => setSlide(i)} className={`h-2 rounded-full transition-all ${i === slide ? "w-6 bg-white" : "w-2 bg-white/50"}`} />
            ))}
          </div>
        </div>
      </section>


      {/* Courses — live from the dashboard (Supabase); demo seed only as fallback */}
      <section id="courses" className="py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex flex-col md:flex-row md:items-start gap-6">
            <div>
              <h2 className="text-3xl font-bold text-navy">{t("আমাদের কোর্স সমূহ", "Our Courses")}</h2>
            </div>
            <img src="/images/course-hero.svg" alt={t("কোর্স", "Courses")} className="hidden md:block h-28 w-auto ml-auto shrink-0" loading="lazy" decoding="async" />
          </div>
          {liveCourses.length === 0 && (
            <p className="mt-10 text-slate-500">{t("এখনো কোনো কোর্স যোগ করা হয়নি।", "No courses added yet.")}</p>
          )}
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {liveCourses.map((c) => (
              <div key={c.id} className="bg-white rounded-3xl overflow-hidden shadow-md hover:shadow-xl hover:-translate-y-1 transition-all border border-slate-100 flex flex-col">
                <div className="relative aspect-[16/9] overflow-hidden bg-slate-100">
                  {c.thumbnail_url ? (
                    <ResponsivePicture src={c.thumbnail_url} alt={t(c.title_bn, c.title_en)} className="w-full h-full object-cover object-center" sizes="(max-width: 640px) 92vw, (max-width: 1024px) 48vw, 360px" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-royal via-navy to-emerald flex flex-col items-center justify-center gap-1 px-4 text-center">
                      <GraduationCap size={36} className="text-white/80" />
                      <span className="text-white font-bold text-lg leading-snug">{c.category}</span>
                      {c.code && <span className="text-white/70 text-xs tracking-widest">{c.code}</span>}
                    </div>
                  )}
                  <span className="absolute top-3 left-3 text-xs bg-white/90 text-navy font-semibold px-2.5 py-1 rounded-full shadow">{c.category}</span>
                  {isSampleCourse(c) && <span className="absolute top-3 right-3 text-xs bg-amber-400 text-navy font-semibold px-2.5 py-1 rounded-full shadow">{t("নমুনা কোর্স", "SAMPLE")}</span>}
                </div>
                <div className="p-5 flex flex-col gap-3 flex-1">
                  <h3 className="text-lg font-bold text-navy leading-snug">{t(c.title_bn, c.title_en)}</h3>
                  {c.description && <CourseDescription text={c.description} t={t} />}
                  <div className="bg-slate-50 rounded-2xl p-3 space-y-2 text-sm text-slate-600">
                    <p className="flex items-center gap-2"><Video size={16} className="text-royal shrink-0" /> {t("মোট ক্লাস সংখ্যা", "Total classes")} <b className="ml-auto text-navy">{c.total_classes}</b></p>
                    {c.lecture_sheets != null && (
                      <p className="flex items-center gap-2"><BookOpen size={16} className="text-royal shrink-0" /> {t("প্রিন্টেড লেকচার শীট", "Printed lecture sheets")} <b className="ml-auto text-navy">{c.lecture_sheets} {t("টি", "sheets")}</b></p>
                    )}
                    <p className="flex items-center gap-2"><FileText size={16} className="text-royal shrink-0" /> {t("মোট পরীক্ষার সংখ্যা", "Total exams")} <b className="ml-auto text-navy">{c.total_exams}</b></p>
                    {batchesOf(c.id).length > 0 && (
                      <p className="flex items-center gap-2"><Users size={16} className="text-royal shrink-0" /> {t("ব্যাচ সংখ্যা", "Batches")} <b className="ml-auto text-navy">{batchesOf(c.id).length}</b></p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs bg-royal/10 text-royal font-semibold px-2.5 py-1 rounded-full">{modeLabel(c.mode)}</span>
                    <span className="ml-auto text-xl font-bold text-emerald">{bdt(c.discounted_fee ?? c.fee, lang)}</span>
                    {c.discounted_fee != null && <span className="text-sm line-through text-slate-400">{bdt(c.fee, lang)}</span>}
                  </div>
                  <div className="mt-auto pt-1 flex gap-2">
                    <button onClick={() => setDetailCourse(c)} className="flex-1 bg-royal text-white py-2.5 rounded-xl text-sm font-semibold hover:opacity-90 transition">{t("বিস্তারিত দেখুন", "View details")}</button>
                    <a href="/admission" className="flex-1 bg-red-500 text-white py-2.5 rounded-xl text-sm font-semibold text-center hover:opacity-90 transition">{t("এনরোল করুন", "Enroll now")}</a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Course detail modal — opened by "বিস্তারিত দেখুন" on a course card */}
      {detailCourse && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-end sm:items-center justify-center sm:p-4" onClick={() => setDetailCourse(null)}>
          <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="relative aspect-video overflow-hidden bg-slate-100">
              {detailCourse.banner_image_url || detailCourse.thumbnail_url ? (
                <ResponsivePicture src={(detailCourse.banner_image_url || detailCourse.thumbnail_url)!} alt={t(detailCourse.title_bn, detailCourse.title_en)} className="w-full h-full object-cover object-center" sizes="(max-width: 672px) 92vw, 672px" eager />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-royal via-navy to-emerald flex flex-col items-center justify-center gap-1">
                  <GraduationCap size={40} className="text-white/80" />
                  <span className="text-white font-bold text-xl">{detailCourse.category}</span>
                </div>
              )}
              <button aria-label="Close" onClick={() => setDetailCourse(null)} className="absolute top-3 right-3 bg-black/50 text-white p-2 rounded-full hover:bg-black/70"><X size={18} /></button>
              <span className="absolute bottom-3 left-4 text-xs bg-white/90 text-navy font-semibold px-2.5 py-1 rounded-full shadow">{detailCourse.category}</span>
              {isSampleCourse(detailCourse) && <span className="absolute bottom-3 right-4 text-xs bg-amber-400 text-navy font-semibold px-2.5 py-1 rounded-full shadow">{t("নমুনা কোর্স", "SAMPLE")}</span>}
            </div>
            <div className="p-5 sm:p-6 space-y-5">
              <div>
                <h3 className="text-2xl font-bold text-navy leading-snug">{t(detailCourse.title_bn, detailCourse.title_en)}</h3>
                <div className="mt-2 flex items-center gap-2 flex-wrap">
                  <span className="text-xs bg-royal/10 text-royal font-semibold px-2.5 py-1 rounded-full">{modeLabel(detailCourse.mode)}</span>
                  {detailCourse.duration && <span className="text-xs bg-slate-100 text-slate-600 font-medium px-2.5 py-1 rounded-full">{detailCourse.duration}</span>}
                  {detailCourse.code && <span className="text-xs bg-slate-100 text-slate-600 font-medium px-2.5 py-1 rounded-full">{detailCourse.code}</span>}
                </div>
                {detailCourse.description && <p className="mt-3 text-slate-600 leading-relaxed whitespace-pre-line">{detailCourse.description}</p>}
              </div>
              <div className="bg-slate-50 rounded-2xl p-4 grid grid-cols-2 gap-3 text-sm text-slate-600">
                <p className="flex items-center gap-2"><Video size={16} className="text-royal shrink-0" /> {t("মোট ক্লাস", "Total classes")} <b className="ml-auto text-navy">{detailCourse.total_classes}</b></p>
                {detailCourse.lecture_sheets != null && (
                  <p className="flex items-center gap-2"><BookOpen size={16} className="text-royal shrink-0" /> {t("লেকচার শীট", "Lecture sheets")} <b className="ml-auto text-navy">{detailCourse.lecture_sheets} {t("টি", "sheets")}</b></p>
                )}
                <p className="flex items-center gap-2"><FileText size={16} className="text-royal shrink-0" /> {t("মোট পরীক্ষা", "Total exams")} <b className="ml-auto text-navy">{detailCourse.total_exams}</b></p>
                <p className="flex items-center gap-2"><Users size={16} className="text-royal shrink-0" /> {t("ব্যাচ", "Batches")} <b className="ml-auto text-navy">{batchesOf(detailCourse.id).length}</b></p>
              </div>
              {batchesOf(detailCourse.id).length > 0 && (
                <div>
                  <h4 className="font-bold text-navy mb-2">{t("ব্যাচসমূহ", "Batches")}</h4>
                  <div className="space-y-2">
                    {batchesOf(detailCourse.id).map((b) => (
                      <div key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-slate-100 bg-white px-3 py-2 text-sm">
                        <span className="font-semibold text-navy">{b.name}</span>
                        <span className="text-slate-500">{b.code}</span>
                        <span className="text-xs bg-royal/10 text-royal font-medium px-2 py-0.5 rounded-full">{b.status}</span>
                        {b.start_date && <span className="text-slate-500 ml-auto">{b.start_date}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="rounded-2xl border border-slate-100 p-4 space-y-1.5 text-sm">
                <p className="flex justify-between"><span className="text-slate-500">{t("কোর্স ফি", "Course fee")}</span><b className="text-navy">{bdt(detailCourse.fee, lang)}</b></p>
                {detailCourse.discounted_fee != null && (
                  <p className="flex justify-between"><span className="text-slate-500">{t("ছাড়কৃত ফি", "Discounted fee")}</span><b className="text-emerald">{bdt(detailCourse.discounted_fee, lang)}</b></p>
                )}
                {detailCourse.admission_fee != null && (
                  <p className="flex justify-between"><span className="text-slate-500">{t("ভর্তি ফি", "Admission fee")}</span><b className="text-navy">{bdt(detailCourse.admission_fee, lang)}</b></p>
                )}
              </div>
              {detailCourse.features && detailCourse.features.length > 0 && (
                <div>
                  <h4 className="font-bold text-navy mb-2">{t("যা যা থাকছে", "What's included")}</h4>
                  <div className="flex flex-wrap gap-2">
                    {detailCourse.features.map((f) => (
                      <span key={f} className="text-xs bg-royal/10 text-royal font-medium px-2.5 py-1 rounded-full">{f}</span>
                    ))}
                  </div>
                </div>
              )}
              {detailCourse.syllabus && (
                <div>
                  <h4 className="font-bold text-navy mb-2">{t("সিলেবাস", "Syllabus")}</h4>
                  <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">{detailCourse.syllabus}</p>
                </div>
              )}
              <div className="flex gap-2">
                <a href="/admission" className="flex-1 bg-red-500 text-white py-3 rounded-xl text-sm font-semibold text-center hover:opacity-90 transition">{t("এনরোল করুন", "Enroll now")}</a>
                <button onClick={() => setDetailCourse(null)} className="flex-1 border border-slate-300 py-3 rounded-xl text-sm font-semibold hover:bg-slate-50 transition">{t("বন্ধ করুন", "Close")}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* নোটিশ — only when the Settings toggle is on and published notices exist */}
      {settings.show_notices !== false && publicNotices && publicNotices.length > 0 && (
        <section className="py-14 bg-white">
          <div className="max-w-6xl mx-auto px-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-2xl md:text-3xl font-bold text-navy">{t("নোটিশ", "Notices")}</h2>
              <a href="/notices" className="text-sm font-semibold text-royal hover:underline">{t("সব নোটিশ", "All notices")} →</a>
            </div>
            <div className="mt-6 space-y-3">
              {publicNotices.map((n) => (
                <div key={n.id} className="rounded-2xl border border-slate-100 bg-mist px-5 py-4 flex flex-wrap items-start gap-x-4 gap-y-1">
                  <div className="flex-1 min-w-[220px]">
                    <p className="font-bold text-navy">{n.title}</p>
                    <p className="text-sm text-slate-600 leading-relaxed mt-1 line-clamp-2">{n.body}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {n.pinned && <span className="text-xs bg-amber-400 text-navy font-semibold px-2.5 py-1 rounded-full">{t("গুরুত্বপূর্ণ", "Pinned")}</span>}
                    <span className="text-xs text-slate-500">{n.date}</span>
                    {n.attachment_url && <a href={n.attachment_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-royal hover:underline">{t("ফলাফল শীট", "Result sheet")}</a>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* পরবর্তী কন্টেস্ট কুইজ — scheduled 1–2 times a week, not daily */}
      <section className="py-14 bg-mist">
        <div className="max-w-6xl mx-auto px-4">
          <div className="bg-gradient-to-r from-navy to-royal text-white rounded-2xl p-6 md:p-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm opacity-80 flex items-center gap-2"><Trophy size={16} className="text-amber-400" /> {t("পরবর্তী কন্টেস্ট কুইজ", "Next Contest Quiz")}</p>
              {liveQuizzes === null ? (
                <p className="text-xl font-bold mt-1">{t("লোড হচ্ছে…", "Loading…")}</p>
              ) : nextQuiz ? (
                <>
                  <p className="text-2xl font-bold mt-1">{nextQuiz.title}</p>
                  <p className="mt-1">🗓️ {nextQuiz.date}{nextQuiz.start_at ? ` · ${formatDhakaTime(nextQuiz.start_at, lang === "bn" ? "bn-BD" : "en-GB")}` : ""}{nextQuiz.end_at ? ` – ${formatDhakaTime(nextQuiz.end_at, lang === "bn" ? "bn-BD" : "en-GB")}` : ""} · {quizStatus(nextQuiz) === "live" ? t("চলমান — এখন দেওয়া যাবে", "Live now") : t("আসন্ন", "Upcoming")}</p>
                  <p className="text-sm opacity-80 mt-1">{t("কন্টেস্ট কুইজ প্রতিদিন হয় না — সপ্তাহে ১–২ বার নির্দিষ্ট তারিখ ও সময়ে হয়।", "Contest Quiz is not daily — it is held 1–2 times a week on specific dates and times.")}</p>
                </>
              ) : (
                <p className="text-xl font-bold mt-1">{t("এই মুহূর্তে কোনো আসন্ন কন্টেস্ট কুইজ নেই।", "No upcoming Contest Quiz right now.")}</p>
              )}
            </div>
            <div className="flex gap-2 flex-wrap">
              {nextQuiz && <a href={`/quiz/${nextQuiz.id}`} className="bg-white text-navy font-semibold px-5 py-3 rounded-xl text-sm">{t("কুইজ দেখুন", "View quiz")}</a>}
              <a href="/quiz" className="border border-white/60 text-white font-semibold px-5 py-3 rounded-xl text-sm">{t("সব কুইজ", "All quizzes")}</a>
            </div>
          </div>
        </div>
      </section>

      {/* সফল যারা — real CMS testimonials when published, otherwise SAMPLE */}
      <section className="py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="text-3xl font-bold text-navy text-center">{t("সফল যারা", "Our Successful Students")}</h2>
          <p className="mt-4 text-center text-2xl md:text-3xl font-extrabold text-royal">“{t("ওরা পেরেছে — এবার তোমার পালা", "They made it — now it's your turn")}”</p>
          <p className="mt-2 text-center text-slate-600 max-w-2xl mx-auto">{t("স্বপ্নের ক্যাম্পাসে ওদের জায়গা করে নিয়েছে পরিশ্রম আর সঠিক গাইডলাইন — পরের সাফল্যের গল্পটা হতে পারে তোমার।", "Hard work and the right guidance earned them a place at their dream campus — the next success story could be yours.")}</p>
          <p className="mt-3 text-slate-600 max-w-2xl mx-auto text-center">
            {testimonialsState === "loading" ? t("লোড হচ্ছে…", "Loading…")
              : testimonialsState === "error" ? t("মতামত লোড হয়নি — ইন্টারনেট / Supabase সংযোগ দেখুন।", "Testimonials could not be loaded — check the internet / Supabase connection.")
              : publishedTestimonials.length > 0 ? t("আমাদের সফল শিক্ষার্থীদের কথা শুনুন।", "Hear from our successful students.")
              : t("নিচের মতামতগুলো নমুনা; আসল সফল শিক্ষার্থীদের নাম, ছবি ও মতামত অ্যাডমিন প্যানেল থেকে যুক্ত করতে হবে।", "The opinions below are samples; the real successful students' names, photos and opinions must be added from the admin panel.")}
          </p>
          <div className="mt-10 grid md:grid-cols-3 gap-6">
            {testimonialsState === "loaded" && publishedTestimonials.length > 0 ? publishedTestimonials.map((x) => (
              <div key={x.id} className="bg-mist rounded-xl p-6 shadow-sm">
                <div className="flex items-center gap-3">
                  {x.photo_url ? <img src={x.photo_url} alt={x.student_name} className="w-14 h-14 rounded-full object-cover" loading="lazy" decoding="async" /> : <div className="w-14 h-14 rounded-full bg-royal text-white grid place-items-center text-xl font-bold">{x.student_name.charAt(0)}</div>}
                  <div>
                    <div className="font-semibold text-navy">{x.student_name}</div>
                    {x.course && <div className="text-xs text-slate-500">{x.course}</div>}
                  </div>
                </div>
                {divisionPosition(x.division, x.merit_position) && <div className="mt-3"><span className="text-xs font-semibold bg-royal/10 text-royal px-3 py-1 rounded-full">{divisionPosition(x.division, x.merit_position)}</span></div>}
                <TestimonialQuote text={x.review_text} t={t} />
              </div>
            )) : testimonialsState === "loaded" ? SUCCESS_SAMPLES.map((x) => (
              <div key={x.name[1]} className="bg-mist rounded-xl p-6 shadow-sm relative">
                <span className="absolute top-4 right-4 text-xs bg-amber-400 text-navy font-semibold px-2 py-1 rounded">{t("নমুনা", "SAMPLE")}</span>
                <div className="flex items-center gap-3">
                  <img src={x.photo} alt={t(x.name[0], x.name[1])} className="w-14 h-14 rounded-full object-cover" loading="lazy" decoding="async" />
                  <div>
                    <div className="font-semibold text-navy">{t(x.name[0], x.name[1])}</div>
                    <div className="text-xs text-slate-500">{t(x.uni[0], x.uni[1])} · {t(x.year[0], x.year[1])}</div>
                  </div>
                </div>
                <div className="mt-3"><span className="text-xs font-semibold bg-royal/10 text-royal px-3 py-1 rounded-full">{divisionLabel(x.division)} • {x.position}</span></div>
                <TestimonialQuote text={t(x.quote[0], x.quote[1])} t={t} />
              </div>
            )) : null}
          </div>
        </div>
      </section>

      {/* At a Glance — live counts from the 027 RPC, never hardcoded and
          never the demo seed. While the RPC loads, a loading placeholder;
          if the RPC is unavailable, ONLY the courses figure (live courses
          read) is shown and the other four stats are hidden entirely. */}
      <section className="py-10 md:py-12 bg-white">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="text-2xl md:text-3xl font-bold text-navy text-center">{t("এক নজরে", "At a Glance")}</h2>
          <div className="mt-6 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {statsState === "ready" && publicStats ? (
              publicStatsTiles(publicStats).map(([nb, ne, lb, le]) => (
                <motion.div key={le} whileHover={{ y: -4 }} className="rounded-2xl bg-mist p-5 text-center">
                  <div className="text-3xl font-bold text-royal">{t(nb, ne)}</div>
                  <div className="text-sm text-slate-600 mt-1">{t(lb, le)}</div>
                </motion.div>
              ))
            ) : statsState === "loading" || !dbLoaded ? (
              <p className="col-span-full text-center text-slate-500 py-4">{t("পরিসংখ্যান লোড হচ্ছে…", "Loading stats…")}</p>
            ) : (
              <motion.div whileHover={{ y: -4 }} className="rounded-2xl bg-mist p-5 text-center">
                <div className="text-3xl font-bold text-royal">{t(bnNum(liveCourses.length, "bn"), bnNum(liveCourses.length, "en"))}</div>
                <div className="text-sm text-slate-600 mt-1">{t("কোর্স", "Courses")}</div>
              </motion.div>
            )}
          </div>
        </div>
      </section>

      {/* CMS About section — only when a published 'about' row exists */}
      {aboutContent && (
        <section className="py-14 bg-mist">
          <div className="max-w-6xl mx-auto px-4">
            <h2 className="text-2xl md:text-3xl font-bold text-navy">{aboutContent.title}</h2>
            {aboutContent.body && <p className="mt-4 text-slate-600 leading-relaxed max-w-3xl whitespace-pre-line">{aboutContent.body}</p>}
            {aboutContent.image_url && <img src={aboutContent.image_url} alt={aboutContent.title} className="mt-6 rounded-2xl shadow-sm w-full max-w-3xl object-cover" loading="lazy" decoding="async" />}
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
            {SERVICES.map(([bn, en, Icon, grad]) => (
              <motion.div key={en} whileHover={{ y: -6 }} className="group bg-white rounded-2xl p-6 shadow-sm hover:shadow-lg transition-shadow text-center">
                <div className={`mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br ${grad} text-white grid place-items-center shadow-lg ring-1 ring-black/5 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3`}><Icon size={28} /></div>
                <div className="mt-4 font-semibold text-navy">{t(bn, en)}</div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>





      {/* CMS Gallery — only when published gallery rows exist */}
      {galleryItems.length > 0 && (
        <section className="py-20 bg-mist">
          <div className="max-w-6xl mx-auto px-4">
            <h2 className="text-3xl font-bold text-navy">{t("গ্যালারি", "Gallery")}</h2>
            <div className="mt-8 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {galleryItems.map((g) => (
                <figure key={g.id} className="bg-white rounded-xl overflow-hidden shadow-sm">
                  {g.image_url && <img src={g.image_url} alt={g.title} className="w-full h-44 object-cover" loading="lazy" decoding="async" />}
                  <figcaption className="p-3 text-sm font-medium text-navy">{g.title}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Main branch — a live Google Map embed with the centre pinned and
          highlighted by a Contest Coaching card on the map. The old
          branch-hero illustration (with the car) is no longer used. */}
      <section id="branch" className="py-16 bg-white">
        <div className="max-w-6xl mx-auto px-4 grid md:grid-cols-2 gap-8 items-center">
          <motion.div className="relative block w-full overflow-hidden rounded-2xl shadow-sm aspect-[4/3]" initial={{ opacity: 0, x: -24 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ duration: 0.6 }}>
            <iframe
              title={t("কনটেস্ট কোচিং — গুগল ম্যাপ", "Contest Coaching — Google Map")}
              src={MAP_EMBED_URL}
              className="absolute inset-0 h-full w-full border-0"
              loading="lazy"
              allowFullScreen
              referrerPolicy="no-referrer-when-downgrade"
            />
            <div className="pointer-events-none absolute left-3 top-3 flex items-start gap-2.5 rounded-xl bg-white/95 px-3 py-2.5 shadow-lg">
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy text-white"><MapPin size={16} /></span>
              <span>
                <span className="block text-sm font-bold leading-tight text-navy">{t("কনটেস্ট কোচিং", "Contest Coaching")}</span>
                <span className="block text-xs leading-tight text-slate-600">{t("ইউনিভার্সিটি শাখা (প্রধান) • বিনোদপুর বাজার, রাজশাহী", "University Branch (Main) • Binodpur Bazar, Rajshahi")}</span>
              </span>
            </div>
          </motion.div>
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

      <footer id="contact" className="bg-navy text-slate-300 py-14">
        <div className="max-w-6xl mx-auto px-4 grid md:grid-cols-3 gap-8">
          <div>
            <img src="/images/footer-logo.webp" alt="Contest Coaching" className="h-12 w-auto" loading="lazy" decoding="async" />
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
            <p><a href="/quiz" className="underline underline-offset-2">{t("কন্টেস্ট কুইজ", "Contest Quiz")}</a></p>
            <p><a href="/admission" className="underline underline-offset-2">{t("ভর্তি ফরম", "Admission form")}</a></p>
            <p className="text-xs md:text-right pt-4">©Copyright reserved to Contest Coaching Center 2026</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
