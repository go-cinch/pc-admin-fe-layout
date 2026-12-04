import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ApiError, jsonRequest } from "@/api/client";
import Button from "@/components/ui/button/Button";
import PageMeta from "@/components/common/PageMeta";
import AuthLayout from "./AuthPageLayout";

export default function UnbindEmail() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [token, setToken] = useState(() =>
    new URLSearchParams(location.hash.slice(1)).get("token"),
  );
  const [state, setState] = useState<"checking" | "invalid" | "retry" | "done">(
    token ? "checking" : "invalid",
  );
  const [attempt, setAttempt] = useState(0);
  const pending = useRef<
    { attempt: number; result: Promise<unknown> } | undefined
  >(undefined);
  useEffect(() => {
    if (location.hash) navigate(location.pathname, { replace: true });
  }, [location.hash, location.pathname, navigate]);
  useEffect(() => {
    if (!token) return;
    let active = true;
    if (pending.current?.attempt !== attempt)
      pending.current = {
        attempt,
        result: jsonRequest(
          "/pub/email/unbind",
          "POST",
          { token },
          { auth: false },
        ),
      };
    pending.current.result
      .then(() => {
        if (active) {
          setState("done");
          setToken(null);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && [400, 404, 410].includes(err.status)) {
          setState("invalid");
          setToken(null);
        } else setState("retry");
      });
    return () => {
      active = false;
    };
  }, [token, attempt]);
  const title = t("security.unlink");
  return (
    <>
      <PageMeta title={title} description={title} />
      <AuthLayout>
        <div className="mx-auto flex w-full max-w-md flex-col justify-center gap-4">
          <h1 className="text-title-sm font-semibold dark:text-white">
            {title}
          </h1>
          <p
            role={state === "invalid" || state === "retry" ? "alert" : "status"}
          >
            {t(
              state === "done"
                ? "security.unlinked"
                : state === "invalid"
                  ? "security.invalidLink"
                  : state === "retry"
                    ? "errors.network"
                    : "common.verifying",
            )}
          </p>
          {state === "retry" && (
            <Button
              onClick={() => {
                setState("checking");
                setAttempt((n) => n + 1);
              }}
            >
              {t("mail.retry")}
            </Button>
          )}
          {state !== "checking" && (
            <Link className="text-brand-500" to="/profile?tab=security">
              {t("nav.profile")}
            </Link>
          )}
        </div>
      </AuthLayout>
    </>
  );
}
