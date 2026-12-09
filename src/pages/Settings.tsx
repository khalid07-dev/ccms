import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../contexts/LangContext";
import { getDB, mutate, resetDemo } from "../lib/store";
import { supabase, isConfigured } from "../lib/supabase";
import { Card, inputCls, btnPrimary, btnGhost } from "../components/ui";
import { isAdminRole } from "../components/Layout";

export default function Settings() {
  const { session, roles, loading } = useAuth();
  const { t } = useLang();
  const [db, setDb] = useState(getDB());
  const [msg, setMsg] = useState("");
  if (loading) return <div className="grid place-items-center py-20 text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (!isAdminRole(roles)) return <Navigate to="/dashboard" replace />;
  const s = db.settings;
  const set = (k: keyof typeof s, v: string) => setDb((p) => ({ ...p, settings: { ...p.settings, [k]: v } }));
  async function save() {
    mutate((d) => { d.settings = db.settings; });
    if (isConfigured && supabase) {
      await supabase.from("website_settings").upsert({ key: "hero", value: { bn: s.hero_bn, en: s.hero_en } });
      await supabase.from("website_settings").upsert({ key: "contact", value: { phone: s.phone, email: s.email, address: s.address } });
    }
    setMsg(t("সংরক্ষণ হয়েছে।", "Saved."));
  }
  return (
    <div className="space-y-5 max-w-2xl">
      <h1 className="text-2xl font-bold text-navy">{t("ওয়েবসাইট সেটিংস (CMS)", "Website settings (CMS)")}</h1>
      <Card><div className="space-y-3">
        <label className="text-sm font-medium">{t("হোমপেজের শিরোনাম (বাংলা)", "Homepage headline (Bengali)")}</label>
        <input className={inputCls} value={s.hero_bn} onChange={(e) => set("hero_bn", e.target.value)} />
        <label className="text-sm font-medium">{t("হোমপেজের শিরোনাম (English)", "Homepage headline (English)")}</label>
        <input className={inputCls} value={s.hero_en} onChange={(e) => set("hero_en", e.target.value)} />
        <label className="text-sm font-medium">{t("ফোন", "Phone")}</label>
        <input className={inputCls} value={s.phone} onChange={(e) => set("phone", e.target.value)} />
        <label className="text-sm font-medium">{t("ইমেইল", "Email")}</label>
        <input className={inputCls} value={s.email} onChange={(e) => set("email", e.target.value)} />
        <label className="text-sm font-medium">{t("ঠিকানা", "Address")}</label>
        <input className={inputCls} value={s.address} onChange={(e) => set("address", e.target.value)} />
        {msg && <p className="text-sm text-emerald">{msg}</p>}
        <button onClick={save} className={btnPrimary}>{t("সংরক্ষণ করুন", "Save")}</button>
      </div></Card>
      <Card><h2 className="font-bold mb-2">{t("ডেমো ডেটা", "Demo data")}</h2>
        <p className="text-sm text-slate-500 mb-3">{t("Supabase সেটআপ না থাকলে এই ডেমো ডেটা দেখা যায়। রিসেট করলে নমুনা ডেটা আবার ফিরে আসবে।", "Demo data is shown until Supabase is set up. Reset restores the sample data.")}</p>
        <button className={btnGhost} onClick={() => { resetDemo(); window.location.reload(); }}>{t("ডেমো ডেটা রিসেট করুন", "Reset demo data")}</button>
      </Card>
      <p className="text-xs text-slate-500">{t("কোচিংয়ের আসল নাম, ফোন ও ঠিকানা এখানে বসান — কোডে কোনো আসল তথ্য লেখা নেই।", "Put your real coaching name, phone and address here — no real details are hardcoded.")}</p>
    </div>
  );
}
