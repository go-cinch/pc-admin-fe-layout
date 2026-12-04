interface NavigationNode {
  menu_path?: string;
  children?: NavigationNode[];
}
interface Grants {
  menus: string[];
  navigation?: NavigationNode[];
}

export function canVisit(grants: Grants, path: string) {
  return path === '/profile' || grants.menus.includes(path);
}

export function normalizeLoginRedirect(redirect: unknown): string | undefined {
  if (typeof redirect !== 'string') return;
  let value = redirect;
  try {
    // Bound both legacy URI decoding and nested auth pages for untrusted URLs.
    for (let depth = 0; depth < 64; depth += 1) {
      if (!value.startsWith('/')) {
        const decoded = decodeURIComponent(value);
        if (decoded === value) return;
        value = decoded;
        continue;
      }
      if (value.startsWith('//') || /\\/.test(value) || [...value].some((char) => char < ' '))
        return;
      const url = new URL(value, 'https://login.invalid');
      if (url.origin !== 'https://login.invalid') return;
      if (url.pathname === '/auth' || url.pathname.startsWith('/auth/')) {
        const nested = url.searchParams.getAll('redirect');
        const target = nested[0];
        if (nested.length !== 1 || target === undefined) return;
        value = target;
        continue;
      }
      return url.pathname + url.search + url.hash;
    }
  } catch {
    /* Invalid escapes/URLs have no return destination. */
  }
}

export function destination(grants: Grants, redirect?: string | null) {
  const normalized = normalizeLoginRedirect(redirect);
  if (normalized && canVisit(grants, new URL(normalized, 'https://login.invalid').pathname))
    return normalized;
  function first(nodes: NavigationNode[]): string | undefined {
    for (const node of nodes) {
      if (node.menu_path && grants.menus.includes(node.menu_path)) return node.menu_path;
      const child = first(node.children ?? []);
      if (child) return child;
    }
  }
  return first(grants.navigation ?? []) ?? grants.menus[0] ?? '/profile';
}

export interface Requirements {
  totp_enrollment_required: boolean;
  password_reset_required: boolean;
  password_reset_reason?: 'first_login'|'admin_reset';
  email_binding_required: boolean;
  totp_skip_allowed?: boolean;
  password_reset_skip_allowed?: boolean;
  totp_onboarding_hidden?: boolean;
  password_reset_onboarding_hidden?: boolean;
  email_onboarding_hidden?: boolean;
}

export type Step = 'totp' | 'password' | 'email';
export const stepPaths = {
  totp: '/auth/bind-totp',
  password: '/auth/reset-password',
  email: '/auth/bind-email'
};

export function requiredStep(status: Requirements): Step | undefined {
  if (
    !status ||
    [
      status.totp_enrollment_required,
      status.password_reset_required,
      status.email_binding_required
    ].some((flag) => typeof flag !== 'boolean')
  ) {
    throw new Error('Invalid onboarding status');
  }
  if (status.totp_enrollment_required) return 'totp';
  if (status.password_reset_required) return 'password';
  if (status.email_binding_required) return 'email';
}

export async function resolveRequirements(
  read: () => Promise<Requirements>,
  skip: (step: Step) => Promise<void>
) {
  const skipped = new Set<Step>();
  for (;;) {
    const status = await read();
    const step = requiredStep(status);
    const hiddenOptional =
      (step === 'totp' && status.totp_skip_allowed && status.totp_onboarding_hidden) ||
      (step === 'password' &&
        status.password_reset_skip_allowed &&
        status.password_reset_onboarding_hidden);
    if (!step || !hiddenOptional) return status;
    if (skipped.has(step)) throw new Error('Onboarding status did not advance');
    await skip(step);
    skipped.add(step);
  }
}

export function offerEmailBinding(
  user: {
    email?: string | null;
    metadata?: { email_binding_skipped?: boolean };
    permission: { profile_actions?: string[] };
  },
  requirements: Requirements,
  enabled: boolean
) {
  return (
    enabled &&
    !requirements.email_onboarding_hidden &&
    !user.email &&
    !user.metadata?.email_binding_skipped &&
    !!user.permission.profile_actions?.includes('bind_email')
  );
}

const returnKey = 'go-cinch-login-return';
export function rememberReturn(storage: Storage, owner: number, path: string) {
  storage.setItem(returnKey, JSON.stringify({ owner, path }));
}

export function accountDestination(
  grants: Grants,
  owner: number,
  storage: Storage,
  redirect?: string | null
) {
  const raw = storage.getItem(returnKey);
  if (!raw) return destination(grants, redirect);
  storage.removeItem(returnKey);
  try {
    const saved = JSON.parse(raw);
    return destination(
      grants,
      saved?.owner === owner && typeof saved.path === 'string' ? redirect ?? saved.path : null
    );
  } catch {
    return destination(grants);
  }
}
