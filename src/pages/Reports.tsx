import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB } from "../lib/store";
import { bdt, bnNum } from "../lib/demo";
import { Card } from "../components/ui";
import { isAdminRole } from "../components/Layout";

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  return <div className="flex items-center gap-3 py-1.5 text-sm"><span className="w-24 shrink-0">{label}</span><div className="flex-1 bg-slate-100 rounded-full h-3 overflow-hidden"><div className="bg-emerald h-full rounded-full" style={{ width: Math.max(4, (value / Math.max(1, max)) * 100) + "%" }} /></div><b className="w-12 text-right">{value}</b></div>;
}
export default function Reports() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const db = getDB();
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!isAdminRole(roles)) return <Navigate to="/dashboard" replace />;
  const collected = db.payments.reduce((a, p) => a + p.amount, 0);
  const byMethod = ["cash", "bKash", "Nagad", "bank"].map((m) => ({ m, v: db.payments.filter((p) => p.method === m).reduce((a, p) => a + p.amount, 0) }));
  const maxMethod = Math.max(1, ...byMethod.map((x) => x.v));
  const attTotal = db.attendance.length; const attPresent = db.attendance.filter((a) => a.status !== "absent").length;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("রিপোর্ট", "Reports")}</h1>
      <div className="grid md:grid-cols-2 gap-4">
        <Card><h2 className="font-bold mb-3">{t("ভর্তি", "Admissions")}</h2>
          <Bar label={t("মোট", "Total")} value={db.admissions.length} max={db.admissions.length} />
          <Bar label={t("অনুমোদিত", "Approved")} value={db.admissions.filter((a) => a.status === "approved").length} max={db.admissions.length} />
          <Bar label={t("অপেক্ষমাণ", "Pending")} value={db.admissions.filter((a) => a.status === "pending").length} max={db.admissions.length} />
          <Bar label={t("বাতিল", "Rejected")} value={db.admissions.filter((a) => a.status === "rejected").length} max={db.admissions.length} />
        </Card>
        <Card><h2 className="font-bold mb-3">{t("ফি আদায়", "Fees collected")} — {bdt(collected, lang)}</h2>
          {byMethod.map((x) => <Bar key={x.m} label={x.m} value={x.v} max={maxMethod} />)}
          <p className="text-xs text-slate-500 mt-2">{t("উপরের বারগুলো টাকার পরিমাণ দেখায়।", "Bars show amounts in BDT.")}</p>
        </Card>
        <Card><h2 className="font-bold mb-3">{t("উপস্থিতি সারাংশ", "Attendance summary")}</h2>
          <p className="text-sm">{t("মোট রেকর্ড:", "Total records:")} <b>{bnNum(attTotal, lang)}</b> · {t("উপস্থিত:", "Present:")} <b>{bnNum(attPresent, lang)}</b> ({attTotal ? Math.round((attPresent / attTotal) * 100) : 0}%)</p>
          <p className="text-sm mt-2">{t("মোট পরীক্ষা:", "Total exams:")} <b>{bnNum(db.exams.length, lang)}</b> · {t("কুইজে অংশগ্রহণ:", "Quiz attempts:")} <b>{bnNum(db.attempts.length, lang)}</b></p>
        </Card>
        <Card><h2 className="font-bold mb-3">{t("ব্যাচ অনুযায়ী শিক্ষার্থী", "Students by batch")}</h2>
          {db.batches.map((b) => <Bar key={b.id} label={b.code} value={db.students.filter((s) => s.batch_id === b.id).length} max={Math.max(1, ...db.batches.map((x) => db.students.filter((s) => s.batch_id === x.id).length))} />)}
        </Card>
      </div>
    </div>
  );
}
