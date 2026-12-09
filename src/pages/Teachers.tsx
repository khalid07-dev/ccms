import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, loadFromSupabase, mutate, uid, type DB } from "../lib/store";
import { Card, Empty, inputCls, btnPrimary, btnGhost } from "../components/ui";
import { isAdminRole } from "../components/Layout";

export default function Teachers() {
  const { session, roles, loading } = useAuth();
  const { t } = useLang();
  const [db, setDb] = useState<DB>(getDB());
  const [name, setName] = useState(""); const [subject, setSubject] = useState(""); const [phone, setPhone] = useState(""); const [bio, setBio] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  useEffect(() => { loadFromSupabase().then((d) => d && setDb({ ...d })); }, []);
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  const staff = isAdminRole(roles);
  function submit(e: FormEvent) {
    e.preventDefault();
    mutate((d) => {
      if (editId) { const x = d.teachers.find((y) => y.id === editId); if (x) { x.full_name = name; x.subject = subject; x.phone = phone; x.bio = bio; } }
      else d.teachers.push({ id: uid(), full_name: name, subject, phone, bio });
    });
    setDb({ ...getDB() }); setName(""); setSubject(""); setPhone(""); setBio(""); setEditId(null);
  }
  function remove(id: string) { if (!confirm(t("এই শিক্ষককে মুছবেন?", "Delete this teacher?"))) return; mutate((d) => { d.teachers = d.teachers.filter((x) => x.id !== id); }); setDb({ ...getDB() }); }
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-navy">{t("শিক্ষক", "Teachers")}</h1>
      <div className="grid md:grid-cols-2 gap-4">
        <Card>{db.teachers.length ? db.teachers.map((x) => (
          <div key={x.id} className="flex flex-wrap justify-between gap-2 py-3 border-b last:border-0">
            <div><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-full bg-royal/10 text-royal grid place-items-center font-bold">{x.full_name[0]}</div><div><b>{x.full_name}</b><p className="text-sm text-slate-500">{x.subject} · {x.phone || ""}</p><p className="text-xs text-slate-400">{x.bio || ""}</p></div></div></div>
            {staff && <div className="flex gap-2"><button className={btnGhost} onClick={() => { setEditId(x.id); setName(x.full_name); setSubject(x.subject); setPhone(x.phone || ""); setBio(x.bio || ""); }}>{t("সম্পাদনা", "Edit")}</button><button className={btnGhost} onClick={() => remove(x.id)}>{t("মুছুন", "Delete")}</button></div>}
          </div>
        )) : <Empty text={t("কোনো শিক্ষক নেই।", "No teachers.")} />}</Card>
        {staff && (
          <Card><h2 className="font-bold mb-3">{editId ? t("শিক্ষক সম্পাদনা", "Edit teacher") : t("নতুন শিক্ষক যোগ করুন", "Add teacher")}</h2>
            <form onSubmit={submit} className="space-y-3">
              <input className={inputCls} placeholder={t("নাম *", "Name *")} value={name} onChange={(e) => setName(e.target.value)} required />
              <input className={inputCls} placeholder={t("বিষয়", "Subject")} value={subject} onChange={(e) => setSubject(e.target.value)} />
              <input className={inputCls} placeholder={t("ফোন", "Phone")} value={phone} onChange={(e) => setPhone(e.target.value)} />
              <input className={inputCls} placeholder={t("পরিচিতি", "Bio")} value={bio} onChange={(e) => setBio(e.target.value)} />
              <button className={btnPrimary}>{editId ? t("সংরক্ষণ", "Save") : t("যোগ করুন", "Add")}</button>
            </form></Card>
        )}
      </div>
    </div>
  );
}
