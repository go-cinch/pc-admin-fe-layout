import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import GlobalLoading from "@/components/common/GlobalLoading";
import TintedLogo from "@/components/common/TintedLogo";
import Button from "@/components/ui/button/Button";
import { AlertIcon } from "@/icons";
import { destination, stepPaths } from "@/utils/authNavigation";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";

export default function ProtectedRoute() {
  const auth = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const [loggingOut, setLoggingOut] = useState(false);

  if (auth.loading) return <GlobalLoading />;
  if (auth.restoreFailed)
    return (
      <main
        className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-4 py-10 dark:bg-gray-950"
        data-testid="session-recovery"
        role="alert"
      >
        <div className="mb-6 flex items-center gap-2.5">
          <TintedLogo className="size-9 shrink-0" />
          <span className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("app.shortName")}
          </span>
        </div>
        <section className="w-full max-w-100 rounded-2xl border border-gray-200 bg-white p-7 text-center shadow-theme-sm dark:border-gray-800 dark:bg-gray-900">
          <div
            aria-hidden="true"
            className="mx-auto mb-4.5 grid size-14 place-items-center rounded-full border border-warning-200 bg-warning-50 text-warning-600 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-400"
          >
            <AlertIcon className="size-6.5" />
          </div>
          <h1 className="mb-6 text-lg font-semibold text-gray-900 dark:text-white">
            {t("security.restoreFailed")}
          </h1>
          <div className="flex flex-col gap-2.5">
            <Button
              className="h-11 w-full rounded-lg!"
              data-testid="session-retry"
              disabled={loggingOut}
              type="button"
              onClick={auth.retryRestore}
            >
              {t("security.retry")}
            </Button>
            <Button
              className="h-11 w-full rounded-lg!"
              data-testid="session-logout"
              disabled={loggingOut}
              type="button"
              variant="outline"
              onClick={async () => {
                setLoggingOut(true);
                try {
                  await auth.logout(false);
                  navigate("/auth/login", { replace: true });
                } finally {
                  setLoggingOut(false);
                }
              }}
            >
              {t("auth.logout")}
            </Button>
          </div>
        </section>
      </main>
    );
  const isGate = Object.values(stepPaths).includes(pathname);
  const target = isGate
    ? new URLSearchParams(search).get("redirect")
    : pathname + search + hash;
  const query =
    target && target !== "/"
      ? "?" + new URLSearchParams({ redirect: target })
      : "";
  if (auth.step)
    return pathname === stepPaths[auth.step] ? (
      <Outlet />
    ) : (
      <Navigate to={stepPaths[auth.step] + query} replace />
    );
  if (!auth.user)
    return (
      <Navigate to={"/auth/login" + (auth.signedOut ? "" : query)} replace />
    );
  if (pathname === "/" || isGate)
    return <Navigate to={destination(auth.user.permission, target)} replace />;
  if (pathname !== "/forbidden" && !auth.canMenu(pathname))
    return <Navigate to="/forbidden" replace />;
  return <Outlet />;
}
