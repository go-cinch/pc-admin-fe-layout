import { useAuth } from "@/context/AuthContext";
import { destination, stepPaths } from "@/utils/authNavigation";
import { Navigate, Outlet, useLocation } from "react-router";
import { useTranslation } from "react-i18next";

export default function ProtectedRoute() {
  const auth = useAuth();
  const { t } = useTranslation();
  const { pathname, search, hash } = useLocation();
  if (auth.loading)
    return (
      <div
        role="status"
        className="grid min-h-screen place-items-center text-gray-500"
      >
        {t("common.loading")}
      </div>
    );
  if (auth.restoreFailed)
    return (
      <main className="grid min-h-screen place-content-center gap-4 text-center dark:text-white">
        <p role="alert">{t("security.restoreFailed")}</p>
        <button className="text-brand-600" onClick={auth.retryRestore}>
          {t("mail.retry")}
        </button>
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
