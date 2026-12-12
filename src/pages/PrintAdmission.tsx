import { useEffect, useState } from "react";
import { Navigate, useParams, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, displayStudentId, type DB } from "../lib/store";
import { bdt, bnNum } from "../lib/demo";
import { studentLedger, studentCourse } from "../lib/finance";
import { Card, btnPrimary } from "../components/ui";

// Printable admission form (A4): student + guardian + course/batch +
// fee summary + payment history, with signature lines. Only the
// .print-area part prints (see the @media print rules in index.css).
export default function PrintAdmission() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const { id } = useParams();
  const [db, setDb] = useState<DB>(getDB());
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "accountant"].includes(r));
  if (!staff) return <Navigate to="/dashboard" replace />;
  const s = db.students.find((x) => x.id === id);
  if (!s) return <div className="p-8"><p>{t("শিক্ষার্থী পাওয়া যায়নি।", "Student not found.")}</p><Link to="/students" className="text-royal">← {t("সব শিক্ষার্থী", "All students")}</Link></div>;
  const ledger = studentLedger(db, s.id);
  const { batch, course } = studentCourse(db, s);
  const admission = db.admissions.find((a) => a.id === s.admission_id) || db.admissions.find((a) => a.mobile === s.mobile);
  const row = (label: string, value: string) => (
    <tr className="border-b last:border-0">
      <td className="py-2 pr-4 text-slate-500 w-40">{label}</td>
      <td className="py-2 font-medium">{value}</td>
    </tr>
  );
  return (
    <div className="space-y-5">
      <div className="no-print flex gap-2">
        <button onClick={() => window.print()} className={btnPrimary}>🖨 {t("প্রিন্ট করুন", "Print")}</button>
        <Link to={`/students/${s.id}`} className="border px-4 py-2 rounded-lg">← {t("প্রোফাইলে ফিরুন", "Back to profile")}</Link>
      </div>
      <Card className="print-area max-w-3xl mx-auto">
        <div className="text-center border-b-2 border-navy pb-3">
          <h1 className="text-2xl font-bold text-navy">{t("কনটেস্ট কোচিং", "Contest Coaching")}</h1>
          <p className="text-sm text-slate-500">{db.settings.address} · {db.settings.phone} · {db.settings.email}</p>
          <p className="text-lg font-bold mt-2">{t("ভর্তি ফরম", "Admission Form")}</p>
        </div>
        <div className="flex justify-between text-sm mt-3">
          <span>{t("আবেদন নং:", "Application no:")} <b>{admission?.application_no || "—"}</b></span>
          <span>{t("শিক্ষার্থী আইডি:", "Student ID:")} <b>{displayStudentId(s)}</b></span>
          <span>{t("তারিখ:", "Date:")} {admission?.created_at || new Date().toISOString().slice(0, 10)}</span>
        </div>
        <h2 className="font-bold mt-5 mb-1">{t("শিক্ষার্থীর তথ্য", "Student information")}</h2>
        <table className="w-full text-sm">
          <tbody>
            {row(t("নাম:", "Name:"), s.full_name)}
            {row(t("মোবাইল:", "Mobile:"), s.mobile)}
            {row(t("ইমেইল:", "Email:"), s.email || "—")}
            {row(t("প্রতিষ্ঠান:", "Institution:"), s.institution || "—")}
            {row(t("শ্রেণি / বিভাগ:", "Class / Group:"), `${s.class_level || "—"} / ${s.group_name || "—"}`)}
            {row(t("ঠিকানা:", "Address:"), s.address || admission?.address || "—")}
          </tbody>
        </table>
        <h2 className="font-bold mt-5 mb-1">{t("অভিভাবকের তথ্য", "Guardian information")}</h2>
        <table className="w-full text-sm">
          <tbody>
            {row(t("নাম:", "Name:"), s.guardian_name || "—")}
            {row(t("সম্পর্ক:", "Relation:"), s.guardian_relation || "—")}
            {row(t("মোবাইল:", "Mobile:"), s.guardian_mobile || "—")}
          </tbody>
        </table>
        <h2 className="font-bold mt-5 mb-1">{t("কোর্স ও ব্যাচ", "Course & batch")}</h2>
        <table className="w-full text-sm">
          <tbody>
            {row(t("কোর্স:", "Course:"), course ? (lang === "bn" ? course.title_bn : course.title_en) : "—")}
            {row(t("ব্যাচ:", "Batch:"), batch ? `${batch.name} (${batch.code})` : "—")}
            {row(t("মাধ্যম:", "Mode:"), admission?.course_mode || "—")}
            {row(t("ভর্তি বছর:", "Admission year:"), s.admission_year ? bnNum(s.admission_year, lang) : "—")}
          </tbody>
        </table>
        <h2 className="font-bold mt-5 mb-1">{t("ফির হিসাব", "Fee account")}</h2>
        <table className="w-full text-sm">
          <tbody>
            {row(t("মোট ফি:", "Total fee:"), bdt(ledger?.totalFee || 0, lang))}
            {row(t("ভর্তি ফি:", "Admission fee:"), bdt(ledger?.admissionFee || 0, lang))}
            {row(t("মোট পরিশোধ:", "Total paid:"), bdt(ledger?.paid || 0, lang))}
            {row(t("বাকি:", "Due:"), bdt(ledger?.remaining || 0, lang))}
          </tbody>
        </table>
        <h2 className="font-bold mt-5 mb-1">{t("পেমেন্টের ইতিহাস", "Payment history")}</h2>
        {ledger && ledger.payments.length ? (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-slate-500 border-b"><th className="py-2">{t("তারিখ", "Date")}</th><th className="py-2">{t("রসিদ নং", "Receipt no.")}</th><th className="py-2">{t("মাধ্যম", "Method")}</th><th className="py-2 text-right">{t("টাকা", "Amount")}</th></tr></thead>
            <tbody>
              {ledger.payments.map((p) => (
                <tr key={p.id} className="border-b last:border-0">
                  <td className="py-2">{p.date}</td><td className="py-2">{p.receipt_no}</td><td className="py-2">{p.method}{p.transaction_id ? ` · ${p.transaction_id}` : ""}</td><td className="py-2 text-right">{bdt(p.amount, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="text-sm text-slate-500">{t("কোনো পেমেন্ট নেই।", "No payments yet.")}</p>}
        <div className="flex justify-between mt-10 text-sm">
          <span className="border-t border-slate-400 pt-1 px-4">{t("শিক্ষার্থীর স্বাক্ষর", "Student's signature")}</span>
          <span className="border-t border-slate-400 pt-1 px-4">{t("অভিভাবকের স্বাক্ষর", "Guardian's signature")}</span>
          <span className="border-t border-slate-400 pt-1 px-4">{t("অফিসের স্বাক্ষর", "Office signature")}</span>
        </div>
      </Card>
    </div>
  );
}
