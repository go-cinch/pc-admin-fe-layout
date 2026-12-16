import { useAuth } from "@/context/AuthContext";
import { destination, stepPaths } from "@/utils/authNavigation";
import { Navigate, useSearchParams } from "react-router";
import SignInForm from "@/components/auth/SignInForm";
import PageMeta from "@/components/common/PageMeta";
import GlobalLoading from "@/components/common/GlobalLoading";
import AuthLayout from "./AuthPageLayout";
import { useTranslation } from "react-i18next";

export default function SignIn() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [params] = useSearchParams();
  if (auth.loading) return <GlobalLoading />;
  if (auth.step)
    return (
      <Navigate
        replace
        to={{ pathname: stepPaths[auth.step], search: params.toString() }}
      />
    );
  if (auth.user)
    return (
      <Navigate
        replace
        to={destination(auth.user.permission, params.get("redirect"))}
      />
    );
  return (
    <>
      <PageMeta
        showSuffix
        title={`${t("auth.signIn")} | TailAdmin`}
        description={t("auth.signInDescription")}
      />
      <AuthLayout>
        <SignInForm />
      </AuthLayout>
    </>
  );
}
