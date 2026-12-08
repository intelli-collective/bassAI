// Route groups, one per slice. Shell owned by M2; add routes only inside your own group.
import { Route, Routes } from "react-router-dom";
import { AuthGate } from "./shared/auth/AuthGate";
import { ACCESS, AppHeader, RequireRole, RoleHome } from "./shared/AppShell";
import CapturePage from "./capture/CapturePage";
import ReviewPage from "./review/ReviewPage";
import AdminPage from "./admin/AdminPage";
import DashboardPage from "./dashboard/DashboardPage";

export default function App() {
  return (
    <AuthGate>
      <AppHeader />
      <main className="px-4 py-6 sm:px-8">
        <Routes>
          <Route path="/" element={<RoleHome />} />
          <Route path="/capture/*" element={<RequireRole allow={ACCESS.capture}><CapturePage /></RequireRole>} />
          <Route path="/review/*" element={<RequireRole allow={ACCESS.review}><ReviewPage /></RequireRole>} />
          <Route path="/admin/*" element={<RequireRole allow={ACCESS.setup}><AdminPage /></RequireRole>} />
          <Route path="/dashboard/*" element={<RequireRole allow={ACCESS.dashboard}><DashboardPage /></RequireRole>} />
        </Routes>
      </main>
    </AuthGate>
  );
}
