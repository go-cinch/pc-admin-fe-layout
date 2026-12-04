import RequestFeedback from "@/components/common/RequestFeedback";
import VerificationDialog from "@/components/auth/VerificationDialog";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { ScrollToTop } from "@/components/common/ScrollToTop";
import AppLayout from "@/layout/AppLayout";
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import {
  createBrowserRouter,
  createRoutesFromElements,
  Link,
  Navigate,
  Outlet,
  Route,
  RouterProvider,
} from "react-router";

const VerifyAccount = lazy(() => import("@/pages/AuthPages/VerifyAccount"));
const UnbindEmail = lazy(() => import("@/pages/AuthPages/UnbindEmail"));
const ResetPassword = lazy(() => import("@/pages/AuthPages/ResetPassword"));
const SignIn = lazy(() => import("@/pages/AuthPages/SignIn"));
const SignUp = lazy(() => import("@/pages/AuthPages/SignUp"));
const DashboardOverview = lazy(() => import("@/pages/Dashboard/DashboardOverview"));
const Workspace = lazy(() => import("@/pages/Dashboard/Workspace"));
const NotFound = lazy(() => import("@/pages/OtherPage/NotFound"));
const Profile = lazy(() => import("@/pages/Profile/Profile"));
const MessagePage = lazy(() => import("@/pages/System/MessagePage"));
const AuditPage = lazy(() => import("@/pages/Audit/audit-page"));
const DeveloperWorkspace = lazy(
  () => import("@/pages/System/DeveloperWorkspace"),
);
const MailTemplates = lazy(
  () => import("@/pages/System/MailTemplates/MailTemplates"),
);
const SystemManagement = lazy(() => import("@/pages/System/SystemManagement"));

function RouteFallback() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 text-sm text-gray-500 dark:bg-gray-900 dark:text-gray-400">
      {t("common.loading")}
    </div>
  );
}

function Forbidden() {
  const { t } = useTranslation();
  return (
    <section className="grid min-h-[60vh] place-content-center gap-4 text-center dark:text-white">
      <h1 className="text-title-md">403</h1>
      <p>{t("security.forbidden")}</p>
      <Link className="text-brand-500" to="/">
        {t("common.home")}
      </Link>
    </section>
  );
}

function RouterLayout() {
  return (
    <>
      <VerificationDialog />
      <RequestFeedback />
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
    </>
  );
}
const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<RouterLayout />}>
      <Route path="/auth/login" element={<SignIn />} />
      <Route path="/auth/register" element={<SignUp />} />
      <Route path="/signin" element={<Navigate to="/auth/login" replace />} />
      <Route
        path="/signup"
        element={<Navigate to="/auth/register" replace />}
      />
      <Route path="/auth/unbind-email" element={<UnbindEmail />} />
      <Route element={<ProtectedRoute />}>
        <Route
          path="/auth/bind-totp"
          element={<VerifyAccount key="totp" kind="totp" />}
        />
        <Route
          path="/auth/bind-email"
          element={<VerifyAccount key="email" kind="email" />}
        />
        <Route path="/auth/reset-password" element={<ResetPassword />} />
        <Route
          path="/reset-password"
          element={<Navigate to="/auth/reset-password" replace />}
        />
        <Route element={<AppLayout />}>
          <Route path="/forbidden" element={<Forbidden />} />
          <Route
            index
            element={<Navigate to="/dashboard/overview" replace />}
          />
          <Route path="/dashboard/overview" element={<DashboardOverview />} />
          <Route path="/dashboard/workspace" element={<Workspace />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/msg/inbox" element={<MessagePage embedded />} />
          <Route path="/system/msg" element={<MessagePage sent />} />
          <Route path="/audit/login" element={<AuditPage kind="login" />} />
          <Route
            path="/audit/operation"
            element={<AuditPage kind="operation" />}
          />
          <Route path="/system/developer" element={<DeveloperWorkspace />} />
          <Route path="/system/mail-template" element={<MailTemplates />} />
          <Route path="/system/:resource" element={<SystemManagement />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Route>,
  ),
);
export default function App() {
  return <RouterProvider router={router} />;
}
