import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { Trophy, Medal } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, leaderboard, fetchMyQuizAttempts, type DB } from "../lib/store";
import { supabase, isConfigured } from "../lib/supabase";
import { bnNum } from "../lib/demo";
import { Card, Empty } from "../components/ui";

export default function QuizLeaderboard() {
  const { session, loading, student } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [batchId, setBatchId] = useState("");
  const [quizId, setQuizId] = useState("");
  // NOTE: preserve already-loaded server attempts — loadFromSupabase()
  // rebuilds the whole DB from demo seed data (its attempts are the demo
  // qa1-qa3 rows), so a plain setDb({...d}) here would wipe the server
  // attempts fetched below if this load finishes after that fetch.
  useEffect(() => { loadFromSupabase().then((d) => d && setDb((prev) => ({ ...d, attempts: prev.attempts }))); }, []);
  // Leaderboard must rank REAL server attempts, not demo seed data.
  // Supabase quiz_attempts are NOT loaded by loadFromSupabase, so fetch
  // them here and REPLACE the display list (never merge — the demo seed
  // attempts and old daily-quiz-era rows pointing at deleted quizzes
  // inflated the "all quizzes" total). No rows are deleted; orphans are
  // excluded by leaderboard() (it only aggregates attempts whose quiz
  // still exists). RLS limits non-staff to their own attempts; staff see
  // all. A roll-number student (no auth session) cannot read this table
  // as anon, so their own attempts come from the 026
  // get_my_quiz_attempts RPC instead (see the effect below).
  useEffect(() => {
    if (!isConfigured || !supabase || (!session && !student)) return;
    let cancelled = false;
    (async () => {
      // Roll-number student (no auth session): anon cannot read
      // quiz_attempts at all — use the 026 RPC for their own attempts.
      // If the RPC is unavailable (026 not run yet), fall through to the
      // direct select below, which fails for anon and leaves the list.
      // Note: with only their own attempts loaded, a roll student sees
      // themselves alone on this ranking; a full cross-student ranking
      // for anon readers would need a separate ranked-list RPC.
      if (student && !session) {
        const mine = await fetchMyQuizAttempts(student.id);
        if (!cancelled && mine) {
          const serverAttempts = mine.map((a) => ({
            id: `qa-${a.quiz_id}-${a.submitted_at}`, quiz_id: a.quiz_id, student_id: student.id,
            student_name: student.full_name, batch_id: student.batch_id || "",
            date: a.submitted_at.slice(0, 10),
            score: a.score, total: a.total_marks, correct: a.correct_count, total_q: a.total_questions,
          }));
          setDb((prev) => ({ ...prev, attempts: serverAttempts }));
          return;
        }
      }
      let q = supabase.from("quiz_attempts").select("*").order("submitted_at", { ascending: false }).limit(500);
      if (student && !session) q = q.eq("student_id", student.id);
      const { data, error } = await q;
      if (cancelled || error || !data) return;
      const base = getDB();
      const serverAttempts = (data as any[]).map((r) => {
        const st = base.students.find((s) => s.id === r.student_id);
        return {
          id: String(r.id), quiz_id: r.quiz_id, student_id: r.student_id || r.user_id || "",
          student_name: st?.full_name || student?.full_name || (session?.user.user_metadata as any)?.full_name || "শিক্ষার্থী",
          batch_id: st?.batch_id || "", date: (r.submitted_at || "").slice(0, 10),
          score: Number(r.score ?? 0), total: Number(r.total_marks ?? 0),
          correct: Number(r.correct_count ?? 0), total_q: Number(r.total_questions ?? 0),
        };
      });
      if (!cancelled) setDb((prev) => ({ ...prev, attempts: serverAttempts }));
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, student?.id]);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;
  // Leaderboard is a RANKING (total score across attempts) — different from
  // the detailed per-quiz scores on the Quiz Results page.
  const rows = leaderboard(db, batchId, "", quizId);
  // Merit rank: same competition ranking as the Quiz Results page — equal
  // totals share a rank. (The old code showed plain position i+1, so a
  // tied student showed #4 here while Results showed #3.)
  const ranks = useMemo(() => {
    const out = new Map<string, number>();
    let rank = 0;
    rows.forEach((r, i) => { if (i === 0 || r.score !== rows[i - 1].score || r.correct !== rows[i - 1].correct) rank = i + 1; out.set(r.student_id, rank); });
    return out;
  }, [rows]);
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
        {rows.length ? rows.map((r, i) => {
          const rk = ranks.get(r.student_id) ?? i + 1;
          return (
          <div key={r.student_id} className={`flex items-center justify-between py-3 border-b last:border-0 ${rk <= 3 ? "bg-amber-50/60 rounded-lg px-2" : ""}`}>
            <span className="flex items-center gap-3"><span className="w-8 text-center font-bold">{rk <= 3 ? <Medal className={rk === 1 ? "text-amber-500" : rk === 2 ? "text-slate-400" : "text-amber-700"} /> : `#${bnNum(rk, lang)}`}</span><span><b>{r.name}</b><span className="block text-xs text-slate-500">{bnNum(r.count, lang)} {t("টি কুইজ", "quizzes")} · {bnNum(r.correct, lang)} {t("টি সঠিক", "correct")}</span></span></span>
            <b className="text-lg">{bnNum(r.score, lang)} <span className="text-sm text-slate-400">/ {bnNum(r.total, lang)}</span></b>
          </div>
          );
        }) : <Empty text={t("এখনো কোনো ফল নেই।", "No results yet.")} />}
      </Card>
      <p className="text-xs text-slate-500">{t("র‍্যাংকিংয়ে শুধু নাম ও নম্বর দেখানো হয় — কার কী উত্তর দিয়েছে, তা দেখানো হয় না।", "The ranking shows only names and scores — not who answered what.")}</p>
    </div>
  );
}
