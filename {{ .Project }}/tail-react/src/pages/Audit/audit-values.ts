export function auditOutcome(event: { status?: unknown; outcome?: unknown }) {
  if (
    event.outcome === "success" ||
    event.outcome === "failure" ||
    event.outcome === "mfa_challenge"
  ) {
    return event.outcome;
  }
  return typeof event.status === "number" && event.status < 400
    ? "success"
    : "failure";
}

export function completedSuccessRate(success = 0, failed = 0) {
  const completed = success + failed;
  return completed > 0
    ? (Math.trunc((1000 * success) / completed) / 10).toFixed(1) + "%"
    : "—";
}

const browserNames = [
  [/Edg\//, "Edge"],
  [/Firefox\//, "Firefox"],
  [/Chrome\//, "Chrome"],
  [/Safari\//, "Safari"],
] as const;
const operatingSystems = [
  [/Android/, "Android"],
  [/iPhone|iPad/, "iOS"],
  [/Windows/, "Windows"],
  [/Macintosh|Mac OS/, "macOS"],
  [/Linux/, "Linux"],
] as const;

export function auditClientLabel(agent = "") {
  return [browserNames, operatingSystems]
    .flatMap((entries) => entries.find(([pattern]) => pattern.test(agent))?.[1] ?? [])
    .join(" / ");
}

const moduleFallbacks: Record<string, { zh: string; en: string }> = {
  auth: { zh: "认证", en: "Auth" },
  user: { zh: "用户", en: "User" },
  role: { zh: "角色", en: "Role" },
  action: { zh: "权限", en: "Action" },
  dictionary: { zh: "字典", en: "Dictionary" },
  message: { zh: "消息", en: "Message" },
  msg: { zh: "消息", en: "Message" },
  "user-group": { zh: "用户组", en: "User group" },
  "mail-template": { zh: "邮件模板", en: "Mail template" },
  metadata: { zh: "元数据", en: "Metadata" },
  whitelist: { zh: "白名单", en: "Whitelist" },
  audit: { zh: "审计", en: "Audit" },
  developer: { zh: "开发者", en: "Developer" },
};

const operationFallbacks: Record<string, { zh: string; en: string }> = {
  login: { zh: "账号登录", en: "Sign in" },
  logout: { zh: "退出登录", en: "Sign out" },
  register: { zh: "账号注册", en: "Sign up" },
  refresh: { zh: "刷新令牌", en: "Refresh token" },
  create: { zh: "新增", en: "Create" },
  update: { zh: "修改", en: "Update" },
  delete: { zh: "删除", en: "Delete" },
  query: { zh: "查询", en: "Query" },
};

export function auditModuleLabel(
  name: string,
  translated: string,
  isZh: boolean,
): string {
  if (translated && !translated.startsWith("pc.audit.modules.")) {
    return translated;
  }
  const hit = moduleFallbacks[name];
  if (hit) return isZh ? hit.zh : hit.en;
  return name;
}

export function auditOperationLabel(
  operation: string,
  translated: string,
  isZh: boolean,
): string {
  if (translated && !translated.startsWith("pc.audit.operationTypes.")) {
    return translated;
  }
  const hit = operationFallbacks[operation];
  if (hit) return isZh ? hit.zh : hit.en;
  return operation;
}
