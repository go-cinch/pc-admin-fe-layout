import { useTranslation } from "react-i18next";
import type { ResourceFeature } from "@/api/system";
import {
  LayoutIcon,
  MousePointer2Icon,
  NetworkIcon,
  WorkflowIcon,
} from "@/icons";

const methodTone: Record<string, string> = {
  GET: "text-emerald-700 dark:text-emerald-300",
  POST: "text-brand-600 dark:text-brand-300",
  PUT: "text-amber-700 dark:text-amber-300",
  PATCH: "text-amber-700 dark:text-amber-300",
  DELETE: "text-error-600 dark:text-error-400",
};

export default function ResourceFeatureMappings({
  feature,
}: {
  feature?: ResourceFeature;
}) {
  const { t } = useTranslation();
  const d = (key: string) => t(`developer.${key}`);
  if (!feature) return null;

  const empty =
    !feature.btn.length && !feature.http.length && !feature.grpc.length;

  return (
    <div className="grid gap-3.5">
      {feature.permission_resource && (
        <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3">
          <div className="pt-1 text-xs text-gray-500 dark:text-gray-400">
            {d("permissionResource")}
          </div>
          <code className="inline-block w-fit rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs text-gray-800 dark:border-gray-700 dark:bg-white/5 dark:text-gray-200">
            {feature.permission_resource}
          </code>
        </div>
      )}

      {!!feature.entry_keys?.length && (
        <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3">
          <div className="flex items-center gap-1.5 pt-1.5 text-xs text-gray-500 dark:text-gray-400">
            <LayoutIcon aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{d("featureEntries")}</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-[11px] text-gray-600 dark:bg-white/10 dark:text-gray-300">
              {feature.entry_keys.length}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {feature.entry_keys.map((key) => (
              <code
                key={key}
                className="rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs break-all text-gray-800 dark:border-gray-700 dark:bg-white/5 dark:text-gray-200"
              >
                {key}
              </code>
            ))}
          </div>
        </div>
      )}

      {!!feature.btn.length && (
        <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3">
          <div className="flex items-center gap-1.5 pt-1.5 text-xs text-gray-500 dark:text-gray-400">
            <MousePointer2Icon aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{d("frontendButtons")}</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-[11px] text-gray-600 dark:bg-white/10 dark:text-gray-300">
              {feature.btn.length}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {feature.btn.map((key) => (
              <code
                key={key}
                className="rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs break-all text-gray-800 dark:border-gray-700 dark:bg-white/5 dark:text-gray-200"
              >
                {key}
              </code>
            ))}
          </div>
        </div>
      )}

      {!!feature.http.length && (
        <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3">
          <div className="flex items-center gap-1.5 pt-1.5 text-xs text-gray-500 dark:text-gray-400">
            <NetworkIcon aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{d("http")}</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-[11px] text-gray-600 dark:bg-white/10 dark:text-gray-300">
              {feature.http.length}
            </span>
          </div>
          <div className="max-h-60 divide-y divide-gray-200/70 overflow-auto rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-1 dark:divide-gray-800 dark:border-gray-700 dark:bg-white/[0.03]">
            {feature.http.map((endpoint, index) => (
              <div
                key={index}
                className="flex items-baseline gap-3 py-1.5 text-xs leading-relaxed"
              >
                <span
                  className={`min-w-[56px] shrink-0 text-[11px] font-semibold ${
                    methodTone[endpoint.method] ?? "text-gray-800 dark:text-gray-200"
                  }`}
                >
                  {endpoint.method}
                </span>
                <code className="min-w-0 break-all text-gray-800 dark:text-gray-200">
                  {endpoint.path}
                </code>
              </div>
            ))}
          </div>
        </div>
      )}

      {!!feature.grpc.length && (
        <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3">
          <div className="flex items-center gap-1.5 pt-1.5 text-xs text-gray-500 dark:text-gray-400">
            <WorkflowIcon aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{d("grpc")}</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-[11px] text-gray-600 dark:bg-white/10 dark:text-gray-300">
              {feature.grpc.length}
            </span>
          </div>
          <div className="max-h-60 divide-y divide-gray-200/70 overflow-auto rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-1 dark:divide-gray-800 dark:border-gray-700 dark:bg-white/[0.03]">
            {feature.grpc.map((path) => (
              <div key={path} className="py-1.5 text-xs leading-relaxed">
                <code className="break-all text-gray-800 dark:text-gray-200">{path}</code>
              </div>
            ))}
          </div>
        </div>
      )}

      {empty && (
        <p className="pt-2 text-xs text-gray-500 dark:text-gray-400">
          {d("noMappings")}
        </p>
      )}
    </div>
  );
}
