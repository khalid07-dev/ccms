import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, uid, type DB } from "../lib/store";
import { bdt, bnNum } from "../lib/demo";
import { Card, Badge, Empty, inputCls, btnPrimary, btnGhost } from "../components/ui";
import { isAdminRole } from "../components/Layout";

export default function Courses() {
  const { session, roles, loading } = useAuth();
  const { t, lang } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [tab, setTab] = useState<"courses" | "batches">("courses");
  const [title, setTitle] = useState(""); const [cat, setCat] = useState("SSC"); const [fee, setFee] = useState("6000");
  const [bName, setBName] = useState(""); const [bCode, setBCode] = useState(""); const [bCourse, setBCourse] = useState("");
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = isAdminRole(roles);
  function addCourse(e: FormEvent) { e.preventDefault(); mutate((d) => { d.courses.push({ id: uid(), slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Date.now(), title_bn: title, title_en: title, category: cat, fee: Number(fee) || 0, discounted_fee: Number(fee) || 0, total_classes: 0, total_exams: 0, mode: "both", is_published: true }); }); setDb({ ...getDB() }); setTitle(""); }
  function addBatch(e: FormEvent) { e.preventDefault(); if (!bCourse) return; mutate((d) => { d.batches.push({ id: uid(), course_id: bCourse, code: bCode || "B-" + Date.now(), name: bName, status: "upcoming", capacity: 40 }); }); setDb({ ...getDB() }); setBName(""); setBCode(""); }
  function delCourse(id: string) { mutate((d) => { d.courses = d.courses.filter((c) => c.id !== id); }); setDb({ ...getDB() }); }
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("কোর্স ও ব্যাচ", "Courses & Batches")}</h1>
      <div className="flex gap-2"><button onClick={() => setTab("courses")} className={`px-4 py-2 rounded-full text-sm ${tab === "courses" ? "bg-navy text-white" : "bg-white border"}`}>{t("কোর্স", "Courses")}</button><button onClick={() => setTab("batches")} className={`px-4 py-2 rounded-full text-sm ${tab === "batches" ? "bg-navy text-white" : "bg-white border"}`}>{t("ব্যাচ", "Batches")}</button></div>
      {tab === "courses" ? (
        <div className="grid md:grid-cols-2 gap-4">
          <Card>{db.courses.map((c) => (
            <div key={c.id} className="flex justify-between gap-2 py-3 border-b last:border-0"><div><b>{lang === "bn" ? c.title_bn : c.title_en}</b>{c.sample && <span className="ml-2 text-xs bg-amber-100 text-amber-800 font-semibold px-2 py-0.5 rounded">{t("নমুনা কোর্স", "SAMPLE")}</span>}<p className="text-sm text-slate-500">{c.category} · {bnNum(c.total_classes, lang)} {t("ক্লাস", "classes")} · {bdt(c.discounted_fee ?? c.fee, lang)}</p></div>{staff && <button className={btnGhost} onClick={() => delCourse(c.id)}>{t("মুছুন", "Delete")}</button>}</div>
          ))}</Card>
          {staff && <Card><h2 className="font-bold mb-3">{t("নতুন কোর্স", "New course")}</h2><form onSubmit={addCourse} className="space-y-3"><input className={inputCls} placeholder={t("কোর্সের নাম *", "Course name *")} value={title} onChange={(e) => setTitle(e.target.value)} required /><select className={inputCls} value={cat} onChange={(e) => setCat(e.target.value)}>{["SSC", "HSC", "Admission", "Medical Admission"].map((c) => <option key={c}>{c}</option>)}</select><input className={inputCls} type="number" placeholder={t("ফি (টাকা)", "Fee (BDT)")} value={fee} onChange={(e) => setFee(e.target.value)} /><button className={btnPrimary}>{t("যোগ করুন", "Add")}</button></form></Card>}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          <Card>{db.batches.map((b) => { const c = db.courses.find((x) => x.id === b.course_id); const n = db.students.filter((s) => s.batch_id === b.id).length; return (
            <div key={b.id} className="flex justify-between gap-2 py-3 border-b last:border-0"><div><b>{b.name}</b> <span className="text-slate-400">· {b.code}</span><p className="text-sm text-slate-500">{c ? (lang === "bn" ? c.title_bn : c.title_en) : ""} · {bnNum(n, lang)}/{bnNum(b.capacity, lang)} {t("শিক্ষার্থী", "students")}</p></div><Badge tone={b.status === "running" ? "green" : "amber"}>{b.status}</Badge></div>); })}</Card>
          {staff && <Card><h2 className="font-bold mb-3">{t("নতুন ব্যাচ", "New batch")}</h2><form onSubmit={addBatch} className="space-y-3"><select className={inputCls} value={bCourse} onChange={(e) => setBCourse(e.target.value)}><option value="">{t("কোর্স বেছে নিন", "Choose a course")}</option>{db.courses.map((c) => <option key={c.id} value={c.id}>{lang === "bn" ? c.title_bn : c.title_en}</option>)}</select><input className={inputCls} placeholder={t("ব্যাচের নাম *", "Batch name *")} value={bName} onChange={(e) => setBName(e.target.value)} required /><input className={inputCls} placeholder={t("কোড (যেমন SSC-26-B)", "Code")} value={bCode} onChange={(e) => setBCode(e.target.value)} /><button className={btnPrimary}>{t("যোগ করুন", "Add")}</button></form></Card>}
        </div>
      )}
      {db.batches.length === 0 && <Empty text={t("কোনো ব্যাচ নেই।", "No batches.")} />}
    </div>
  );
}
