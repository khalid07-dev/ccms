import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { LangProvider } from "./contexts/LangContext";
import Layout from "./components/Layout";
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
              <Route path="/admissions" element={<Admissions />} />
              <Route path="/students" element={<Students />} />
              <Route path="/students/:id" element={<Students />} />
              <Route path="/teachers" element={<Teachers />} />
              <Route path="/courses" element={<Courses />} />
              <Route path="/routine" element={<Routine />} />
              <Route path="/attendance" element={<Attendance />} />
              <Route path="/exams" element={<Exams />} />
              <Route path="/fees" element={<Fees />} />
              <Route path="/quiz" element={<QuizList />} />
              <Route path="/quiz/new" element={<QuizCreate />} />
              <Route path="/quiz/question-bank" element={<QuestionBank />} />
              <Route path="/quiz/results" element={<QuizResults />} />
              <Route path="/quiz/leaderboard" element={<QuizLeaderboard />} />
              <Route path="/quiz/:id" element={<QuizTake />} />
              <Route path="/admins" element={<Admins />} />
              <Route path="/permissions" element={<Permissions />} />
              <Route path="/cms" element={<CMS />} />
              <Route path="/finance" element={<Finance />} />
              <Route path="/materials" element={<Materials />} />
              <Route path="/assignments" element={<Assignments />} />
              <Route path="/search" element={<Search />} />
              <Route path="/activity-log" element={<ActivityLog />} />
              <Route path="/notices" element={<Notices />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </LangProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
