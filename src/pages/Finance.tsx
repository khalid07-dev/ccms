import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, uid, teacherSalarySummary } from "../lib/store";
import { bdt, bnNum, todayISO, type DB, type Expense } from "../lib/demo";
import { canPerm } from "../lib/permissions";
import { Card, Empty, Badge, inputCls, btnPrimary, btnGhost } from "../components/ui";
import {
  financeSummary, dueList, monthlyIncome, yearlyIncome, incomeVsExpense,
  loadExpenses, saveExpensesLocal, saveExpenseToSupabase, deleteExpenseFromSupabase,
} from "../lib/finance";

const EXPENSE_CATEGORIES = ["general", "rent", "salary", "utility", "printing", "transport", "other"];

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  return <div className="flex items-center gap-3 py-1.5 text-sm"><span className="w-24 shrink-0">{label}</span><div className="flex-1 bg-slate-100 rounded-full h-3 overflow-hidden"><div className="bg-emerald h-full rounded-full" style={{ width: Math.max(4, (value / Math.max(1, max)) * 100) + "%" }} /></div><b className="w-28 text-right">{value.toLocaleString("en-US")}</b></div>;
}

function exportCSV(header: string[], rows: (string | number)[][], filename: string) {
  const esc = (v: string | number) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const lines = [header.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export default function Finance() {
  const { session, roles, loading, perms } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [expenses, setExpenses] = useState<Expense[]>(db.expenses ?? []);
  const [year, setYear] = useState(new Date().getFullYear());
  // Expense form
  const [title, setTitle] = useState(""); const [category, setCategory] = useState("general");
  const [amount, setAmount] = useState(""); const [date, setDate] = useState(todayISO());
  const [method, setMethod] = useState("cash"); const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  useEffect(() => {
    loadExpenses().then((list) => {
      if (list.length) setExpenses(list);
      else if ((getDB().expenses ?? []).length) setExpenses(getDB().expenses);
    });
  }, []);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "accountant"].includes(r));
  // Perm gate (Phase D): super_admin always passes and accountants keep
  // access; an admin needs can_finance. Others go back to the dashboard.
  if (!staff || (!canPerm(perms, "can_finance", roles) && !roles.includes("accountant"))) return <Navigate to="/dashboard" replace />;

  const s = financeSummary(db);
  const dues = dueList(db);
  const monthly = monthlyIncome(db, year);
  const yearly = yearlyIncome(db);
  const { income, expense, profit } = incomeVsExpense(db, expenses);
  const maxMonthly = Math.max(1, ...s.monthlyRevenue.map((x) => x.amount));
  const totalExpense = expenses.reduce((a, e) => a + Number(e.amount || 0), 0);

  function persistExpenses(next: Expense[]) {
    setExpenses(next);
    saveExpensesLocal(next);
    mutate((d) => { d.expenses = next; });
    setDb({ ...getDB() });
  }

  async function addExpense(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !amount || Number(amount) <= 0) return;
    setSaving(true);
    const ex: Expense = { id: uid(), title: title.trim(), category, amount: Number(amount), date, method, note: note || undefined };
    const sbId = await saveExpenseToSupabase(ex);
    if (sbId) ex.id = sbId;
    persistExpenses([ex, ...expenses]);
    setTitle(""); setAmount(""); setNote(""); setCategory("general"); setMethod("cash"); setDate(todayISO());
    setSaving(false);
  }

  async function removeExpense(id: string) {
    await deleteExpenseFromSupabase(id);
    persistExpenses(expenses.filter((x) => x.id !== id));
  }

  function exportDue() {
    exportCSV(
      ["Student ID", "Name", "Course", "Batch", "Total Fee", "Paid", "Remaining", "Status", "Last Payment"],
      dues.map((d) => [d.student.student_id, d.student.full_name, d.course ? (lang === "bn" ? d.course.title_bn : d.course.title_en) : "", d.batch?.code ?? "", d.totalFee, d.paid, d.remaining, d.status, d.lastPaymentDate ?? ""]),
      "due-list.csv",
    );
  }
  function exportIncome() {
    exportCSV(
      ["Month", "Income (BDT)"],
      monthly.map((m) => [m.month, m.amount]),
      `income-${year}.csv`,
    );
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("অ্যাকাউন্টস ও ফাইন্যান্স", "Accounts & Finance")}</h1>
      <p className="text-sm text-slate-500">{t("কোনো অনলাইন গেটওয়ে নেই — সব আয়-ব্যয় হাতে নেওয়া টাকার রেকর্ড।", "No payment gateway — all income and expenses are manual records of money received or spent by hand.")}</p>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card><p className="text-sm text-slate-500">{t("মোট শিক্ষার্থী", "Total students")}</p><p className="text-2xl font-bold">{bnNum(s.totalStudents, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("পরিশোধিত", "Paid")}</p><p className="text-2xl font-bold text-emerald-700">{bnNum(s.paidStudents, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("আংশিক", "Partial")}</p><p className="text-2xl font-bold text-amber-600">{bnNum(s.partialStudents, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("অপরিশোধিত", "Unpaid")}</p><p className="text-2xl font-bold text-red-600">{bnNum(s.unpaidStudents, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("প্রত্যাশিত আয়", "Expected income")}</p><p className="text-2xl font-bold">{bdt(s.expected, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("আদায়", "Collected")}</p><p className="text-2xl font-bold text-emerald-700">{bdt(s.collected, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("বাকি", "Outstanding")}</p><p className="text-2xl font-bold text-red-600">{bdt(s.outstanding, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("আদায়ের হার", "Collection rate")}</p><p className="text-2xl font-bold">{bnNum(s.completionPct, lang)}% <span className="text-sm font-normal text-slate-500">· {t("বাকি", "Due")} {bnNum(s.duePct, lang)}%</span></p></Card>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card><h2 className="font-bold mb-3">{t("মাসিক আয়", "Monthly revenue")}</h2>
          {s.monthlyRevenue.length ? s.monthlyRevenue.map((m) => <Bar key={m.month} label={m.month} value={m.amount} max={maxMonthly} />) : <Empty text={t("কোনো আয় নেই।", "No income yet.")} />}
          <p className="text-xs text-slate-500 mt-2">{t("বারগুলো টাকার পরিমাণ দেখায়।", "Bars show amounts in BDT.")}</p>
        </Card>
        <Card><h2 className="font-bold mb-3">{t("আয় বনাম ব্যয়", "Income vs expense")}</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span>{t("মোট আয়", "Total income")}</span><b className="text-emerald-700">{bdt(income, lang)}</b></div>
            <div className="flex justify-between"><span>{t("মোট ব্যয়", "Total expense")}</span><b className="text-red-600">{bdt(expense, lang)}</b></div>
            <div className="flex justify-between border-t pt-2"><span>{profit >= 0 ? t("লাভ", "Profit") : t("ক্ষতি", "Loss")}</span><b className={profit >= 0 ? "text-emerald-700" : "text-red-600"}>{bdt(profit, lang)}</b></div>
          </div>
          <h3 className="font-bold mt-5 mb-2">{t("বছরভিত্তিক আয়", "Yearly revenue")}</h3>
          {yearly.length ? yearly.map((y) => <div key={y.year} className="flex justify-between py-1.5 text-sm border-b last:border-0"><span>{y.year}</span><b>{bdt(y.amount, lang)}</b></div>) : <Empty text={t("কোনো আয় নেই।", "No income yet.")} />}
        </Card>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card><h2 className="font-bold mb-3">{t("ব্যয় যোগ করুন", "Add an expense")}</h2>
          <form onSubmit={addExpense} className="space-y-3">
            <input className={inputCls} placeholder={t("শিরোনাম * (যেমন: অফিস ভাড়া)", "Title * (e.g. office rent)")} value={title} onChange={(e) => setTitle(e.target.value)} required />
            <div className="grid grid-cols-2 gap-3">
              <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
              <input className={inputCls} type="number" min="1" placeholder={t("টাকা *", "Amount *")} value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">{t("নগদ", "Cash")}</option><option value="bKash">bKash</option><option value="Nagad">Nagad</option><option value="bank">{t("ব্যাংক", "Bank")}</option></select>
            </div>
            <input className={inputCls} placeholder={t("মন্তব্য", "Note")} value={note} onChange={(e) => setNote(e.target.value)} />
            <button className={btnPrimary} disabled={saving}>{saving ? t("সংরক্ষণ হচ্ছে...", "Saving...") : t("যোগ করুন", "Add expense")}</button>
          </form>
          <h3 className="font-bold mt-5 mb-2">{t("ব্যয়ের তালিকা", "Expense list")} · {bdt(totalExpense, lang)}</h3>
          {expenses.length ? expenses.map((ex) => (
            <div key={ex.id} className="flex justify-between items-center py-2 border-b last:border-0 text-sm">
              <span>{ex.title} <span className="text-slate-400">· {ex.category} · {ex.date} · {ex.method}</span>{ex.note ? <span className="text-slate-400"> · {ex.note}</span> : null}</span>
              <span className="flex items-center gap-2"><b>{bdt(ex.amount, lang)}</b><button className="text-red-600 text-xs" onClick={() => removeExpense(ex.id)}>{t("মুছুন", "Delete")}</button></span>
            </div>
          )) : <Empty text={t("কোনো ব্যয় নেই।", "No expenses.")} />}
        </Card>

        <div className="space-y-4">
          <Card><div className="flex justify-between items-center mb-3"><h2 className="font-bold">{t("বাকি পেমেন্টের তালিকা", "Due payment list")}</h2><button className={btnGhost} onClick={exportDue}>↓ {t("CSV এক্সপোর্ট", "Export CSV")}</button></div>
            {dues.length ? dues.map((d) => (
              <div key={d.student.id} className="flex justify-between py-2 border-b last:border-0 text-sm">
                <span>{d.student.full_name} <span className="text-slate-400">({d.student.student_id})</span><br /><Badge tone={d.status === "overdue" ? "red" : d.status === "partial" ? "amber" : "slate"}>{d.status}</Badge></span>
                <span className="text-right">{t("বাকি", "Due")} <b className="text-red-600">{bdt(d.remaining, lang)}</b><br /><span className="text-slate-400">{t("পরিশোধ", "Paid")} {bdt(d.paid, lang)} / {bdt(d.totalFee, lang)}</span></span>
              </div>
            )) : <Empty text={t("কারো বাকি নেই।", "Nobody owes anything.")} />}
          </Card>

          <Card><h2 className="font-bold mb-3">{t("শিক্ষক পেমেন্ট রিপোর্ট", "Teacher payment report")}</h2>
            {db.teachers.length ? db.teachers.map((teacher) => {
              const sum = teacherSalarySummary(db, teacher.id);
              return <div key={teacher.id} className="flex justify-between py-2 border-b last:border-0 text-sm"><span>{teacher.full_name} <span className="text-slate-400">· {bnNum(sum.classCount, lang)} {t("ক্লাস", "classes")}</span></span><span className="text-right">{t("অর্জিত", "Earned")} <b>{bdt(sum.totalEarned, lang)}</b> · {t("পরিশোধিত", "Paid")} {bdt(sum.totalPaid, lang)} · {t("বাকি", "Due")} <b className={sum.due > 0 ? "text-red-600" : ""}>{bdt(sum.due, lang)}</b></span></div>;
            }) : <Empty text={t("কোনো শিক্ষক নেই।", "No teachers.")} />}
          </Card>
        </div>
      </div>

      <Card><div className="flex flex-wrap gap-3 justify-between items-center mb-3">
        <h2 className="font-bold">{t("মাসিক / বার্ষিক আয় রিপোর্ট", "Monthly / yearly income report")}</h2>
        <span className="flex gap-2 items-center">
          <input className={inputCls} style={{ width: 110 }} type="number" value={year} onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())} />
          <button className={btnGhost} onClick={exportIncome}>↓ {t("CSV এক্সপোর্ট", "Export CSV")}</button>
        </span>
      </div>
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="text-left text-slate-500 border-b"><th className="py-2">{t("মাস", "Month")}</th><th className="py-2 text-right">{t("আয়", "Income")}</th></tr></thead>
          <tbody>{monthly.map((m) => <tr key={m.month} className="border-b last:border-0"><td className="py-2">{m.month}</td><td className="py-2 text-right"><b>{bdt(m.amount, lang)}</b></td></tr>)}</tbody>
        </table></div>
      </Card>
    </div>
  );
}
