import { useState, type FormEvent } from "react";
import { Navigate, Link } from "react-router-dom";
import { GraduationCap } from "lucide-react";
import { supabase, isConfigured } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";

export default function Login() {
  const { session } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (session) return <Navigate to="/dashboard" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setMsg(null);
    if (password.length < 8) return setMsg({ ok: false, text: "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।" });
    setBusy(true);
    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg({ ok: false, text: "ইমেইল বা পাসওয়ার্ড ভুল। (" + error.message + ")" });
    } else {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } });
      if (error) setMsg({ ok: false, text: error.message });
      else if (!data.session) setMsg({ ok: true, text: "আপনার ইমেইলে একটি কনফার্মেশন লিংক পাঠানো হয়েছে। লিংকে ক্লিক করে তারপর লগইন করুন।" });
    }
    setBusy(false);
  }

  const input = "w-full border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-royal";
  return (
    <div className="min-h-screen bg-mist grid place-items-center px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm p-8">
        <Link to="/" className="flex items-center gap-2 font-bold text-navy text-lg mb-6"><GraduationCap className="text-emerald" /> দিশারী একাডেমি</Link>
        {!isConfigured ? (
          <p className="text-sm text-red-600">Supabase এখনো সেটআপ হয়নি। .env ফাইলে VITE_SUPABASE_URL ও VITE_SUPABASE_ANON_KEY দিন।</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <h1 className="text-2xl font-bold text-navy">{mode === "login" ? "লগইন" : "নতুন অ্যাকাউন্ট"}</h1>
            {mode === "signup" && <input className={input} placeholder="আপনার নাম" value={name} onChange={(e) => setName(e.target.value)} required />}
            <input className={input} type="email" placeholder="ইমেইল" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input className={input} type="password" placeholder="পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)" value={password} onChange={(e) => setPassword(e.target.value)} required />
            {msg && <p className={"text-sm " + (msg.ok ? "text-emerald" : "text-red-600")}>{msg.text}</p>}
            <button disabled={busy} className="w-full bg-navy text-white py-2.5 rounded-lg font-semibold disabled:opacity-60">{busy ? "অপেক্ষা করুন..." : mode === "login" ? "লগইন করুন" : "অ্যাকাউন্ট খুলুন"}</button>
            <button type="button" className="text-sm text-royal" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setMsg(null); }}>
              {mode === "login" ? "অ্যাকাউন্ট নেই? নতুন খুলুন" : "আগে থেকেই অ্যাকাউন্ট আছে? লগইন করুন"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
