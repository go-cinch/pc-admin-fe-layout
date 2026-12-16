import RequestFeedback from "@/components/common/RequestFeedback";
import GlobalLoading from "@/components/common/GlobalLoading";
import VerificationDialog from "@/components/auth/VerificationDialog";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { ScrollToTop } from "@/components/common/ScrollToTop";
import SignIn from "@/pages/AuthPages/SignIn";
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
  useParams,
} from "react-router";

const AppLayout = lazy(() => import("@/layout/AppLayout"));
const ResetPassword = lazy(() => import("@/pages/AuthPages/ResetPassword"));
const VerifyAccount = lazy(() => import("@/pages/AuthPages/VerifyAccount"));
const UnbindEmail = lazy(() => import("@/pages/AuthPages/UnbindEmail"));
const RecoverEmail = lazy(() => import("@/pages/AuthPages/RecoverEmail"));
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
  return <GlobalLoading />;
}

function SystemManagementRoute() {
  const { resource } = useParams();
  return <SystemManagement key={resource ?? "default"} />;
}

function RouteErrorBoundary() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language.startsWith("zh");
  return (
    <section className="grid min-h-screen place-content-center gap-4 bg-white px-6 text-center text-gray-800 dark:bg-gray-900 dark:text-white/90">
      <h1 className="text-2xl font-semibold">
        {isZh ? "页面渲染异常" : "Something went wrong"}
      </h1>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {isZh
          ? "当前视图遇到意外错误，请刷新页面或返回首页重试。"
          : "An unexpected error occurred while rendering this page."}
      </p>
      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg bg-[var(--color-brand-solid)] px-4 py-2 text-sm font-medium text-[var(--color-brand-fg)] hover:bg-[var(--color-brand-solid-hover)]"
        >
          {isZh ? "刷新页面" : "Reload"}
        </button>
        <Link
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
          to="/"
        >
          {t("common.home")}
        </Link>
      </div>
    </section>
  );
}

function Forbidden() {
  const { t } = useTranslation();
  return (
    <section className="grid min-h-[60vh] place-content-center gap-4 text-center dark:text-white">
      <h1 className="text-title-md">403</h1>
      <p>{t("security.forbidden")}</p>
      <Link className="text-[var(--color-brand-text)] hover:underline" to="/">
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
    <Route element={<RouterLayout />} errorElement={<RouteErrorBoundary />}>
      <Route path="/auth/login" element={<SignIn />} />
      <Route path="/auth/register" element={<SignUp />} />
      <Route path="/signin" element={<Navigate to="/auth/login" replace />} />
      <Route
        path="/signup"
        element={<Navigate to="/auth/register" replace />}
      />
      <Route path="/auth/unbind-email" element={<UnbindEmail />} />
      <Route path="/auth/recover-email" element={<RecoverEmail />} />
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
          <Route path="/system/:resource" element={<SystemManagementRoute />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Route>,
  ),
);
export default function App() {
  return <RouterProvider router={router} />;
}
