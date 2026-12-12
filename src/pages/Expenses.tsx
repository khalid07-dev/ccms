import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { loadFromSupabase, mutate, uid } from "../lib/store";
import { bdt, bnNum, todayISO, type Expense, type Teacher } from "../lib/demo";
import { canPerm } from "../lib/permissions";
import { Card, Empty, Badge, inputCls, btnPrimary, btnGhost } from "../components/ui";
import {
  loadExpenses, saveExpensesLocal, saveExpenseToSupabase, deleteExpenseFromSupabase,
  EXPENSE_CATEGORIES, expenseCategoryLabel,
} from "../lib/finance";
import { uploadCMSImage } from "../lib/cms";

const METHOD_LABELS: Record<string, { bn: string; en: string }> = {
  cash: { bn: "নগদ", en: "Cash" },
  bKash: { bn: "bKash", en: "bKash" },
  Nagad: { bn: "Nagad", en: "Nagad" },
  bank: { bn: "ব্যাংক", en: "Bank" },
};

export default function Expenses() {
  const { session, roles, loading, perms } = useAuth();
  const { t, lang } = useLang();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Filters
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [catFilter, setCatFilter] = useState("all");
  const [query, setQuery] = useState("");
  // Form
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("printing");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [method, setMethod] = useState("cash");
  const [paidTo, setPaidTo] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [receiptNo, setReceiptNo] = useState("");
  const [note, setNote] = useState("");
  const [voucherUrl, setVoucherUrl] = useState("");
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [voucherError, setVoucherError] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    loadExpenses().then((list) => { setExpenses(list); setLoaded(true); });
    loadFromSupabase().then((d) => d && setTeachers(d.teachers ?? []));
  }, []);

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "accountant"].includes(r));
  // Same money gate as Accounts: super_admin always passes, accountants keep
  // access, an admin needs can_finance. Teachers/students never see expenses.
  if (!staff || (!canPerm(perms, "can_finance", roles) && !roles.includes("accountant"))) return <Navigate to="/dashboard" replace />;

  // Only currently active teachers can be paid through this page (a missing
  // employment_status counts as active, same as the Teachers page).
  const activeTeachers = useMemo(
    () => teachers.filter((x) => (x.employment_status || "active") === "active"),
    [teachers],
  );
  const teacherName = (id?: string) => activeTeachers.find((x) => x.id === id)?.full_name || teachers.find((x) => x.id === id)?.full_name;

  const filtered = useMemo(() => expenses.filter((e) => {
    if (month && !(e.date || "").startsWith(month)) return false;
    if (catFilter !== "all" && e.category !== catFilter) return false;
    if (query) {
      const q = query.toLowerCase();
      const hay = `${e.title} ${e.paid_to || ""} ${e.note || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }), [expenses, month, catFilter, query]);

  const totalAll = expenses.reduce((a, e) => a + Number(e.amount || 0), 0);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const totalMonth = expenses.filter((e) => (e.date || "").startsWith(thisMonth)).reduce((a, e) => a + Number(e.amount || 0), 0);
  const thisYear = String(new Date().getFullYear());
  const totalYear = expenses.filter((e) => (e.date || "").startsWith(thisYear)).reduce((a, e) => a + Number(e.amount || 0), 0);
  const totalFiltered = filtered.reduce((a, e) => a + Number(e.amount || 0), 0);
  const withVoucher = expenses.filter((e) => e.voucher_url).length;
  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    filtered.forEach((e) => m.set(e.category, (m.get(e.category) || 0) + Number(e.amount || 0)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [filtered]);
  const maxCat = Math.max(1, ...byCategory.map(([, v]) => v));

  function persist(next: Expense[]) {
    setExpenses(next);
    saveExpensesLocal(next);
    mutate((d) => { d.expenses = next; });
  }

  // Switching away from teacher_payment clears the teacher choice; if the
  // paid-to field still holds that teacher's auto-filled name, clear it too.
  function onCategoryChange(v: string) {
    if (category === "teacher_payment" && v !== "teacher_payment") {
      const prev = activeTeachers.find((x) => x.id === teacherId);
      if (prev && paidTo === prev.full_name) setPaidTo("");
      setTeacherId("");
    }
    setCategory(v);
  }

  // Picking a teacher fills the paid-to field with their name automatically.
  function onTeacherChange(id: string) {
    setTeacherId(id);
    const t = activeTeachers.find((x) => x.id === id);
    if (t) setPaidTo(t.full_name);
  }

  async function onVoucherFile(file: File | undefined) {
    if (!file) return;
    setVoucherBusy(true);
    setVoucherError("");
    const { url, error } = await uploadCMSImage(file);
    if (url) setVoucherUrl(url);
    else setVoucherError(error || t("ছবি আপলোড হয়নি। আবার চেষ্টা করুন।", "Image upload failed. Try again."));
    setVoucherBusy(false);
  }

  function resetForm() {
    setTitle(""); setAmount(""); setNote(""); setPaidTo(""); setTeacherId(""); setReceiptNo("");
    setCategory("printing"); setMethod("cash"); setDate(todayISO());
    setVoucherUrl(""); setVoucherError(""); setEditId(null);
  }

  async function saveExpense(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !amount || Number(amount) <= 0) return;
    if (category === "teacher_payment" && !teacherId) return;
    setSaving(true);
    const ex: Expense = {
      id: editId || uid(), title: title.trim(), category,
      amount: Number(amount), date, method,
      note: note.trim() || undefined, paid_to: paidTo.trim() || undefined,
      receipt_no: receiptNo.trim() || undefined,
      teacher_id: category === "teacher_payment" ? teacherId || undefined : undefined,
      voucher_url: voucherUrl || undefined,
    };
    const sbId = await saveExpenseToSupabase(ex);
    if (sbId) ex.id = sbId;
    const next = editId ? expenses.map((x) => (x.id === editId ? ex : x)) : [ex, ...expenses];
    persist(next);
    resetForm();
    setSaving(false);
  }

  function startEdit(ex: Expense) {
    setEditId(ex.id); setTitle(ex.title); setCategory(ex.category);
    setAmount(String(ex.amount)); setDate(ex.date); setMethod(ex.method);
    setPaidTo(ex.paid_to || ""); setTeacherId(ex.teacher_id || ""); setReceiptNo(ex.receipt_no || ""); setNote(ex.note || "");
    setVoucherUrl(ex.voucher_url || ""); setVoucherError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function removeExpense(id: string) {
    await deleteExpenseFromSupabase(id);
    persist(expenses.filter((x) => x.id !== id));
    setDeleteId(null);
  }

  function exportCSV() {
    const esc = (v: string | number) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const header = ["Date", "Title", "Category", "Teacher", "Paid To", "Method", "Amount (BDT)", "Note", "Voucher"];
    const rows = filtered.map((ex) => [ex.date, ex.title, expenseCategoryLabel(ex.category, "en"), teacherName(ex.teacher_id) || "", ex.paid_to || "", ex.method, ex.amount, ex.note || "", ex.voucher_url || ""]);
    const blob = new Blob(["\uFEFF" + [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `expenses-${month || "all"}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-navy">{t("ব্যয় হিসাব", "Expense Accounts")}</h1>
        <p className="text-sm text-slate-500 mt-1">
          {t("আয় থাকে অ্যাকাউন্টসে, আর সব খরচের হিসাব এখানে — ভাউচারের ছবিসহ প্রমাণ রাখুন।", "Income stays in Accounts; every expense lives here — with the voucher photo as proof.")}
          {" "}
          <Link to="/finance" className="text-royal font-medium">{t("অ্যাকাউন্টস দেখুন →", "View Accounts →")}</Link>
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card><p className="text-sm text-slate-500">{t("মোট ব্যয়", "Total expense")}</p><p className="text-2xl font-bold text-red-600">{bdt(totalAll, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("এই মাসে", "This month")}</p><p className="text-2xl font-bold text-red-600">{bdt(totalMonth, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("এই বছরে", "This year")}</p><p className="text-2xl font-bold">{bdt(totalYear, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("মোট রেকর্ড", "Total records")}</p><p className="text-2xl font-bold">{bnNum(expenses.length, lang)} <span className="text-sm font-normal text-slate-500">· {t("ভাউচার", "vouchers")} {bnNum(withVoucher, lang)}</span></p></Card>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-bold mb-3">{editId ? t("ব্যয় সম্পাদনা করুন", "Edit expense") : t("নতুন ব্যয় যোগ করুন", "Add a new expense")}</h2>
          <form onSubmit={saveExpense} className="space-y-3">
            <input className={inputCls} placeholder={t("খরচের বিবরণ * (যেমন: পোস্টার বানানো)", "What was spent on * (e.g. making posters)")} value={title} onChange={(e) => setTitle(e.target.value)} required />
            <div className="grid grid-cols-2 gap-3">
              <select className={inputCls} value={category} onChange={(e) => onCategoryChange(e.target.value)} aria-label={t("ধরন", "Category")}>
                {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{lang === "bn" ? c.bn : c.en}</option>)}
              </select>
              <input className={inputCls} type="number" min="1" placeholder={t("টাকা *", "Amount *")} value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            {category === "teacher_payment" && (
              <div>
                <label className="text-sm font-medium">{t("কোন শিক্ষককে পেমেন্ট *", "Which teacher is being paid *")}</label>
                <select className={inputCls + " mt-1"} value={teacherId} onChange={(e) => onTeacherChange(e.target.value)} required aria-label={t("শিক্ষকের নাম", "Teacher name")}>
                  <option value="">{t("শিক্ষক বেছে নিন...", "Choose a teacher...")}</option>
                  {activeTeachers.map((tch) => <option key={tch.id} value={tch.id}>{tch.full_name}{tch.subject ? ` · ${tch.subject}` : ""}</option>)}
                </select>
                <p className="text-xs text-slate-500 mt-1">{t("বর্তমানে সক্রিয় শিক্ষকদের তালিকা থেকে বেছে নিন — কাকে টাকাটা দেওয়া হলো সেটা সংরক্ষিত থাকবে।", "Choose from the currently active teachers — who received the payment stays on the record.")}</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)} aria-label={t("মাধ্যম", "Method")}>
                {Object.entries(METHOD_LABELS).map(([v, l]) => <option key={v} value={v}>{lang === "bn" ? l.bn : l.en}</option>)}
              </select>
            </div>
            <input className={inputCls} placeholder={t("কাকে দেওয়া হলো (যেমন: প্রিন্টিং প্রেস)", "Paid to (e.g. printing press)")} value={paidTo} onChange={(e) => setPaidTo(e.target.value)} />
            <div className="grid grid-cols-2 gap-3">
              <input className={inputCls} placeholder={t("ভাউচার নম্বর (যেমন: VCH-001)", "Voucher no. (e.g. VCH-001)")} value={receiptNo} onChange={(e) => setReceiptNo(e.target.value)} />
              <input className={inputCls} placeholder={t("মন্তব্য", "Note")} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium">{t("ভাউচারের ছবি (প্রমাণ)", "Voucher photo (proof)")}</label>
              <input
                className={inputCls + " mt-1"} type="file" accept="image/*" capture="environment"
                onChange={(e) => onVoucherFile(e.target.files?.[0])}
              />
              <p className="text-xs text-slate-500 mt-1">{t("ফোন দিয়ে ভাউচারের ছবি তুলুন, বা গ্যালারি থেকে বেছে নিন।", "Take a photo of the voucher with your phone, or pick one from the gallery.")}</p>
              {voucherBusy && <p className="text-xs text-slate-500 mt-1">{t("ছবি আপলোড হচ্ছে...", "Uploading photo...")}</p>}
              {voucherError && <p className="text-xs text-red-600 mt-1">{voucherError}</p>}
              {voucherUrl && (
                <div className="mt-2">
                  <a href={voucherUrl} target="_blank" rel="noreferrer">
                    <img src={voucherUrl} alt={t("ভাউচার", "Voucher")} className="h-28 w-auto rounded-lg border object-contain" />
                  </a>
                  <button type="button" className="text-red-600 text-sm mt-1 block" onClick={() => setVoucherUrl("")}>{t("ছবি মুছুন", "Remove photo")}</button>
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <button className={btnPrimary} disabled={saving}>{saving ? t("সংরক্ষণ হচ্ছে...", "Saving...") : editId ? t("আপডেট করুন", "Update") : t("যোগ করুন", "Add expense")}</button>
              {editId && <button type="button" className={btnGhost} onClick={resetForm}>{t("বাতিল", "Cancel")}</button>}
            </div>
          </form>
        </Card>

        <Card>
          <h2 className="font-bold mb-3">{t("কোন ধরনে কত গেল", "Spending by category")}</h2>
          {byCategory.length ? byCategory.map(([c, v]) => (
            <div key={c} className="flex items-center gap-3 py-1.5 text-sm">
              <span className="w-32 shrink-0">{expenseCategoryLabel(c, lang)}</span>
              <div className="flex-1 bg-slate-100 rounded-full h-3 overflow-hidden"><div className="bg-red-400 h-full rounded-full" style={{ width: Math.max(4, (v / maxCat) * 100) + "%" }} /></div>
              <b className="w-28 text-right">{bdt(v, lang)}</b>
            </div>
          )) : <Empty text={t("এখনো কোনো ব্যয় নেই।", "No expenses yet.")} />}
          <p className="text-xs text-slate-500 mt-2">{t("উপরের ফিল্টার (মাস / ধরন / খোঁজা) অনুযায়ী হিসাব দেখায়।", "Counts follow the filters above (month / category / search).")}</p>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <h2 className="font-bold">{t("ব্যয়ের তালিকা", "Expense list")}</h2>
          <span className="text-sm text-slate-500">· {bdt(totalFiltered, lang)}</span>
          <div className="flex flex-wrap gap-2 ml-auto">
            <input className={inputCls + " !w-auto"} type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("মাস", "Month")} />
            <button type="button" className={btnGhost} onClick={() => setMonth("")}>{t("সব মাস", "All months")}</button>
            <select className={inputCls + " !w-auto"} value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label={t("ধরন", "Category")}>
              <option value="all">{t("সব ধরন", "All categories")}</option>
              {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{lang === "bn" ? c.bn : c.en}</option>)}
            </select>
            <input className={inputCls + " !w-auto"} placeholder={t("খুঁজুন...", "Search...")} value={query} onChange={(e) => setQuery(e.target.value)} />
            <button type="button" className={btnGhost} onClick={exportCSV}>{t("CSV ডাউনলোড", "Download CSV")}</button>
          </div>
        </div>
        {!loaded ? (
          <p className="text-sm text-slate-500">{t("লোড হচ্ছে...", "Loading...")}</p>
        ) : filtered.length ? filtered.map((ex) => (
          <div key={ex.id} className="py-3 border-b last:border-0">
            <div className="flex justify-between items-start gap-2">
              <div>
                <p className="font-medium">{ex.title} <Badge>{expenseCategoryLabel(ex.category, lang)}</Badge></p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {ex.date} · {lang === "bn" ? METHOD_LABELS[ex.method]?.bn ?? ex.method : METHOD_LABELS[ex.method]?.en ?? ex.method}
                  {ex.teacher_id && teacherName(ex.teacher_id) ? ` · ${t("শিক্ষক", "Teacher")}: ${teacherName(ex.teacher_id)}` : ""}
                  {ex.paid_to && ex.paid_to !== teacherName(ex.teacher_id) ? ` · ${t("প্রাপক", "Paid to")}: ${ex.paid_to}` : ""}
                  {ex.receipt_no ? ` · ${t("ভাউচার নং", "Voucher no.")}: ${ex.receipt_no}` : ""}
                  {ex.note ? ` · ${ex.note}` : ""}
                </p>
              </div>
              <b className="text-red-600 whitespace-nowrap">{bdt(ex.amount, lang)}</b>
            </div>
            {ex.voucher_url && (
              <a href={ex.voucher_url} target="_blank" rel="noreferrer" className="inline-block mt-2">
                <img src={ex.voucher_url} alt={t("ভাউচার", "Voucher")} className="h-20 w-auto rounded-lg border object-cover" />
              </a>
            )}
            <div className="flex gap-3 mt-1.5 text-xs">
              <button type="button" className="text-royal" onClick={() => startEdit(ex)}>{t("সম্পাদনা", "Edit")}</button>
              {deleteId === ex.id ? (
                <span className="flex gap-2 items-center">
                  <button type="button" className="text-red-600 font-medium" onClick={() => removeExpense(ex.id)}>{t("নিশ্চিত — মুছে ফেলুন", "Confirm — delete")}</button>
                  <button type="button" className="text-slate-500" onClick={() => setDeleteId(null)}>{t("বাতিল", "Cancel")}</button>
                </span>
              ) : (
                <button type="button" className="text-red-600" onClick={() => setDeleteId(ex.id)}>{t("মুছুন", "Delete")}</button>
              )}
              {ex.voucher_url && <a href={ex.voucher_url} target="_blank" rel="noreferrer" className="text-slate-500">{t("ভাউচার বড় করে দেখুন", "View voucher full size")}</a>}
            </div>
          </div>
        )) : <Empty text={t("এই ফিল্টারে কোনো ব্যয় নেই।", "No expenses match these filters.")} />}
      </Card>
    </div>
  );
}
