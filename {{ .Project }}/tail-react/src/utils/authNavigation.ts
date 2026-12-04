interface NavigationNode {
  menu_path?: string;
  children?: NavigationNode[];
}
interface Grants {
  menus: string[];
  navigation?: NavigationNode[];
}

export function canVisit(grants: Grants, path: string) {
  return path === "/profile" || grants.menus.includes(path);
}

export function destination(grants: Grants, redirect?: string | null) {
  if (
    redirect?.startsWith("/") &&
    !redirect.startsWith("//") &&
    !redirect.includes("\\") &&
    !Array.from(redirect).some((char) => char.charCodeAt(0) < 32)
  ) {
    const url = new URL(redirect, "https://admin.invalid");
    if (
      url.origin === "https://admin.invalid" &&
      canVisit(grants, url.pathname)
    ) {
      return url.pathname + url.search + url.hash;
    }
  }
  function first(nodes: NavigationNode[]): string | undefined {
    for (const node of nodes) {
      if (node.menu_path && grants.menus.includes(node.menu_path))
        return node.menu_path;
      const child = first(node.children ?? []);
      if (child) return child;
    }
  }
  return first(grants.navigation ?? []) ?? grants.menus[0] ?? "/profile";
}

export interface Requirements {
  totp_enrollment_required: boolean;
  password_reset_required: boolean;
  email_binding_required: boolean;
  totp_skip_allowed?: boolean;
  password_reset_skip_allowed?: boolean;
  password_reset_reason?: "admin_reset" | "first_login";
  totp_onboarding_hidden?: boolean;
  password_reset_onboarding_hidden?: boolean;
  email_onboarding_hidden?: boolean;
}

export type Step = "totp" | "password" | "email";
export const stepPaths = {
  totp: "/auth/bind-totp",
  password: "/auth/reset-password",
  email: "/auth/bind-email",
};

export function requiredStep(status: Requirements): Step | undefined {
  if (
    !status ||
    [
      status.totp_enrollment_required,
      status.password_reset_required,
      status.email_binding_required,
    ].some((flag) => typeof flag !== "boolean")
  ) {
    throw new Error("Invalid onboarding status");
  }
  if (status.totp_enrollment_required) return "totp";
  if (status.password_reset_required) return "password";
  if (status.email_binding_required) return "email";
}

export async function resolveRequirements(
  read: () => Promise<Requirements>,
  skip: (step: Step) => Promise<void>,
) {
  const skipped = new Set<Step>();
  for (;;) {
    const status = await read();
    const step = requiredStep(status);
    const hiddenOptional =
      (step === "totp" &&
        status.totp_skip_allowed &&
        status.totp_onboarding_hidden) ||
      (step === "password" &&
        status.password_reset_skip_allowed &&
        status.password_reset_onboarding_hidden);
    if (!step || !hiddenOptional) return status;
    if (skipped.has(step)) throw new Error("Onboarding status did not advance");
    await skip(step);
    skipped.add(step);
  }
}

const returnKey = "tail-react:account-return";
export function rememberReturn(
  storage: Storage,
  owner: number,
  path: string,
  grants: Grants,
) {
  const allowed = destination(grants, path);
  if (allowed === path)
    storage.setItem(returnKey, JSON.stringify({ owner, path }));
  else storage.removeItem(returnKey);
}
export function consumeReturn(
  storage: Storage,
  owner: number,
  explicit?: string | null,
) {
  const saved = storage.getItem(returnKey);
  storage.removeItem(returnKey);
  if (explicit || !saved) return explicit;
  try {
    const value: unknown = JSON.parse(saved);
    if (
      value &&
      typeof value === "object" &&
      "owner" in value &&
      value.owner === owner &&
      "path" in value &&
      typeof value.path === "string"
    )
      return value.path;
  } catch {
    /* Discard malformed legacy state. */
  }
}
