import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, type DB } from "../lib/store";
import { Card, Empty, inputCls, Badge } from "../components/ui";
import { isAdminRole } from "../components/Layout";

type Entity = "students" | "teachers" | "courses" | "batches" | "payments" | "notices";
const ENTITIES: { id: Entity; bn: string; en: string }[] = [
  { id: "students", bn: "শিক্ষার্থী", en: "Students" },
  { id: "teachers", bn: "শিক্ষক", en: "Teachers" },
  { id: "courses", bn: "কোর্স", en: "Courses" },
  { id: "batches", bn: "ব্যাচ", en: "Batches" },
  { id: "payments", bn: "পেমেন্ট", en: "Payments" },
  { id: "notices", bn: "নোটিশ", en: "Notices" },
];

const hay = (...parts: (string | number | undefined)[]) =>
  parts.filter(Boolean).join(" ").toLowerCase();
const matches = (text: string, q: string) => q.trim() !== "" && text.includes(q.trim().toLowerCase());

export default function Search() {
  const { session, roles, loading } = useAuth();
  const { t } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [q, setQ] = useState("");
  const [enabled, setEnabled] = useState<Record<Entity, boolean>>({
    students: true, teachers: true, courses: true, batches: true, payments: true, notices: true,
  });
  const [batchId, setBatchId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [searched, setSearched] = useState(false);

  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);

  const results = useMemo(() => {
    if (!searched || q.trim() === "") return null;
    const inRange = (date: string) => (!from || date >= from) && (!to || date <= to);
    const students = enabled.students ? db.students.filter((s) =>
      matches(hay(s.full_name, s.student_id, s.registration_no, s.mobile, s.email), q)
      && (!batchId || s.batch_id === batchId)
      && (!courseId || db.enrollments.some((e) => e.student_id === s.id && e.course_id === courseId) || db.batches.find((b) => b.id === s.batch_id)?.course_id === courseId)
      && (!status || s.status === status)
    ) : [];
    const teachers = enabled.teachers ? db.teachers.filter((x) =>
      matches(hay(x.full_name, x.subject, x.phone, x.email), q)
      && (!status || (x.employment_status || "active") === status)
    ) : [];
    const courses = enabled.courses ? db.courses.filter((c) =>
      matches(hay(c.title_bn, c.title_en, c.code), q) && (!courseId || c.id === courseId)
    ) : [];
    const batches = enabled.batches ? db.batches.filter((b) =>
      matches(hay(b.name, b.code), q)
      && (!batchId || b.id === batchId)
      && (!courseId || b.course_id === courseId)
      && (!status || b.status === status)
    ) : [];
    const payments = enabled.payments ? db.payments.filter((p) => {
      const st = db.students.find((s) => s.id === p.student_id);
      return matches(hay(p.receipt_no, p.transaction_id, st?.full_name), q)
        && (!batchId || st?.batch_id === batchId)
        && inRange(p.date);
    }) : [];
    const notices = enabled.notices ? db.notices.filter((n) =>
      matches(hay(n.title, n.body), q)
    ) : [];
    return { students, teachers, courses, batches, payments, notices };
  }, [searched, q, enabled, batchId, courseId, status, from, to, db]);

  const total = results ? Object.values(results).reduce((a, v) => a + v.length, 0) : 0;
  const toggle = (id: Entity) => setEnabled((prev) => ({ ...prev, [id]: !prev[id] }));

  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!isAdminRole(roles)) return <Navigate to="/dashboard" replace />;

  const Section = ({ id, title, children, count }: { id: Entity; title: string; children: React.ReactNode; count: number }) => (
    <Card>
      <div className="flex items-center gap-2 mb-2">
        <h2 className="font-bold">{title}</h2>
        <Badge tone="blue">{count}</Badge>
      </div>
      {children}
    </Card>
  );

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("গ্লোবাল সার্চ", "Global search")}</h1>
      <Card>
        <form onSubmit={(e) => { e.preventDefault(); setSearched(true); }} className="space-y-4">
          <input className={inputCls} placeholder={t("শিক্ষার্থী, শিক্ষক, কোর্স, ব্যাচ, রসিদ নম্বর, নোটিশ... খুঁজুন", "Search students, teachers, courses, batches, receipt numbers, notices...")} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex gap-4 flex-wrap text-sm">
            {ENTITIES.map((e) => (
              <label key={e.id} className="flex items-center gap-1.5">
                <input type="checkbox" checked={enabled[e.id]} onChange={() => toggle(e.id)} />
                {t(e.bn, e.en)}
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <label className="text-sm">{t("ব্যাচ", "Batch")}
              <select className={inputCls + " mt-1"} value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                <option value="">{t("সব ব্যাচ", "All batches")}</option>
                {db.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className="text-sm">{t("কোর্স", "Course")}
              <select className={inputCls + " mt-1"} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                <option value="">{t("সব কোর্স", "All courses")}</option>
                {db.courses.map((c) => <option key={c.id} value={c.id}>{c.title_bn}</option>)}
              </select>
            </label>
            <label className="text-sm">{t("অবস্থা", "Status")}
              <select className={inputCls + " mt-1"} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">{t("সব", "All")}</option>
                <option value="active">active</option>
                <option value="archived">archived</option>
                <option value="running">running</option>
                <option value="upcoming">upcoming</option>
                <option value="completed">completed</option>
                <option value="on_leave">on_leave</option>
                <option value="resigned">resigned</option>
              </select>
            </label>
            <label className="text-sm">{t("শুরু (পেমেন্ট)", "From (payments)")}
              <input type="date" className={inputCls + " mt-1"} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="text-sm">{t("শেষ (পেমেন্ট)", "To (payments)")}
              <input type="date" className={inputCls + " mt-1"} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
          <button className="bg-navy text-white px-4 py-2 rounded-lg font-semibold hover:bg-royal transition">{t("খুঁজুন", "Search")}</button>
        </form>
      </Card>

      {results && (
        <>
          <p className="text-sm text-slate-600">{t("মোট ফলাফল:", "Total results:")} <b>{total}</b></p>
          {total === 0 && <Card><Empty text={t("কোনো ফলাফল পাওয়া যায়নি।", "No results found.")} /></Card>}
          <div className="grid md:grid-cols-2 gap-4">
            {results.students.length > 0 && (
              <Section id="students" title={t("শিক্ষার্থী", "Students")} count={results.students.length}>
                {results.students.map((s) => (
                  <div key={s.id} className="py-2 border-b last:border-0 text-sm">
                    <Link to="/students" className="font-medium text-royal hover:underline">{s.full_name}</Link>
                    <span className="text-slate-500"> · {s.student_id}{s.mobile ? ` · ${s.mobile}` : ""}{s.registration_no ? ` · ${s.registration_no}` : ""}</span>
                  </div>
                ))}
              </Section>
            )}
            {results.teachers.length > 0 && (
              <Section id="teachers" title={t("শিক্ষক", "Teachers")} count={results.teachers.length}>
                {results.teachers.map((x) => (
                  <div key={x.id} className="py-2 border-b last:border-0 text-sm">
                    <Link to="/teachers" className="font-medium text-royal hover:underline">{x.full_name}</Link>
                    <span className="text-slate-500"> · {x.subject}{x.phone ? ` · ${x.phone}` : ""}</span>
                  </div>
                ))}
              </Section>
            )}
            {results.courses.length > 0 && (
              <Section id="courses" title={t("কোর্স", "Courses")} count={results.courses.length}>
                {results.courses.map((c) => (
                  <div key={c.id} className="py-2 border-b last:border-0 text-sm">
                    <Link to="/courses" className="font-medium text-royal hover:underline">{c.title_bn}</Link>
                    <span className="text-slate-500"> · {c.title_en}{c.code ? ` · ${c.code}` : ""}</span>
                  </div>
                ))}
              </Section>
            )}
            {results.batches.length > 0 && (
              <Section id="batches" title={t("ব্যাচ", "Batches")} count={results.batches.length}>
                {results.batches.map((b) => (
                  <div key={b.id} className="py-2 border-b last:border-0 text-sm">
                    <Link to="/students" className="font-medium text-royal hover:underline">{b.name}</Link>
                    <span className="text-slate-500"> · {b.code} · {db.courses.find((c) => c.id === b.course_id)?.title_bn || ""}</span>
                  </div>
                ))}
              </Section>
            )}
            {results.payments.length > 0 && (
              <Section id="payments" title={t("পেমেন্ট", "Payments")} count={results.payments.length}>
                {results.payments.map((p) => (
                  <div key={p.id} className="py-2 border-b last:border-0 text-sm">
                    <Link to="/fees" className="font-medium text-royal hover:underline">{p.receipt_no}</Link>
                    <span className="text-slate-500"> · {db.students.find((s) => s.id === p.student_id)?.full_name || ""} · ৳{p.amount} · {p.date}{p.transaction_id ? ` · ${p.transaction_id}` : ""}</span>
                  </div>
                ))}
              </Section>
            )}
            {results.notices.length > 0 && (
              <Section id="notices" title={t("নোটিশ", "Notices")} count={results.notices.length}>
                {results.notices.map((n) => (
                  <div key={n.id} className="py-2 border-b last:border-0 text-sm">
                    <Link to="/notices" className="font-medium text-royal hover:underline">{n.title}</Link>
                    <span className="text-slate-500"> · {n.date}</span>
                  </div>
                ))}
              </Section>
            )}
          </div>
        </>
      )}
    </div>
  );
}
