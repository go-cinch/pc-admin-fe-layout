import { useEffect, useState } from "react";
import { apiRequest } from "@/api/client";
import { effectiveTimezone } from "./model";

const key = "tail-react-timezone";

export interface TimezoneChoice {
  value: string;
  name: Record<string, string>;
  enabled: boolean;
  sort: number;
  region: string;
}

export const TIMEZONE_REGIONS = [
  "All",
  "Asia",
  "Europe",
  "Americas",
  "Oceania",
  "Africa",
  "Other",
] as const;

export function readAdminTimezone() {
  return effectiveTimezone(localStorage.getItem(key) ?? undefined);
}

export function setAdminTimezone(value: string) {
  localStorage.setItem(key, value);
  window.dispatchEvent(new Event("cinch-timezone-changed"));
}

export function useSelectedTimezone() {
  const [zone, setZone] = useState(readAdminTimezone);
  useEffect(() => {
    const changed = () => setZone(readAdminTimezone());
    window.addEventListener("cinch-timezone-changed", changed);
    window.addEventListener("storage", changed);
    return () => {
      window.removeEventListener("cinch-timezone-changed", changed);
      window.removeEventListener("storage", changed);
    };
  }, []);
  return zone;
}

export function formatTimezoneOffset(zone: string, at = new Date()): string {
  try {
    const offset = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      timeZoneName: "longOffset",
    })
      .formatToParts(at)
      .find((part) => part.type === "timeZoneName")?.value;
    return !offset || offset === "GMT"
      ? "UTC+00:00"
      : offset.replace("GMT", "UTC");
  } catch {
    return "";
  }
}

export function formatTimezoneTime(zone: string, at = new Date()): string {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
        .formatToParts(at)
        .map((part) => [part.type, part.value]),
    );
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
  } catch {
    return "";
  }
}

export function getTimezoneName(
  item: Pick<TimezoneChoice, "value" | "name">,
  locale: string,
): string {
  const tag = locale.startsWith("zh") ? "zh-CN" : "en-US";
  return item.name?.[tag] || item.name?.["en-US"] || item.value;
}

let cachedOptions: Promise<TimezoneChoice[]> | undefined;
let resolvedOptions: TimezoneChoice[] = [];

export function getCachedTimezones(): TimezoneChoice[] {
  return resolvedOptions;
}

export async function loadTimezones(force = false): Promise<TimezoneChoice[]> {
  if (force) cachedOptions = undefined;
  cachedOptions ??= apiRequest<{ items: TimezoneChoice[] }>("/pub/timezones", {
    auth: false,
  })
    .then((result) => {
      const items = (result.items ?? [])
        .filter((item) => item.enabled)
        .sort((a, b) => a.sort - b.sort);
      resolvedOptions = items;
      return items;
    })
    .catch((err) => {
      cachedOptions = undefined;
      throw err;
    });
  return cachedOptions;
}

export async function searchTimezones(query: string, locale: string) {
  const list = await loadTimezones();
  const needle = query.trim().toLowerCase();
  const now = new Date();
  return list
    .filter((item) =>
      [
        item.value,
        ...Object.values(item.name || {}),
        item.region,
        formatTimezoneOffset(item.value, now),
      ].some((s) => s.toLowerCase().includes(needle)),
    )
    .map((item) => ({
      value: item.value,
      label: `${getTimezoneName(item, locale)} (${formatTimezoneOffset(item.value, now)})`,
    }));
}
