import { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { LangProvider } from "./contexts/LangContext";
import Layout, { isStaffRole } from "./components/Layout";
import Home from "./pages/Home";

// Route-level code splitting: only the homepage shell ships on first load.
// Every other page loads on demand when its route is visited. URLs and
// routes are unchanged.
const Login = lazy(() => import("./pages/Login"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Admission = lazy(() => import("./pages/Admission"));
const Admissions = lazy(() => import("./pages/Admissions"));
const Students = lazy(() => import("./pages/Students"));
const Teachers = lazy(() => import("./pages/Teachers"));
const Courses = lazy(() => import("./pages/Courses"));
const Routine = lazy(() => import("./pages/Routine"));
const Attendance = lazy(() => import("./pages/Attendance"));
const Exams = lazy(() => import("./pages/Exams"));
const Fees = lazy(() => import("./pages/Fees"));
const Materials = lazy(() => import("./pages/Materials"));
const Assignments = lazy(() => import("./pages/Assignments"));
const Search = lazy(() => import("./pages/Search"));
const ActivityLog = lazy(() => import("./pages/ActivityLog"));
const Notices = lazy(() => import("./pages/Notices"));
const Reports = lazy(() => import("./pages/Reports"));
const Settings = lazy(() => import("./pages/Settings"));
const QuizList = lazy(() => import("./pages/QuizList"));
const QuizCreate = lazy(() => import("./pages/QuizCreate"));
const QuizTake = lazy(() => import("./pages/QuizTake"));
const QuizLeaderboard = lazy(() => import("./pages/QuizLeaderboard"));
const Admins = lazy(() => import("./pages/Admins"));
const Permissions = lazy(() => import("./pages/Permissions"));
const CMS = lazy(() => import("./pages/CMS"));
const Finance = lazy(() => import("./pages/Finance"));
const Expenses = lazy(() => import("./pages/Expenses"));
const QuestionBank = lazy(() => import("./pages/QuestionBank"));
const QuizResults = lazy(() => import("./pages/QuizResults"));
const Reminders = lazy(() => import("./pages/Reminders"));
const PrintAdmission = lazy(() => import("./pages/PrintAdmission"));
const PrintReceipt = lazy(() => import("./pages/PrintReceipt"));

function PageLoading() {
  return <div className="min-h-screen grid place-items-center text-slate-500">লোড হচ্ছে…</div>;
}

// Staff-only routes: a roll-number student session is sent back to the
// student dashboard instead of ever seeing a staff page, AND a Supabase
// user without a staff role (super_admin / admin / accountant / teacher —
// e.g. someone who self-signed-up before signup was removed, or a
// student/guardian-role account) is sent back too. Previously only the
// roll-student check existed, so any logged-in auth user could open
// /teachers and read salary data. (The Layout nav already hides these
// links; this is the route-level enforcement.)
function StaffOnly({ children }: { children: React.ReactElement }) {
  const { isStudentSession, roles, loading } = useAuth();
  if (loading) return <div className="min-h-screen grid place-items-center text-slate-500">লোড হচ্ছে…</div>;
  if (isStudentSession) return <Navigate to="/dashboard" replace />;
  if (!isStaffRole(roles)) return <Navigate to="/dashboard" replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LangProvider>
          <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route path="/admission" element={<Admission />} />
              <Route element={<Layout />}>
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/admissions" element={<StaffOnly><Admissions /></StaffOnly>} />
                <Route path="/students" element={<Students />} />
                <Route path="/students/:id" element={<Students />} />
                <Route path="/teachers" element={<StaffOnly><Teachers /></StaffOnly>} />
                <Route path="/courses" element={<StaffOnly><Courses /></StaffOnly>} />
                <Route path="/routine" element={<Routine />} />
                <Route path="/attendance" element={<Attendance />} />
                <Route path="/exams" element={<Exams />} />
                <Route path="/fees" element={<Fees />} />
                <Route path="/fees/reminders" element={<StaffOnly><Reminders /></StaffOnly>} />
                <Route path="/print/admission/:id" element={<StaffOnly><PrintAdmission /></StaffOnly>} />
                <Route path="/print/receipt/:id" element={<StaffOnly><PrintReceipt /></StaffOnly>} />
                <Route path="/quiz" element={<QuizList />} />
                <Route path="/quiz/new" element={<StaffOnly><QuizCreate /></StaffOnly>} />
                <Route path="/quiz/question-bank" element={<StaffOnly><QuestionBank /></StaffOnly>} />
                <Route path="/quiz/results" element={<QuizResults />} />
                <Route path="/quiz/leaderboard" element={<QuizLeaderboard />} />
                <Route path="/quiz/:id" element={<QuizTake />} />
                <Route path="/admins" element={<StaffOnly><Admins /></StaffOnly>} />
                <Route path="/permissions" element={<StaffOnly><Permissions /></StaffOnly>} />
                <Route path="/cms" element={<StaffOnly><CMS /></StaffOnly>} />
                <Route path="/finance" element={<StaffOnly><Finance /></StaffOnly>} />
              <Route path="/expenses" element={<StaffOnly><Expenses /></StaffOnly>} />
                <Route path="/materials" element={<Materials />} />
                <Route path="/assignments" element={<Assignments />} />
                <Route path="/search" element={<StaffOnly><Search /></StaffOnly>} />
                <Route path="/activity-log" element={<StaffOnly><ActivityLog /></StaffOnly>} />
                <Route path="/notices" element={<Notices />} />
                <Route path="/reports" element={<StaffOnly><Reports /></StaffOnly>} />
                <Route path="/settings" element={<StaffOnly><Settings /></StaffOnly>} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </LangProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
