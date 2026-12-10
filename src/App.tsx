import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { LangProvider } from "./contexts/LangContext";
import Layout, { isStaffRole } from "./components/Layout";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Admission from "./pages/Admission";
import Admissions from "./pages/Admissions";
import Students from "./pages/Students";
import Teachers from "./pages/Teachers";
import Courses from "./pages/Courses";
import Routine from "./pages/Routine";
import Attendance from "./pages/Attendance";
import Exams from "./pages/Exams";
import Fees from "./pages/Fees";
import Materials from "./pages/Materials";
import Assignments from "./pages/Assignments";
import Search from "./pages/Search";
import ActivityLog from "./pages/ActivityLog";
import Notices from "./pages/Notices";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";
import QuizList from "./pages/QuizList";
import QuizCreate from "./pages/QuizCreate";
import QuizTake from "./pages/QuizTake";
import QuizLeaderboard from "./pages/QuizLeaderboard";
import Admins from "./pages/Admins";
import Permissions from "./pages/Permissions";
import CMS from "./pages/CMS";
import Finance from "./pages/Finance";
import QuestionBank from "./pages/QuestionBank";
import QuizResults from "./pages/QuizResults";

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
        </LangProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
