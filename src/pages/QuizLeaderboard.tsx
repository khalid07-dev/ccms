import { useState } from "react";
import { Navigate } from "react-router-dom";
import { Trophy, Medal } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, leaderboard } from "../lib/store";
import { bnNum } from "../lib/demo";
import { Card, Empty } from "../components/ui";

export default function QuizLeaderboard() {
  const { session, loading, student } = useAuth();
  const { t, lang } = useLang();
  const db = getDB();
  const [batchId, setBatchId] = useState("");
  const [quizId, setQuizId] = useState("");
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;
  // Leaderboard is a RANKING (total score across attempts) — different from
  // the detailed per-quiz scores on the Quiz Results page.
  const rows = leaderboard(db, batchId, "", quizId);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy flex items-center gap-2"><Trophy className="text-amber-500" /> {t("লিডারবোর্ড", "Leaderboard")}</h1>
      <p className="text-sm text-slate-500">{t("সব কুইজের মোট নম্বরের ভিত্তিতে র‍্যাংকিং — বিস্তারিত নম্বর দেখতে কুইজ রেজাল্ট পেজে যান।", "Ranking by total score across quizzes — for detailed marks, see the Quiz Results page.")}</p>
      <div className="flex gap-2 flex-wrap">
        <select className="border rounded-full px-3 py-2 bg-white text-sm" value={quizId} onChange={(e) => setQuizId(e.target.value)}>
          <option value="">{t("সব কুইজ (মোট)", "All quizzes (total)")}</option>
          {db.quizzes.map((q) => <option key={q.id} value={q.id}>{q.title} ({q.date})</option>)}
        </select>
        <select className="border rounded-full px-3 py-2 bg-white text-sm" value={batchId} onChange={(e) => setBatchId(e.target.value)}><option value="">{t("সব ব্যাচ", "All batches")}</option>{db.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      </div>
      <Card>
        {rows.length ? rows.map((r, i) => (
          <div key={r.student_id} className={`flex items-center justify-between py-3 border-b last:border-0 ${i < 3 ? "bg-amber-50/60 rounded-lg px-2" : ""}`}>
            <span className="flex items-center gap-3"><span className="w-8 text-center font-bold">{i < 3 ? <Medal className={i === 0 ? "text-amber-500" : i === 1 ? "text-slate-400" : "text-amber-700"} /> : `#${bnNum(i + 1, lang)}`}</span><span><b>{r.name}</b><span className="block text-xs text-slate-500">{bnNum(r.count, lang)} {t("টি কুইজ", "quizzes")} · {bnNum(r.correct, lang)} {t("টি সঠিক", "correct")}</span></span></span>
            <b className="text-lg">{bnNum(r.score, lang)} <span className="text-sm text-slate-400">/ {bnNum(r.total, lang)}</span></b>
          </div>
        )) : <Empty text={t("এখনো কোনো ফল নেই।", "No results yet.")} />}
      </Card>
      <p className="text-xs text-slate-500">{t("র‍্যাংকিংয়ে শুধু নাম ও নম্বর দেখানো হয় — কার কী উত্তর দিয়েছে, তা দেখানো হয় না।", "The ranking shows only names and scores — not who answered what.")}</p>
    </div>
  );
}
