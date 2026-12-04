import { AuthStepGuard } from '@/features/auth/components/auth-step-guard';
import { Onboarding } from '@/features/auth/components/onboarding';

export default function BindPage() {
  return <AuthStepGuard step='totp'><Onboarding kind='totp' /></AuthStepGuard>;
}
