import { useEffect, useState, type FormEvent } from "react";
import { Navigate, Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, uid, findStudentByIdentity, logActivity, displayStudentId, type DB } from "../lib/store";
import { isConfigured } from "../lib/supabase";
import { bdt, bnNum, todayISO, type Payment } from "../lib/demo";
import { Card, Empty, Badge, inputCls, btnPrimary, btnGhost } from "../components/ui";
import {
  studentLedger, dueList, lastPaymentDate, savePaymentToSupabase, nextReceiptNo, type PaymentStatus,
} from "../lib/finance";

const STATUS_TONE: Record<PaymentStatus, "green" | "amber" | "red" | "slate"> = {
  paid: "green", partial: "amber", unpaid: "slate", overdue: "red",
};

export default function Fees() {
  const { session, roles, loading, student, isStudentSession } = useAuth();
  const { t, lang } = useLang();
  const methodLabel = (m: string) => m === "cash" ? t("নগদ", "Cash") : m === "bank" ? t("ব্যাংক", "Bank") : m;
  const [db, setDb] = useState<DB>(getDB());
  const [studentId, setStudentId] = useState(""); const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "bKash" | "Nagad" | "bank">("cash");
  const [note, setNote] = useState(""); const [txnId, setTxnId] = useState("");
  const [instNo, setInstNo] = useState("1"); const [instTotal, setInstTotal] = useState("1");
  const [status, setStatus] = useState<PaymentStatus>("paid");
  const [payDate, setPayDate] = useState(todayISO());
  const [receipt, setReceipt] = useState<Payment | null>(null);
  const [ledgerId, setLedgerId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [searchParams] = useSearchParams();
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  // From the admissions approval ("ফি জমা করুন"): preselect that student.
  useEffect(() => {
    const sid = searchParams.get("student");
    if (sid) setStudentId(sid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session && !student) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "accountant"].includes(r));
  const isStudent = isStudentSession || roles.includes("student");
  // Students see only their own record — a roll-number session identifies
  // them directly; otherwise match by the login email.
  const myStudent = !staff && isStudent
    ? findStudentByIdentity(db, session, student)
    : undefined;
  const visibleStudents = staff ? db.students : myStudent ? [myStudent] : [];
  const visiblePayments = staff ? db.payments : myStudent ? db.payments.filter((p) => p.student_id === myStudent.id) : [];
  const collected = visiblePayments.reduce((a, p) => a + p.amount, 0);
  const dues = staff ? dueList(db) : myStudent ? dueList(db).filter((d) => d.student.id === myStudent.id) : [];
  const ledger = ledgerId ? studentLedger(db, ledgerId) : null;

  async function record(e: FormEvent) {
    e.preventDefault(); if (!studentId || !amount) return;
    setSaving(true); setMsg("");
    const no = nextReceiptNo(db.payments);
    const p: Payment = {
      id: uid(), student_id: studentId, amount: Number(amount), method,
      date: payDate, receipt_no: no, note: note || undefined,
      transaction_id: txnId.trim() || undefined,
      installment_no: Math.max(1, Number(instNo) || 1),
      total_installments: Math.max(1, Number(instTotal) || 1),
      status,
    };
    // A receipt is proof of payment — it must ONLY be shown after the
    // payment row is confirmed saved. The old code showed the receipt
    // even when the Supabase insert failed (and kept a local-only copy),
    // so a parent could hold a receipt for money the system never
    // recorded. In live mode a failed save shows an error and no receipt.
    const sbId = await savePaymentToSupabase(p);
    if (!sbId && isConfigured) {
      setMsg(t("পেমেন্ট সংরক্ষণ হয়নি — রসিদ দেওয়া হয়নি, আবার চেষ্টা করুন।", "Payment was not saved — no receipt issued, please try again."));
      setSaving(false);
      return;
    }
    if (sbId) {
      p.id = sbId;
      void logActivity("create", "payment", sbId, { student_id: studentId, amount: p.amount, method: p.method });
    }
    mutate((d) => { d.payments.unshift(p); });
    setDb({ ...getDB() }); setReceipt(p);
    setAmount(""); setNote(""); setTxnId(""); setInstNo("1"); setInstTotal("1"); setStatus("paid"); setPayDate(todayISO());
    setSaving(false);
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("ফি ও পেমেন্ট", "Fees & Payments")}</h1>
      {!staff && !myStudent && <Card><p className="text-sm text-slate-500">{t("আপনার শিক্ষার্থী রেকর্ডটি ইমেইলের সাথে মেলেনি — অ্যাকাউন্টের ইমেইলটি কোচিংয়ে নিবন্ধিত ইমেইলের সাথে মিলতে হবে।", "Your student record does not match your login email — the account email must match the email registered at the coaching centre.")}</p></Card>}
      <div className="grid md:grid-cols-3 gap-4">
        <Card><p className="text-sm text-slate-500">{t("মোট আদায়", "Total collected")}</p><p className="text-2xl font-bold">{bdt(collected, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("মোট পেমেন্ট", "Total payments")}</p><p className="text-2xl font-bold">{bnNum(visiblePayments.length, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("ফি কাঠামো", "Fee structures")}</p><p className="text-2xl font-bold">{bnNum(db.fees.length, lang)}</p></Card>
      </div>

      <Card><h2 className="font-bold mb-3">{t("ফি কাঠামো (কোর্স অনুযায়ী)", "Fee structure by course")}</h2>
        {db.fees.map((f) => { const c = db.courses.find((x) => x.id === f.course_id); return <div key={f.id} className="flex justify-between py-2 border-b last:border-0 text-sm"><span>{f.label} · {c ? (lang === "bn" ? c.title_bn : c.title_en) : ""}</span><b>{bdt(f.amount, lang)}</b></div>; })}
        {!db.fees.length && <Empty text={t("কোনো ফি কাঠামো নেই।", "No fee structures.")} />}
      </Card>

      <Card><h2 className="font-bold mb-3">{t("শিক্ষার্থীর পেমেন্ট তালিকা", "Student payment table")}</h2>
        <p className="text-xs text-slate-500 mb-3">{t("ফি প্রত্যেক শিক্ষার্থীর নিজের কোর্স অনুযায়ী ধরা হয় (ফি কাঠামোর যোগফল, না থাকলে কোর্সের ছাড়কৃত ফি)। সারিতে ক্লিক করলে লেজার দেখা যাবে।", "Each student's fee comes from their own course (fee-structure total, else the course discounted fee). Click a row to see the ledger.")}</p>
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="text-left text-slate-500 border-b"><th className="py-2">{t("নাম / আইডি", "Name / ID")}</th><th className="py-2">{t("কোর্স / ব্যাচ", "Course / Batch")}</th><th className="py-2 text-right">{t("মোট ফি", "Total fee")}</th><th className="py-2 text-right">{t("ভর্তি ফি", "Admission fee")}</th><th className="py-2 text-right">{t("পরিশোধ", "Paid")}</th><th className="py-2 text-right">{t("বাকি", "Remaining")}</th><th className="py-2">{t("শেষ পেমেন্ট", "Last payment")}</th><th className="py-2">{t("মাধ্যম / ট্রানজাকশন", "Method / Transaction")}</th><th className="py-2">{t("অবস্থা", "Status")}</th></tr></thead>
          <tbody>{visibleStudents.map((s) => {
            const l = studentLedger(db, s.id);
            if (!l) return null;
            const last = db.payments.filter((p) => p.student_id === s.id).sort((a, b) => b.date.localeCompare(a.date))[0];
            return <tr key={s.id} className="border-b last:border-0 hover:bg-slate-50 cursor-pointer" onClick={() => setLedgerId(s.id)}>
              <td className="py-2">{s.full_name}<br /><span className="text-slate-400 text-xs">{displayStudentId(s)}</span></td>
              <td className="py-2">{l.course ? (lang === "bn" ? l.course.title_bn : l.course.title_en) : "—"}<br /><span className="text-slate-400 text-xs">{l.batch ? (l.batch.name ? `${l.batch.name}${l.batch.code ? ` (${l.batch.code})` : ""}` : (l.batch.code ?? "")) : ""}</span></td>
              <td className="py-2 text-right">{bdt(l.totalFee, lang)}</td>
              <td className="py-2 text-right">{bdt(l.admissionFee, lang)}</td>
              <td className="py-2 text-right">{bdt(l.paid, lang)}</td>
              <td className="py-2 text-right"><b className={l.remaining > 0 ? "text-red-600" : ""}>{bdt(l.remaining, lang)}</b></td>
              <td className="py-2">{lastPaymentDate(db, s.id) ?? "—"}</td>
              <td className="py-2">{last ? `${methodLabel(last.method)}${last.transaction_id ? " · " + last.transaction_id : ""}` : "—"}</td>
              <td className="py-2"><Badge tone={STATUS_TONE[l.status]}>{l.status}</Badge></td>
            </tr>;
          })}</tbody>
        </table></div>
        {!visibleStudents.length && <Empty text={t("কোনো শিক্ষার্থী নেই।", "No students.")} />}
      </Card>

      {ledger && <Card><div className="flex justify-between items-start"><h2 className="font-bold mb-3">{t("লেজার", "Ledger")} — {ledger.student.full_name} ({displayStudentId(ledger.student)})</h2><button className={btnGhost} onClick={() => setLedgerId(null)}>✕</button></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm mb-4">
          <p>{t("কোর্স:", "Course:")} <b>{ledger.course ? (lang === "bn" ? ledger.course.title_bn : ledger.course.title_en) : "—"}</b></p>
          <p>{t("মোট ফি:", "Total fee:")} <b>{bdt(ledger.totalFee, lang)}</b></p>
          <p>{t("পরিশোধ:", "Paid:")} <b className="text-emerald-700">{bdt(ledger.paid, lang)}</b></p>
          <p>{t("বাকি:", "Remaining:")} <b className={ledger.remaining > 0 ? "text-red-600" : ""}>{bdt(ledger.remaining, lang)}</b></p>
        </div>
        <p className="text-sm mb-2">{t("অবস্থা:", "Status:")} <Badge tone={STATUS_TONE[ledger.status]}>{ledger.status}</Badge></p>
        {ledger.payments.length ? ledger.payments.map((p) => (
          <div key={p.id} className="flex justify-between py-2 border-b last:border-0 text-sm">
            <span>{p.date} · {p.receipt_no}{p.transaction_id ? ` · ${p.transaction_id}` : ""}{p.installment_no && p.total_installments ? ` · ${t("কিস্তি", "Installment")} ${bnNum(p.installment_no, lang)}/${bnNum(p.total_installments, lang)}` : ""}{p.note ? ` · ${p.note}` : ""}</span>
            <span><b>{bdt(p.amount, lang)}</b> · {methodLabel(p.method)} <a href={`/print/receipt/${p.id}`} target="_blank" rel="noreferrer" className="text-royal text-xs">🖨 {t("রসিদ", "Receipt")}</a></span>
          </div>
        )) : <Empty text={t("কোনো পেমেন্ট নেই।", "No payments.")} />}
      </Card>}

      <div className="grid md:grid-cols-2 gap-4">
        <div className="space-y-4">
          {staff && <Card><h2 className="font-bold mb-3">{t("পেমেন্ট রেকর্ড করুন (হাতে নেওয়া)", "Record a payment (manual)")}</h2>
            <p className="text-xs text-slate-500 mb-3">{t("কোনো অনলাইন গেটওয়ে নেই — নগদ / বিকাশ / নগদ হাতে নিয়ে এখানে রেকর্ড করুন।", "No payment gateway — record cash / bKash / Nagad received by hand.")}</p>
            <form onSubmit={record} className="space-y-3">
              <select className={inputCls} value={studentId} onChange={(e) => setStudentId(e.target.value)}><option value="">{t("শিক্ষার্থী বেছে নিন", "Choose a student")}</option>{db.students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({displayStudentId(s)})</option>)}</select>
              <input className={inputCls} type="number" min="1" placeholder={t("টাকার পরিমাণ *", "Amount (BDT) *")} value={amount} onChange={(e) => setAmount(e.target.value)} required />
              <div className="grid grid-cols-2 gap-3">
                <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as any)}><option value="cash">{t("নগদ", "Cash")}</option><option value="bKash">bKash</option><option value="Nagad">Nagad</option><option value="bank">{t("ব্যাংক", "Bank")}</option></select>
                <input className={inputCls} type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required />
              </div>
              <input className={inputCls} placeholder={t("ট্রানজাকশন আইডি (বিকাশ/নগদ/ব্যাংক রেফারেন্স)", "Transaction ID (bKash/Nagad/bank reference)")} value={txnId} onChange={(e) => setTxnId(e.target.value)} />
              <div className="grid grid-cols-3 gap-3">
                <input className={inputCls} type="number" min="1" placeholder={t("কিস্তি নং", "Installment no.")} value={instNo} onChange={(e) => setInstNo(e.target.value)} />
                <input className={inputCls} type="number" min="1" placeholder={t("মোট কিস্তি", "Total installments")} value={instTotal} onChange={(e) => setInstTotal(e.target.value)} />
                <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as PaymentStatus)}>
                  <option value="paid">{t("পরিশোধিত", "Paid")}</option><option value="partial">{t("আংশিক", "Partial")}</option><option value="unpaid">{t("অপরিশোধিত", "Unpaid")}</option><option value="overdue">{t("বকেয়া", "Overdue")}</option>
                </select>
              </div>
              <input className={inputCls} placeholder={t("মন্তব্য (যেমন: ১ম কিস্তি)", "Note (e.g. 1st installment)")} value={note} onChange={(e) => setNote(e.target.value)} />
              {msg && <p className="text-sm text-red-600">{msg}</p>}
              <button className={btnPrimary} disabled={saving}>{saving ? t("সংরক্ষণ হচ্ছে...", "Saving...") : t("রেকর্ড করুন", "Record")}</button>
            </form></Card>}
          <Card><div className="flex justify-between items-center mb-3"><h2 className="font-bold">{t("বাকি পেমেন্ট", "Due payments")}</h2><Link to="/fees/reminders" className="text-royal text-sm font-medium">🔔 {t("রিমাইন্ডার পাঠান →", "Send reminders →")}</Link></div>
            {dues.length ? dues.map((d) => <div key={d.student.id} className="flex justify-between py-2 border-b last:border-0 text-sm"><span>{d.student.full_name} <span className="text-slate-400">({displayStudentId(d.student)})</span> <Badge tone={STATUS_TONE[d.status]}>{d.status}</Badge></span><b className="text-red-600">{bdt(d.remaining, lang)}</b></div>) : <Empty text={t("কারো বাকি নেই।", "Nobody owes anything.")} />}
          </Card>
        </div>
        <div className="space-y-4">
          {receipt && <Card><div className="border-b pb-3 mb-3">
            <h2 className="font-bold text-lg">{t("কনটেস্ট কোচিং", "Contest Coaching")}</h2>
            <p className="text-xs text-slate-500">{db.settings.address} · {db.settings.phone} · {db.settings.email}</p>
            <p className="text-sm mt-2 font-bold">{t("টাকার রসিদ", "Money receipt")} — {receipt.receipt_no}</p>
          </div>
            <div className="space-y-1.5 text-sm">
              <p>{t("শিক্ষার্থী:", "Student:")} <b>{db.students.find((s) => s.id === receipt.student_id)?.full_name}</b></p>
              <p>{t("পরিমাণ:", "Amount:")} <b>{bdt(receipt.amount, lang)}</b></p>
              <p>{t("মাধ্যম:", "Method:")} {methodLabel(receipt.method)}</p>
              <p>{t("তারিখ:", "Date:")} {receipt.date}</p>
              {receipt.transaction_id && <p>{t("ট্রানজাকশন আইডি:", "Transaction ID:")} {receipt.transaction_id}</p>}
              {receipt.installment_no && receipt.total_installments && <p>{t("কিস্তি:", "Installment:")} {bnNum(receipt.installment_no, lang)}/{bnNum(receipt.total_installments, lang)}</p>}
              {receipt.note && <p>{t("মন্তব্য:", "Note:")} {receipt.note}</p>}
            </div>
            <button className="mt-4 border px-3 py-1.5 rounded-lg text-sm" onClick={() => window.open(`/print/receipt/${receipt.id}`, "_blank")}>{t("প্রিন্ট করুন", "Print")}</button>
          </Card>}
          <Card><h2 className="font-bold mb-3">{t("সাম্প্রতিক পেমেন্ট", "Recent payments")}</h2>
            {visiblePayments.slice(0, 8).map((p) => <div key={p.id} className="flex justify-between py-2 border-b last:border-0 text-sm"><span>{db.students.find((s) => s.id === p.student_id)?.full_name || p.student_id} · {p.receipt_no}{p.transaction_id ? ` · ${p.transaction_id}` : ""}</span><b>{bdt(p.amount, lang)}</b></div>)}
            {!visiblePayments.length && <Empty text={t("কোনো পেমেন্ট নেই।", "No payments.")} />}
          </Card>
        </div>
      </div>
    </div>
  );
}
