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
