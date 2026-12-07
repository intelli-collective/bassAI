// Route groups, one per slice. Shell owned by M2; add routes only inside your own group.
import { Link, Route, Routes } from "react-router-dom";
import { AuthGate } from "./shared/auth/AuthGate";
import CapturePage from "./capture/CapturePage";
import ReviewPage from "./review/ReviewPage";
import AdminPage from "./admin/AdminPage";
import DashboardPage from "./dashboard/DashboardPage";

export default function App() {
  return (
    <AuthGate>
      <nav className="flex gap-4 border-b p-3 text-sm">
        <Link to="/capture">Capture (S2)</Link>
        <Link to="/review">Review (S3)</Link>
        <Link to="/admin">Admin (S4)</Link>
        <Link to="/dashboard">Dashboard (S4)</Link>
      </nav>
      <main className="p-4">
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/capture/*" element={<CapturePage />} />
          <Route path="/review/*" element={<ReviewPage />} />
          <Route path="/admin/*" element={<AdminPage />} />
          <Route path="/dashboard/*" element={<DashboardPage />} />
        </Routes>
      </main>
    </AuthGate>
  );
}
