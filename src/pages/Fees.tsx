import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, uid, type DB } from "../lib/store";
import { bdt, bnNum } from "../lib/demo";
import { Card, Empty, inputCls, btnPrimary } from "../components/ui";

export default function Fees() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [studentId, setStudentId] = useState(""); const [amount, setAmount] = useState(""); const [method, setMethod] = useState<"cash" | "bKash" | "Nagad" | "bank">("cash"); const [note, setNote] = useState("");
  const [receipt, setReceipt] = useState<any>(null);
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "accountant"].includes(r));
  const collected = db.payments.reduce((a, p) => a + p.amount, 0);
  function record(e: FormEvent) {
    e.preventDefault(); if (!studentId || !amount) return;
    const no = "RCP-" + String(db.payments.length + 1).padStart(4, "0");
    const p = { id: uid(), student_id: studentId, amount: Number(amount), method, date: new Date().toISOString().slice(0, 10), receipt_no: no, note };
    mutate((d) => { d.payments.unshift(p); }); setDb({ ...getDB() }); setReceipt(p); setAmount(""); setNote("");
  }
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("ফি ও পেমেন্ট", "Fees & Payments")}</h1>
      <div className="grid md:grid-cols-3 gap-4">
        <Card><p className="text-sm text-slate-500">{t("মোট আদায়", "Total collected")}</p><p className="text-2xl font-bold">{bdt(collected, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("মোট পেমেন্ট", "Total payments")}</p><p className="text-2xl font-bold">{bnNum(db.payments.length, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("ফি কাঠামো", "Fee structures")}</p><p className="text-2xl font-bold">{bnNum(db.fees.length, lang)}</p></Card>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <Card><h2 className="font-bold mb-3">{t("ফি কাঠামো (কোর্স অনুযায়ী)", "Fee structure by course")}</h2>
          {db.fees.map((f) => { const c = db.courses.find((x) => x.id === f.course_id); return <div key={f.id} className="flex justify-between py-2 border-b last:border-0 text-sm"><span>{f.label} · {c ? (lang === "bn" ? c.title_bn : c.title_en) : ""}</span><b>{bdt(f.amount, lang)}</b></div>; })}
          <h3 className="font-bold mt-5 mb-2">{t("শিক্ষার্থীর ফি অবস্থা", "Student fee status")}</h3>
          {db.students.map((s) => { const paid = db.payments.filter((p) => p.student_id === s.id).reduce((a, p) => a + p.amount, 0); const due = Math.max(0, 6000 - paid); return <div key={s.id} className="flex justify-between py-1.5 text-sm"><span>{s.full_name}</span><span>{t("পরিশোধ", "Paid")} {bdt(paid, lang)} · {t("বাকি", "Due")} {bdt(due, lang)}</span></div>; })}
        </Card>
        <div className="space-y-4">
          {staff && <Card><h2 className="font-bold mb-3">{t("পেমেন্ট রেকর্ড করুন (হাতে নেওয়া)", "Record a payment (manual)")}</h2>
            <p className="text-xs text-slate-500 mb-3">{t("কোনো অনলাইন গেটওয়ে নেই — নগদ / বিকাশ / নগদ হাতে নিয়ে এখানে রেকর্ড করুন।", "No payment gateway — record cash / bKash / Nagad received by hand.")}</p>
            <form onSubmit={record} className="space-y-3">
              <select className={inputCls} value={studentId} onChange={(e) => setStudentId(e.target.value)}><option value="">{t("শিক্ষার্থী বেছে নিন", "Choose a student")}</option>{db.students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.student_id})</option>)}</select>
              <input className={inputCls} type="number" placeholder={t("টাকার পরিমাণ *", "Amount (BDT) *")} value={amount} onChange={(e) => setAmount(e.target.value)} required />
              <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as any)}><option value="cash">{t("নগদ", "Cash")}</option><option value="bKash">bKash</option><option value="Nagad">Nagad</option><option value="bank">{t("ব্যাংক", "Bank")}</option></select>
              <input className={inputCls} placeholder={t("মন্তব্য (যেমন: ১ম কিস্তি)", "Note (e.g. 1st installment)")} value={note} onChange={(e) => setNote(e.target.value)} />
              <button className={btnPrimary}>{t("রেকর্ড করুন", "Record")}</button>
            </form></Card>}
          {receipt && <Card><h2 className="font-bold mb-2">{t("রসিদ", "Receipt")} — {receipt.receipt_no}</h2><p className="text-sm">{db.students.find((s) => s.id === receipt.student_id)?.full_name}</p><p className="text-sm">{t("পরিমাণ:", "Amount:")} <b>{bdt(receipt.amount, lang)}</b> · {receipt.method} · {receipt.date}</p><p className="text-sm text-slate-500">{receipt.note || ""}</p><button className="mt-3 border px-3 py-1.5 rounded-lg text-sm" onClick={() => window.print()}>{t("প্রিন্ট করুন", "Print")}</button></Card>}
          <Card><h2 className="font-bold mb-3">{t("সাম্প্রতিক পেমেন্ট", "Recent payments")}</h2>
            {db.payments.slice(0, 8).map((p) => <div key={p.id} className="flex justify-between py-2 border-b last:border-0 text-sm"><span>{db.students.find((s) => s.id === p.student_id)?.full_name || p.student_id} · {p.receipt_no}</span><b>{bdt(p.amount, lang)}</b></div>)}
            {!db.payments.length && <Empty text={t("কোনো পেমেন্ট নেই।", "No payments.")} />}
          </Card>
        </div>
      </div>
    </div>
  );
}
