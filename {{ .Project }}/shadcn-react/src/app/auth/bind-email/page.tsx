import { AuthStepGuard } from '@/features/auth/components/auth-step-guard';
import { Onboarding } from '@/features/auth/components/onboarding';

export default function BindPage() {
  return <AuthStepGuard step='email'><Onboarding kind='email' /></AuthStepGuard>;
}
