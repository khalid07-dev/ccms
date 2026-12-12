import { useEffect, useState } from "react";
import { Navigate, useParams, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, displayStudentId, type DB } from "../lib/store";
import { bdt, bnNum } from "../lib/demo";
import { studentLedger, studentCourse } from "../lib/finance";
import { Card, btnPrimary } from "../components/ui";

// Printable money receipt for one payment. Only the .print-area part
// prints (see the @media print rules in index.css).
export default function PrintReceipt() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const { id } = useParams();
  const [db, setDb] = useState<DB>(getDB());
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "accountant"].includes(r));
  if (!staff) return <Navigate to="/dashboard" replace />;
  const p = db.payments.find((x) => x.id === id);
  if (!p) return <div className="p-8"><p>{t("রসিদ পাওয়া যায়নি।", "Receipt not found.")}</p><Link to="/fees" className="text-royal">← {t("ফি ও পেমেন্ট", "Fees & Payments")}</Link></div>;
  const s = db.students.find((x) => x.id === p.student_id);
  const ledger = s ? studentLedger(db, s.id) : null;
  const { course } = s ? studentCourse(db, s) : { course: undefined };
  const row = (label: string, value: string) => (
    <tr className="border-b last:border-0">
      <td className="py-2 pr-4 text-slate-500 w-44">{label}</td>
      <td className="py-2 font-medium">{value}</td>
    </tr>
  );
  return (
    <div className="space-y-5">
      <div className="no-print flex gap-2">
        <button onClick={() => window.print()} className={btnPrimary}>🖨 {t("প্রিন্ট করুন", "Print")}</button>
        <Link to="/fees" className="border px-4 py-2 rounded-lg">← {t("ফি ও পেমেন্ট", "Fees & Payments")}</Link>
      </div>
      <Card className="print-area max-w-2xl mx-auto">
        <div className="text-center border-b-2 border-navy pb-3">
          <h1 className="text-2xl font-bold text-navy">{t("কনটেস্ট কোচিং", "Contest Coaching")}</h1>
          <p className="text-sm text-slate-500">{db.settings.address} · {db.settings.phone} · {db.settings.email}</p>
          <p className="text-lg font-bold mt-2">{t("টাকার রসিদ", "Money Receipt")}</p>
        </div>
        <div className="flex justify-between text-sm mt-3">
          <span>{t("রসিদ নং:", "Receipt no.:")} <b>{p.receipt_no}</b></span>
          <span>{t("তারিখ:", "Date:")} {p.date}</span>
        </div>
        <table className="w-full text-sm mt-4">
          <tbody>
            {row(t("শিক্ষার্থী:", "Student:"), s ? `${s.full_name} (${displayStudentId(s)})` : p.student_id)}
            {row(t("কোর্স:", "Course:"), course ? (lang === "bn" ? course.title_bn : course.title_en) : "—")}
            {row(t("পরিমাণ:", "Amount:"), bdt(p.amount, lang))}
            {row(t("মাধ্যম:", "Method:"), p.method)}
            {p.transaction_id ? row(t("ট্রানজাকশন আইডি:", "Transaction ID:"), p.transaction_id) : null}
            {p.installment_no && p.total_installments ? row(t("কিস্তি:", "Installment:"), `${bnNum(p.installment_no, lang)}/${bnNum(p.total_installments, lang)}`) : null}
            {p.note ? row(t("মন্তব্য:", "Note:"), p.note) : null}
            {ledger ? row(t("মোট ফি:", "Total fee:"), bdt(ledger.totalFee, lang)) : null}
            {ledger ? row(t("এ পর্যন্ত পরিশোধ:", "Paid so far:"), bdt(ledger.paid, lang)) : null}
            {ledger ? row(t("বাকি:", "Due:"), bdt(ledger.remaining, lang)) : null}
          </tbody>
        </table>
        <div className="flex justify-between mt-10 text-sm">
          <span className="border-t border-slate-400 pt-1 px-4">{t("গ্রহণকারীর স্বাক্ষর", "Received by")}</span>
          <span className="border-t border-slate-400 pt-1 px-4">{t("শিক্ষার্থী / অভিভাবকের স্বাক্ষর", "Student / Guardian's signature")}</span>
        </div>
      </Card>
    </div>
  );
}
