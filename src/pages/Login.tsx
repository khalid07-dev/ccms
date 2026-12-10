import { useState, type FormEvent } from "react";
import { Navigate, Link } from "react-router-dom";

import { supabase, isConfigured } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";

export default function Login() {
  const { session, student, studentLogin } = useAuth();
  // Two login kinds, two tabs:
  //   - অ্যাডমিন লগইন: staff (email + password, Supabase Auth as before).
  //   - স্টুডেন্ট লগইন: admitted students only — roll number + password.
  //     Students can NOT sign up here: they get their roll + temp password
  //     only after their admission is approved by an admin.
  // Public signup is REMOVED (production hardening): anyone could
  // self-register a staff login before. Staff accounts are created ONLY
  // by the super_admin — in the Supabase Dashboard (Authentication ->
  // Add user) with sign-ups disabled there, then given a role on the
  // Admins page. There is no self-registration path left in the app.
  const [tab, setTab] = useState<"admin" | "student">("admin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roll, setRoll] = useState("");
  const [studentPw, setStudentPw] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (session || student) return <Navigate to="/dashboard" replace />;

  async function submitAdmin(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setMsg(null);
    if (password.length < 8) return setMsg({ ok: false, text: "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।" });
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setMsg({ ok: false, text: "ইমেইল বা পাসওয়ার্ড ভুল। (" + error.message + ")" });
    setBusy(false);
  }

  async function submitStudent(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!roll.trim() || !studentPw) return setMsg({ ok: false, text: "রোল নম্বর ও পাসওয়ার্ড দিন।" });
    setBusy(true);
    const r = await studentLogin(roll, studentPw);
    if (!r.ok) setMsg({ ok: false, text: r.error || "রোল নম্বর বা পাসওয়ার্ড ভুল হয়েছে।" });
    // On success the AuthContext sets the student session and this page
    // redirects to /dashboard automatically.
    setBusy(false);
  }

  const input = "w-full border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-royal";
  return (
    <div className="min-h-screen bg-mist grid place-items-center px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm p-8">
        <Link to="/" className="flex items-center gap-2 font-bold text-navy text-lg mb-6"><img src="/images/logo.webp" alt="Contest Coaching" className="h-10 w-auto" /> কনটেস্ট কোচিং</Link>
        {!isConfigured ? (
          <p className="text-sm text-red-600">Supabase এখনো সেটআপ হয়নি। .env ফাইলে VITE_SUPABASE_URL ও VITE_SUPABASE_ANON_KEY দিন।</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-xl p-1 mb-5">
              <button type="button" onClick={() => { setTab("admin"); setMsg(null); }} className={`py-2 rounded-lg text-sm font-semibold ${tab === "admin" ? "bg-navy text-white" : "text-slate-600"}`}>অ্যাডমিন লগইন</button>
              <button type="button" onClick={() => { setTab("student"); setMsg(null); }} className={`py-2 rounded-lg text-sm font-semibold ${tab === "student" ? "bg-navy text-white" : "text-slate-600"}`}>স্টুডেন্ট লগইন</button>
            </div>
            {tab === "admin" ? (
              <form onSubmit={submitAdmin} className="space-y-4">
                <h1 className="text-2xl font-bold text-navy">অ্যাডমিন লগইন</h1>
                <p className="text-sm text-slate-500">শিক্ষক ও অফিসের স্টাফদের জন্য — ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।</p>
                <input className={input} type="email" placeholder="ইমেইল" value={email} onChange={(e) => setEmail(e.target.value)} required />
                <input className={input} type="password" placeholder="পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)" value={password} onChange={(e) => setPassword(e.target.value)} required />
                {msg && <p className={"text-sm " + (msg.ok ? "text-emerald" : "text-red-600")}>{msg.text}</p>}
                <button disabled={busy} className="w-full bg-navy text-white py-2.5 rounded-lg font-semibold disabled:opacity-60">{busy ? "অপেক্ষা করুন..." : "লগইন করুন"}</button>
                <p className="text-xs text-slate-500">অ্যাকাউন্ট নেই? স্টাফ অ্যাকাউন্ট শুধু সুপার অ্যাডমিনই খুলে দিতে পারেন — অফিসে যোগাযোগ করুন।</p>
              </form>
            ) : (
              <form onSubmit={submitStudent} className="space-y-4">
                <h1 className="text-2xl font-bold text-navy">স্টুডেন্ট লগইন</h1>
                <p className="text-sm text-slate-500">ভর্তি কনফার্ম হওয়ার পর দেওয়া <b>রোল নম্বর</b> ও <b>পাসওয়ার্ড</b> দিয়ে লগইন করুন। এখনো ভর্তি হননি? <Link to="/admission" className="text-royal font-medium">ভর্তি ফরম পূরণ করুন</Link>।</p>
                <input className={input} placeholder="রোল নম্বর (যেমন: REG-2026-001)" value={roll} onChange={(e) => setRoll(e.target.value)} required autoCapitalize="characters" />
                <input className={input} type="password" placeholder="পাসওয়ার্ড" value={studentPw} onChange={(e) => setStudentPw(e.target.value)} required />
                {msg && <p className={"text-sm " + (msg.ok ? "text-emerald" : "text-red-600")}>{msg.text}</p>}
                <button disabled={busy} className="w-full bg-navy text-white py-2.5 rounded-lg font-semibold disabled:opacity-60">{busy ? "অপেক্ষা করুন..." : "লগইন করুন"}</button>
                <p className="text-xs text-slate-500">পাসওয়ার্ড ভুলে গেলে বা এখনো পাসওয়ার্ড না পেলে কোচিং অফিসে যোগাযোগ করুন।</p>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
