import { useEffect, useState } from "react";
import { Navigate, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, type DB } from "../lib/store";
import { bnNum, todayISO } from "../lib/demo";
import { Card, Badge, Empty, btnPrimary } from "../components/ui";
import { Trophy } from "lucide-react";

export default function QuizList() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [filter, setFilter] = useState("all");
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "teacher"].includes(r));
  const myId = session.user.id;
  const list = db.quizzes.filter((q) => filter === "all" || q.date === filter).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-2xl font-bold text-navy flex items-center gap-2"><Trophy className="text-amber-500" /> {t("দৈনিক কুইজ", "Daily quiz")}</h1>
        <div className="flex gap-2">{staff && <Link to="/quiz/new" className={btnPrimary}>{t("নতুন কুইজ তৈরি", "Create quiz")}</Link>}<Link to="/quiz/leaderboard" className="border px-4 py-2 rounded-lg bg-white">{t("র‍্যাংকিং", "Ranking")}</Link></div>
      </div>
      <div className="flex gap-2 flex-wrap"><button onClick={() => setFilter("all")} className={`px-3 py-1.5 rounded-full text-sm ${filter === "all" ? "bg-navy text-white" : "bg-white border"}`}>{t("সব", "All")}</button><button onClick={() => setFilter(todayISO())} className={`px-3 py-1.5 rounded-full text-sm ${filter === todayISO() ? "bg-navy text-white" : "bg-white border"}`}>{t("আজকের", "Today")}</button></div>
      <Card>
        {list.length ? list.map((q) => {
          const done = db.attempts.some((a) => a.quiz_id === q.id && (a.student_id === myId || a.student_name === (session.user.user_metadata as any)?.full_name));
          const myAttempt = db.attempts.find((a) => a.quiz_id === q.id && a.student_id === myId);
          return (
            <div key={q.id} className="flex flex-wrap justify-between items-center gap-3 py-3 border-b last:border-0">
              <div><b>{q.title}</b><p className="text-sm text-slate-500">{q.subject} · {q.date} · {bnNum(q.questions.length, lang)} {t("প্রশ্ন", "questions")} · {bnNum(q.time_limit_min, lang)} {t("মিনিট", "min")}</p></div>
              <div className="flex items-center gap-2">
                {myAttempt && <Badge tone="green">{t("স্কোর:", "Score:")} {bnNum(myAttempt.score, lang)}/{bnNum(myAttempt.total, lang)}</Badge>}
                {done && !myAttempt && <Badge tone="green">{t("দেওয়া হয়েছে", "Attempted")}</Badge>}
                <Link to={`/quiz/${q.id}`} className={btnPrimary}>{myAttempt ? t("ফল দেখুন", "View result") : t("পরীক্ষা দিন", "Take quiz")}</Link>
              </div>
            </div>
          );
        }) : <Empty text={t("কোনো কুইজ নেই। শিক্ষক নতুন কুইজ তৈরি করলে এখানে দেখা যাবে।", "No quizzes yet.")} />}
      </Card>
      <p className="text-sm text-slate-500">{t("নিয়ম: একটি কুইজ একজন শিক্ষার্থী একদিনে একবারই দিতে পারবে। সময় শেষ হলে উত্তর নিজে থেকেই জমা হবে।", "Rule: one attempt per student per quiz. When time runs out, answers auto-submit.")}</p>
    </div>
  );
}
