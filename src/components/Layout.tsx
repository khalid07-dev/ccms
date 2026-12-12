import { useEffect, useState } from "react";
import { NavLink, Link, Outlet, Navigate } from "react-router-dom";
import { LayoutDashboard, UserPlus, Users, BookOpen, CalendarDays, ClipboardCheck, FileText, Wallet, Library, Megaphone, BarChart3, Settings, LogOut, Trophy, ClipboardList, ShieldCheck, KeyRound, LayoutTemplate, Landmark, ListChecks, Award, Search as SearchIcon, ScrollText, PenLine, Bell, Receipt } from "lucide-react";
import { useAuth, type Role } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getLiveError, onLiveError } from "../lib/liveStatus";

const links: { to: string; bn: string; en: string; icon: any; staff?: boolean; super?: boolean }[] = [
  { to: "/dashboard", bn: "ড্যাশবোর্ড", en: "Dashboard", icon: LayoutDashboard },
  { to: "/admissions", bn: "ভর্তি তালিকা", en: "Admissions", icon: UserPlus, staff: true },
  { to: "/students", bn: "শিক্ষার্থী", en: "Students", icon: Users },
  { to: "/teachers", bn: "শিক্ষক", en: "Teachers", icon: Users, staff: true },
  { to: "/courses", bn: "কোর্স ও ব্যাচ", en: "Courses & Batches", icon: BookOpen, staff: true },
  { to: "/routine", bn: "ক্লাস রুটিন", en: "Routine", icon: CalendarDays },
  { to: "/attendance", bn: "উপস্থিতি", en: "Attendance", icon: ClipboardCheck },
  { to: "/exams", bn: "অফলাইন পরীক্ষা", en: "Offline Exams", icon: FileText },
  { to: "/fees", bn: "ফি ও পেমেন্ট", en: "Fees & Payments", icon: Wallet },
  { to: "/fees/reminders", bn: "বকেয়া রিমাইন্ডার", en: "Due Reminders", icon: Bell, staff: true },
  { to: "/finance", bn: "অ্যাকাউন্টস", en: "Accounts", icon: Landmark, staff: true },
  { to: "/expenses", bn: "ব্যয় হিসাব", en: "Expense Accounts", icon: Receipt, staff: true },
  { to: "/quiz", bn: "কন্টেস্ট কুইজ", en: "Contest Quiz", icon: Trophy },
  { to: "/quiz/question-bank", bn: "প্রশ্ন ব্যাংক", en: "Question Bank", icon: ListChecks, staff: true },
  { to: "/quiz/results", bn: "কুইজ রেজাল্ট", en: "Quiz Results", icon: Award },
  { to: "/quiz/leaderboard", bn: "লিডারবোর্ড", en: "Leaderboard", icon: ClipboardList },
  { to: "/materials", bn: "স্টাডি ম্যাটেরিয়াল", en: "Study Materials", icon: Library },
  { to: "/assignments", bn: "অ্যাসাইনমেন্ট", en: "Assignments", icon: PenLine },
  { to: "/search", bn: "গ্লোবাল সার্চ", en: "Global Search", icon: SearchIcon, staff: true },
  { to: "/activity-log", bn: "অ্যাক্টিভিটি লগ", en: "Activity Log", icon: ScrollText, super: true },
  { to: "/notices", bn: "নোটিশ", en: "Notices", icon: Megaphone },
  { to: "/cms", bn: "ওয়েবসাইট CMS", en: "Website CMS", icon: LayoutTemplate, staff: true },
  { to: "/reports", bn: "রিপোর্ট", en: "Reports", icon: BarChart3, staff: true },
  { to: "/admins", bn: "অ্যাডমিন", en: "Admins", icon: ShieldCheck, super: true },
  { to: "/permissions", bn: "অনুমতি", en: "Permissions", icon: KeyRound, super: true },
  { to: "/settings", bn: "সেটিংস", en: "Settings", icon: Settings, staff: true },
];

export function isStaffRole(roles: Role[]) { return roles.some((r) => ["super_admin", "admin", "accountant", "teacher"].includes(r)); }
export function isAdminRole(roles: Role[]) { return roles.some((r) => ["super_admin", "admin"].includes(r)); }

// Student (roll-number) login sees ONLY student things: dashboard, quiz,
// routine, results, notices, materials and their own profile. No staff
// pages at all — the route guard in App.tsx enforces the same list.
const studentLinks: { to: string; bn: string; en: string; icon: any }[] = [
  { to: "/dashboard", bn: "ড্যাশবোর্ড", en: "Dashboard", icon: LayoutDashboard },
  { to: "/quiz", bn: "কন্টেস্ট কুইজ", en: "Contest Quiz", icon: Trophy },
  { to: "/quiz/results", bn: "কুইজ রেজাল্ট", en: "Quiz Results", icon: Award },
  { to: "/quiz/leaderboard", bn: "লিডারবোর্ড", en: "Leaderboard", icon: ClipboardList },
  { to: "/routine", bn: "ক্লাস রুটিন", en: "Routine", icon: CalendarDays },
  { to: "/exams", bn: "অফলাইন পরীক্ষা", en: "Offline Exams", icon: FileText },
  { to: "/notices", bn: "নোটিশ", en: "Notices", icon: Megaphone },
  { to: "/materials", bn: "স্টাডি ম্যাটেরিয়াল", en: "Study Materials", icon: Library },
  { to: "/students", bn: "আমার প্রোফাইল", en: "My Profile", icon: Users },
];

export default function Layout() {
  const { session, roles, signOut, isSuperAdmin, loading, student, isStudentSession } = useAuth();
  const { lang, setLang, t } = useLang();
  // Live-data failure banner (production hardening): when a Supabase load
  // fails, the pages used to keep showing demo/cached data with no hint.
  // The banner surfaces the failure on every dashboard page until a load
  // succeeds again. Demo mode never sets this error.
  const [liveError, setLiveError] = useState<string | null>(() => getLiveError());
  useEffect(() => onLiveError(setLiveError), []);
  // Dashboard pages require a login — EITHER a staff (Supabase) session OR
  // a student (roll-number) session. Without this guard anyone could open
  // e.g. /courses directly while logged out, and every Supabase write
  // would then fail with "permission denied" (RLS sees an anonymous user).
  if (loading) return <div className="min-h-screen grid place-items-center text-slate-500">{t("লোড হচ্ছে…", "Loading…")}</div>;
  if (!session && !student) return <Navigate to="/login" replace />;
  const staff = isStaffRole(roles);
  const shown = isStudentSession
    ? studentLinks
    : links.filter((l) => (!l.staff || staff) && (!l.super || isSuperAdmin));
  return (
    <div className="min-h-screen bg-mist flex">
      <aside className="hidden md:flex w-64 shrink-0 bg-navy text-white flex-col sticky top-0 h-screen">
        <Link to="/" className="flex items-center gap-2 font-bold text-lg px-5 py-5 border-b border-white/10"><img src="/images/logo.webp" alt="Contest Coaching" className="h-9 w-auto bg-white rounded-md px-1" /> {t("কনটেস্ট কোচিং", "Contest Coaching")}</Link>
        <nav className="flex-1 overflow-y-auto py-4 space-y-1 px-3">
          {shown.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.to === "/dashboard"} className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm ${isActive ? "bg-white/15 text-white" : "text-slate-300 hover:bg-white/10"}`}>
              <l.icon size={18} /> {t(l.bn, l.en)}
            </NavLink>
          ))}
        </nav>
        <div className="p-4 border-t border-white/10 text-xs text-slate-300">
          {isStudentSession && student ? (
            <>
              <p className="truncate font-semibold text-white">{student.full_name}</p>
              <p className="truncate">{t("রোল:", "Roll:")} {student.registration_no}</p>
            </>
          ) : (
            <p className="truncate">{session?.user.email}</p>
          )}
          <button onClick={() => setLang(lang === "bn" ? "en" : "bn")} className="mt-2 px-3 py-1 rounded-full border border-white/30">{lang === "bn" ? "English" : "বাংলা"}</button>
          <button onClick={signOut} className="mt-2 ml-2 inline-flex items-center gap-1 px-3 py-1 rounded-full border border-white/30"><LogOut size={13} /> {t("লগআউট", "Logout")}</button>
        </div>
      </aside>
      <div className="flex-1 min-w-0">
        <header className="md:hidden sticky top-0 z-40 bg-navy text-white px-4 py-3 flex items-center justify-between">
          <Link to="/" className="font-bold flex items-center gap-2"><img src="/images/logo.webp" alt="Contest Coaching" className="h-8 w-auto bg-white rounded-md px-1" /> {t("কনটেস্ট কোচিং", "Contest Coaching")}</Link>
          <button onClick={signOut} className="text-sm">{t("লগআউট", "Logout")}</button>
        </header>
        <nav className="md:hidden flex gap-2 overflow-x-auto px-4 py-3 bg-white border-b text-sm whitespace-nowrap">
          {shown.map((l) => <NavLink key={l.to} to={l.to} end={l.to === "/dashboard"} className={({ isActive }) => `px-3 py-1.5 rounded-full ${isActive ? "bg-navy text-white" : "bg-slate-100"}`}>{t(l.bn, l.en)}</NavLink>)}
        </nav>
        <main className="p-4 md:p-8 max-w-6xl mx-auto">
          {liveError && (
            <div className="mb-4 bg-red-50 border border-red-200 text-red-800 text-sm rounded-xl px-4 py-3 flex items-start justify-between gap-3">
              <span>⚠️ {liveError}</span>
              <button onClick={() => setLiveError(null)} className="text-red-500 font-bold shrink-0" aria-label="Dismiss">✕</button>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
