import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, uid, displayStudentId, type DB } from "../lib/store";
import { bdt, bnNum, type FeeReminder } from "../lib/demo";
import { Card, Badge, Empty, btnGhost } from "../components/ui";
import {
  dueList, fetchFeeReminders, logFeeReminder, reminderMessage,
  whatsappLink, smsLink, type DueEntry,
} from "../lib/finance";

// A student counts as "due for a reminder" when money is still owed and
// they were never reminded, or the last reminder was at least this many
// days ago — so the same guardian is not messaged every day.
const REMIND_AFTER_DAYS = 7;

export default function Reminders() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [reminders, setReminders] = useState<FeeReminder[]>([]);
  const [filter, setFilter] = useState<"all" | "due" | "sent">("due");
  const [sending, setSending] = useState<string | null>(null);
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  useEffect(() => { fetchFeeReminders().then(setReminders); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = roles.some((r) => ["super_admin", "admin", "accountant"].includes(r));
  if (!staff) return <Navigate to="/dashboard" replace />;

  const byStudent = useMemo(() => {
    const m = new Map<string, FeeReminder[]>();
    reminders.forEach((r) => {
      const list = m.get(r.student_id) || [];
      list.push(r);
      m.set(r.student_id, list);
    });
    return m;
  }, [reminders]);

  const rows = useMemo(() => {
    const now = Date.now();
    return dueList(db).map((d: DueEntry) => {
      const list = (byStudent.get(d.student.id) || []).slice().sort((a, b) => b.sent_at.localeCompare(a.sent_at));
      const last = list[0];
      const daysSince = last ? Math.floor((now - new Date(last.sent_at).getTime()) / (24 * 60 * 60 * 1000)) : null;
      const needs = !last || (daysSince !== null && daysSince >= REMIND_AFTER_DAYS);
      return { ...d, last, count: list.length, daysSince, needs };
    });
  }, [db, byStudent]);

  const totalDue = rows.reduce((a, r) => a + r.remaining, 0);
  const needsCount = rows.filter((r) => r.needs).length;
  const sentThisMonth = reminders.filter((r) => (r.sent_at || "").slice(0, 7) === new Date().toISOString().slice(0, 7)).length;
  const shown = rows.filter((r) => filter === "all" || (filter === "due" ? r.needs : !r.needs));

  async function send(r: (typeof rows)[number], channel: "whatsapp" | "sms") {
    const guardianMobile = r.student.guardian_mobile || "";
    const courseName = r.course ? (lang === "bn" ? r.course.title_bn : r.course.title_en) : "";
    const msg = reminderMessage(r.student.full_name, courseName, r.remaining);
    const link = channel === "whatsapp" ? whatsappLink(guardianMobile, msg) : smsLink(guardianMobile, msg);
    if (!link) return;
    setSending(r.student.id + channel);
    window.open(link, "_blank");
    // The message is now open in WhatsApp/SMS, ready to send with one tap.
    // Record it so staff can see who was reminded and when.
    const id = await logFeeReminder(r.student.id, channel, msg, r.remaining);
    const row: FeeReminder = {
      id: id || uid(), student_id: r.student.id, channel, message: msg,
      due_amount: r.remaining, sent_at: new Date().toISOString(),
    };
    setReminders((prev) => [row, ...prev]);
    setSending(null);
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("বকেয়া রিমাইন্ডার", "Due Reminders")}</h1>
      <p className="text-sm text-slate-500">{t("যাদের ফি বাকি আছে, তাদের অভিভাবকের কাছে রিমাইন্ডার মেসেজ পাঠান। বোতামে ক্লিক করলে WhatsApp / SMS-এ মেসেজ তৈরি হয়ে যাবে — এক ট্যাপে পাঠাতে পারবেন। প্রতিটি রিমাইন্ডার এখানে রেকর্ড থাকে, যাতে একই অভিভাবককে বারবার মেসেজ না যায়।", "Send reminder messages to the guardians of students with due fees. Tapping a button opens WhatsApp / SMS with the message ready — send it with one tap. Every reminder is recorded here, so the same guardian is not messaged again and again.")}</p>
      <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{t("নোট: WhatsApp/SMS নিজে থেকে পাঠানো যায় না — মেসেজ পাঠাতে একটি ট্যাপ লাগে। সম্পূর্ণ স্বয়ংক্রিয় পাঠাতে WhatsApp Business API সংযোগ দরকার।", "Note: WhatsApp/SMS cannot send by itself — sending takes one tap. Fully automatic sending needs a WhatsApp Business API connection.")}</p>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card><p className="text-sm text-slate-500">{t("মোট বকেয়া", "Total due")}</p><p className="text-2xl font-bold text-red-600">{bdt(totalDue, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("বকেয়া শিক্ষার্থী", "Students with due")}</p><p className="text-2xl font-bold">{bnNum(rows.length, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("আজ রিমাইন্ডার বাকি", "Reminders due now")}</p><p className="text-2xl font-bold text-amber-600">{bnNum(needsCount, lang)}</p></Card>
        <Card><p className="text-sm text-slate-500">{t("এই মাসে পাঠানো", "Sent this month")}</p><p className="text-2xl font-bold">{bnNum(sentThisMonth, lang)}</p></Card>
      </div>

      <div className="flex gap-2 flex-wrap">
        {(["due", "all", "sent"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 rounded-full text-sm ${filter === f ? "bg-navy text-white" : "bg-white border"}`}>
            {f === "due" ? `${t("রিমাইন্ডার বাকি", "Reminder due")} (${bnNum(needsCount, lang)})` : f === "all" ? `${t("সব বকেয়া", "All due")} (${bnNum(rows.length, lang)})` : `${t("পাঠানো হয়েছে", "Already sent")} (${bnNum(rows.length - needsCount, lang)})`}
          </button>
        ))}
      </div>

      <Card>
        {shown.length ? shown.map((r) => {
          const courseName = r.course ? (lang === "bn" ? r.course.title_bn : r.course.title_en) : "";
          const msg = reminderMessage(r.student.full_name, courseName, r.remaining);
          const hasGuardian = !!(r.student.guardian_mobile || "").trim();
          return (
            <div key={r.student.id} className="py-3 border-b last:border-0 space-y-2">
              <div className="flex flex-wrap justify-between gap-2 items-start">
                <div>
                  <p className="font-semibold">{r.student.full_name} <span className="text-slate-400 font-normal">· {displayStudentId(r.student)}</span></p>
                  <p className="text-sm text-slate-500">{courseName}{r.batch ? ` · ${r.batch.name}` : ""} · {t("মোট ফি", "Total fee")} {bdt(r.totalFee, lang)} · {t("পরিশোধ", "Paid")} {bdt(r.paid, lang)}</p>
                  <p className="text-sm">{t("বাকি:", "Due:")} <b className="text-red-600">{bdt(r.remaining, lang)}</b> <Badge tone={r.needs ? "amber" : "green"}>{r.needs ? t("রিমাইন্ডার বাকি", "Reminder due") : t("পাঠানো হয়েছে", "Sent")}</Badge></p>
                </div>
                <div className="text-sm text-right">
                  <p className="font-medium">{t("অভিভাবক:", "Guardian:")} {r.student.guardian_name || "—"}{r.student.guardian_relation ? ` (${r.student.guardian_relation})` : ""}</p>
                  <p className="text-slate-500">{r.student.guardian_mobile || t("অভিভাবকের নম্বর নেই", "No guardian number")}</p>
                  <p className="text-slate-500 text-xs mt-1">
                    {r.last
                      ? `${t("শেষ রিমাইন্ডার:", "Last reminder:")} ${(r.last.sent_at || "").slice(0, 10)} (${r.last.channel === "whatsapp" ? "WhatsApp" : "SMS"}) · ${bnNum(r.count, lang)} ${t("বার", "times")}`
                      : t("এখনো রিমাইন্ডার পাঠানো হয়নি।", "No reminder sent yet.")}
                  </p>
                </div>
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer text-royal">{t("মেসেজটি দেখুন", "See the message")}</summary>
                <p className="mt-1 bg-slate-50 border rounded-lg px-3 py-2 text-slate-600">{msg}</p>
              </details>
              <div className="flex gap-2 flex-wrap">
                <button
                  disabled={!hasGuardian || sending === r.student.id + "whatsapp"}
                  onClick={() => send(r, "whatsapp")}
                  className="bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-40"
                >{sending === r.student.id + "whatsapp" ? t("খুলছে…", "Opening…") : "WhatsApp " + t("এ পাঠান", "Send")}</button>
                <button
                  disabled={!hasGuardian || sending === r.student.id + "sms"}
                  onClick={() => send(r, "sms")}
                  className="border px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-40"
                >{sending === r.student.id + "sms" ? t("খুলছে…", "Opening…") : "SMS " + t("এ পাঠান", "Send")}</button>
                {!hasGuardian && <span className="text-xs text-amber-700 self-center">{t("অভিভাবকের মোবাইল নম্বর নেই — ভর্তি ফরমে যোগ করুন।", "No guardian mobile number — add it in the admission form.")}</span>}
              </div>
            </div>
          );
        }) : <Empty text={filter === "due" ? t("এখন কারো রিমাইন্ডার বাকি নেই।", "Nobody is due a reminder right now.") : t("কারো বাকি নেই।", "Nobody owes anything.")} />}
      </Card>
      <p className="text-xs text-slate-500">{t("নিয়ম: বকেয়া থাকলে প্রথম রিমাইন্ডার সঙ্গে সঙ্গে, পরের রিমাইন্ডার ৭ দিন পর।", "Rule: the first reminder goes right away when there is a due; the next one goes 7 days later.")}</p>
    </div>
  );
}
