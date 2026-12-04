import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AuthProvider } from "@/context/AuthContext";
import { AppShellLayout } from "@/layouts/AppShellLayout";
import { MarketingLayout } from "@/layouts/MarketingLayout";
import { ActivityPage } from "@/pages/ActivityPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { FilesPage } from "@/pages/FilesPage";
import { FoldersPage } from "@/pages/FoldersPage";
import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { PublicSharePage } from "@/pages/PublicSharePage";
import { RegisterPage } from "@/pages/RegisterPage";
import { SecurityPage } from "@/pages/SecurityPage";
import { SharingPage } from "@/pages/SharingPage";

export function AppRoutes() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<MarketingLayout />}>
          <Route path="/" element={<LandingPage />} />
        </Route>

        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/share/:token" element={<PublicSharePage />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/app" element={<AppShellLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="files" element={<FilesPage />} />
            <Route path="folders" element={<FoldersPage />} />
            <Route path="sharing" element={<SharingPage />} />
            <Route path="activity" element={<ActivityPage />} />
            <Route path="security" element={<SecurityPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AuthProvider>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
