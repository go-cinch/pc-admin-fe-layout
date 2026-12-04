import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export interface CopyrightPreferences {
  enabled: boolean;
  date: string;
  company: string;
  companyLink: string;
  icp: string;
  icpLink: string;
}

const STORAGE_KEY = "go-cinch-copyright-preferences";
const defaults: CopyrightPreferences = {
  enabled: true,
  date: String(new Date().getFullYear()),
  company: "go-cinch",
  companyLink: "https://github.com/go-cinch/demos",
  icp: "",
  icpLink: "",
};

const CopyrightContext = createContext<{
  preferences: CopyrightPreferences;
  update: (patch: Partial<CopyrightPreferences>) => void;
} | null>(null);

export function CopyrightProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<CopyrightPreferences>(() => {
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
    } catch {
      return defaults;
    }
  });
  useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences)), [preferences]);
  const value = useMemo(
    () => ({ preferences, update: (patch: Partial<CopyrightPreferences>) => setPreferences((current) => ({ ...current, ...patch })) }),
    [preferences],
  );
  return <CopyrightContext.Provider value={value}>{children}</CopyrightContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCopyright() {
  const value = useContext(CopyrightContext);
  if (!value) throw new Error("useCopyright must be used inside CopyrightProvider");
  return value;
}

export function Copyright({ className = "", settings }: { className?: string; settings?: CopyrightPreferences }) {
  const local=useCopyright();
  const preferences=settings??local.preferences;
  if (!preferences.enabled) return null;
  const webLink=(value:string)=>{
    try {const url=new URL(value);return ["https:","http:"].includes(url.protocol)?url.href:undefined;}catch{return undefined;}
  };
  const companyLink=webLink(preferences.companyLink),icpLink=webLink(preferences.icpLink);
  return (
    <div className={className}>
      Copyright © {preferences.date}{" "}
      {companyLink?<a href={companyLink} rel="noreferrer" target="_blank">{preferences.company}</a>:preferences.company}
      {preferences.icp && (
        <> · {icpLink?<a href={icpLink} rel="noreferrer" target="_blank">{preferences.icp}</a>:preferences.icp}</>
      )}
    </div>
  );
}
