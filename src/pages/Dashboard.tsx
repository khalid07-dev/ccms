import { Navigate, Link } from "react-router-dom";
import { useAuth, type Role } from "../contexts/AuthContext";

const label: Record<Role, string> = { super_admin: "সুপার অ্যাডমিন", admin: "অ্যাডমিন", accountant: "হিসাবরক্ষক", teacher: "শিক্ষক", student: "শিক্ষার্থী", guardian: "অভিভাবক" };

export default function Dashboard() {
  const { session, roles, loading, signOut } = useAuth();
  if (loading) return <div className="min-h-screen grid place-items-center text-slate-500">লোড হচ্ছে...</div>;
  if (!session) return <Navigate to="/login" replace />;
  return (
    <div className="min-h-screen bg-mist p-6">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl p-8 shadow-sm">
        <h1 className="text-2xl font-bold text-navy">ড্যাশবোর্ড</h1>
        <p className="mt-3 text-slate-600">লগইন করা আছে: <b>{session.user.email}</b></p>
        <p className="mt-2">আপনার ভূমিকা: {roles.length ? roles.map((r) => label[r]).join(", ") : "পাওয়া যায়নি"}</p>
        <p className="mt-6 text-sm text-slate-500">অ্যাডমিন প্যানেল (শিক্ষার্থী, ভর্তি, শিক্ষক ম্যানেজমেন্ট) পরবর্তী ধাপে যুক্ত হবে।</p>
        <div className="mt-6 flex gap-3">
          <Link to="/" className="border px-4 py-2 rounded-lg">হোম</Link>
          <button onClick={signOut} className="bg-navy text-white px-4 py-2 rounded-lg">লগআউট</button>
        </div>
      </div>
    </div>
  );
}
