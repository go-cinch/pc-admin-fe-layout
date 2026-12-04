import { useAuth } from "@/context/AuthContext";
import { Navigate, useSearchParams } from "react-router";
import SignUpForm from "@/components/auth/SignUpForm";
import PageMeta from "@/components/common/PageMeta";
import AuthLayout from "./AuthPageLayout";
import { useTranslation } from "react-i18next";

export default function SignUp() {
  const { t } = useTranslation();
  const { loading, options } = useAuth();
  const [params] = useSearchParams();
  const target = params.get("redirect");
  if (loading) return null;
  if (!options?.registration_enabled)
    return (
      <Navigate
        replace
        to={{
          pathname: "/auth/login",
          search: target ? "?" + new URLSearchParams({ redirect: target }) : "",
        }}
      />
    );
  return (
    <>
      <PageMeta
        title={`${t("auth.signUp")} | TailAdmin`}
        description={t("auth.signUpDescription")}
      />
      <AuthLayout>
        <SignUpForm />
      </AuthLayout>
    </>
  );
}
