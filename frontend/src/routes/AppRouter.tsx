import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppShellLayout } from "@/layouts/AppShellLayout";
import { MarketingLayout } from "@/layouts/MarketingLayout";
import { AccountSettingsPage } from "@/pages/AccountSettingsPage";
import { ActivityPage } from "@/pages/ActivityPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { FilesPage } from "@/pages/FilesPage";
import { FoldersPage } from "@/pages/FoldersPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { GoogleCallbackPage } from "@/pages/GoogleCallbackPage";
import { HelpSupportPage } from "@/pages/HelpSupportPage";
import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { PublicSharePage } from "@/pages/PublicSharePage";
import { RegisterPage } from "@/pages/RegisterPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { SecurityPage } from "@/pages/SecurityPage";
import { SharedWithMePage } from "@/pages/SharedWithMePage";
import { SharingPage } from "@/pages/SharingPage";
import { StorageOverviewPage } from "@/pages/StorageOverviewPage";
import { VerifyEmailPage } from "@/pages/VerifyEmailPage";
import { WorkspaceCollectionPage } from "@/pages/WorkspaceCollectionPage";

export function AppRoutes() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<MarketingLayout />}>
          <Route path="/" element={<LandingPage />} />
        </Route>

        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/auth/google/callback" element={<GoogleCallbackPage />} />
        <Route path="/share/:token" element={<PublicSharePage />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/app" element={<AppShellLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="files" element={<FilesPage />} />
            <Route path="folders" element={<FoldersPage />} />
            <Route path="recent" element={<WorkspaceCollectionPage mode="recent" />} />
            <Route path="starred" element={<WorkspaceCollectionPage mode="starred" />} />
            <Route path="sharing" element={<SharingPage />} />
            <Route path="shared-with-me" element={<SharedWithMePage mode="all" />} />
            <Route path="pending-invitations" element={<SharedWithMePage mode="pending" />} />
            <Route path="trash" element={<WorkspaceCollectionPage mode="trash" />} />
            <Route path="storage" element={<StorageOverviewPage />} />
            <Route path="settings" element={<AccountSettingsPage />} />
            <Route path="activity" element={<ActivityPage />} />
            <Route path="security" element={<SecurityPage />} />
            <Route path="help" element={<HelpSupportPage />} />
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
