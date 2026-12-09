import { useEffect, useState } from "react";
import { Navigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Users, BookOpen, UserPlus, Wallet, Trophy, ClipboardCheck } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, leaderboard, type DB } from "../lib/store";
import { bdt, bnNum, todayISO } from "../lib/demo";
import { Card, Badge, Reveal } from "../components/ui";

export default function Dashboard() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="min-h-screen grid place-items-center text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const pending = db.admissions.filter((a) => a.status === "pending").length;
  const collected = db.payments.reduce((s, p) => s + p.amount, 0);
  const todayQuiz = db.quizzes.filter((q) => q.date === todayISO());
  const top = leaderboard(db, "", todayISO()).slice(0, 5);
  const stats = [
    { icon: Users, label: t("মোট শিক্ষার্থী", "Total students"), value: bnNum(db.students.length, lang), tone: "bg-blue-100 text-blue-700" },
    { icon: BookOpen, label: t("কোর্স", "Courses"), value: bnNum(db.courses.length, lang), tone: "bg-emerald-100 text-emerald-700" },
    { icon: UserPlus, label: t("অপেক্ষমাণ ভর্তি", "Pending admissions"), value: bnNum(pending, lang), tone: "bg-amber-100 text-amber-700" },
    { icon: Wallet, label: t("ফি আদায়", "Fees collected"), value: bdt(collected, lang), tone: "bg-violet-100 text-violet-700" },
  ];
  return (
    <div className="space-y-6">
      <Reveal><div><h1 className="text-2xl md:text-3xl font-bold text-navy">{t("ড্যাশবোর্ড", "Dashboard")}</h1>
      <p className="text-slate-500 mt-1">{session.user.email} · {roles.length ? roles.join(", ") : t("ভূমিকা পাওয়া যায়নি", "No role yet")}</p></div></Reveal>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
            <Card><s.icon className={`mb-3 ${s.tone} rounded-lg p-1.5`} size={32} /><div className="text-2xl font-bold">{s.value}</div><div className="text-sm text-slate-500">{s.label}</div></Card>
          </motion.div>
        ))}
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <Reveal><Card>
          <h2 className="font-bold text-navy mb-3">{t("আজকের কুইজ", "Today's quiz")}</h2>
          {todayQuiz.length ? todayQuiz.map((q) => (
            <div key={q.id} className="flex items-center justify-between py-2 border-b last:border-0">
              <div><p className="font-medium">{q.title}</p><p className="text-xs text-slate-500">{q.subject} · {bnNum(q.questions.length, lang)} {t("প্রশ্ন", "questions")} · {bnNum(q.time_limit_min, lang)} {t("মিনিট", "min")}</p></div>
              <Link to={`/quiz/${q.id}`} className="bg-navy text-white px-3 py-1.5 rounded-lg text-sm">{t("পরীক্ষা দিন", "Take quiz")}</Link>
            </div>
          )) : <p className="text-sm text-slate-500">{t("আজ কোনো কুইজ নেই।", "No quiz today.")}</p>}
          <Link to="/quiz" className="text-royal text-sm font-medium">{t("সব কুইজ দেখুন →", "View all quizzes →")}</Link>
        </Card></Reveal>
        <Reveal delay={0.1}><Card>
          <h2 className="font-bold text-navy mb-3 flex items-center gap-2"><Trophy size={18} className="text-amber-500" /> {t("আজকের সেরা ৫", "Today's top 5")}</h2>
          {top.length ? top.map((r, i) => (
            <div key={r.student_id} className="flex justify-between py-2 border-b last:border-0 text-sm"><span>#{bnNum(i + 1, lang)} {r.name}</span><b>{bnNum(r.score, lang)} / {bnNum(r.total, lang)}</b></div>
          )) : <p className="text-sm text-slate-500">{t("এখনো কেউ পরীক্ষা দেয়নি।", "No attempts yet.")}</p>}
          <Link to="/quiz/leaderboard" className="text-royal text-sm font-medium">{t("পূর্ণ র‍্যাংকিং দেখুন →", "Full ranking →")}</Link>
        </Card></Reveal>
      </div>
      <Reveal><Card>
        <h2 className="font-bold text-navy mb-3">{t("সাম্প্রতিক ভর্তি আবেদন", "Recent admissions")}</h2>
        {db.admissions.slice(0, 5).map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 border-b last:border-0 text-sm">
            <span><b>{a.student_name}</b> · {a.application_no} · {a.mobile}</span>
            <Badge tone={a.status === "approved" ? "green" : a.status === "rejected" ? "red" : "amber"}>{a.status === "approved" ? t("অনুমোদিত", "Approved") : a.status === "rejected" ? t("বাতিল", "Rejected") : t("অপেক্ষমাণ", "Pending")}</Badge>
          </div>
        ))}
        <div className="mt-4 flex gap-2 flex-wrap">
          <Link to="/admissions" className="bg-navy text-white px-4 py-2 rounded-lg text-sm">{t("ভর্তি দেখুন", "View admissions")}</Link>
          <Link to="/attendance" className="border px-4 py-2 rounded-lg text-sm flex items-center gap-1"><ClipboardCheck size={16} /> {t("উপস্থিতি", "Attendance")}</Link>
        </div>
      </Card></Reveal>
    </div>
  );
}
